import { randomBytes } from 'node:crypto';
import { bungiePost, BungieActionError } from './bungie.js';
import { current } from './session.js';
import type { Build, BuildMod } from './dim.js';
import { SLOT_BY_BUCKET, SLOT_LABEL } from './dim.js';
import type { Comparison } from './compare.js';
import { STAT_LABEL, type Manifest, type StatKey } from './manifest.js';
import type { ArmorPiece, Inventory, OwnedItem } from './profile.js';

/**
 * Turns a comparison into concrete Bungie API actions, shows them as a preview,
 * and runs only the ones you confirm. Nothing here runs without an explicit apply.
 */

export type StepGroup = 'Make room' | 'Move items' | 'Equip' | 'Armor tuning & mods' | 'Subclass';

interface BaseStep {
  id: string;
  group: StepGroup;
  label: string;
}
export type Step =
  | (BaseStep & { kind: 'transfer'; itemId: string; itemHash: number; toVault: boolean; characterId: string })
  | (BaseStep & { kind: 'equip'; itemIds: string[]; names: string[]; characterId: string })
  | (BaseStep & { kind: 'socket'; itemId: string; socketIndex: number; plugHash: number; characterId: string });

export interface Plan {
  id: string;
  createdAt: number;
  /** The visitor who made this preview; nobody else can apply it. */
  owner: string;
  buildName: string;
  characterId: string;
  characterName: string;
  membershipType: number;
  steps: Step[];
  notes: string[];
}

export interface StepResult {
  id: string;
  ok: boolean;
  message?: string;
}

const plans = new Map<string, Plan>();
const PLAN_TTL_MS = 15 * 60_000;
const MAX_UNEQUIPPED_PER_BUCKET = 9;

export function getPlan(id: string): Plan | undefined {
  const p = plans.get(id);
  if (p && Date.now() - p.createdAt > PLAN_TTL_MS) {
    plans.delete(id);
    return undefined;
  }
  return p && p.owner === current().id ? p : undefined;
}

setInterval(() => {
  for (const [id, p] of plans) if (Date.now() - p.createdAt > PLAN_TTL_MS) plans.delete(id);
}, 5 * 60_000).unref();

const statModCache = new Map<string, number | undefined>();

export function statModHash(manifest: Manifest, stat: StatKey, size: 10 | 5): number | undefined {
  const key = `${manifest.version}|${stat}|${size}`;
  if (statModCache.has(key)) return statModCache.get(key);
  const name = `${size === 5 ? 'Minor ' : ''}${STAT_LABEL[stat]} Mod`;
  const hit = Object.entries(manifest.items).find(
    ([, d]) => d.plugCategory === 'enhancements.v2_general' && d.name === name && d.stats?.[stat] === size,
  );
  const hash = hit ? Number(hit[0]) : undefined;
  statModCache.set(key, hash);
  return hash;
}

export function tuningHash(piece: ArmorPiece, manifest: Manifest, up: StatKey, down: StatKey): number | undefined {
  return piece.tuningOptions.find((h) => {
    const st = manifest.items[h]?.stats;
    return st?.[up] === 5 && st?.[down] === -5;
  });
}

