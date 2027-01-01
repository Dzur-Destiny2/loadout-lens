import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env, DATA_DIR } from './env.js';
import { BungieError } from './bungie.js';

/**
 * Bungie's item database. The full item table is ~200 MB, so on first run (and whenever
 * Bungie publishes a new version) we download it once and keep a slim copy with only
 * the fields this app uses.
 */

const DIR = path.join(DATA_DIR, '.manifest');
const SLIM_FILE = path.join(DIR, 'slim.json');
/** Bump when the slim format changes, so old copies are rebuilt. */
const SLIM_FORMAT = 14;

export type Element = 'kinetic' | 'arc' | 'solar' | 'void' | 'stasis' | 'strand';
export const ELEMENTS: Element[] = ['kinetic', 'arc', 'solar', 'void', 'stasis', 'strand'];
export const ELEMENT_LABEL: Record<Element, string> = { kinetic: 'Kinetic', arc: 'Arc', solar: 'Solar', void: 'Void', stasis: 'Stasis', strand: 'Strand' };
/** DestinyDamageType values on item definitions. */
const DAMAGE_TYPE: Record<number, Element> = { 1: 'kinetic', 2: 'arc', 3: 'solar', 4: 'void', 6: 'stasis', 7: 'strand' };

export const STAT = {
  weapons: 2996146975,
  health: 392767087,
  class: 1943323491,
  grenade: 1735777505,
  super: 144602215,
  melee: 4244567218,
} as const;
export type StatKey = keyof typeof STAT;
export const STAT_KEYS = Object.keys(STAT) as StatKey[];
export const STAT_BY_HASH: Record<number, StatKey> = Object.fromEntries(
  Object.entries(STAT).map(([k, h]) => [h, k as StatKey]),
);
export const STAT_LABEL: Record<StatKey, string> = {
  weapons: 'Weapons',
  health: 'Health',
  class: 'Class',
  grenade: 'Grenade',
  super: 'Super',
  melee: 'Melee',
};

export interface ItemDef {
  name: string;
  icon: string;
  itemType: number;
  typeName: string;
  classType: number;
  bucket: number;
  tier: string;
  setHash?: number;
  plugCategory?: string;
  energyCost?: number;
  /** Stats this plug always gives. */
  stats?: Partial<Record<StatKey, number>>;
  /**
   * Stats Bungie marks "conditionally active": the masterwork bonus and Balanced Tuning.
   * In game these only land on the piece's 3 lowest stats (checked against Bungie's own
   * stat numbers for every armor piece on a real account).
   */
  condStats?: Partial<Record<StatKey, number>>;
  /** Armor upgrade ("Upgrade Armor") plugs: level 0-5 (5 = Masterwork) and the cost to reach it. */
  upgrade?: { level: number; costHash?: number };
  description?: string;
  /** Where Bungie says the item comes from, e.g. "Exploring Kepler". */
  source?: string;
  /** Plain "what it does" text: the description, or for mods and abilities the perk text. */
  effect?: string;
  /** Exotic armor and weapons: the plugs holding their exotic perk (their effect text is the perk). */
  intrinsics?: number[];
  /** Exotic weapons: the catalyst and the perks it adds (Bungie's names and text). */
  catalyst?: { hash: number; name: string; icon: string; perks: { name: string; text: string }[] };
  /** Subclasses: the plug set behind each socket (0 = none), to read which options you have unlocked. */
  plugSets?: number[];
  /** Armor mods whose extra copies do nothing ("Equipping additional copies of this mod provides no benefit"). */
  noStack?: boolean;
  /** Armor mods: Bungie's own line on whether extra copies add up. */
  copies?: string;
  /**
   * The cheap copy of an armor mod that only worked with an old seasonal artifact ("Must Be Selected in
   * the Seasonal Artifact"). It can't be equipped any more, so it is never suggested and its cost is not used.
   */
  oldArtifact?: boolean;
  /** Large in-game picture (weapons, armor). */
  screenshot?: string;
  /** Weapons: default damage type. Grenades, melees, Supers and aspects: their element (Prismatic ones take the element of their home subclass). */
  element?: Element;
  /**
   * Weapons: the Champion this weapon stuns on its own. Since mid-2026 every weapon's intrinsic
   * perk (its frame, or an exotic's own perk) carries a hidden Bungie perk named like
   * "[Shield-Piercing] Barrier"; a few exotics set it on the weapon itself instead.
   */
  breaker?: Champion;
}

