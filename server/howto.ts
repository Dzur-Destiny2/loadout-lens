/**
 * Real icons for the how-to clips, from Bungie's item database (the same data the rest of the app
 * shows). Icons are linked from bungie.net, never copied into this project. If one is missing the
 * clip draws a plain shape instead, so this can be switched off without breaking anything.
 */
import type { Manifest } from './manifest.js';

/** Items named in the in-game recording the clips were checked against. */
const ICONS = {
  stormcaller: 1751782730, dawnblade: 3481861797, voidwalker: 2849050827, shadebinder: 3291545503, broodweaver: 4204413574, prismatic: 3893112950,
  arcSoul: 1293395731, lightningSurge: 1293395730, ionicSentry: 1293395728,
  healingRift: 25156515, flashbang: 2909720723, stormGrenade: 2481624867, chaosReach: 1081893461,
  frag1: 1727069364, frag2: 1727069363, frag3: 1727069362, frag4: 1727069374, frag5: 1727069366,
  kinetic: 2560370239, energy: 1852863732, power: 3605603507, edgeTransit: 218335759, forbearance: 568611921,
  ceramicAlloy: 1087971715, jellyJelly: 1319047143, fightingColors: 4095784502,
  emblem: 723818649, finisher: 3298761640, ship: 1750509737, ghost: 16887713, sparrow: 8364896, transmat: 5202906,
  ornament: 3519301807, brightEngram: 3215463713, evEngram: 1968811824,
  attOnslaught: 1451828077, attDistortions: 4042263467, attPinnacle: 1799954623, attArena: 73341460,
  tuneBalanced: 3122197216, tuneMelee: 691392383, emote: 1153955185,
} as const;

export type IconKey = keyof typeof ICONS | 'tuneHealth';

export interface Look {
  icons: Partial<Record<IconKey, string>>;
  /** Helmet, arms, chest, legs, class item. */
  armor: string[];
  weapons: string[];
  shaders: string[];
  emotes: string[];
  artifacts: { name: string; icon: string }[];
  /** The artifact the clip opens: its name, icon, slots per tier and perks per tier. */
  artifact?: { name: string; icon: string; slots: number[]; perks: { name: string; icon: string }[][] };
}

let cache: { version: string; look: Look } | undefined;

export function howtoLook(m: Manifest): Look {
  if (cache?.version === m.version) return cache.look;
  const all = Object.values(m.items);
  const icon = (h: number) => m.items[h]?.icon || '';
  const icons: Look['icons'] = Object.fromEntries(Object.entries(ICONS).map(([k, h]) => [k, icon(h)]).filter(([, v]) => v));
  const health = all.find((d) => d.name === '+Weapons / -Health' && d.icon);
  if (health) icons.tuneHealth = health.icon;
  const firstIcons = (keep: (d: (typeof all)[number]) => boolean, n: number) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const d of all) {
      if (out.length >= n) break;
      if (!d.icon || seen.has(d.name) || !keep(d)) continue;
      seen.add(d.name);
      out.push(d.icon);
    }
    return out;
  };
  const piece = (type: string) => all.find((d) => d.itemType === 2 && d.classType === 2 && d.name.startsWith('Thriving Survivor') && d.typeName === type)?.icon ?? '';
  const t = m.artifacts?.find((a) => a.name === 'Tablet of Ruin') ?? m.artifacts?.[0];
  const look: Look = {
    icons,
    armor: ['Helmet', 'Gauntlets', 'Chest Armor', 'Leg Armor', 'Warlock Bond'].map(piece),
    weapons: firstIcons((d) => d.itemType === 3 && d.tier === 'Legendary', 60),
    shaders: firstIcons((d) => d.typeName === 'Shader', 36),
    emotes: firstIcons((d) => /^(Multiplayer )?Emote$/.test(d.typeName), 40),
    artifacts: (m.artifacts ?? []).map((a) => ({ name: a.name, icon: a.icon })),
    artifact: t && {
      name: t.name,
      icon: t.icon,
      slots: t.tiers.map((x) => x.slots),
      perks: t.tiers.map((x) => x.perks.map((h) => ({ name: m.items[h]?.name ?? '', icon: icon(h) }))),
    },
  };
  cache = { version: m.version, look };
  return look;
}