export function buildPlan(c: Comparison, inv: Inventory, manifest: Manifest, build: Build, resultIndex: number): Plan {
  if (!c.character) throw new Error(`You have no ${c.build.className} to apply this build to.`);
  const characterId = c.character.id;
  const steps: Step[] = [];
  const notes: string[] = [];
  let n = 0;
  const id = () => `s${++n}`;
  const nameOf = (i: OwnedItem) => i.name;

  // ---------- What to equip
  const toEquip: OwnedItem[] = [];
  for (const w of c.weapons) {
    const pick = w.yours?.instanceId ?? w.standIn?.instanceId;
    if (!pick) continue;
    const item = inv.items.find((i) => i.instanceId === pick);
    if (item) toEquip.push(item);
  }
  const result = c.armor.results[resultIndex];
  if (!result) throw new Error('That armor option no longer exists. Re-run the comparison.');
  const armorPieces: ArmorPiece[] = result.pieces.map((pp) => inv.armor.find((a) => a.instanceId === pp.piece.instanceId)!).filter(Boolean);
  toEquip.push(...armorPieces);

  const subclass = build.subclass && inv.subclasses[characterId]?.find((s) => s.hash === build.subclass!.hash);

  // ---------- Make room and move items onto the character
  const bucketCount = new Map<number, number>();
  for (const i of inv.items) {
    if (i.location === characterId && !i.equipped) bucketCount.set(i.bucket, (bucketCount.get(i.bucket) ?? 0) + 1);
  }
  const planned = new Set(toEquip.map((i) => i.instanceId));
  for (const item of toEquip) {
    if (item.location === characterId) continue;
    const count = bucketCount.get(item.bucket) ?? 0;
    if (count >= MAX_UNEQUIPPED_PER_BUCKET) {
      // Send the lowest-tier spare item in that slot to the vault.
      const spare = inv.items
        .filter((i) => i.location === characterId && !i.equipped && i.bucket === item.bucket && !planned.has(i.instanceId) && i.instanceId)
        .sort((a, b) => a.gearTier - b.gearTier || a.power - b.power)[0];
      if (spare) {
        steps.push({ id: id(), group: 'Make room', kind: 'transfer', itemId: spare.instanceId!, itemHash: spare.hash, toVault: true, characterId, label: `Send ${spare.name} to the vault (that slot is full on your ${c.character.className}).` });
        bucketCount.set(item.bucket, count - 1);
      } else {
        notes.push(`No room to move ${item.name} onto your ${c.character.className}. Free a ${SLOT_LABEL[SLOT_BY_BUCKET[item.bucket]] ?? ''} slot first.`);
      }
    }
    if (item.location !== 'vault') {
      const other = inv.account.characters.find((ch) => ch.id === item.location)?.className ?? 'other character';
      steps.push({ id: id(), group: 'Move items', kind: 'transfer', itemId: item.instanceId!, itemHash: item.hash, toVault: true, characterId: item.location, label: `Move ${item.name} from your ${other} to the vault.` });
    }
    steps.push({ id: id(), group: 'Move items', kind: 'transfer', itemId: item.instanceId!, itemHash: item.hash, toVault: false, characterId, label: `Move ${item.name} from the vault to your ${c.character.className}.` });
    bucketCount.set(item.bucket, (bucketCount.get(item.bucket) ?? 0) + 1);
  }

  // ---------- Equip (legendaries first so exotic swaps never clash)
  const needEquip = toEquip.filter((i) => !(i.location === characterId && i.equipped)).sort((a, b) => Number(a.isExotic) - Number(b.isExotic));
  if (subclass && !subclass.equipped) needEquip.unshift({ ...subclass, instanceId: subclass.instanceId } as unknown as OwnedItem);
  if (needEquip.length) {
    steps.push({ id: id(), group: 'Equip', kind: 'equip', itemIds: needEquip.map((i) => i.instanceId!), names: needEquip.map(nameOf), characterId, label: `Equip ${needEquip.map(nameOf).join(', ')}.` });
  }

  // ---------- Armor: tuning, stat mod, slot mods
  const slotModsFor = (slot: string): BuildMod[] => build.mods.filter((m) => m.slot === slot);
  for (const pp of result.pieces) {
    const piece = armorPieces.find((a) => a.instanceId === pp.piece.instanceId);
    if (!piece?.instanceId) continue;
    const label = `${SLOT_LABEL[pp.slot]} (${piece.name})`;
    const socketsOf = (pred: (cat: string) => boolean) => piece.sockets.filter((s) => pred(s.category));

    // Work out the target plug for every mod socket first.
    const want = new Map<number, number>(); // socketIndex -> plugHash
    if (pp.tuning) {
      const t = socketsOf((cat) => cat.includes('armor_tiering.plugs.tuning'))[0];
      const h = tuningHash(piece, manifest, pp.tuning.up, pp.tuning.down);
      if (t && h) want.set(t.index, h);
      else notes.push(`${label}: could not find the +${STAT_LABEL[pp.tuning.up]} / -${STAT_LABEL[pp.tuning.down]} tuning option.`);
    }
    if (pp.statMod) {
      const g = socketsOf((cat) => cat === 'enhancements.v2_general')[0];
      const h = statModHash(manifest, pp.statMod.stat, pp.statMod.size);
      if (g && h) want.set(g.index, h);
    }
    const slotSockets = socketsOf((cat) => /^enhancements\.v2_(head|arms|chest|legs|class_item)$/.test(cat));
    const wantedMods = slotModsFor(pp.slot).map((m) => m.hash);
    // Keep wanted mods that are already in place; fill the other sockets with the rest.
    const remaining = [...wantedMods];
    for (const s of slotSockets) {
      const i = remaining.indexOf(s.plugHash ?? -1);
      if (i >= 0) {
        remaining.splice(i, 1);
        want.set(s.index, s.plugHash!);
      }
    }
    for (const s of slotSockets) {
      if (want.has(s.index)) continue;
      const next = remaining.shift();
      if (next) want.set(s.index, next);
    }
    if (pp.artifice) notes.push(`${label}: slot the ${STAT_LABEL[pp.artifice]} Forged artifice mod by hand.`);
    if (pp.piece.upgradeLevel < 5) notes.push(`${label}: not fully upgraded (level ${pp.piece.upgradeLevel} of 5). Upgrade it to Masterwork by hand; it costs materials, so the app cannot do it.`);

    // Clear sockets that change, so energy never overflows mid-way; then insert.
    const changes = [...want.entries()].filter(([idx, h]) => piece.sockets.find((s) => s.index === idx)?.plugHash !== h);
    for (const [idx] of changes) {
      const s = piece.sockets.find((x) => x.index === idx)!;
      const empty = inv.emptyPlugs[s.category];
      if (empty && s.plugHash !== empty && !s.category.includes('tuning')) {
        steps.push({ id: id(), group: 'Armor tuning & mods', kind: 'socket', itemId: piece.instanceId, socketIndex: idx, plugHash: empty, characterId, label: `${label}: clear ${manifest.items[s.plugHash ?? 0]?.name || 'socket'}.` });
      }
    }
    for (const [idx, h] of changes) {
      steps.push({ id: id(), group: 'Armor tuning & mods', kind: 'socket', itemId: piece.instanceId, socketIndex: idx, plugHash: h, characterId, label: `${label}: insert ${manifest.items[h]?.name ?? h}.` });
    }
  }

  // ---------- Subclass abilities, aspects, fragments
  if (build.subclass && subclass) {
    const plugs = build.subclass.plugs;
    const isGroup = (kind: string, g: string) => kind.includes(g);
    // Abilities: straight swaps.
    for (const p of plugs.filter((x) => !isGroup(x.kind, 'Aspect') && !isGroup(x.kind, 'Fragment'))) {
      if (subclass.sockets[p.socketIndex] === p.hash) continue;
      steps.push({ id: id(), group: 'Subclass', kind: 'socket', itemId: subclass.instanceId, socketIndex: p.socketIndex, plugHash: p.hash, characterId, label: `${p.kind.split('|')[0].trim()}: ${p.name}.` });
    }
    // Aspects then fragments: leave ones you already run where they are, replace the others.
    for (const g of ['Aspect', 'Fragment']) {
      const wanted = plugs.filter((x) => isGroup(x.kind, g));
      const idxs = wanted.map((x) => x.socketIndex);
      const current = new Map(idxs.map((i) => [i, subclass.sockets[i]]));
      const missing = wanted.filter((w) => ![...current.values()].includes(w.hash));
      const free = idxs.filter((i) => !wanted.some((w) => w.hash === current.get(i)));
      for (const w of missing) {
        const slot = free.shift();
        if (slot === undefined) break;
        steps.push({ id: id(), group: 'Subclass', kind: 'socket', itemId: subclass.instanceId, socketIndex: slot, plugHash: w.hash, characterId, label: `${g}: ${manifest.items[current.get(slot) ?? 0]?.name ?? 'empty'} → ${w.name}.` });
      }
    }
  } else if (build.subclass) {
    notes.push(`${build.subclass.name} was not found on your ${c.character.className}, so subclass changes are skipped.`);
  }

  if (build.artifactPerks.length) notes.push('Artifact perks cannot be set through the API. Set them in-game.');
  for (const w of c.weapons.filter((x) => x.status === 'missing')) {
    notes.push(w.standIn ? `${w.want.name} is not owned; equipping your ${w.standIn.name} in its place.` : `${w.want.name} is not owned and has no stand-in; that slot is left as is.`);
  }

  const plan: Plan = {
    id: randomBytes(8).toString('hex'),
    createdAt: Date.now(),
    owner: current().id,
    buildName: c.build.name,
    characterId,
    characterName: c.character.className,
    membershipType: inv.account.membershipType,
    steps,
    notes,
  };
  plans.set(plan.id, plan);
  return plan;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runStep(step: Step, membershipType: number): Promise<void> {
  if (step.kind === 'transfer') {
    await bungiePost('/Destiny2/Actions/Items/TransferItem/', {
      itemReferenceHash: step.itemHash,
      stackSize: 1,
      transferToVault: step.toVault,
      itemId: step.itemId,
      characterId: step.characterId,
      membershipType,
    });
  } else if (step.kind === 'equip') {
    const res = await bungiePost<{ equipResults: { itemInstanceId: string; equipStatus: number }[] }>(
      '/Destiny2/Actions/Items/EquipItems/',
      { itemIds: step.itemIds, characterId: step.characterId, membershipType },
    );
    const failed = (res.equipResults ?? []).filter((r) => r.equipStatus !== 1);
    if (failed.length) {
      const names = failed.map((f) => step.names[step.itemIds.indexOf(f.itemInstanceId)] ?? f.itemInstanceId);
      throw new BungieActionError(`Could not equip: ${names.join(', ')} (Bungie status ${failed.map((f) => f.equipStatus).join(', ')}).`, 'EquipFailed');
    }
  } else {
    await bungiePost('/Destiny2/Actions/Items/InsertSocketPlugFree/', {
      plug: { socketIndex: step.socketIndex, socketArrayType: 0, plugItemHash: step.plugHash },
      itemId: step.itemId,
      characterId: step.characterId,
      membershipType,
    });
  }
}

/** Run the chosen steps in order. Retries on Bungie's rate limit; stops a group on a hard failure. */
export async function executePlan(plan: Plan, stepIds: Set<string>, onResult: (r: StepResult) => void): Promise<void> {
  const failedGroups = new Set<StepGroup>();
  for (const step of plan.steps) {
    if (!stepIds.has(step.id)) continue;
    // If moving an item failed, equipping and modding it will fail too.
    if ((step.group === 'Equip' || step.group === 'Armor tuning & mods') && (failedGroups.has('Move items') || failedGroups.has('Make room'))) {
      onResult({ id: step.id, ok: false, message: 'Skipped because an earlier move failed.' });
      continue;
    }
    let attempts = 0;
    for (;;) {
      try {
        await runStep(step, plan.membershipType);
        onResult({ id: step.id, ok: true });
        break;
      } catch (e) {
        const err = e as BungieActionError;
        if (err.errorStatus?.startsWith('Throttle') && attempts < 4) {
          attempts++;
          await sleep(Math.max(1, err.throttleSeconds || 1) * 1000);
          continue;
        }
        failedGroups.add(step.group);
        onResult({ id: step.id, ok: false, message: err.message });
        break;
      }
    }
    // Bungie throttles plug inserts; a short gap avoids most retries.
    await sleep(step.kind === 'socket' ? 600 : 150);
  }
}