export type Champion = 'Barrier' | 'Overload' | 'Unstoppable';
/** Bungie's breaker names, as used in its perk names ("[Disruption] Overload") and DestinyBreakerType. */
const CHAMPION_BY_TAG: Record<string, Champion> = { 'Shield-Piercing': 'Barrier', Disruption: 'Overload', Stagger: 'Unstoppable' };
const CHAMPION_BY_TYPE: Record<number, Champion> = { 1: 'Barrier', 2: 'Overload', 3: 'Unstoppable' };

export interface SetDef {
  name: string;
  items: number[];
  perks: { count: number; name: string; description: string }[];
}

export interface Manifest {
  format?: number;
  version: string;
  items: Record<number, ItemDef>;
  sets: Record<number, SetDef>;
  buckets: Record<number, string>;
  /** Armor upgrade chains: each upgrade plug -> the next level's plug. */
  upgradeNext?: Record<number, number>;
  /** Cost lists for upgrade steps: material item hash and count. */
  costs?: Record<number, { hash: number; count: number }[]>;
  /** Bungie's own name, icon and description for the six armor stats. */
  statInfo?: Record<StatKey, { name: string; description: string; icon: string }>;
  /** The artifacts you can equip (one per past season), each with its own perks. */
  artifacts?: ArtifactDef[];
}

/** Bucket the equipped artifact sits in. */
export const ARTIFACT_BUCKET = 1506418338;

export interface ArtifactDef {
  hash: number;
  name: string;
  icon: string;
  /** From its "Works best with" text. Kinetic is written [Kill] in game text. */
  elements: Element[];
  weapons: string[];
  /**
   * Perk tiers, in order. Each tier has some slots; a slot can take that tier's perks or any
   * earlier tier's. perks lists only the perks new to that tier.
   */
  tiers: { slots: number; perks: number[] }[];
}

export const BUCKET = {
  kinetic: 1498876634,
  energy: 2465295065,
  power: 953998645,
  helmet: 3448274439,
  arms: 3551918588,
  chest: 14239492,
  legs: 20886954,
  classItem: 1585787867,
  ghost: 4023194814,
  subclass: 3284755031,
} as const;

/** Plug category of the Armor 3.0 "Upgrade Armor" (masterwork) socket. */
export const UPGRADE_CATEGORY = 'v460.plugs.armor.masterworks';
export const MASTERWORK_LEVEL = 5;

let cached: Manifest | null = null;

async function publicGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'X-API-Key': env.bungieApiKey, Origin: env.appUrl } });
  if (!res.ok) throw new BungieError(`Could not download Bungie's item database (HTTP ${res.status}).`);
  return (await res.json()) as T;
}

