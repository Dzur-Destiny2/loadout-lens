import type { Element, Manifest } from './manifest.js';
import { weaponType, type Context, type Part } from './synergy.js';

/**
 * Turns plugs and items into synergy "parts", and links each kind to the matching tab of the
 * Destiny Data Compendium (Pip1n's community spreadsheet of in-game numbers). The compendium's
 * author has turned off downloads, so we link to it rather than copying its data.
 */

const DDC = 'https://docs.google.com/spreadsheets/d/1WaxvbLx7UoSZaBqdFr1u32F2uWVLo-CJunJB4nlGUE4/edit';
const TABS = {
  'Weapon Perks': 1662574278,
  'Armor Perks': 1287885342,
  'Artifact Perks': 473308249,
  'Armor Mods': 1934379638,
  Arc: 618967225,
  Solar: 1186062409,
  Void: 1907852650,
  Stasis: 1088259962,
  Strand: 1870531554,
  Prismatic: 1918152785,
  'Exotic Class': 20898389,
  'Class Abilities': 527596209,
  'Exotic Weapons': 441434520,
  'Exotic Armors': 1500097863,
  'Game Mechanics': 1800463143,
} as const;
export type CompendiumTab = keyof typeof TABS;

export const COMPENDIUM_HOME = DDC;
export function compendiumLink(tab: CompendiumTab): string {
  return `${DDC}?gid=${TABS[tab]}#gid=${TABS[tab]}`;
}

const ELEMENT_TAB: Record<string, CompendiumTab> = {
  arc: 'Arc',
  solar: 'Solar',
  void: 'Void',
  stasis: 'Stasis',
  strand: 'Strand',
  prism: 'Prismatic',
};

const SUBCLASS_KIND: [RegExp, string][] = [
  [/\.(aspects|totems)$/, 'Aspect'],
  [/\.(fragments|trinkets)$/, 'Fragment'],
  [/\.supers$/, 'Super'],
  [/\.(grenades|prism_grenade)$/, 'Grenade'],
  [/\.melee$/, 'Melee'],
  [/\.class_abilities$/, 'Class ability'],
  [/\.movement$/, 'Jump'],
  [/\.transcendence$/, 'Transcendence'],
];

/** A part for a plug (subclass choice, armor mod, artifact perk, weapon perk); undefined for empty sockets. */
export function plugPart(manifest: Manifest, hash: number, kindOverride?: string): Part | undefined {
  const d = manifest.items[hash];
  if (!d || !d.effect || /^(Empty|Locked|Deprecated)\b/.test(d.name)) return undefined;
  const cat = d.plugCategory ?? '';
  let kind = kindOverride ?? '';
  let tab: CompendiumTab | undefined;
  const sub = SUBCLASS_KIND.find(([re]) => re.test(cat));
  if (sub) {
    kind ||= sub[1];
    tab = sub[1] === 'Class ability' ? 'Class Abilities' : ELEMENT_TAB[cat.match(/\.(arc|solar|void|stasis|strand|prism)\./)?.[1] ?? ''];
  } else if (cat.startsWith('enhancements.v2_general') || cat.includes('armor_tiering')) {
    return undefined; // stat mods and tuning only move numbers; they have no synergy text
  } else if (cat.startsWith('enhancements.')) {
    kind ||= 'Armor mod';
    tab = 'Armor Mods';
  } else if (cat === 'artifact_perks') {
    kind ||= 'Artifact perk';
    tab = 'Artifact Perks';
  } else if (cat === 'frames' || cat === 'origins' || cat === 'intrinsics') {
    kind ||= 'Weapon perk';
    tab = 'Weapon Perks';
  } else {
    return undefined;
  }
  return { key: String(hash), hash, name: d.name, icon: d.icon, kind, text: d.effect, count: 1, link: tab && compendiumLink(tab) };
}

/**
 * The perks an exotic really has. An exotic class item rolls two Spirits, and Bungie's item record only
 * lists two sample ones, so those come from the sockets of the player's own copy. No sockets: none shown.
 */
export function exoticPerks(manifest: Manifest, itemHash: number, sockets?: (number | null | undefined)[]): number[] {
  const isSpirit = (h: number) => /^Spirit of /.test(manifest.items[h]?.name ?? '');
  const list = manifest.items[itemHash]?.intrinsics ?? [];
  return list.some(isSpirit) ? (sockets ?? []).filter((h): h is number => !!h && isSpirit(h)) : list;
}

