import type { Build, BuildMod } from './dim.js';
import { SLOT_LABEL } from './dim.js';
import { STAT_KEYS, STAT_LABEL, type Element, type Manifest, type StatKey, MASTERWORK_LEVEL } from './manifest.js';
import type { OptimizeResult } from './optimizer.js';
import type { ArmorPiece, Inventory } from './profile.js';
import { statModHash, tuningHash } from './apply.js';
import type { HowToGet } from './compare.js';
import { insightFor } from './clarity.js';
import { exoticInfo, type ExoticInfo } from './exotics.js';
import { artifactDef, brokenReason, rankArtifacts, type ArtifactFit } from './artifacts.js';

/**
 * Beginner step-by-step guide: everything shown with its in-game icon, exact name,
 * and a plain sentence on what it does. See CLAUDE.md for who this is for.
 */

export interface Tile {
  hash: number;
  name: string;
  icon: string;
  effect?: string;
  energy?: number;
  /** Already in place in the game. */
  done: boolean;
  /** Small label above the name, e.g. "Tuning" or "Fragment". */
  label?: string;
  /** What it replaces, when changing something. */
  replaces?: string;
  /** Clarity's Community Insights for it, exactly as written there. */
  insight?: string[];
  /** Armor mods: Bungie's line on whether extra copies add up. */
  copies?: string;
}

/** One material line: "12,300 Glimmer (you have 250,000)". */
export interface Cost { hash: number; name: string; icon: string; count: number; have: number }

export interface GuideArmor {
  /** Exotic armor: its perk, Bungie's text and Community Insights. */
  exotic?: ExoticInfo;
  slot: string;
  name: string;
  icon: string;
  screenshot?: string;
  tier: number;
  archetype: string;
  strongest: string;
  set?: string;
  where: string;
  equipped: boolean;
  mods: Tile[];
  energyUsed: number;
  energyCapacity: number;
  /** Present when a +10 stat mod would not fit with this piece's other mods, so a +5 was picked instead. */
  statSwap?: { stat: string; tenCost: number; fiveCost: number };
  /** Present when the piece is not fully upgraded. The stats shown already assume it is. */
  upgrade?: { level: number; gain: string; cost?: Cost[] };
}

export interface GuideWeapon {
  /** Exotic weapons: perk, Bungie's text, Community Insights, catalyst. */
  exotic?: ExoticInfo;
  slot: string;
  name: string;
  icon: string;
  screenshot?: string;
  typeName: string;
  where?: string;
  equipped: boolean;
  owned: boolean;
  copies: number;
  standIn?: { name: string; icon: string; where: string };
  howToGet?: HowToGet;
}

export interface Guide {
  className: string;
  subclass?: { name: string; icon: string; equipped: boolean; owned: boolean; tiles: Tile[] };
  weapons: GuideWeapon[];
  /** One armor list per optimizer option, so the guide follows the option picked. */
  armorByResult: GuideArmor[][];
  /** Total materials to finish upgrading every piece in each option. */
  upgradeTotalByResult: Cost[][];
  artifact: Tile[];
  /** The build's artifact (or, when it names none, the best fit), ranked against the other six. */
  artifactInfo: { pick?: ArtifactFit; fromCreator: boolean; ranked: ArtifactFit[]; broken: string[] };
  statInfo?: Manifest['statInfo'];
}

const tile = (manifest: Manifest, hash: number, done: boolean, extra: Partial<Tile> = {}): Tile => {
  const d = manifest.items[hash];
  const isArmorMod = d?.plugCategory?.startsWith('enhancements.');
  return { hash, name: d?.name || 'Unknown', icon: d?.icon ?? '', effect: d?.effect, energy: isArmorMod ? d?.energyCost : undefined, copies: d?.copies, insight: insightFor(hash), done, ...extra };
};

function costLines(manifest: Manifest, inv: Inventory, list: { hash: number; count: number }[]): Cost[] {
  return list.map((m) => ({
    hash: m.hash,
    name: manifest.items[m.hash]?.name || 'Unknown material',
    icon: manifest.items[m.hash]?.icon ?? '',
    count: m.count,
    have: inv.materials[m.hash] ?? 0,
  }));
}

function strongestStats(base: Record<StatKey, number>): string {
  return [...STAT_KEYS]
    .sort((a, b) => base[b] - base[a])
    .slice(0, 2)
    .map((k) => `${STAT_LABEL[k]} ${base[k]}`)
    .join(', ');
}