async function buildSlim(version: string, paths: Record<string, string>): Promise<Manifest> {
  console.log('  Downloading Bungie item database (first run or new game version, ~200 MB)...');
  const get = (table: string) => publicGet<Record<string, any>>('https://www.bungie.net' + paths[table]);
  const [rawItems, rawSets, rawPerks, rawBuckets, rawCollectibles, rawStats, rawPlugSets, rawCosts] = await Promise.all([
    get('DestinyInventoryItemDefinition'),
    get('DestinyEquipableItemSetDefinition'),
    get('DestinySandboxPerkDefinition'),
    get('DestinyInventoryBucketDefinition'),
    get('DestinyCollectibleDefinition'),
    get('DestinyStatDefinition'),
    get('DestinyPlugSetDefinition'),
    get('DestinyMaterialRequirementSetDefinition'),
  ]);

  // "Source: Exploring Kepler" -> "Exploring Kepler". Skip lines that say nothing about where it drops.
  const sourceOf = (d: any): string | undefined => {
    const text: string | undefined = rawCollectibles[d.collectibleHash]?.sourceString?.trim();
    if (!text || /cannot be reacquired/i.test(text)) return undefined;
    return text.replace(/^Source:\s*/i, '');
  };
  // Mods, aspects and fragments keep their effect in perk text rather than the description.
  // Armor mods: some copies carry a generic one-line description ("Collecting an Orb of Power causes
  // you to gain 1 temporary Armor Charge.") while the real effect is in the perk, so prefer the perk.
  const effectOf = (d: any): string | undefined => {
    if (!d.plug && d.itemType !== 16) return undefined;
    const own = d.displayProperties?.description?.trim();
    const perkText = (d.perks ?? [])
      .filter((p: any) => p.perkVisibility !== 2)
      .map((p: any) => rawPerks[p.perkHash]?.displayProperties?.description?.trim())
      .filter((t: string | undefined) => t && !/^\s*$/.test(t))
      .join(' ');
    const perkFirst = d.plug?.plugCategoryIdentifier?.startsWith('enhancements.');
    const text = (perkFirst ? perkText || own : own || perkText) || undefined;
    return text && plainText(text);
  };
  // Reissued items often lack a source; an older copy with the same name usually has one.
  const sourceByName = new Map<string, string>();
  for (const d of Object.values<any>(rawItems)) {
    const src = sourceOf(d);
    const name = d.displayProperties?.name;
    if (src && name && (d.itemType === 2 || d.itemType === 3) && !sourceByName.has(name)) sourceByName.set(name, src);
  }

  const copiesOf = (d: any): string | undefined => {
    if (!/^enhancements\.v2_/.test(d.plug?.plugCategoryIdentifier ?? '')) return undefined;
    const lines = (d.tooltipNotifications ?? []).flatMap((t: any) => String(t.displayString ?? '').split(/(?<=\.)\s+/));
    return [...new Set(lines.filter((l: string) => /\bcop(?:y|ies)\b/i.test(l)))].join(' ') || undefined;
  };

  const items: Record<number, ItemDef> = {};
  for (const d of Object.values<any>(rawItems)) {
    const stats: Partial<Record<StatKey, number>> = {};
    const condStats: Partial<Record<StatKey, number>> = {};
    for (const s of d.investmentStats ?? []) {
      const key = STAT_BY_HASH[s.statTypeHash];
      if (key && s.value) (s.isConditionallyActive ? condStats : stats)[key] = s.value;
    }
    const isUpgrade = d.plug?.plugCategoryIdentifier === UPGRADE_CATEGORY;
    items[d.hash] = {
      name: d.displayProperties?.name ?? '',
      icon: d.displayProperties?.icon ? `https://www.bungie.net${d.displayProperties.icon}` : '',
      itemType: d.itemType,
      typeName: d.itemTypeDisplayName ?? '',
      classType: d.classType,
      bucket: d.inventory?.bucketTypeHash ?? 0,
      tier: d.inventory?.tierTypeName ?? '',
      setHash: d.equippingBlock?.equipableItemSetHash || undefined,
      plugCategory: d.plug?.plugCategoryIdentifier,
      energyCost: d.plug?.energyCost?.energyCost,
      stats: Object.keys(stats).length ? stats : undefined,
      condStats: Object.keys(condStats).length ? condStats : undefined,
      upgrade: isUpgrade
        ? { level: Math.max(0, ...Object.values(condStats).map((v) => v ?? 0)), costHash: d.plug?.insertionMaterialRequirementHash || undefined }
        : undefined,
      description: d.displayProperties?.description ? plainText(d.displayProperties.description) : undefined,
      effect: effectOf(d),
      // Subclasses: their element (none for Prismatic, which Bungie marks Kinetic).
      element: d.itemType === 3 ? DAMAGE_TYPE[d.defaultDamageType] : d.itemType === 16 && d.talentGrid?.hudDamageType !== 1 ? DAMAGE_TYPE[d.talentGrid?.hudDamageType] : undefined,
      plugSets: d.itemType === 16 && d.sockets ? d.sockets.socketEntries.map((e: any) => e.reusablePlugSetHash || 0) : undefined,
      noStack: (d.tooltipNotifications ?? []).some((t: any) => /provides no benefit/i.test(t.displayString ?? '')) || undefined,
      copies: copiesOf(d),
      oldArtifact: (d.plug?.insertionRules ?? []).some((r: any) => /Selected in the Seasonal Artifact/i.test(r.failureMessage ?? '')) || undefined,
      screenshot: (d.itemType === 2 || d.itemType === 3) && d.screenshot ? `https://www.bungie.net${d.screenshot}` : undefined,
      source:
        d.itemType === 2 || d.itemType === 3 || d.itemType === 24 || d.itemType === 22 || d.itemType === 21 || d.itemType === 14
          ? (sourceOf(d) ?? sourceByName.get(d.displayProperties?.name))
          : undefined,
    };
  }

  // Catalysts: Bungie names each "<Weapon> Catalyst"; the perks it adds carry the real text.
  const catalystByName = new Map<string, NonNullable<ItemDef['catalyst']>>();
  for (const d of Object.values<any>(rawItems)) {
    const name: string = d.displayProperties?.name ?? '';
    if (!d.plug || !name.endsWith(' Catalyst')) continue;
    const perks = (d.perks ?? [])
      .map((p: any) => rawPerks[p.perkHash])
      .filter((p: any) => p?.isDisplayable && p.displayProperties?.description?.trim())
      .map((p: any) => ({ name: p.displayProperties.name ?? '', text: plainText(p.displayProperties.description.trim()) }));
    const weapon = name.slice(0, -' Catalyst'.length);
    if (perks.length && !catalystByName.has(weapon)) {
      catalystByName.set(weapon, { hash: d.hash, name, icon: d.displayProperties?.icon ? 'https://www.bungie.net' + d.displayProperties.icon : '', perks });
    }
  }
  for (const d of Object.values<any>(rawItems)) {
    if (d.itemType === 3 && d.inventory?.tierTypeName === 'Exotic') {
      const c = catalystByName.get(d.displayProperties?.name ?? '');
      if (c) items[d.hash].catalyst = c;
    }
  }

  // Exotic perks live in the item's intrinsic socket (and for some exotic weapons a "frames" socket).
  for (const d of Object.values<any>(rawItems)) {
    if ((d.itemType !== 2 && d.itemType !== 3) || d.inventory?.tierTypeName !== 'Exotic') continue;
    const hashes = (d.sockets?.socketEntries ?? [])
      .map((e: any) => e.singleInitialItemHash)
      .filter((h: number) => {
        const cat = rawItems[h]?.plug?.plugCategoryIdentifier;
        return h && (cat === 'intrinsics' || (d.itemType === 3 && cat === 'frames')) && items[h]?.effect;
      });
    if (hashes.length) items[d.hash].intrinsics = hashes;
  }

  // Champion stuns are built into weapons: on the weapon itself, or as a hidden perk on its
  // intrinsic plug, named after Bungie's breaker type ("[Stagger] Unstoppable",
  // "Disruption Weapon [Shield-Piercing]"). Only the bracketed tag counts.
  const championOfPlug = (h: number): Champion | undefined => {
    for (const p of rawItems[h]?.perks ?? []) {
      const tag = /\[(Shield-Piercing|Disruption|Stagger)\]/.exec(rawPerks[p.perkHash]?.displayProperties?.name ?? '')?.[1];
      if (tag) return CHAMPION_BY_TAG[tag];
    }
  };
  for (const d of Object.values<any>(rawItems)) {
    if (d.itemType !== 3) continue;
    let champ: Champion | undefined = CHAMPION_BY_TYPE[d.breakerType];
    for (const e of d.sockets?.socketEntries ?? []) {
      if (champ) break;
      const cat = rawItems[e.singleInitialItemHash]?.plug?.plugCategoryIdentifier;
      if (cat === 'intrinsics' || cat === 'frames') champ = championOfPlug(e.singleInitialItemHash);
    }
    if (champ) items[d.hash].breaker = champ;
  }

  const sets: Record<number, SetDef> = {};
  for (const s of Object.values<any>(rawSets)) {
    sets[s.hash] = {
      name: s.displayProperties?.name ?? '',
      items: s.setItems ?? [],
      perks: (s.setPerks ?? []).map((p: any) => ({
        count: p.requiredSetCount,
        name: rawPerks[p.sandboxPerkHash]?.displayProperties?.name ?? '',
        description: plainText(rawPerks[p.sandboxPerkHash]?.displayProperties?.description ?? ''),
      })),
    };
  }

  // Upgrade chains: in each plug set, an upgrade plug is followed by the next level of the same family.
  const upgradeNext: Record<number, number> = {};
  for (const set of Object.values<any>(rawPlugSets)) {
    const list: number[] = (set.reusablePlugItems ?? []).map((x: any) => x.plugItemHash);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = items[list[i]]?.upgrade;
      const b = items[list[i + 1]]?.upgrade;
      if (a && b && b.level === a.level + 1) upgradeNext[list[i]] ??= list[i + 1];
    }
  }
  const costs: Record<number, { hash: number; count: number }[]> = {};
  for (const d of Object.values(items)) {
    const h = d.upgrade?.costHash;
    if (!h || costs[h]) continue;
    costs[h] = (rawCosts[h]?.materials ?? [])
      .filter((m: any) => m.count > 0 && !m.omitFromRequirements)
      .map((m: any) => ({ hash: m.itemHash, count: m.count }));
  }

  const buckets: Record<number, string> = {};
  for (const b of Object.values<any>(rawBuckets)) buckets[b.hash] = b.displayProperties?.name ?? '';

  const statInfo = Object.fromEntries(
    STAT_KEYS.map((k) => {
      const d = rawStats[STAT[k]]?.displayProperties ?? {};
      return [k, { name: d.name ?? STAT_LABEL[k], description: d.description ?? '', icon: d.icon ? `https://www.bungie.net${d.icon}` : '' }];
    }),
  ) as Manifest['statInfo'];

  // Ability elements: <class|shared>.<element>.<kind>; Prismatic copies (hunter.prism.grenades) share
  // the name with the one on their home subclass. Class abilities, movement and fragments have none.
  const ABILITY = /^\w+\.(arc|solar|void|stasis|strand|prism)\.(grenades|melee|supers|aspects|totems)$/;
  const homeElement = new Map<string, Element>();
  for (const d of Object.values(items)) {
    const m = d.plugCategory?.match(ABILITY);
    if (m && m[1] !== 'prism') homeElement.set(d.name, (d.element = m[1] as Element));
  }
  for (const d of Object.values(items)) if (d.plugCategory?.match(ABILITY)?.[1] === 'prism') d.element = homeElement.get(d.name);

  const manifest: Manifest = { format: SLIM_FORMAT, version, items, sets, buckets, statInfo, upgradeNext, costs, artifacts: artifactsOf(rawItems, rawPlugSets, items) };
  await mkdir(DIR, { recursive: true });
  await writeFile(SLIM_FILE, JSON.stringify(manifest));
  console.log('  Item database ready.');
  return manifest;
}