/** The exotic perk of an exotic armor piece or weapon, named after the item. `sockets`: see exoticPerks. */
export function exoticPart(manifest: Manifest, itemHash: number, sockets?: (number | null | undefined)[]): Part[] {
  const item = manifest.items[itemHash];
  if (!item?.intrinsics?.length) return [];
  const isWeapon = item.itemType === 3;
  const isClassItem = /class item|cloak|bond|mark/i.test(item.typeName);
  const tab: CompendiumTab = isWeapon ? 'Exotic Weapons' : isClassItem ? 'Exotic Class' : 'Exotic Armors';
  return exoticPerks(manifest, itemHash, sockets).flatMap((h) => {
    const d = manifest.items[h];
    if (!d?.effect) return [];
    return [{
      key: `x${itemHash}:${h}`,
      hash: itemHash,
      name: d.name && d.name !== item.name ? `${item.name}: ${d.name}` : item.name,
      icon: item.icon,
      kind: isWeapon ? 'Exotic weapon' : 'Exotic armor',
      text: d.effect,
      count: 1,
      link: compendiumLink(tab),
    }];
  });
}

/** Set bonus perks that are switched on by wearing `have` pieces of a set. */
export function setParts(manifest: Manifest, setHash: number, have: number, icon: string): Part[] {
  const set = manifest.sets[setHash];
  if (!set) return [];
  return set.perks
    .filter((p) => p.count <= have && p.description)
    .map((p) => ({
      key: `set${setHash}:${p.count}`,
      hash: setHash,
      name: p.name || `${set.name} (${p.count} pieces)`,
      icon,
      kind: `Set bonus: ${set.name}, ${p.count} pieces`,
      text: p.description,
      count: 1,
      link: compendiumLink('Armor Perks'),
    }));
}

// ---------- Element context (which grenade and weapon elements the setup has)

let stemCache: { version: string; stems: string[] } | undefined;

/** First words of every "X Grenade", lowercase, e.g. "magnetic", "fusion". Element names are left out. */
function grenadeStems(manifest: Manifest): string[] {
  if (stemCache?.version === manifest.version) return stemCache.stems;
  const stems = new Set<string>();
  for (const d of Object.values(manifest.items)) {
    if (/\.grenades$/.test(d.plugCategory ?? '') && / Grenade$/.test(d.name)) stems.add(d.name.toLowerCase().replace(/ grenade$/, ''));
  }
  for (const e of ['arc', 'solar', 'void', 'stasis', 'strand']) stems.delete(e);
  stemCache = { version: manifest.version, stems: [...stems] };
  return stemCache.stems;
}

/** The grenade among subclass plugs (not the Transcendence grenade). */
export function grenadeOf(manifest: Manifest, plugs: number[]): number | undefined {
  return plugs.find((h) => /\.grenades$/.test(manifest.items[h]?.plugCategory ?? ''));
}

/** weaponHashes: pass only when every weapon slot is known, or element checks on weapons are skipped. */
export function elementContext(manifest: Manifest, grenadeHash: number | undefined, weaponHashes?: number[], subclassPlugs?: number[]): Context {
  const g = grenadeHash ? manifest.items[grenadeHash] : undefined;
  // Prismatic: Transcendence swaps in a two-element grenade (e.g. Freezing Singularity is Void and Stasis).
  const cls = g?.plugCategory?.match(/^(\w+)\.prism\.grenades$/)?.[1];
  const tg = cls ? Object.values(manifest.items).find((d) => d.plugCategory === `${cls}.prism.prism_grenade` && d.effect) : undefined;
  const tElements = [...new Set([...(tg?.effect ?? '').matchAll(/\[(Arc|Solar|Void|Stasis|Strand)\]/g)].map((m) => m[1].toLowerCase() as Element))];
  const weapons = weaponHashes?.map((h) => manifest.items[h]?.element).filter((e): e is Element => !!e);
  return {
    grenade: g ? { name: g.name, element: g.element, transcendence: tg && tElements.length ? { name: tg.name, elements: tElements } : undefined } : undefined,
    weapons: weapons && weapons.length === weaponHashes!.length ? weapons : undefined,
    weaponTypes: weaponHashes?.map((h) => weaponType(manifest.items[h]?.typeName ?? '')),
    grenadeStems: grenadeStems(manifest),
    abilities: [...new Set((subclassPlugs ?? []).map((h) => manifest.items[h]?.element).filter((e): e is Element => !!e))],
    superElement: (subclassPlugs ?? []).map((h) => manifest.items[h]).find((d) => /\.supers$/.test(d?.plugCategory ?? ''))?.element,
  };
}
