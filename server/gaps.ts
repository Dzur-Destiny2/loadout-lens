import { buildSynergy } from './checkup.js';
import type { Build, BuildItem } from './dim.js';
import type { Manifest } from './manifest.js';
import type { Synergy } from './synergy.js';

/** Something the linked build has and the player's closest version of it doesn't. */
export interface Gap {
  name: string;
  icon: string;
  text: string;
  /** Loops of the linked build that stop without it: keyword ids in order, and other gaps it takes to stop it. */
  stops: { loop: string[]; also: string[] }[];
}

/** What the player can put together, as worked out by compare(). */
export interface YourVersion {
  /** They have a character of the build's class. */
  character: boolean;
  /** One per weapon in the build, in the same order. `standIn` is the hash of the weapon used instead. */
  weapons: { missing: boolean; note?: string; standIn?: number }[];
  /** The plugs in each copy of the build's exotic armor they own. */
  exoticCopies: number[][];
  /** Pieces of each armor set in the best armor option, or nothing when no armor fits every slot. */
  setPieces?: Record<number, number>;
  subclassFound: boolean;
  /** Subclass choices of the build they haven't unlocked. */
  locked: number[];
}

const listAnd = (w: string[]) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`);

export function findGaps(build: Build, manifest: Manifest, linked: Synergy, setRequirements: Record<number, number>, you: YourVersion): Gap[] {
  const gaps: (Omit<Gap, 'stops'> & { keys: string[] })[] = [];
  const nameOf = (h: number) => manifest.items[h]?.name ?? '';
  const perksOf = (item: BuildItem) => linked.parts.filter((p) => p.key.startsWith(`x${item.hash}:`)).map((p) => p.key);

  build.weapons.forEach((w, i) => {
    if (you.weapons[i]?.missing) gaps.push({ name: w.name, icon: w.icon, text: you.weapons[i].note ?? "You don't own this.", keys: perksOf(w) });
  });

  const exotic = build.armor.find((a) => a.isExotic);
  if (exotic && !you.exoticCopies.length) {
    gaps.push({ name: exotic.name, icon: exotic.icon, text: "You don't own this, so your version has no exotic armor.", keys: perksOf(exotic) });
  } else if (exotic) {
    // An exotic class item rolls two Spirits, so owning one doesn't mean owning this one.
    const spirits = (exotic.plugs ?? []).filter((h) => /^Spirit of /.test(nameOf(h)));
    const lacking = you.exoticCopies.map((c) => spirits.filter((s) => !c.includes(s))).sort((a, b) => a.length - b.length)[0];
    if (lacking.length) gaps.push({ name: exotic.name, icon: exotic.icon, text: `Yours doesn't have ${listAnd(lacking.map(nameOf))}.`, keys: lacking.map((s) => `x${exotic.hash}:${s}`) });
  }

  if (!you.setPieces) gaps.push({ name: 'Armor', icon: '', text: "Your armor can't fill every slot of this build yet.", keys: [] });
  for (const [hash, need] of Object.entries(setRequirements)) {
    const set = manifest.sets[Number(hash)];
    if (!set || !you.setPieces) continue;
    const worn = you.setPieces[Number(hash)] ?? 0;
    const lost = set.perks.filter((p) => p.count <= need && p.count > worn);
    if (!lost.length) continue;
    gaps.push({
      name: `${set.name} set`,
      icon: build.armor.find((a) => a.setHash === Number(hash))?.icon ?? '',
      text: `Your version wears ${worn || 'none'} of the ${need} pieces, so you don't get ${listAnd(lost.map((p) => p.name || `the ${p.count}-piece bonus`))}.`,
      keys: lost.map((p) => `set${hash}:${p.count}`),
    });
  }

  const sub = build.subclass;
  if (!you.character) gaps.push({ name: build.className, icon: '', text: `You don't have a ${build.className} yet.`, keys: [] });
  else if (sub && !you.subclassFound) gaps.push({ name: sub.name, icon: manifest.items[sub.hash]?.icon ?? '', text: `Your ${build.className} doesn't have this subclass yet.`, keys: sub.plugs.map((p) => String(p.hash)) });
  else for (const p of sub?.plugs.filter((x) => you.locked.includes(x.hash)) ?? []) gaps.push({ name: p.name, icon: p.icon, text: 'Not unlocked yet.', keys: [String(p.hash)] });

  // A stand-in weapon can be another element, which can switch off a part that works in the linked build.
  if (you.weapons.some((w) => w.missing)) {
    const weapons = build.weapons.flatMap((w, i) => {
      const y = you.weapons[i];
      return !y?.missing ? [w] : y.standIn ? [{ ...w, hash: y.standIn, name: nameOf(y.standIn), isExotic: false }] : [];
    });
    const gone = new Set(gaps.flatMap((g) => g.keys));
    const before = new Set(linked.inactive.map((i) => `${i.part}|${i.what}`));
    const yours = buildSynergy({ ...build, weapons }, manifest, setRequirements, 'mine');
    for (const i of yours.inactive) {
      const part = yours.parts.find((p) => p.key === i.part);
      if (part && !gone.has(i.part) && !before.has(`${i.part}|${i.what}`)) gaps.push({ name: part.name, icon: part.icon, text: i.reason, keys: i.dead ? [i.part] : [] });
    }
  }

  // A loop stops when one of its steps has no part left to do it. Name the gap that stops it on its own;
  // when it takes several gaps together, the first one says which others.
  const out: Gap[] = gaps.map(({ keys, ...g }) => ({ ...g, stops: [] }));
  for (const { steps } of linked.loops) {
    const loop = steps.map((s) => s.from);
    const need = steps.filter((s) => s.parts.length && !s.rule);
    const alone = gaps.flatMap((g, i) => (need.some((s) => s.parts.every((k) => g.keys.includes(k))) ? [i] : []));
    for (const i of alone) out[i].stops.push({ loop, also: [] });
    if (alone.length) continue;
    const gone = new Set(gaps.flatMap((g) => g.keys));
    const step = need.find((s) => s.parts.every((k) => gone.has(k)));
    const who = gaps.flatMap((g, i) => (step?.parts.some((k) => g.keys.includes(k)) ? [i] : []));
    if (who.length) out[who[0]].stops.push({ loop, also: who.slice(1).map((i) => gaps[i].name) });
  }
  return out;
}
