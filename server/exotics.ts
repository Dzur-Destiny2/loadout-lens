import { insightFor } from './clarity.js';
import type { Manifest } from './manifest.js';
import { exoticPerks } from './parts.js';

/**
 * Everything worth knowing about one exotic: its exotic perk (Bungie's text, plus Clarity's
 * Community Insights for what it really does), and for weapons the catalyst and what it adds.
 */
export interface ExoticInfo {
  perks: { hash: number; name: string; icon: string; bungie: string; insight?: string[] }[];
  catalyst?: {
    name: string;
    icon: string;
    adds: { name: string; text: string }[];
    /** On this copy: true = catalyst applied, false = empty socket, undefined = can't tell. */
    applied?: boolean;
  };
}

/** plugs: the sockets of the player's own copy, when there is one, for its Spirits (class items) and to see if the catalyst is in. */
export function exoticInfo(manifest: Manifest, itemHash: number, plugs?: number[]): ExoticInfo | undefined {
  const item = manifest.items[itemHash];
  if (!item || item.tier !== 'Exotic') return undefined;
  const perks = exoticPerks(manifest, itemHash, plugs)
    .map((h) => ({ h, d: manifest.items[h] }))
    .filter(({ d }) => d?.effect)
    .map(({ h, d }) => ({ hash: h, name: d.name, icon: d.icon, bungie: d.effect!, insight: insightFor(h) }));
  const c = item.catalyst;
  let applied: boolean | undefined;
  if (c && plugs?.length) {
    const names = plugs.map((h) => manifest.items[h]?.name ?? '');
    if (names.includes(c.name)) applied = true;
    else if (names.includes('Empty Catalyst Socket')) applied = false;
  }
  if (!perks.length && !c) return undefined;
  return { perks, catalyst: c ? { name: c.name, icon: c.icon, adds: c.perks, applied } : undefined };
}