export function buildGuide(
  build: Build,
  inv: Inventory,
  manifest: Manifest,
  characterId: string | undefined,
  results: OptimizeResult[],
  weaponRows: { want: { name: string }; status: string; yours?: { where: string; instanceId?: string }; standIn?: { name: string; where: string; instanceId?: string }; howToGet?: HowToGet }[],
  whereOf: (instanceId?: string) => string,
): Guide {
  // ---------- Subclass
  let subclass: Guide['subclass'];
  if (build.subclass) {
    const yours = characterId ? inv.subclasses[characterId]?.find((s) => s.hash === build.subclass!.hash) : undefined;
    const current = (i: number) => yours?.sockets[i] ?? null;
    const tiles: Tile[] = [];
    const groupOf = (kind: string) => (kind.includes('Aspect') ? 'Aspect' : kind.includes('Fragment') ? 'Fragment' : null);
    // Abilities: socket by socket.
    for (const p of build.subclass.plugs.filter((x) => !groupOf(x.kind))) {
      const cur = current(p.socketIndex);
      tiles.push(tile(manifest, p.hash, cur === p.hash, { label: p.kind.split('|')[0].trim(), replaces: cur && cur !== p.hash ? manifest.items[cur]?.name : undefined }));
    }
    // Aspects and fragments: order does not matter.
    for (const g of ['Aspect', 'Fragment']) {
      const wanted = build.subclass.plugs.filter((x) => groupOf(x.kind) === g);
      const have = wanted.map((w) => current(w.socketIndex));
      const spare = have.filter((h) => h && !wanted.some((w) => w.hash === h));
      for (const w of wanted) {
        const done = have.includes(w.hash);
        const rep = done ? undefined : spare.shift();
        tiles.push(tile(manifest, w.hash, done, { label: g, replaces: rep ? manifest.items[rep]?.name : undefined }));
      }
    }
    subclass = {
      name: build.subclass.name,
      icon: manifest.items[build.subclass.hash]?.icon ?? '',
      equipped: !!yours?.equipped,
      owned: !!yours,
      tiles,
    };
  }

  // ---------- Weapons
  const weapons: GuideWeapon[] = build.weapons.map((w, i) => {
    const row = weaponRows[i];
    const d = manifest.items[w.hash];
    const copies = inv.items.filter((x) => x.hash === w.hash || (x.name === w.name && x.itemType === 3)).length;
    const standItem = row?.standIn?.instanceId ? inv.items.find((x) => x.instanceId === row.standIn!.instanceId) : undefined;
    return {
      slot: SLOT_LABEL[w.slot],
      name: w.name,
      icon: w.icon,
      exotic: w.isExotic ? exoticInfo(manifest, w.hash) : undefined,
      screenshot: d?.screenshot,
      typeName: d?.typeName ?? '',
      where: row?.yours?.where,
      equipped: row?.status === 'done',
      owned: !!row?.yours,
      copies,
      standIn: standItem ? { name: standItem.name, icon: standItem.icon, where: row!.standIn!.where } : undefined,
      howToGet: row?.howToGet,
    };
  });

  // ---------- Armor, per optimizer option
  const modsFor = (slot: string): BuildMod[] => build.mods.filter((m) => m.slot === slot);
  const armorByResult = results.map((r) =>
    r.pieces.map((pp) => {
      const piece = inv.armor.find((a) => a.instanceId === pp.piece.instanceId) as ArmorPiece;
      const has = (h: number) => piece.sockets.some((s) => s.plugHash === h);
      const mods: Tile[] = [];
      if (pp.tuning) {
        const h = tuningHash(piece, manifest, pp.tuning.up, pp.tuning.down);
        if (h) mods.push(tile(manifest, h, has(h), { label: 'Tuning', effect: `Moves 5 points into ${STAT_LABEL[pp.tuning.up]}, taking 5 from ${STAT_LABEL[pp.tuning.down]}.` }));
      }
      if (pp.statMod) {
        const h = statModHash(manifest, pp.statMod.stat, pp.statMod.size);
        if (h) mods.push(tile(manifest, h, has(h), { label: 'Stat mod', effect: `+${pp.statMod.size} ${STAT_LABEL[pp.statMod.stat]}.` }));
      }
      // Slot mods; a mod listed twice needs two sockets, so count what is already there.
      const counted = new Map<number, number>();
      for (const s of piece.sockets) if (s.plugHash) counted.set(s.plugHash, (counted.get(s.plugHash) ?? 0) + 1);
      for (const m of modsFor(pp.slot)) {
        const left = counted.get(m.hash) ?? 0;
        if (left > 0) counted.set(m.hash, left - 1);
        mods.push(tile(manifest, m.hash, left > 0, { label: 'Mod' }));
      }
      if (pp.artifice) {
        mods.push({ hash: 0, name: `${STAT_LABEL[pp.artifice]} Forged`, icon: '', done: false, label: 'Artifice', effect: `+3 ${STAT_LABEL[pp.artifice]}. Slot it by hand: the app cannot set artifice mods.` });
      }
      const energyUsed = mods.reduce((sum, m) => sum + (m.energy ?? 0), 0);
      let statSwap: GuideArmor['statSwap'];
      if (pp.statMod?.size === 5) {
        const cost = (size: 10 | 5, fallback: number) => manifest.items[statModHash(manifest, pp.statMod!.stat, size) ?? 0]?.energyCost ?? fallback;
        const tenCost = cost(10, 3), fiveCost = cost(5, 1);
        if (energyUsed - fiveCost + tenCost > piece.energyCapacity) statSwap = { stat: STAT_LABEL[pp.statMod.stat], tenCost, fiveCost };
      }
      return {
        slot: SLOT_LABEL[pp.slot],
        name: piece.name,
        icon: piece.icon,
        screenshot: manifest.items[piece.hash]?.screenshot,
        tier: piece.gearTier,
        archetype: piece.archetype,
        strongest: strongestStats(piece.base),
        set: piece.setHash ? manifest.sets[piece.setHash]?.name : undefined,
        where: whereOf(piece.instanceId),
        equipped: piece.location === characterId && piece.equipped,
        mods,
        energyUsed,
        energyCapacity: piece.energyCapacity,
        statSwap,
        exotic: piece.isExotic ? exoticInfo(manifest, piece.hash, piece.sockets.map((s) => s.plugHash ?? 0)) : undefined,
        upgrade:
          piece.upgradeLevel < MASTERWORK_LEVEL
            ? {
                level: piece.upgradeLevel,
                gain: Object.entries(piece.upgradeGain).map(([k, v]) => `+${v} ${STAT_LABEL[k as StatKey]}`).join(', '),
                cost: piece.upgradeCost && costLines(manifest, inv, piece.upgradeCost),
              }
            : undefined,
      };
    }),
  );

  // ---------- Artifact
  const tierOf = (h: number) => (artifactDef(manifest, build.artifact?.hash)?.tiers.findIndex((t) => t.perks.includes(h)) ?? -1) + 1;
  const diamonds = (n: number) => (n ? ' · ' + '◆'.repeat(n) + ` tier ${n}` : '');
  const artifact = [...build.artifactPerks]
    .sort((a, b) => tierOf(a.hash) - tierOf(b.hash))
    .map((p) => tile(manifest, p.hash, false, { label: `Artifact perk${diamonds(tierOf(p.hash))}${brokenReason(manifest, p.hash) ? ' · broken, pick another' : ''}` }));
  const broken = build.artifactPerks.filter((p) => brokenReason(manifest, p.hash)).map((p) => `${p.name}: ${brokenReason(manifest, p.hash)}`);
  const ranked = rankArtifacts(manifest, {
    subclass: build.subclass ? manifest.items[build.subclass.hash]?.element : undefined,
    weaponTypes: build.weapons.map((w) => manifest.items[w.hash]?.typeName ?? ''),
    weaponElements: build.weapons.map((w) => manifest.items[w.hash]?.element).filter((e): e is Element => !!e),
  });
  const pick = build.artifact ? ranked.find((r) => r.hash === build.artifact!.hash) : ranked[0]?.score ? ranked[0] : undefined;
  const artifactInfo = { pick, fromCreator: !!build.artifact, ranked, broken };

  const upgradeTotalByResult = results.map((r) => {
    const sum = new Map<number, number>();
    for (const pp of r.pieces) for (const m of pp.piece.upgradeCost ?? []) sum.set(m.hash, (sum.get(m.hash) ?? 0) + m.count);
    return costLines(manifest, inv, [...sum].map(([hash, count]) => ({ hash, count })));
  });

  return { className: build.className, subclass, weapons, armorByResult, upgradeTotalByResult, artifact, artifactInfo, statInfo: manifest.statInfo };
}
