import { ARMOR_SLOTS, SLOT_BY_BUCKET, type Slot } from './dim.js';
import { STAT_KEYS, type StatKey } from './manifest.js';
import { zeroStats, type ArmorPiece, type Stats } from './profile.js';

/**
 * Finds the armor combination from your gear that best hits the stat targets.
 *
 * Model (Armor 3.0): each piece has base stats from its roll as if fully upgraded (Masterwork); each piece has one general
 * mod slot (+10 or +5 to one stat); a tuning socket can move 5 points into the piece's
 * tuned stat from another stat; an unlocked artifice socket adds +3. Stats cap at 200.
 * Scoring is by priority: a point in a higher-priority stat (up to its target) always
 * beats any number of points in lower ones.
 */

export interface Targets {
  /** Stats in priority order. Stats not listed are treated as dump stats. */
  order: StatKey[];
  target: Record<StatKey, number>;
}

export interface PlannedPiece {
  slot: Slot;
  piece: ArmorPiece;
  tuning?: { up: StatKey; down: StatKey };
  statMod?: { stat: StatKey; size: 10 | 5 };
  artifice?: StatKey;
}

export interface OptimizeResult {
  pieces: PlannedPiece[];
  baseTotals: Stats;
  totals: Stats;
  moves: number;
  setsMet: boolean;
  combosChecked: number;
}

export interface OptimizeInput {
  pieces: ArmorPiece[];
  characterId: string;
  exoticName?: string;
  exoticSlot?: Slot;
  setRequirements: Record<number, number>;
  targets: Targets;
  /** Energy the build's own slot mods use on each armor slot; stat mods must fit in what is left. */
  slotModEnergy: Partial<Record<Slot, number>>;
}

const STAT_CAP = 200;

function weights(order: StatKey[]): Record<StatKey, number> {
  const w = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
  order.forEach((k, i) => (w[k] = (STAT_CAP + 1) ** (order.length - i - 1)));
  return w;
}

/** Keep only pieces not beaten on every priority stat by another piece in the same group. */
function pareto(pieces: ArmorPiece[], stats: StatKey[], characterId: string): ArmorPiece[] {
  const keep: ArmorPiece[] = [];
  const better = (a: ArmorPiece, b: ArmorPiece) => {
    let strictly = false;
    for (const k of stats) {
      if (a.base[k] < b.base[k]) return false;
      if (a.base[k] > b.base[k]) strictly = true;
    }
    if (strictly) return true;
    // Equal stats: prefer the one already on this character, then higher tier.
    const aHere = a.location === characterId ? 1 : 0;
    const bHere = b.location === characterId ? 1 : 0;
    if (aHere !== bHere) return aHere > bHere;
    if (a.upgradeLevel !== b.upgradeLevel) return a.upgradeLevel > b.upgradeLevel;
    if (a.gearTier !== b.gearTier) return a.gearTier > b.gearTier;
    return (a.instanceId ?? '') < (b.instanceId ?? '');
  };
  for (const p of pieces) if (!pieces.some((q) => q !== p && better(q, p))) keep.push(p);
  return keep;
}

/** Plan tuning, artifice and stat mods for a fixed set of pieces, greedily by priority. */
const STAT_MOD_COST = { 10: 3, 5: 1 } as const;

function plan(chosen: ArmorPiece[], slots: Slot[], targets: Targets, slotModEnergy: Partial<Record<Slot, number>>) {
  const totals = zeroStats();
  for (const p of chosen) for (const k of STAT_KEYS) totals[k] += p.base[k];
  const baseTotals = { ...totals };
  const dump = STAT_KEYS.filter((k) => !targets.order.includes(k) || targets.target[k] === 0);
  const deficit = (k: StatKey) => Math.min(targets.target[k], STAT_CAP) - totals[k];
  const planned: PlannedPiece[] = chosen.map((piece, i) => ({ slot: slots[i], piece }));

  // Tuning: +5 to the piece's tuned stat if it still needs points, taken from a dump stat.
  for (const pp of planned) {
    const up = pp.piece.tunedStat;
    if (!pp.piece.hasTuningSocket || !up || deficit(up) <= 0) continue;
    const down = [...dump].filter((k) => k !== up).sort((a, b) => totals[b] - totals[a])[0];
    if (!down) continue;
    totals[up] += 5;
    totals[down] = Math.max(0, totals[down] - 5);
    pp.tuning = { up, down };
  }

  // Artifice: +3 to the highest-priority stat still short.
  for (const pp of planned) {
    if (!pp.piece.artificeUnlocked) continue;
    const k = targets.order.find((s) => deficit(s) > 0);
    if (!k) break;
    totals[k] += 3;
    pp.artifice = k;
  }

  // One general stat mod per piece, only if it fits in the energy the slot mods leave free.
  // Pieces with the most spare energy take the +10s first.
  const spare = (pp: PlannedPiece) => pp.piece.energyCapacity - (slotModEnergy[pp.slot] ?? 0);
  for (const pp of [...planned].sort((a, b) => spare(b) - spare(a))) {
    const k = targets.order.find((s) => deficit(s) > 0);
    if (!k) break;
    const room = spare(pp);
    const size: 10 | 5 | 0 = deficit(k) > 5 && room >= STAT_MOD_COST[10] ? 10 : room >= STAT_MOD_COST[5] ? 5 : 0;
    if (!size) continue;
    totals[k] += size;
    pp.statMod = { stat: k, size };
  }

  for (const k of STAT_KEYS) totals[k] = Math.min(totals[k], STAT_CAP);
  return { planned, totals, baseTotals };
}

