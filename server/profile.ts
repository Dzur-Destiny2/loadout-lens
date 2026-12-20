import { bungieGet } from './bungie.js';
import { current } from './session.js';
import { getAccount, type Account } from './destiny.js';
import { getManifest, ARTIFACT_BUCKET, BUCKET, MASTERWORK_LEVEL, STAT, STAT_KEYS, UPGRADE_CATEGORY, type Manifest, type StatKey } from './manifest.js';

export type Stats = Record<StatKey, number>;
export const zeroStats = (): Stats => ({ weapons: 0, health: 0, class: 0, grenade: 0, super: 0, melee: 0 });

export interface OwnedItem {
  instanceId?: string;
  hash: number;
  name: string;
  icon: string;
  bucket: number;
  itemType: number;
  classType: number;
  isExotic: boolean;
  /** 'vault' or a characterId */
  location: string;
  equipped: boolean;
  gearTier: number;
  power: number;
}

export interface ArmorPiece extends OwnedItem {
  /**
   * Stats from the armor roll as they will be once the piece is fully upgraded (Masterwork),
   * before mods and tuning. A piece that is not fully upgraded shows less in game until it is.
   */
  base: Stats;
  /** Upgrade level 0-5 (5 = Masterwork). Pieces without an Armor 3.0 upgrade socket count as done. */
  upgradeLevel: number;
  /** Stats the piece gains when its upgrades are finished (already counted in base). */
  upgradeGain: Partial<Stats>;
  /** Materials to finish upgrading, summed over the remaining steps. Undefined if Bungie's data has no cost. */
  upgradeCost?: { hash: number; count: number }[];
  archetype: string;
  /** The one stat this piece's tuning socket can raise. */
  tunedStat?: StatKey;
  hasTuningSocket: boolean;
  setHash?: number;
  artificeUnlocked: boolean;
  /** Total mod energy this piece holds (from Bungie). */
  energyCapacity: number;
  /** Every socket: what is in it now and what kind of plug it takes. */
  sockets: { index: number; plugHash: number | null; category: string }[];
  /** Tuning plugs this piece can take (its "+tuned / -X" options and Balanced Tuning). */
  tuningOptions: number[];
}

export interface SubclassState {
  instanceId: string;
  hash: number;
  name: string;
  equipped: boolean;
  /** Plug currently in each socket. */
  sockets: (number | null)[];
  /** Plugs you have unlocked for each socket. */
  available: Record<number, number[]>;
}

export interface Inventory {
  account: Account;
  fetchedAt: number;
  items: OwnedItem[];
  armor: ArmorPiece[];
  subclasses: Record<string, SubclassState[]>; // by characterId
  /**
   * The equipped artifact per character: which one, its perks, and how many perk slots are open.
   * Read from the artifact item's sockets. The old seasonalArtifact progression Bungie still sends
   * lists perks the game no longer shows, so it is not used.
   */
  artifacts: Record<string, { hash: number; perks: number[]; emptySlots: number }>;
  /** Plugs in every socket of each equipped item (weapon perks, armor mods), by instance id. */
  equippedPlugs: Record<string, number[]>;
  /** Bungie's own stat numbers (with mods and tuning) for equipped armor, by instance id. */
  equippedStats: Record<string, Stats>;
  /** How many of each currency and material you hold (glimmer, Enhancement Cores, ...). */
  materials: Record<number, number>;
  /** The "Empty ... Socket" plug for each plug category, used to clear a socket. */
  emptyPlugs: Record<string, number>;
}

const ARMOR_BUCKETS = new Set<number>([BUCKET.helmet, BUCKET.arms, BUCKET.chest, BUCKET.legs, BUCKET.classItem]);

const CACHE_MS = 60_000;

/** Each visitor's inventory is cached in their own session for a minute. */
export function clearInventoryCache(): void {
  delete current().cache.inventory;
}

