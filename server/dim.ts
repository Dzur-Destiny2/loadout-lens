import { env } from './env.js';
import { artifactDef, artifactForPerks } from './artifacts.js';
import { ARTIFACT_BUCKET, BUCKET, STAT_KEYS, type Manifest, type StatKey } from './manifest.js';

export const CLASS_NAMES = ['Titan', 'Hunter', 'Warlock'];

export type Slot = 'kinetic' | 'energy' | 'power' | 'helmet' | 'arms' | 'chest' | 'legs' | 'classItem';
export const ARMOR_SLOTS: Slot[] = ['helmet', 'arms', 'chest', 'legs', 'classItem'];
export const WEAPON_SLOTS: Slot[] = ['kinetic', 'energy', 'power'];
export const SLOT_LABEL: Record<Slot, string> = {
  kinetic: 'Kinetic',
  energy: 'Energy',
  power: 'Power',
  helmet: 'Helmet',
  arms: 'Arms',
  chest: 'Chest',
  legs: 'Legs',
  classItem: 'Class item',
};
export const SLOT_BY_BUCKET: Record<number, Slot> = {
  [BUCKET.kinetic]: 'kinetic',
  [BUCKET.energy]: 'energy',
  [BUCKET.power]: 'power',
  [BUCKET.helmet]: 'helmet',
  [BUCKET.arms]: 'arms',
  [BUCKET.chest]: 'chest',
  [BUCKET.legs]: 'legs',
  [BUCKET.classItem]: 'classItem',
};

const MOD_SLOT: Record<string, Slot | 'general' | 'tuning' | 'artifice'> = {
  'enhancements.v2_head': 'helmet',
  'enhancements.v2_arms': 'arms',
  'enhancements.v2_chest': 'chest',
  'enhancements.v2_legs': 'legs',
  'enhancements.v2_class_item': 'classItem',
  'enhancements.v2_general': 'general',
};

export interface BuildItem {
  slot: Slot;
  hash: number;
  name: string;
  icon: string;
  isExotic: boolean;
  setHash?: number;
  /** Perks the build link picks for this item, such as an exotic class item's Spirits. Most links don't say. */
  plugs?: number[];
}

export interface BuildPlug {
  socketIndex: number;
  hash: number;
  name: string;
  icon: string;
  kind: string;
}

export interface BuildMod {
  hash: number;
  name: string;
  icon: string;
  slot: Slot | 'general' | 'tuning' | 'artifice' | 'other';
  stats?: Partial<Record<StatKey, number>>;
  energyCost?: number;
}

export interface Build {
  shareId: string;
  name: string;
  url: string;
  classType: number;
  className: string;
  weapons: BuildItem[];
  armor: BuildItem[];
  subclass?: { hash: number; name: string; plugs: BuildPlug[] };
  cosmetics: { hash: number; name: string; typeName: string }[];
  mods: BuildMod[];
  /**
   * The artifact the build uses and its perks. Old builds name only perks, so the artifact is the one
   * holding most of them; perks no artifact holds any more (old seasons' champion perks) are dropped.
   */
  artifact?: { hash: number; name: string; icon: string };
  artifactPerks: { hash: number; name: string; icon: string }[];
  /** Stat direction implied by the creator's stat and tuning mods: positive = wanted, negative = dumped. */
  modStatLean: Record<StatKey, number>;
}

/** Accepts dim.gg/<id>/<name>, app.destinyitemmanager.com/loadouts?loadout=..., or a bare share id. */
export function parseShareId(link: string): string | null {
  const text = link.trim();
  const m = text.match(/dim\.gg\/([a-z0-9]+)/i);
  if (m) return m[1];
  if (/^[a-z0-9]{6,10}$/i.test(text)) return text;
  return null;
}

