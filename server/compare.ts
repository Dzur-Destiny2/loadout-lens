import { ARMOR_SLOTS, SLOT_LABEL, type Build, type BuildMod, type Slot } from './dim.js';
import { STAT_KEYS, STAT_LABEL, type Manifest, type StatKey } from './manifest.js';
import { optimize, type OptimizeResult, type Targets } from './optimizer.js';
import type { ArmorPiece, Inventory, OwnedItem } from './profile.js';
import { buildGuide, type Guide } from './guide.js';
import { buildSynergy } from './checkup.js';
import type { Synergy } from './synergy.js';
import { findGaps, type Gap } from './gaps.js';

export type Status = 'done' | 'change' | 'missing';

/** Where to get something you don't own. */
export interface HowToGet {
  /** Bungie's own source line, e.g. "Exploring Kepler". */
  source?: string;
  /** The item's light.gg page (drop sources, rolls, guides). */
  dbUrl: string;
  /** A web search for guides on getting it. */
  guideUrl: string;
}

export function howToGet(hash: number, manifest: Manifest, what?: string): HowToGet {
  const d = manifest.items[hash];
  const name = what ?? d?.name ?? '';
  return {
    source: d?.source,
    dbUrl: `https://www.light.gg/db/items/${hash}/`,
    guideUrl: `https://www.google.com/search?q=${encodeURIComponent(`Destiny 2 how to get ${name}`)}`,
  };
}

export interface WeaponRow {
  slot: string;
  want: { name: string; icon: string; isExotic: boolean };
  status: Status;
  yours?: { name: string; where: string; tier: number; instanceId?: string };
  /** When you don't own the weapon: your best legendary of the same type and slot. */
  standIn?: { name: string; where: string; tier: number; instanceId?: string };
  howToGet?: HowToGet;
  note?: string;
}

export interface SubclassRow {
  kind: string;
  want: string;
  icon: string;
  current: string;
  status: Status;
}

export interface ChecklistStep {
  group: string;
  text: string;
  status: Status;
}

export interface Comparison {
  /** Why the build works: its loops and what feeds what. */
  synergy: Synergy;
  /** What the player's closest version can't match. */
  gaps: Gap[];
  build: Build;
  character?: { id: string; className: string; light: number };
  targets: Targets;
  targetsInferred: boolean;
  weapons: WeaponRow[];
  armor: {
    exotic?: { name: string; slot: string; owned: number; howToGet?: HowToGet };
    sets: { name: string; need: number; have: number; perks: string[]; howToGet?: HowToGet }[];
    results: (OptimizeResult & { pieceRows: PieceRow[] })[];
    note?: string;
  };
  slotMods: { slot: string; mods: { name: string; icon: string; count: number }[] }[];
  creatorStatMods: string[];
  subclass: { name: string; owned: boolean; rows: SubclassRow[] };
  artifact: { artifact?: { name: string; icon: string }; perks: { name: string; icon: string }[] };
  cosmetics: { name: string; typeName: string; owned: boolean; howToGet?: HowToGet }[];
  checklist: ChecklistStep[];
  guide: Guide;
}

export interface PieceRow {
  slot: string;
  name: string;
  icon: string;
  archetype: string;
  tier: number;
  set?: string;
  where: string;
  equipped: boolean;
  base: Record<StatKey, number>;
  /** Upgrade level 0-5; 5 = Masterwork. */
  upgradeLevel: number;
  tuning?: string;
  statMod?: string;
  artifice?: string;
}

const statName = (k: StatKey) => STAT_LABEL[k];

function whereLabel(item: OwnedItem, inv: Inventory, characterId?: string): string {
  if (item.location === 'vault') return 'Vault';
  const char = inv.account.characters.find((c) => c.id === item.location);
  const who = char?.className ?? 'another character';
  if (item.location === characterId) return item.equipped ? 'Equipped' : `On your ${who}`;
  return `On your ${who}${item.equipped ? ' (equipped)' : ''}`;
}