export async function getInventory(force = false): Promise<{ inv: Inventory; manifest: Manifest }> {
  const manifest = await getManifest();
  const cached = current().cache.inventory as Inventory | undefined;
  if (cached && !force && Date.now() - cached.fetchedAt < CACHE_MS) return { inv: cached, manifest };

  const account = await getAccount();
  // 102 vault, 104 progression, 201 char inventories, 205 equipment,
  // 202 character progression (artifact), 300 instances, 304 stats, 305 sockets, 310 reusable plugs
  const p: any = await bungieGet(
    `/Destiny2/${account.membershipType}/Profile/${account.membershipId}/?components=102,103,104,201,202,205,300,304,305,310`,
  );

  const raw: { item: any; location: string; equipped: boolean }[] = [];
  for (const item of p.profileInventory?.data?.items ?? []) raw.push({ item, location: 'vault', equipped: false });
  for (const [charId, inv] of Object.entries<any>(p.characterInventories?.data ?? {}))
    for (const item of inv.items) raw.push({ item, location: charId, equipped: false });
  for (const [charId, inv] of Object.entries<any>(p.characterEquipment?.data ?? {}))
    for (const item of inv.items) raw.push({ item, location: charId, equipped: true });

  const instances = p.itemComponents?.instances?.data ?? {};
  const sockets = p.itemComponents?.sockets?.data ?? {};
  const reusable = p.itemComponents?.reusablePlugs?.data ?? {};

  const items: OwnedItem[] = [];
  const equippedPlugs: Inventory['equippedPlugs'] = {};
  const equippedStats: Inventory['equippedStats'] = {};
  const artifacts: Inventory['artifacts'] = {};
  const armor: ArmorPiece[] = [];
  const subclasses: Record<string, SubclassState[]> = {};
  const emptyPlugs: Record<string, number> = {};

  for (const { item, location, equipped } of raw) {
    const def = manifest.items[item.itemHash];
    if (!def) continue;
    const inst = item.itemInstanceId ? instances[item.itemInstanceId] : undefined;
    const owned: OwnedItem = {
      instanceId: item.itemInstanceId,
      hash: item.itemHash,
      name: def.name,
      icon: def.icon,
      bucket: def.bucket,
      itemType: def.itemType,
      classType: def.classType,
      isExotic: def.tier === 'Exotic',
      location,
      equipped,
      gearTier: inst?.gearTier ?? 0,
      power: inst?.primaryStat?.value ?? 0,
    };
    items.push(owned);

    const socketList: { plugHash?: number; isEnabled?: boolean }[] = item.itemInstanceId ? (sockets[item.itemInstanceId]?.sockets ?? []) : [];
    if (equipped && item.itemInstanceId) {
      equippedPlugs[item.itemInstanceId] = socketList.map((s) => s.plugHash ?? 0);
      const live = p.itemComponents?.stats?.data?.[item.itemInstanceId]?.stats;
      if (def.itemType === 2 && live) {
        const st = zeroStats();
        for (const k of STAT_KEYS) st[k] = live[STAT[k]]?.value ?? 0;
        equippedStats[item.itemInstanceId] = st;
      }
    }

    if (equipped && def.bucket === ARTIFACT_BUCKET) {
      const a = manifest.artifacts?.find((x) => x.hash === item.itemHash);
      if (a) {
        const slots = socketList.slice(0, a.tiers.reduce((n, t) => n + t.slots, 0));
        const isPerk = (h?: number) => !!h && manifest.items[h]?.plugCategory === 'artifact_perks' && !manifest.items[h].name.startsWith('Empty');
        artifacts[location] = {
          hash: a.hash,
          perks: slots.filter((x) => isPerk(x.plugHash)).map((x) => x.plugHash!),
          emptySlots: slots.filter((x) => !isPerk(x.plugHash) && x.isEnabled !== false).length,
        };
      }
    }

    if (def.itemType === 16 && item.itemInstanceId) {
      const avail: Record<number, number[]> = {};
      for (const [idx, plugs] of Object.entries<any>(reusable[item.itemInstanceId]?.plugs ?? {}))
        avail[Number(idx)] = plugs.map((x: any) => x.plugItemHash);
      // Aspects, fragments, Supers and abilities come from plug sets (unlocked per character or account).
      (def.plugSets ?? []).forEach((set, idx) => {
        if (!set || avail[idx]?.length) return;
        const unlocked = [...(p.characterPlugSets?.data?.[location]?.plugs?.[set] ?? []), ...(p.profilePlugSets?.data?.plugs?.[set] ?? [])]
          .filter((x: any) => x.canInsert !== false && x.enabled !== false)
          .map((x: any) => x.plugItemHash as number);
        if (unlocked.length) avail[idx] = [...new Set(unlocked)];
      });
      (subclasses[location] ??= []).push({
        instanceId: item.itemInstanceId,
        hash: item.itemHash,
        name: def.name,
        equipped,
        sockets: socketList.map((s) => s.plugHash ?? null),
        available: avail,
      });
    }

    if (def.itemType === 2 && ARMOR_BUCKETS.has(def.bucket) && item.itemInstanceId) {
      const base = zeroStats();
      let archetype = '';
      let tunedStat: StatKey | undefined;
      let hasTuningSocket = false;
      let artificeUnlocked = false;
      let tuningOptions: number[] = [];
      const pieceSockets: ArmorPiece['sockets'] = [];
      let upgradeLevel = MASTERWORK_LEVEL;
      let upgradeSocket = -1;

      socketList.forEach((s, idx) => {
        const plug = s.plugHash ? manifest.items[s.plugHash] : undefined;
        const cat = plug?.plugCategory ?? '';
        pieceSockets.push({ index: idx, plugHash: s.plugHash ?? null, category: cat });
        if (plug?.name.startsWith('Empty') && cat) emptyPlugs[cat] = s.plugHash!;
        // Fixed stats from the roll, exotic intrinsics and old-style masterworks.
        // Mods, tuning and artifice are planned separately, so they are left out.
        if (plug && !cat.startsWith('enhancements.') && !cat.includes('armor_tiering')) {
          for (const k of STAT_KEYS) base[k] += plug.stats?.[k] ?? 0;
        }
        if (cat === UPGRADE_CATEGORY && plug?.upgrade) {
          upgradeLevel = plug.upgrade.level;
          upgradeSocket = idx;
        }
        if (cat === 'armor_archetypes') archetype = plug?.name ?? '';
        if (cat.includes('armor_tiering.plugs.tuning')) {
          hasTuningSocket = true;
          // The tuned stat is the one every "+X / -Y" option raises.
          tuningOptions = reusable[item.itemInstanceId]?.plugs?.[idx]?.map((x: any) => x.plugItemHash) ?? [];
          for (const h of tuningOptions) {
            const st = manifest.items[h]?.stats;
            const up = st && (Object.entries(st).find(([, v]) => (v ?? 0) > 1)?.[0] as StatKey | undefined);
            if (up) tunedStat = up;
          }
        }
        if (cat.startsWith('enhancements.artifice') && plug && !plug.name.startsWith('Locked')) artificeUnlocked = true;
      });

      // The upgrade bonus goes to the 3 lowest stats: +1 per level, +5 at Masterwork.
      // Show the finished numbers, and remember what is still to come.
      const upgradeGain: Partial<Stats> = {};
      let upgradeCost: ArmorPiece['upgradeCost'];
      if (upgradeSocket >= 0) {
        const lowest = [...STAT_KEYS].sort((a, b) => base[a] - base[b]).slice(0, 3);
        for (const k of lowest) {
          base[k] += MASTERWORK_LEVEL;
          if (upgradeLevel < MASTERWORK_LEVEL) upgradeGain[k] = MASTERWORK_LEVEL - upgradeLevel;
        }
        if (upgradeLevel < MASTERWORK_LEVEL) upgradeCost = costToFinish(manifest, socketList[upgradeSocket]?.plugHash, reusable[item.itemInstanceId]?.plugs?.[upgradeSocket], upgradeLevel);
      }

      armor.push({ ...owned, base, upgradeLevel, upgradeGain, upgradeCost, archetype, tunedStat, hasTuningSocket, setHash: def.setHash, artificeUnlocked, energyCapacity: inst?.energy?.energyCapacity ?? 10, sockets: pieceSockets, tuningOptions });
    }
  }

  const materials: Record<number, number> = {};
  for (const it of [...(p.profileInventory?.data?.items ?? []), ...(p.profileCurrencies?.data?.items ?? [])]) {
    materials[it.itemHash] = (materials[it.itemHash] ?? 0) + (it.quantity ?? 0);
  }

  const cache: Inventory = {
    materials,
    account,
    fetchedAt: Date.now(),
    items,
    armor,
    subclasses,
    emptyPlugs,
    artifacts,
    equippedPlugs,
    equippedStats,
  };
  current().cache.inventory = cache;
  return { inv: cache, manifest };
}

/**
 * Materials to take an armor piece from its current upgrade level to Masterwork.
 * Starts from the next step the game itself offers on the piece (costs differ between
 * armor families), then follows that family's chain to level 5.
 */
function costToFinish(
  manifest: Manifest,
  currentPlug: number | undefined,
  offered: { plugItemHash: number }[] | undefined,
  level: number,
): { hash: number; count: number }[] | undefined {
  const next = manifest.upgradeNext ?? {};
  let step = offered?.map((o) => o.plugItemHash).find((h) => manifest.items[h]?.upgrade?.level === level + 1);
  if (!step && currentPlug) step = next[currentPlug];
  const total = new Map<number, number>();
  let reached = level;
  while (step) {
    const u = manifest.items[step]?.upgrade;
    if (!u || u.level !== reached + 1) break;
    const cost = u.costHash ? manifest.costs?.[u.costHash] : undefined;
    if (!cost) return undefined;
    for (const m of cost) total.set(m.hash, (total.get(m.hash) ?? 0) + m.count);
    reached = u.level;
    if (reached >= MASTERWORK_LEVEL) break;
    step = next[step];
  }
  if (reached < MASTERWORK_LEVEL) return undefined;
  return [...total].map(([hash, count]) => ({ hash, count }));
}
