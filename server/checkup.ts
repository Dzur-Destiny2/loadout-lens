import { ARMOR_SLOTS, SLOT_BY_BUCKET, SLOT_LABEL, WEAPON_SLOTS, type Build, type Slot } from './dim.js';
import { ELEMENT_LABEL, MASTERWORK_LEVEL, STAT_KEYS, STAT_LABEL, type Champion, type Element, type Manifest, type StatKey } from './manifest.js';
import { zeroStats, type Inventory, type Stats } from './profile.js';
import { analyze, BUFF_BY_SUPER, makesOf, needsText, read, satisfies, SUPER_PICKS, type Part, type Synergy } from './synergy.js';
import { insightFor } from './clarity.js';
import { exoticInfo, type ExoticInfo } from './exotics.js';
import { COMPENDIUM_HOME, compendiumLink, elementContext, exoticPart, grenadeOf, plugPart, setParts } from './parts.js';
import { artifactDef, brokenReason, rankArtifacts, summary, type ArtifactFit, type ArtifactSummary } from './artifacts.js';

/**
 * "Check my setup": reads what a character has equipped right now (subclass, weapons and their
 * perks, armor and mods, artifact perks), explains how it fits together, and suggests fixes.
 * Everything here comes from Bungie's data; the Data Compendium is linked for exact numbers.
 */

export interface TileLite {
  hash: number;
  name: string;
  icon: string;
  effect?: string;
  label?: string;
  energy?: number;
  link?: string;
  /** Clarity's Community Insights for it, exactly as written there. */
  insight?: string[];
}

export interface Finding {
  level: 'fix' | 'improve' | 'info';
  title: string;
  detail: string;
  /** Things to try, with pictures. */
  tiles?: TileLite[];
}

export interface ChampionCheck {
  type: Champion;
  /** Equipped weapons that stun it. The stun is built into each weapon (manifest `breaker`). */
  covered: { what: string; via: string }[];
}

export interface Checkup {
  character: { id: string; className: string; light: number };
  characters: { id: string; className: string; light: number }[];
  subclass?: { name: string; icon: string; tiles: TileLite[] };
  weapons: { slot: string; name: string; icon: string; typeName: string; perks: TileLite[]; champion?: Champion; exotic?: ExoticInfo }[];
  armor: { exotic?: ExoticInfo; slot: string; name: string; icon: string; tier: number; upgradeLevel: number; energyUsed: number; energyCapacity: number; mods: TileLite[] }[];
  artifact: TileLite[];
  /** The equipped artifact, and all artifacts ranked by how well they fit this setup. */
  artifactInfo: { equipped?: ArtifactSummary; slots: number; ranked: ArtifactFit[] };
  stats: Stats;
  /** Extra points from Font mods while you have Armor Charge (Clarity: +20, +40, +50 for 1, 2, 3 copies). */
  fontBonus: Partial<Stats>;
  synergy: Synergy;
  findings: Finding[];
  champions: ChampionCheck[];
  compendium: { home: string; mechanics: string };
}

const WEAPON_TYPES = [
  'Linear Fusion Rifle', 'Auto Rifle', 'Bow', 'Fusion Rifle', 'Glaive', 'Grenade Launcher', 'Hand Cannon', 'Machine Gun',
  'Pulse Rifle', 'Rocket Launcher', 'Scout Rifle', 'Shotgun', 'Sidearm', 'Sniper Rifle', 'Submachine Gun', 'Sword', 'Trace Rifle',
];
const CHAMPION_TYPES: Champion[] = ['Barrier', 'Overload', 'Unstoppable'];
/** Text of a perk that stuns Champions ("stun Barrier Champions", "Strong against [Stagger] Unstoppable"). */
const CHAMPION_TEXT = /\b(Barrier|Overload|Unstoppable) Champions?\b|\[(Shield-Piercing|Disruption|Stagger)\]/i;
const SLOT_MOD_CATEGORY: Partial<Record<Slot, string>> = {
  helmet: 'enhancements.v2_head',
  arms: 'enhancements.v2_arms',
  chest: 'enhancements.v2_chest',
  legs: 'enhancements.v2_legs',
  classItem: 'enhancements.v2_class_item',
};

const tileOf = (manifest: Manifest, hash: number, label?: string): TileLite => {
  const d = manifest.items[hash];
  return { hash, name: d?.name ?? 'Unknown', icon: d?.icon ?? '', effect: d?.effect, label, energy: d?.plugCategory?.startsWith('enhancements.') ? d.energyCost : undefined, insight: insightFor(hash) };
};

/** Weapon types a text names, e.g. "Your equipped Hand Cannons ..." -> ["Hand Cannon"]. */
function typesIn(text: string): string[] {
  let t = text.toLowerCase();
  const out: string[] = [];
  for (const w of WEAPON_TYPES) {
    const re = new RegExp(`\\b${w.toLowerCase()}s?\\b`, 'g');
    if (re.test(t)) {
      out.push(w);
      t = t.replace(re, ' ');
    }
  }
  return out;
}