/** Default targets from the creator's own stat and tuning mods. */
export function inferTargets(build: Build): Targets {
  // Threshold of 3 ignores the +1s from Balanced Tuning but keeps an artifice +3 pick.
  const wanted = STAT_KEYS.filter((k) => build.modStatLean[k] >= 3).sort(
    (a, b) => build.modStatLean[b] - build.modStatLean[a],
  );
  const target = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
  wanted.forEach((k, i) => (target[k] = i === 0 ? 200 : 100));
  return { order: wanted, target };
}

function bestCopy(copies: OwnedItem[], characterId?: string): OwnedItem | undefined {
  return [...copies].sort(
    (a, b) =>
      Number(b.location === characterId && b.equipped) - Number(a.location === characterId && a.equipped) ||
      Number(b.location === characterId) - Number(a.location === characterId) ||
      b.gearTier - a.gearTier ||
      b.power - a.power,
  )[0];
}

export function compare(build: Build, inv: Inventory, manifest: Manifest, targetsIn?: Targets): Comparison {
  const targetsInferred = !targetsIn;
  const targets = targetsIn ?? inferTargets(build);
  const checklist: ChecklistStep[] = [];

  // The character this build is for: most recently played of the build's class.
  const char = inv.account.characters.find((c) => c.className === build.className);
  const characterId = char?.id;

  // --- Weapons
  const weapons: WeaponRow[] = build.weapons.map((w) => {
    const copies = inv.items.filter((i) => i.hash === w.hash || (i.name === w.name && i.itemType === 3));
    const best = bestCopy(copies, characterId);
    const row: WeaponRow = { slot: SLOT_LABEL[w.slot], want: { name: w.name, icon: w.icon, isExotic: w.isExotic }, status: 'missing' };
    if (best) {
      row.yours = { name: best.name, where: whereLabel(best, inv, characterId), tier: best.gearTier, instanceId: best.instanceId };
      row.status = best.location === characterId && best.equipped ? 'done' : 'change';
      if (copies.length > 1) row.note = `You have ${copies.length} copies; picked the ${best.gearTier ? `Tier ${best.gearTier}` : 'best'} one. Check its perks against the original build.`;
    } else {
      row.howToGet = howToGet(w.hash, manifest);
      const typeName = manifest.items[w.hash]?.typeName ?? '';
      const bucket = manifest.items[w.hash]?.bucket;
      const alt = bestCopy(
        inv.items.filter((i) => i.itemType === 3 && !i.isExotic && i.bucket === bucket && manifest.items[i.hash]?.typeName === typeName && i.instanceId),
        characterId,
      );
      if (alt) {
        row.standIn = { name: alt.name, where: whereLabel(alt, inv, characterId), tier: alt.gearTier, instanceId: alt.instanceId };
        row.note = `You don't own this. Stand-in: your ${alt.name}${alt.gearTier ? ` (Tier ${alt.gearTier})` : ''}, ${row.standIn.where.toLowerCase()}.`;
      } else {
        row.note = `You don't own this, and you have no legendary ${typeName.toLowerCase() || 'weapon'} for this slot.`;
      }
    }
    checklist.push({
      group: 'Weapons',
      status: row.status,
      text:
        row.status === 'done'
          ? `${w.name} is already equipped.`
          : row.status === 'change'
            ? `Equip ${w.name} (${row.yours!.where.toLowerCase()}).`
            : (row.standIn
                ? `${w.name}: not owned. Equip your ${row.standIn.name} as a stand-in (${row.standIn.where.toLowerCase()}).`
                : `${w.name}: not owned, and no legendary ${manifest.items[w.hash]?.typeName.toLowerCase() || 'weapon'} to stand in.`) +
              (row.howToGet?.source ? ` Get it from: ${row.howToGet.source}.` : ''),
    });
    return row;
  });

  // --- Armor
  const exoticPiece = build.armor.find((a) => a.isExotic);
  const setCounts: Record<number, number> = {};
  for (const a of build.armor) if (a.setHash && !a.isExotic) setCounts[a.setHash] = (setCounts[a.setHash] ?? 0) + 1;
  // Only count bonuses the creator actually activates (2 or 4 pieces).
  const setRequirements: Record<number, number> = {};
  for (const [h, n] of Object.entries(setCounts)) {
    const perks = manifest.sets[Number(h)]?.perks ?? [];
    const active = perks.filter((p) => p.count <= n).map((p) => p.count);
    if (active.length) setRequirements[Number(h)] = Math.max(...active);
  }
  const classArmor = inv.armor.filter((p) => p.classType === build.classType || p.classType === 3);
  const sets = Object.entries(setRequirements).map(([h, need]) => {
    const s = manifest.sets[Number(h)];
    // Distinct slots you can fill from this set (two helmets still only fill one slot).
    const have = new Set(classArmor.filter((p) => p.setHash === Number(h)).map((p) => p.bucket)).size;
    // Prefer a set piece for this class that has a source line.
    const sourced = (s?.items ?? []).find((i) => manifest.items[i]?.source && manifest.items[i]?.classType === build.classType) ?? (s?.items ?? []).find((i) => manifest.items[i]?.source);
    return {
      name: s?.name ?? 'Unknown set',
      need,
      have,
      perks: (s?.perks ?? []).filter((p) => p.count <= need).map((p) => `${p.count}-piece: ${p.name} (${p.description})`),
      howToGet: have < need && sourced ? howToGet(sourced, manifest, `${s?.name} armor`) : undefined,
    };
  });
  const exoticCopies = exoticPiece ? classArmor.filter((p) => p.name === exoticPiece.name) : [];
  const exoticOwned = exoticCopies.length;

  let note: string | undefined;
  let results: OptimizeResult[] = [];
  if (exoticPiece && !exoticOwned) {
    note = `You don't own ${exoticPiece.name}, so the optimizer ran without an exotic.`;
  }
  const slotModEnergy: Partial<Record<Slot, number>> = {};
  for (const m of build.mods) {
    if (ARMOR_SLOTS.includes(m.slot as Slot)) slotModEnergy[m.slot as Slot] = (slotModEnergy[m.slot as Slot] ?? 0) + (m.energyCost ?? 0);
  }
  results = optimize({
    slotModEnergy,
    pieces: classArmor,
    characterId: characterId ?? '',
    exoticName: exoticOwned ? exoticPiece?.name : undefined,
    exoticSlot: exoticOwned ? exoticPiece?.slot : undefined,
    setRequirements,
    targets,
  });
  if (results.length && !results[0].setsMet && sets.length) {
    note = (note ? note + ' ' : '') + "You don't own enough pieces for the linked build's set bonuses, so these results ignore sets.";
  }

  const pieceRow = (pp: OptimizeResult['pieces'][number]): PieceRow => ({
    slot: SLOT_LABEL[pp.slot],
    name: pp.piece.name,
    icon: pp.piece.icon,
    archetype: pp.piece.archetype,
    tier: pp.piece.gearTier,
    set: pp.piece.setHash ? manifest.sets[pp.piece.setHash]?.name : undefined,
    where: whereLabel(pp.piece, inv, characterId),
    equipped: pp.piece.location === characterId && pp.piece.equipped,
    base: pp.piece.base,
    upgradeLevel: pp.piece.upgradeLevel,
    tuning: pp.tuning ? `+${statName(pp.tuning.up)} / -${statName(pp.tuning.down)}` : undefined,
    statMod: pp.statMod ? `${pp.statMod.size === 5 ? 'Minor ' : ''}${statName(pp.statMod.stat)} Mod` : undefined,
    artifice: pp.artifice ? `${statName(pp.artifice)} Forged (+3)` : undefined,
  });

  const best = results[0];
  if (best) {
    for (const pp of best.pieces) {
      const r = pieceRow(pp);
      checklist.push({
        group: 'Armor',
        status: r.equipped ? 'done' : 'change',
        text: r.equipped ? `${r.slot}: keep ${r.name} (already equipped).` : `${r.slot}: equip ${r.name}, ${r.archetype} (${r.where.toLowerCase()}).`,
      });
    }
    for (const pp of best.pieces) {
      const r = pieceRow(pp);
      const parts = [r.tuning && `tuning ${r.tuning}`, r.statMod && `general slot ${r.statMod}`, r.artifice && `artifice ${r.artifice}`].filter(Boolean);
      if (parts.length) checklist.push({ group: 'Stat mods & tuning', status: 'change', text: `${r.slot} (${r.name}): ${parts.join(', ')}.` });
    }
    for (const pp of best.pieces) {
      if (pp.piece.upgradeLevel >= 5) continue;
      checklist.push({ group: 'Upgrades', status: 'change', text: `${SLOT_LABEL[pp.slot]} (${pp.piece.name}): upgrade from level ${pp.piece.upgradeLevel} to Masterwork. The stats shown assume this is done.` });
    }
  } else {
    checklist.push({ group: 'Armor', status: 'missing', text: 'No armor combination found for this class. Check you have armor for every slot.' });
  }

  if (exoticPiece && !exoticOwned) {
    const src = manifest.items[exoticPiece.hash]?.source;
    checklist.push({ group: 'To farm', status: 'missing', text: `${exoticPiece.name} (exotic): not owned.${src ? ` Get it from: ${src}.` : ''}` });
  }
  for (const s of sets.filter((x) => x.have < x.need)) {
    checklist.push({ group: 'To farm', status: 'missing', text: `${s.name} set: you can fill ${s.have} of the ${s.need} slots needed.${s.howToGet?.source ? ` Get more from: ${s.howToGet.source}.` : ''}` });
  }

  // --- Slot mods (the non-stat ones), grouped by armor slot
  const slotMods = ARMOR_SLOTS.map((slot) => {
    const counts = new Map<string, { name: string; icon: string; count: number }>();
    for (const m of build.mods.filter((x: BuildMod) => x.slot === slot)) {
      const e = counts.get(m.name) ?? { name: m.name, icon: m.icon, count: 0 };
      e.count++;
      counts.set(m.name, e);
    }
    return { slot: SLOT_LABEL[slot as Slot], mods: [...counts.values()] };
  }).filter((s) => s.mods.length);
  for (const s of slotMods) {
    checklist.push({ group: 'Armor mods', status: 'change', text: `${s.slot}: ${s.mods.map((m) => (m.count > 1 ? `${m.count}x ${m.name}` : m.name)).join(', ')}.` });
  }
  const creatorStatMods = build.mods
    .filter((m) => m.slot === 'general' || m.slot === 'tuning' || m.slot === 'artifice')
    .map((m) => m.name);

  // --- Subclass
  const sub = build.subclass;
  const yourSub = sub && characterId ? inv.subclasses[characterId]?.find((s) => s.hash === sub.hash) : undefined;
  // Aspects and fragments can sit in any of their sockets, so compare them as groups.
  const group = (kind: string) => (kind.includes('Aspect') ? 'Aspect' : kind.includes('Fragment') ? 'Fragment' : null);
  const subRows: SubclassRow[] = [];
  const plugs = sub?.plugs ?? [];
  for (const g of ['ability', 'Aspect', 'Fragment'] as const) {
    const wantedPlugs = plugs.filter((p) => (g === 'ability' ? !group(p.kind) : group(p.kind) === g));
    if (g === 'ability') {
      for (const p of wantedPlugs) {
        const current = yourSub?.sockets[p.socketIndex];
        const unlocked = yourSub?.available[p.socketIndex]?.includes(p.hash) ?? true;
        subRows.push({
          kind: p.kind.split('|')[0].trim(),
          want: p.name,
          icon: p.icon,
          current: current ? (manifest.items[current]?.name ?? '?') : '—',
          status: current === p.hash ? 'done' : unlocked ? 'change' : 'missing',
        });
      }
      continue;
    }
    const indexes = wantedPlugs.map((p) => p.socketIndex);
    const currentHashes = indexes.map((i) => yourSub?.sockets[i]).filter((h): h is number => !!h);
    const spare = currentHashes.filter((h) => !wantedPlugs.some((p) => p.hash === h));
    for (const p of wantedPlugs) {
      const have = currentHashes.includes(p.hash);
      const unlocked = yourSub?.available[p.socketIndex]?.includes(p.hash) ?? true;
      const replaced = have ? p.hash : spare.shift();
      subRows.push({
        kind: g,
        want: p.name,
        icon: p.icon,
        current: replaced ? (manifest.items[replaced]?.name ?? '?') : '—',
        status: have ? 'done' : unlocked ? 'change' : 'missing',
      });
    }
  }
  if (sub) {
    if (!yourSub) checklist.push({ group: 'Subclass', status: 'missing', text: `${sub.name} not found on your ${build.className}.` });
    else {
      if (!yourSub.equipped) checklist.push({ group: 'Subclass', status: 'change', text: `Switch to ${sub.name}.` });
      for (const r of subRows) {
        if (r.status === 'done') continue;
        checklist.push({
          group: 'Subclass',
          status: r.status,
          text: r.status === 'missing' ? `${r.kind}: ${r.want} is not unlocked yet.` : `${r.kind}: swap ${r.current} → ${r.want}.`,
        });
      }
      if (subRows.every((r) => r.status === 'done') && yourSub.equipped) checklist.push({ group: 'Subclass', status: 'done', text: 'Subclass already matches.' });
    }
  }

  // --- Artifact
  if (build.artifactPerks.length) {
    checklist.push({ group: 'Artifact', status: 'change', text: `${build.artifact ? `Equip the ${build.artifact.name} artifact, then pick` : 'Set artifact perks'}: ${build.artifactPerks.map((p) => p.name).join(', ')}.` });
  }

  // --- Cosmetics (optional)
  const cosmetics = build.cosmetics.map((c) => {
    const owned = inv.items.some((i) => i.hash === c.hash || i.name === c.name);
    return { ...c, owned, howToGet: owned ? undefined : howToGet(c.hash, manifest) };
  });

  const guide = buildGuide(build, inv, manifest, characterId, results, weapons, (instanceId) => {
    const item = inv.items.find((i) => i.instanceId === instanceId);
    return item ? whereLabel(item, inv, characterId) : '';
  });

  const synergy = buildSynergy(build, manifest, setRequirements);
  const setPieces: Record<number, number> = {};
  for (const { piece } of best?.pieces ?? []) if (piece.setHash && !piece.isExotic) setPieces[piece.setHash] = (setPieces[piece.setHash] ?? 0) + 1;
  const gaps = findGaps(build, manifest, synergy, setRequirements, {
    character: !!char,
    weapons: weapons.map((w) => ({ missing: w.status === 'missing', note: w.note, standIn: inv.items.find((i) => i.instanceId && i.instanceId === w.standIn?.instanceId)?.hash })),
    exoticCopies: exoticCopies.map((p) => p.sockets.map((s) => s.plugHash).filter((h): h is number => !!h)),
    setPieces: best ? setPieces : undefined,
    subclassFound: !!yourSub,
    // Only when Bungie lists choices for that socket and no socket of yours has this one.
    locked: plugs.filter((p) => yourSub?.available[p.socketIndex]?.length && !Object.values(yourSub.available).some((a) => a.includes(p.hash))).map((p) => p.hash),
  });

  return {
    synergy,
    gaps,
    guide,
    build,
    character: char ? { id: char.id, className: char.className, light: char.light } : undefined,
    targets,
    targetsInferred,
    weapons,
    armor: {
      exotic: exoticPiece
        ? { name: exoticPiece.name, slot: SLOT_LABEL[exoticPiece.slot], owned: exoticOwned, howToGet: exoticOwned ? undefined : howToGet(exoticPiece.hash, manifest) }
        : undefined,
      sets,
      results: results.map((r) => ({ ...r, pieceRows: r.pieces.map(pieceRow) })),
      note,
    },
    slotMods,
    creatorStatMods,
    subclass: { name: sub?.name ?? '', owned: !!yourSub, rows: subRows },
    artifact: { artifact: build.artifact, perks: build.artifactPerks },
    cosmetics,
    checklist,
  };
}