export async function fetchBuild(link: string, manifest: Manifest): Promise<Build> {
  const shareId = parseShareId(link);
  if (!shareId) throw new Error('That does not look like a dim.gg link. It should look like https://dim.gg/abc1234/Build-Name');

  // Temporary: DIM lets any app read a shared build without a key, so a site without DIM_API_KEY can still open links.
  // When the key is set it is sent as before. If DIM starts asking for one, the 401/403 message below says so.
  const res = await fetch(`https://api.destinyitemmanager.com/loadout_share?shareId=${encodeURIComponent(shareId)}`, {
    headers: env.dimApiKey ? { 'X-API-Key': env.dimApiKey } : {},
  });
  if (res.status === 404) throw new Error(`DIM has no shared build with the id "${shareId}". Check the link.`);
  if (res.status === 401 || res.status === 403) throw new Error('DIM is not letting this site read shared builds right now. Your link is probably fine.');
  if (!res.ok) throw new Error(`DIM's API refused the request (HTTP ${res.status}).`);
  const body = (await res.json()) as { loadout: any; shareUrl?: string };
  const l = body.loadout;

  const weapons: BuildItem[] = [];
  const armor: BuildItem[] = [];
  const cosmetics: Build['cosmetics'] = [];
  let subclass: Build['subclass'];
  let artifactHash: number | undefined;
  const artifactPlugs: number[] = [];

  for (const e of [...(l.equipped ?? []), ...(l.unequipped ?? [])]) {
    const def = manifest.items[e.hash];
    if (!def) continue;
    const slot = SLOT_BY_BUCKET[def.bucket];
    const plugs = Object.values<number>(e.socketOverrides ?? {});
    const item = { hash: e.hash, name: def.name, icon: def.icon, isExotic: def.tier === 'Exotic', setHash: def.setHash, ...(plugs.length ? { plugs } : {}) };
    if (slot && WEAPON_SLOTS.includes(slot)) weapons.push({ slot, ...item });
    else if (slot && ARMOR_SLOTS.includes(slot)) armor.push({ slot, ...item });
    else if (def.bucket === ARTIFACT_BUCKET) {
      artifactHash = e.hash;
      artifactPlugs.push(...Object.values<number>(e.socketOverrides ?? {}));
    } else if (def.itemType === 16) {
      const plugs: BuildPlug[] = Object.entries<number>(e.socketOverrides ?? {}).map(([idx, h]) => {
        const p = manifest.items[h];
        return { socketIndex: Number(idx), hash: h, name: p?.name ?? `Unknown (${h})`, icon: p?.icon ?? '', kind: p?.typeName ?? '' };
      });
      subclass = { hash: e.hash, name: def.name, plugs };
    } else cosmetics.push({ hash: e.hash, name: def.name, typeName: def.typeName });
  }

  const modStatLean = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
  const mods: BuildMod[] = (l.parameters?.mods ?? []).map((h: number) => {
    const p = manifest.items[h];
    const cat = p?.plugCategory ?? '';
    const slot = MOD_SLOT[cat] ?? (cat.includes('tuning') ? 'tuning' : cat.includes('artifice') ? 'artifice' : 'other');
    for (const [k, v] of Object.entries(p?.stats ?? {})) modStatLean[k as StatKey] += v ?? 0;
    return { hash: h, name: p?.name ?? `Unknown (${h})`, icon: p?.icon ?? '', slot, stats: p?.stats, energyCost: p?.energyCost };
  });

  const saved: number[] = [...new Set([...artifactPlugs, ...(l.parameters?.artifactUnlocks?.unlockedItemHashes ?? [])])];
  const named = artifactDef(manifest, artifactHash);
  const found = named ? { artifact: named, perks: saved.filter((h) => named.tiers.some((t) => t.perks.includes(h))) } : artifactForPerks(manifest, saved);
  const artifact = found.artifact ? { hash: found.artifact.hash, name: found.artifact.name, icon: found.artifact.icon } : undefined;
  const artifactPerks = found.perks.map((h) => ({ hash: h, name: manifest.items[h]?.name ?? `Unknown (${h})`, icon: manifest.items[h]?.icon ?? '' }));

  return {
    shareId,
    name: l.name ?? 'Shared build',
    url: body.shareUrl ?? `https://dim.gg/${shareId}`,
    classType: l.classType,
    className: CLASS_NAMES[l.classType] ?? 'Any class',
    weapons,
    armor,
    subclass,
    cosmetics,
    mods,
    artifact,
    artifactPerks,
    modStatLean,
  };
}