// ---------- Armor mod catalog (for suggestions)

interface CatalogMod { hash: number; name: string; icon: string; effect: string; energy: number; slot: Slot; uses: string[]; makes: string[]; noStack: boolean }
let catalog: { version: string; mods: CatalogMod[] } | null = null;

function modCatalog(manifest: Manifest): CatalogMod[] {
  if (catalog?.version === manifest.version) return catalog.mods;
  const seen = new Set<string>();
  const mods: CatalogMod[] = [];
  for (const [h, d] of Object.entries(manifest.items)) {
    const slot = (Object.entries(SLOT_MOD_CATEGORY) as [Slot, string][]).find(([, c]) => c === d.plugCategory)?.[0];
    if (!slot || !d.effect || !d.icon || d.energyCost === undefined || /^(Empty|Locked|Deprecated)\b/.test(d.name)) continue;
    const key = `${slot}|${d.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    mods.push({ hash: Number(h), name: d.name, icon: d.icon, effect: d.effect, energy: d.energyCost, slot, uses: read(d.effect).uses, makes: makesOf(d.name, d.effect).makes, noStack: !!d.noStack });
  }
  catalog = { version: manifest.version, mods };
  return mods;
}

const modTile = (m: CatalogMod): TileLite => ({ hash: m.hash, name: m.name, icon: m.icon, effect: m.effect, energy: m.energy, label: SLOT_LABEL[m.slot], link: compendiumLink('Armor Mods'), insight: insightFor(m.hash) });

// ---------- Parts for a DIM build (used by the build guide's "Why this build works")

export function buildSynergy(build: Build, manifest: Manifest, setRequirements: Record<number, number>): Synergy {
  const parts: Part[] = [];
  for (const p of build.subclass?.plugs ?? []) {
    const part = plugPart(manifest, p.hash);
    if (part) parts.push(part);
  }
  for (const i of [...build.armor, ...build.weapons]) if (i.isExotic) parts.push(...exoticPart(manifest, i.hash));
  for (const m of build.mods) {
    const part = plugPart(manifest, m.hash);
    if (part) parts.push(part);
  }
  for (const [h, need] of Object.entries(setRequirements)) {
    const icon = build.armor.find((a) => a.setHash === Number(h))?.icon ?? '';
    parts.push(...setParts(manifest, Number(h), need, icon));
  }
  for (const a of build.artifactPerks) {
    const part = plugPart(manifest, a.hash);
    if (part) parts.push(part);
  }
  const plugs = (build.subclass?.plugs ?? []).map((p) => p.hash);
  // Weapon elements only count when the build lists a weapon for every slot.
  const weapons = build.weapons.length >= 3 ? build.weapons.map((w) => w.hash) : undefined;
  return analyze(parts, { ...elementContext(manifest, grenadeOf(manifest, plugs), weapons, plugs), whose: 'build' });
}

// ---------- Checkup for a character's current setup

export function checkup(inv: Inventory, manifest: Manifest, characterId?: string): Checkup {
  const chars = [...inv.account.characters].sort((a, b) => (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? ''));
  const char = chars.find((c) => c.id === characterId) ?? chars[0];
  if (!char) throw new Error('No characters found on this account.');
  const id = char.id;

  const parts: Part[] = [];
  const findings: Finding[] = [];

  // Subclass
  const sub = inv.subclasses[id]?.find((s) => s.equipped);
  const subTiles: TileLite[] = [];
  const fragmentStats = zeroStats();
  for (const h of sub?.sockets ?? []) {
    if (!h) continue;
    const part = plugPart(manifest, h);
    if (!part) continue;
    parts.push(part);
    subTiles.push({ ...tileOf(manifest, h, part.kind), link: part.link });
    for (const k of STAT_KEYS) fragmentStats[k] += manifest.items[h]?.stats?.[k] ?? 0;
  }

  // Weapons
  const equipped = inv.items.filter((i) => i.location === id && i.equipped);
  const weapons = equipped
    .filter((i) => i.itemType === 3 && WEAPON_SLOTS.includes(SLOT_BY_BUCKET[i.bucket]))
    .sort((a, b) => WEAPON_SLOTS.indexOf(SLOT_BY_BUCKET[a.bucket]) - WEAPON_SLOTS.indexOf(SLOT_BY_BUCKET[b.bucket]))
    .map((w) => {
      const perks: TileLite[] = [];
      for (const h of inv.equippedPlugs[w.instanceId ?? ''] ?? []) {
        const cat = manifest.items[h]?.plugCategory;
        if (cat !== 'frames' && cat !== 'origins') continue;
        if (w.isExotic && manifest.items[w.hash]?.intrinsics?.includes(h)) continue; // shown as the exotic perk
        const part = plugPart(manifest, h);
        if (!part) continue;
        parts.push(part);
        perks.push({ ...tileOf(manifest, h, cat === 'origins' ? 'Origin trait' : 'Perk'), link: part.link });
      }
      if (w.isExotic) parts.push(...exoticPart(manifest, w.hash));
      return { slot: SLOT_LABEL[SLOT_BY_BUCKET[w.bucket]], name: w.name, icon: w.icon, typeName: manifest.items[w.hash]?.typeName ?? '', perks, champion: manifest.items[w.hash]?.breaker, exotic: w.isExotic ? exoticInfo(manifest, w.hash, inv.equippedPlugs[w.instanceId ?? '']) : undefined };
    });

  // Armor
  const pieces = inv.armor
    .filter((a) => a.location === id && a.equipped)
    .sort((a, b) => ARMOR_SLOTS.indexOf(SLOT_BY_BUCKET[a.bucket]) - ARMOR_SLOTS.indexOf(SLOT_BY_BUCKET[b.bucket]));
  const setCount: Record<number, { n: number; icon: string }> = {};
  // An exotic class item's Spirit perks: not read as parts yet, but named for pairings.
  const spirits = pieces.filter((p) => p.isExotic).flatMap((p) => p.sockets.map((s) => (s.plugHash ? manifest.items[s.plugHash]?.name ?? '' : ''))).filter((n) => /^Spirit of /.test(n));
  const emptySockets: Partial<Record<Slot, { empty: number; free: number; name: string }>> = {};
  const modCount = new Map<number, number>();
  const stats = { ...fragmentStats };
  const armor = pieces.map((p) => {
    const slot = SLOT_BY_BUCKET[p.bucket];
    const mods: TileLite[] = [];
    let energyUsed = 0;
    let empty = 0;
    for (const s of p.sockets) {
      const d = s.plugHash ? manifest.items[s.plugHash] : undefined;
      if (!s.category.startsWith('enhancements.') || !d) continue;
      if (/^Empty/.test(d.name)) {
        if (s.category.startsWith('enhancements.v2_')) empty++;
        continue;
      }
      if (/^(Locked|Deprecated)/.test(d.name)) continue;
      energyUsed += d.energyCost ?? 0;
      mods.push(tileOf(manifest, s.plugHash!, s.category.includes('general') ? 'Stat mod' : s.category.includes('artifice') ? 'Artifice' : 'Mod'));
      modCount.set(s.plugHash!, (modCount.get(s.plugHash!) ?? 0) + 1);
      const part = plugPart(manifest, s.plugHash!);
      if (part) parts.push(part);
    }
    if (p.isExotic) parts.push(...exoticPart(manifest, p.hash));
    if (p.setHash) setCount[p.setHash] = { n: (setCount[p.setHash]?.n ?? 0) + 1, icon: p.icon };
    const live = inv.equippedStats[p.instanceId ?? ''];
    for (const k of STAT_KEYS) stats[k] += live?.[k] ?? p.base[k];

    const free = p.energyCapacity - energyUsed;
    if (empty > 0 && free > 0) emptySockets[slot] = { empty, free, name: p.name };
    if (p.upgradeLevel < MASTERWORK_LEVEL) {
      const cost = (p.upgradeCost ?? []).map((m) => `${m.count.toLocaleString()} ${manifest.items[m.hash]?.name ?? 'material'}`).join(', ');
      findings.push({
        level: 'improve',
        title: `${SLOT_LABEL[slot]}: ${p.name} is not fully upgraded (level ${p.upgradeLevel} of 5)`,
        detail: `Finishing it adds ${Object.entries(p.upgradeGain).map(([k, v]) => `+${v} ${STAT_LABEL[k as StatKey]}`).join(', ')}.${cost ? ` Cost to finish: ${cost}.` : ''}`,
      });
    }
    return { exotic: p.isExotic ? exoticInfo(manifest, p.hash) : undefined, slot: SLOT_LABEL[slot], name: p.name, icon: p.icon, tier: p.gearTier, upgradeLevel: p.upgradeLevel, energyUsed, energyCapacity: p.energyCapacity, mods };
  });
  for (const [h, { n, icon }] of Object.entries(setCount)) parts.push(...setParts(manifest, Number(h), n, icon));

  // Artifact
  const art = inv.artifacts[id];
  const artDef = artifactDef(manifest, art?.hash);
  const artifact: TileLite[] = [];
  for (const h of art?.perks ?? []) {
    const part = plugPart(manifest, h);
    if (part) parts.push(part);
    artifact.push({ ...tileOf(manifest, h, 'Artifact perk'), link: compendiumLink('Artifact Perks') });
  }

  const weaponHashes = equipped.filter((i) => i.itemType === 3 && WEAPON_SLOTS.includes(SLOT_BY_BUCKET[i.bucket])).map((i) => i.hash);
  const grenade = grenadeOf(manifest, (sub?.sockets ?? []).filter((h): h is number => !!h));
  const synergy = analyze(parts, { ...elementContext(manifest, grenade, weaponHashes.length >= 3 ? weaponHashes : undefined, (sub?.sockets ?? []).filter((h): h is number => !!h)), equipped: spirits });
  const nameOf = (key: string) => synergy.parts.find((p) => p.key === key)?.name ?? key;
  const made = new Set(synergy.parts.flatMap((p) => p.makes));
  const used = new Set(synergy.parts.flatMap((p) => p.uses));
  const equippedMods = new Set(modCount.keys());
  const equippedModNames = new Set([...equippedMods].map((h) => manifest.items[h]?.name));
  const mods = modCatalog(manifest);

  // Where a missing resource could come from on this character, closest first: the subclass you are
  // on (aspects, fragments, abilities you have unlocked), your artifact, exotics you own. Then what needs
  // a bigger change: another subclass or another artifact. The confirmed list decides what a part makes, and
  // confirmed parts come first; the text reader only fills in the rest.
  const subElement = sub ? manifest.items[sub.hash]?.element : undefined;
  const classType = sub ? manifest.items[sub.hash]?.classType : undefined;
  const equippedHashes = new Set<number>([...(sub?.sockets ?? []).filter((h): h is number => !!h), ...(art?.perks ?? [])]);
  /** Does it make any of `needs`? 2 = yes, from the confirmed list; 1 = the text reader thinks so; 0 = no. */
  const makesAny = (part: { name: string; text: string } | undefined, needs: string[]) => {
    if (!part) return 0;
    const m = makesOf(part.name, part.text);
    return needs.some((n) => satisfies(new Set(m.makes), n)) ? (m.confirmed ? 2 : 1) : 0;
  };
  const waysToMake = (needs: string[]) => {
    const pick = (hashes: number[], label: (h: number) => string) => {
      const seen = new Set<string>();
      return hashes
        .filter((h) => !equippedHashes.has(h))
        .map((h) => ({ h, rank: makesAny(plugPart(manifest, h), needs) }))
        .filter((x) => x.rank > 0)
        .sort((a, b) => b.rank - a.rank)
        .filter(({ h }) => { const n = manifest.items[h].name; return seen.has(n) ? false : (seen.add(n), true); })
        .map(({ h }) => ({ ...tileOf(manifest, h, label(h)) }));
    };
    const subclass = pick([...new Set(Object.values(sub?.available ?? {}).flat())], (h) => `${sub!.name} · ${plugPart(manifest, h)?.kind ?? 'Option'}`).slice(0, 4);
    const artifact = artDef ? pick(artDef.tiers.flatMap((t) => t.perks).filter((h) => !brokenReason(manifest, h)), () => `${artDef.name} · Artifact perk`).slice(0, 3) : [];
    const exoticSeen = new Set<string>();
    const exotics = inv.items
      .filter((i) => i.itemType === 2 && i.isExotic && (i.classType === classType || i.classType === 3) && !(i.location === id && i.equipped))
      .filter((i) => (exoticSeen.has(i.name) ? false : (exoticSeen.add(i.name), true)))
      .map((i) => ({ i, rank: Math.max(0, ...exoticPart(manifest, i.hash).map((p) => makesAny(p, needs))) }))
      .filter((x) => x.rank > 0)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 3)
      .map(({ i }) => ({ hash: i.hash, name: i.name, icon: i.icon, label: `Exotic · ${i.location === 'vault' ? 'in your vault' : 'you own it'}` }));
    const otherSubclasses = (inv.subclasses[id] ?? [])
      .filter((s) => !s.equipped)
      .map((s) => ({ s, names: pick([...new Set(Object.values(s.available).flat())], () => '').map((t) => t.name).slice(0, 2) }))
      .filter((x) => x.names.length)
      .map((x) => `${x.s.name}: ${x.names.join(', ')}`);
    const otherArtifacts = (manifest.artifacts ?? [])
      .filter((a) => a.hash !== artDef?.hash)
      .map((a) => ({ a, names: pick(a.tiers.flatMap((t) => t.perks).filter((h) => !brokenReason(manifest, h)), () => '').map((t) => t.name).slice(0, 2) }))
      .filter((x) => x.names.length)
      .map((x) => `${x.a.name}: ${x.names.join(', ')}`);
    // Facet of Purpose and the like: the right Super element turns it into this buff.
    let superSwap: { facet: string; element: Element; tiles: TileLite[] } | undefined;
    const wantEl = (Object.entries(BUFF_BY_SUPER) as [Element, string][]).find(([, b]) => needs.includes(b))?.[0];
    if (wantEl && sub) {
      const subPlugs = [...(sub.sockets ?? []).filter((h): h is number => !!h), ...Object.values(sub.available).flat()];
      const facet = subPlugs.find((h) => SUPER_PICKS.test(manifest.items[h]?.effect ?? ''));
      const curSuper = (sub.sockets ?? []).map((h) => (h ? manifest.items[h] : undefined)).find((d) => /\.supers$/.test(d?.plugCategory ?? ''));
      if (facet && curSuper?.element !== wantEl) {
        const seenS = new Set<string>();
        const supers = Object.values(sub.available).flat()
          .filter((h) => /\.supers$/.test(manifest.items[h]?.plugCategory ?? '') && manifest.items[h].element === wantEl)
          .filter((h) => (seenS.has(manifest.items[h].name) ? false : (seenS.add(manifest.items[h].name), true)));
        if (supers.length) superSwap = { facet: manifest.items[facet].name, element: wantEl, tiles: supers.slice(0, 2).map((h) => tileOf(manifest, h, `${sub.name} · Super`)) };
      }
    }
    // Drop the facet from the plain list when it only works after a Super swap; the swap line explains it.
    const plain = superSwap ? subclass.filter((t) => t.name !== superSwap!.facet) : subclass;
    return { subclass: plain, superSwap, artifact, exotics, otherSubclasses, otherArtifacts };
  };

  // Font mods: a bonus to one stat while you have any Armor Charge.
  const FONT_POINTS = [0, 20, 40, 50];
  const fontBonus: Partial<Stats> = {};
  for (const [h, n] of modCount) {
    const m = /^(Weapons|Health|Class|Grenade|Super|Melee) Font$/.exec(manifest.items[h]?.name ?? '');
    if (!m) continue;
    const k = m[1].toLowerCase() as keyof Stats;
    fontBonus[k] = Math.min(200 - stats[k], FONT_POINTS[Math.min(n, 3)]);
  }

  // 1. Something is waiting on a resource nothing makes.
  // Fragments, mods, artifact perks and set bonuses are picked for their effect, so one with nothing
  // to work with is a real problem. Supers, grenades, aspects and exotics just miss a bonus.
  // Only the confirmed list can call it a Fix. What the text reader worked out may be wrong, so it is
  // "Good to know" and says it isn't confirmed.
  const CHOSEN = /^(Fragment|Armor mod|Artifact perk|Set bonus)/;
  const isChosen = (k: string) => CHOSEN.test(synergy.parts.find((p) => p.key === k)?.kind ?? '');
  for (const m of synergy.missing) {
    const need = needsText(m);
    const ids = m.needs.map((n) => n.id);
    const w = waysToMake(ids);
    const chosen = m.users.filter(isChosen);
    const others = m.users.filter((k) => !isChosen(k));
    if (others.length) {
      const closest = [...(w.superSwap ? [`${w.superSwap.tiles[0].name} (then ${w.superSwap.facet} makes it)`] : []), ...w.subclass.map((t) => t.name), ...w.artifact.map((t) => t.name)].slice(0, 3);
      findings.push({ level: 'info', title: `${others.map(nameOf).join(', ')} ${others.length > 1 ? 'get' : 'gets'} a bonus from ${need}`, detail: `Nothing else you have equipped ${m.confirmed ? 'makes' : 'seems to make'} ${need}, so that part of ${others.length > 1 ? 'them' : 'it'} is not being used. Worth knowing, not a problem.${m.confirmed ? '' : ' (Not confirmed yet: we read this from Bungie\'s description.)'}${closest.length ? ` Closest way to feed it on this character: ${closest.join(', ')}.` : ''}` });
    }
    if (!chosen.length) continue;
    const makers = mods
      .filter((x) => ids.some((id) => satisfies(new Set(x.makes), id)))
      .sort((a, b) => a.energy - b.energy)
      .slice(0, 3);
    const it = m.needs.length > 1 || /^Orbs|[^s]s$/.test(need) ? 'them' : 'it';
    const these = chosen.length > 1 ? 'these' : 'it';
    const subName = sub ? `your ${sub.name}${subElement ? ` (${ELEMENT_LABEL[subElement]})` : ''}` : 'your subclass';
    const lines: string[] = [];
    if (w.superSwap) lines.push(`${w.superSwap.facet} gives ${synergy.labels[BUFF_BY_SUPER[w.superSwap.element]!].label} when your Super is ${ELEMENT_LABEL[w.superSwap.element]}: switch to ${w.superSwap.tiles.map((t) => t.name).join(' or ')}.`);
    if (w.subclass.length) lines.push(`On ${subName}: ${w.subclass.map((t) => t.name).join(', ')}.`);
    if (w.artifact.length) lines.push(`On your ${artDef!.name} artifact: ${w.artifact.map((t) => t.name).join(', ')}.`);
    if (w.exotics.length) lines.push(`Exotics you own: ${w.exotics.map((t) => t.name).join(', ')}.`);
    if (makers.length) lines.push(`Armor mods: ${makers.map((x) => x.name).join(', ')}.`);
    const nothingClose = !w.subclass.length && !w.artifact.length && !w.superSwap;
    const elsewhere = [
      w.otherSubclasses.length ? `other subclasses (${w.otherSubclasses.join('; ')})` : '',
      w.otherArtifacts.length ? `other artifacts (${w.otherArtifacts.join('; ')})` : '',
    ].filter(Boolean);
    findings.push({
      level: m.confirmed ? 'fix' : 'info',
      title: m.confirmed
        ? `${chosen.map(nameOf).join(', ')} ${chosen.length > 1 ? 'need' : 'needs'} ${need}, but nothing else you have equipped makes ${it}`
        : `${chosen.map(nameOf).join(', ')} might be waiting on ${need}`,
      detail: [
        m.confirmed ? '' : `Nothing else you have equipped seems to make ${it}. This isn't confirmed yet: we read it from Bungie's description and can get it wrong, so check in game before you swap anything.`,
        nothingClose ? `Nothing on ${subName}${artDef ? ` or your ${artDef.name} artifact` : ''} makes ${need}.` : `Ways to make ${need} on this character:`,
        ...lines,
        elsewhere.length ? `${nothingClose ? 'It does come from' : 'Also from'} ${elsewhere.join(' and ')}.` : '',
        !lines.length && !elsewhere.length ? `Nothing you can equip makes ${need}, so swap ${these} for something that fits your setup.` : `Or swap ${these} for something your setup already feeds.`,
      ].filter(Boolean).join(' '),
      tiles: [...(w.superSwap?.tiles ?? []), ...w.subclass, ...w.artifact, ...w.exotics, ...makers.map(modTile)].slice(0, 8),
    });
  }

  // 2. Duplicate mods that do not stack.
  for (const [h, n] of modCount) {
    if (n > 1 && manifest.items[h]?.noStack) {
      findings.push({ level: 'fix', title: `${manifest.items[h].name} is equipped ${n} times, but extra copies do nothing`, detail: 'Keep one copy and use the other socket for something else.', tiles: [tileOf(manifest, h, 'Mod')] });
    }
  }

  // 2b. Parts that need a different grenade or weapon element. Yellow, not red: the part does nothing here, but
  // that comes from reading Bungie's text, not from the confirmed list.
  const myElements = new Set(weaponHashes.map((h) => manifest.items[h]?.element).filter(Boolean));
  for (const off of synergy.inactive) {
    const p = synergy.parts.find((x) => x.key === off.part)!;
    let tiles: TileLite[] = [];
    let fix = '';
    if (off.what === 'grenade' && grenade) {
      // Grenades this subclass offers that would make it work.
      const cat = manifest.items[grenade]?.plugCategory;
      const wants = new Set(off.wants.map((w) => w.toLowerCase()));
      tiles = Object.entries(manifest.items)
        .filter(([, d]) => d.plugCategory === cat && (wants.has(d.element ?? '') || wants.has(d.name.toLowerCase().replace(/ grenade$/, ''))))
        .filter(([, d], i, all) => all.findIndex(([, x]) => x.name === d.name) === i)
        .map(([h]) => tileOf(manifest, Number(h), 'Grenade'));
      fix = tiles.length ? `Switch your grenade to one of these, or swap ${p.name} for something that fits ${manifest.items[grenade].name}:` : `Your subclass has no grenade it works with, so swap ${p.name} for something that fits ${manifest.items[grenade].name}.`;
    } else if (/ Weapon Surge$/.test(p.name)) {
      tiles = mods.filter((m) => / Weapon Surge$/.test(m.name) && [...myElements].some((e) => m.name.startsWith(ELEMENT_LABEL[e!] + ' '))).map(modTile);
      fix = 'Swap it for the surge that matches a weapon you use:';
    } else {
      fix = `Equip a ${off.wants.join(' or ')} weapon, or swap ${p.name} for something that fits your weapons.`;
    }
    findings.push({
      level: off.dead ? 'improve' : 'info',
      title: off.dead ? `${p.name} does nothing with your current ${off.what === 'grenade' ? 'grenade' : 'weapons'}` : `Only part of ${p.name} works with your ${off.what === 'grenade' ? 'grenade' : 'weapons'}`,
      detail: `${off.reason} ${off.dead ? fix : 'The rest of it still works.'}`,
      tiles: off.dead ? [{ ...tileOf(manifest, p.hash, p.kind), link: p.link }, ...tiles] : [{ ...tileOf(manifest, p.hash, p.kind), link: p.link }],
    });
  }

  // 2c. Damage boosts of the same kind do not add up.
  const empower = synergy.damage.find((d) => d.id === 'empower')!;
  if (empower.parts.length > 1) {
    findings.push({
      level: 'info',
      title: `${empower.parts.map(nameOf).join(' and ')} give the same kind of damage buff`,
      detail: 'Buffs on you (Radiant, Empowering Rift, Weapons of Light and the like) do not add up: only the strongest counts at a time. Having more than one still helps keep a buff up more often.',
    });
  }

  // 3. Empty mod sockets with spare energy: suggest mods that fit what the setup already does.
  for (const [slot, e] of Object.entries(emptySockets) as [Slot, { empty: number; free: number; name: string }][]) {
    const fits = mods
      .filter((m) => m.slot === slot && m.energy <= e.free && !equippedModNames.has(m.name))
      .filter((m) => !/ Weapon Surge$/.test(m.name) || [...myElements].some((el) => m.name.startsWith(ELEMENT_LABEL[el!] + ' ')))
      .map((m) => ({
        m,
        score:
          m.uses.filter((k) => made.has(k)).length * 2 +
          m.makes.filter((k) => used.has(k) && !['grenade', 'melee', 'classAbility', 'super'].includes(k)).length * 2 +
          m.makes.filter((k) => ['grenade', 'melee', 'classAbility', 'super'].includes(k) && used.has(k)).length,
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.m.energy - b.m.energy)
      .slice(0, 3);
    findings.push({
      level: 'improve',
      title: `${SLOT_LABEL[slot]} (${e.name}): ${e.empty} empty mod socket${e.empty > 1 ? 's' : ''} and ${e.free} unused energy`,
      detail: fits.length ? 'These fit the energy you have left and work with what your setup already does:' : 'Add any mod that fits, or a stat mod for a stat you want more of.',
      tiles: fits.map((x) => modTile(x.m)),
    });
  }

  // 4. Stats over the 200 cap are wasted.
  for (const k of STAT_KEYS) {
    if (stats[k] > 200) {
      findings.push({ level: 'fix', title: `${STAT_LABEL[k]} adds up to ${stats[k]}: ${stats[k] - 200} points are wasted`, detail: `Stats stop at 200. Move a ${STAT_LABEL[k]} stat mod or tuning to a stat you want more of.` });
    }
  }

  // 5. Parts that scale with a stat.
  for (const s of synergy.stats) {
    const v = Math.min(stats[s.stat], 200);
    findings.push({
      level: v < 100 ? 'improve' : 'info',
      title: `${s.parts.map(nameOf).join(', ')} ${s.parts.length > 1 ? 'get' : 'gets'} stronger with ${STAT_LABEL[s.stat]} (you have ${v})`,
      detail: v < 100 ? `${STAT_LABEL[s.stat]} is under 100, so you are leaving power on the table here. Raise it with stat mods or tuning.` : `Points above 100 give ${STAT_LABEL[s.stat]} its extra bonus, so more is still better up to 200.`,
    });
  }

  // 6. Artifact perks for weapons you are not using. Champion stuns are built into weapons now,
  // so artifact perks that stun Champions are neither suggested nor counted.
  const typesEquipped = new Set(weapons.map((w) => w.typeName));
  for (const h of art?.perks ?? []) {
    const d = manifest.items[h];
    if (!d?.effect || CHAMPION_TEXT.test(d.effect)) continue;
    const text = `${d.name}. ${d.effect}`;
    const named = typesIn(text);
    const generic = /\bweapons?\b/i.test(text.replace(new RegExp(WEAPON_TYPES.join('s?|'), 'gi'), ''));
    const usable = named.filter((t) => typesEquipped.has(t));
    if (named.length && !usable.length && !generic) {
      findings.push({ level: 'improve', title: `${d.name} is doing nothing right now`, detail: `It needs a ${named.join(' or ')}, and you have none equipped. Equip one, or swap this perk for something you use.`, tiles: [tileOf(manifest, h, 'Artifact perk')] });
    }
  }

  // Champions: each weapon stuns one kind on its own (manifest `breaker`).
  const champions: ChampionCheck[] = CHAMPION_TYPES.map((type) => ({
    type,
    covered: weapons.filter((w) => w.champion === type).map((w) => ({ what: w.name, via: `${w.slot}, built in` })),
  }));
  const missing = champions.filter((c) => !c.covered.length).map((c) => c.type);
  for (const type of missing) {
    // Weapons they own (any character or the vault) that stun it, strongest first, one per name.
    const seen = new Set<string>();
    const options = inv.items
      .filter((i) => i.itemType === 3 && !(i.location === id && i.equipped) && manifest.items[i.hash]?.breaker === type)
      .sort((a, b) => b.power - a.power)
      .filter((i) => (seen.has(i.name) ? false : (seen.add(i.name), true)))
      .slice(0, 4);
    findings.push({
      level: 'info',
      title: `Nothing you have equipped stuns ${type} Champions`,
      detail: options.length
        ? `Champions only show up in harder activities. Each weapon stuns one kind on its own, shown on its card. If the activity has ${type} Champions, equip one of these:`
        : `Champions only show up in harder activities. Each weapon stuns one kind on its own, shown on its card. None of your weapons stun ${type} Champions yet.`,
      tiles: options.map((i) => ({
        hash: i.hash,
        name: i.name,
        icon: i.icon,
        label: `${manifest.items[i.hash]?.typeName ?? 'Weapon'} · ${i.location === 'vault' ? 'in your vault' : i.location === id ? 'in your inventory' : 'on another character'}`,
      })),
    });
  }

  // 7. The artifact: is one equipped, is it the right one for this setup, are its slots full?
  const ranked = rankArtifacts(manifest, {
    subclass: sub ? manifest.items[sub.hash]?.element : undefined,
    weaponTypes: weapons.map((w) => w.typeName),
    weaponElements: weaponHashes.map((h) => manifest.items[h]?.element).filter((e): e is Element => !!e),
  });
  const best = ranked[0];
  const mine = ranked.find((r) => r.hash === artDef?.hash);
  const fitText = (r: ArtifactFit) => (r.matches.length ? `It fits your ${r.matches.join(', ')}.` : '');
  const artTile = (r: ArtifactFit): TileLite => ({ hash: r.hash, name: r.name, icon: r.icon, label: `Artifact · works best with ${[...r.elements, ...r.weapons].join(', ')}` });
  // No exotic armor: the biggest single piece of a build is missing (Jason, 2026.12.20).
  if (pieces.length && !pieces.some((p) => p.isExotic)) {
    const el = subElement ? ELEMENT_LABEL[subElement].toLowerCase() : '';
    const seenX = new Set<string>();
    const owned = inv.items
      .filter((i) => i.itemType === 2 && i.isExotic && (i.classType === classType || i.classType === 3))
      .filter((i) => (seenX.has(i.name) ? false : (seenX.add(i.name), true)))
      .map((i) => ({ i, fits: el && exoticPart(manifest, i.hash).some((p) => p.text.toLowerCase().includes(el)) ? 1 : 0 }))
      .sort((a, b) => b.fits - a.fits)
      .slice(0, 3)
      .map(({ i }) => ({ hash: i.hash, name: i.name, icon: i.icon, label: `Exotic · ${i.location === 'vault' ? 'in your vault' : 'you own it'}` }));
    findings.push({ level: 'improve', title: 'No exotic armor equipped', detail: `You can wear one exotic armor piece, and it is usually what a build is built around. ${owned.length ? `Some you own${el ? `, ones that mention ${ELEMENT_LABEL[subElement!]} first` : ''}:` : 'You don\'t own one for this class yet.'}`, tiles: owned.length ? owned : undefined });
  }
  if (!artDef) {
    findings.push({ level: 'improve', title: 'No artifact equipped', detail: `Artifacts add perks on top of your build. ${best?.score ? `${best.name} suits this setup best. ${fitText(best)}` : 'Pick the one whose "Works best with" list matches your subclass and weapons.'}`, tiles: best?.score ? [artTile(best)] : undefined });
  } else {
    if (best && mine && best.hash !== mine.hash && best.score >= mine.score + 2) {
      findings.push({ level: 'improve', title: `${best.name} fits this setup better than ${artDef.name}`, detail: `${fitText(best)} ${mine.matches.length ? `${artDef.name} only fits your ${mine.matches.join(', ')}.` : `${artDef.name} doesn't match your subclass or weapons.`} All 7 are open to everyone. Each one keeps its own perks on this character, so pick its perks once, then save it in an in-game loadout (DIM loadouts don't swap artifacts).`, tiles: [artTile(best)] });
    }
    if (art!.emptySlots > 0) {
      findings.push({ level: 'info', title: `${art!.emptySlots} artifact perk slot${art!.emptySlots > 1 ? 's are' : ' is'} empty`, detail: `Open ${artDef.name} and fill ${art!.emptySlots > 1 ? 'them' : 'it'}. Fill the first tier (2 perks) to open the second (3 perks), and the second to open the third (2 perks). A later slot can also take a perk from an earlier tier, and it still counts.` });
    }
    for (const h of art!.perks) {
      const why = brokenReason(manifest, h);
      if (why) findings.push({ level: 'fix', title: `Swap out ${manifest.items[h].name}`, detail: `${why} Pick another perk from ${artDef.name} in its place.`, tiles: [tileOf(manifest, h, 'Artifact perk')] });
    }
  }

  if (!findings.some((f) => f.level !== 'info')) {
    const unsure = synergy.missing.some((m) => m.users.some(isChosen));
    findings.unshift(unsure
      ? { level: 'info', title: 'No clear problems found', detail: 'Something below might be missing what it needs, but that isn\'t confirmed yet. See how your setup fits together further down.' }
      : { level: 'info', title: 'No problems found', detail: 'Everything you have equipped has something to work with. See how it fits together below.' });
  }
  const order = { fix: 0, improve: 1, info: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level]);

  return {
    character: { id, className: char.className, light: char.light },
    characters: chars.map((c) => ({ id: c.id, className: c.className, light: c.light })),
    subclass: sub ? { name: sub.name, icon: manifest.items[sub.hash]?.icon ?? '', tiles: subTiles } : undefined,
    weapons,
    armor,
    artifact,
    artifactInfo: { equipped: artDef ? summary(artDef) : undefined, slots: artDef ? artDef.tiers.reduce((n, t) => n + t.slots, 0) : 0, ranked },
    stats,
    fontBonus,
    synergy,
    findings,
    champions,
    compendium: { home: COMPENDIUM_HOME, mechanics: compendiumLink('Game Mechanics') },
  };
}