function score(totals: Stats, targets: Targets, w: Record<StatKey, number>): number {
  let s = 0;
  for (const k of targets.order) s += w[k] * Math.min(totals[k], targets.target[k]);
  return s;
}

function search(input: OptimizeInput, requireSets: boolean): OptimizeResult[] {
  const { targets, characterId } = input;
  const w = weights(targets.order);
  const prio = targets.order.filter((k) => targets.target[k] > 0);
  const neededSets = requireSets ? input.setRequirements : {};

  const candidates: ArmorPiece[][] = ARMOR_SLOTS.map((slot) => {
    const inSlot = input.pieces.filter((p) => SLOT_BY_BUCKET[p.bucket] === slot);
    const pool =
      input.exoticName && slot === input.exoticSlot
        ? inSlot.filter((p) => p.name === input.exoticName)
        : inSlot.filter((p) => !p.isExotic);
    // Group so pruning never throws away a piece that matters for set bonuses or tuning.
    const groups = new Map<string, ArmorPiece[]>();
    for (const p of pool) {
      const setKey = p.setHash && neededSets[p.setHash] ? p.setHash : 0;
      const tuneKey = p.tunedStat && prio.includes(p.tunedStat) ? p.tunedStat : '-';
      const key = `${setKey}|${tuneKey}|${p.artificeUnlocked ? 'a' : ''}`;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    return [...groups.values()].flatMap((g) => pareto(g, prio, characterId));
  });

  if (candidates.some((c) => c.length === 0)) return [];

  const top: { s: number; moves: number; chosen: ArmorPiece[] }[] = [];
  let checked = 0;
  const chosen: ArmorPiece[] = [];

  const setsOk = () => {
    for (const [h, need] of Object.entries(neededSets)) {
      if (chosen.filter((p) => p.setHash === Number(h)).length < need) return false;
    }
    return true;
  };

  const walk = (depth: number) => {
    if (depth === ARMOR_SLOTS.length) {
      checked++;
      if (!setsOk()) return;
      const { totals } = plan(chosen, ARMOR_SLOTS, targets, input.slotModEnergy);
      const s = score(totals, targets, w);
      const moves = chosen.filter((p) => !(p.location === characterId && p.equipped)).length;
      if (top.length < 3 || s > top[top.length - 1].s || (s === top[top.length - 1].s && moves < top[top.length - 1].moves)) {
        top.push({ s, moves, chosen: [...chosen] });
        top.sort((a, b) => b.s - a.s || a.moves - b.moves);
        if (top.length > 3) top.pop();
      }
      return;
    }
    for (const p of candidates[depth]) {
      chosen.push(p);
      walk(depth + 1);
      chosen.pop();
    }
  };
  walk(0);

  return top.map((t) => {
    const { planned, totals, baseTotals } = plan(t.chosen, ARMOR_SLOTS, targets, input.slotModEnergy);
    return { pieces: planned, totals, baseTotals, moves: t.moves, setsMet: requireSets, combosChecked: checked };
  });
}

export function optimize(input: OptimizeInput): OptimizeResult[] {
  const hasSets = Object.keys(input.setRequirements).length > 0;
  const withSets = hasSets ? search(input, true) : [];
  if (withSets.length) return withSets;
  return search(input, false).map((r) => ({ ...r, setsMet: !hasSets }));
}