let lastVersionCheck = 0;

export async function getManifest(): Promise<Manifest> {
  if (cached && Date.now() - lastVersionCheck < 15 * 60_000) return cached;
  lastVersionCheck = Date.now();
  const info = await publicGet<{ Response: { version: string; jsonWorldComponentContentPaths: { en: Record<string, string> } } }>(
    'https://www.bungie.net/Platform/Destiny2/Manifest/',
  ).catch((e) => {
    if (cached) return null; // Bungie unreachable: keep using what we have.
    throw e;
  });
  const version = info?.Response.version;

  if (cached && cached.format === SLIM_FORMAT && (!version || cached.version === version)) return cached;

  if (existsSync(SLIM_FILE)) {
    const onDisk = JSON.parse(await readFile(SLIM_FILE, 'utf8')) as Manifest;
    if (onDisk.format === SLIM_FORMAT && (!version || onDisk.version === version)) return (cached = onDisk);
  }
  if (!info) throw new BungieError("Could not reach Bungie to download the item database.");
  return (cached = await buildSlim(info.Response.version, info.Response.jsonWorldComponentContentPaths.en));
}

/** Artifacts: equippable items whose sockets take artifact perks, grouped into tiers by socket type. */
function artifactsOf(rawItems: Record<string, any>, rawPlugSets: Record<string, any>, items: Record<number, ItemDef>): ArtifactDef[] {
  const ELEMENT_WORD: Record<string, Element> = { kill: 'kinetic', kinetic: 'kinetic', arc: 'arc', solar: 'solar', void: 'void', stasis: 'stasis', strand: 'strand' };
  const bracketed = (text: string, label: string): string[] => {
    const line = text.split(/\r?\n/).find((l) => l.trim().toLowerCase().startsWith(label.toLowerCase() + ':')) ?? '';
    return [...line.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim());
  };
  const artifacts: ArtifactDef[] = [];
  for (const d of Object.values<any>(rawItems)) {
    if (d.itemType !== 0 || d.inventory?.bucketTypeHash !== ARTIFACT_BUCKET || !d.sockets) continue;
    const tiers: ArtifactDef['tiers'] = [];
    const seen = new Set<number>();
    let lastType: number | undefined;
    for (const e of d.sockets.socketEntries ?? []) {
      const set = e.reusablePlugSetHash || e.randomizedPlugSetHash;
      const pool: number[] = (set ? (rawPlugSets[set]?.reusablePlugItems ?? []) : (e.reusablePlugItems ?? []))
        .map((p: any) => p.plugItemHash)
        .filter((h: number) => items[h]?.plugCategory === 'artifact_perks' && !items[h].name.startsWith('Empty'));
      if (!pool.length) continue;
      if (e.socketTypeHash === lastType) {
        tiers[tiers.length - 1].slots++;
        continue;
      }
      lastType = e.socketTypeHash;
      tiers.push({ slots: 1, perks: pool.filter((h) => !seen.has(h)) });
      pool.forEach((h) => seen.add(h));
    }
    if (!tiers.length) continue;
    const text: string = d.displayProperties?.description ?? '';
    artifacts.push({
      hash: d.hash,
      name: d.displayProperties?.name ?? '',
      icon: d.displayProperties?.icon ? 'https://www.bungie.net' + d.displayProperties.icon : '',
      elements: [...new Set(bracketed(text, 'Elements').map((w) => ELEMENT_WORD[w.toLowerCase()]).filter((x): x is Element => !!x))],
      weapons: bracketed(text, 'Weapons'),
      tiers,
    });
  }
  return artifacts.sort((a, b) => a.name.localeCompare(b.name));
}

/** Bungie fills in button names at runtime ([###DestinyNamedSubstitutions...###]); write them out in plain words. */
const BUTTON_WORDS: Record<string, string> = {
  interact_button: 'Interact', interact_verb: '(hold)',
  melee_uncharged_button: 'Melee', melee_uncharged_verb: '(press)',
  vehicle_honk_button: 'the horn button', vehicle_dodge_button: 'the dodge button',
};
export function plainText(t: string): string {
  return t
    .replace(/\[###DestinyNamedSubstitutions\.ui_player_action_(\w+?)###\]/g, (_m, k: string) => BUTTON_WORDS[k] ?? 'the button')
    .replace(/\[###[^\]]*###\]/g, '')
    .replace(/ {2,}/g, ' ');
}
