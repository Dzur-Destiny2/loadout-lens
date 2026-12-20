/**
 * The "How do I…?" library: every how-to clip, reachable from anywhere in the app.
 * Clips here play with sample gear (real names, icons and costs from Bungie's data), so they work
 * signed out too. Inside the guide the same clips use the player's own armor instead.
 * Planned clips are listed as "coming soon" so testers can say which they want first.
 */
import { socketClip, tradeClip, type ClipMod } from './clips.js';

export interface Samples {
  armor: ClipMod;
  grenadeMod: ClipMod;
  minorGrenadeMod: ClipMod;
  firepower: ClipMod & { effect?: string };
  kickstart: ClipMod;
}

export interface HowTo {
  title: string;
  blurb: string;
  /** Builds the clip; absent for planned clips. */
  make?: (s: Samples) => ReturnType<typeof socketClip>;
}

/** Armor 3.0 Tier 5 pieces hold 11 energy. */
const CAP = 11;

export const HOWTOS: HowTo[] = [
  {
    title: 'Add a mod to my armor',
    blurb: 'Open a piece of armor, pick an empty socket, and choose a mod. Shows how energy fills up.',
    make: (s) => socketClip({
      sample: true, slot: 'Arms', name: s.armor.name, icon: s.armor.icon, cap: CAP,
      done: [s.grenadeMod, s.firepower], mod: s.kickstart, pendingAfter: 0,
    }),
  },
  {
    title: 'Fit one more mod when I run out of energy',
    blurb: 'Swap a +10 stat mod for a +5 one to free up energy for another perk mod.',
    make: (s) => tradeClip({
      sample: true, slot: 'Arms', name: s.armor.name, icon: s.armor.icon, cap: CAP,
      stat: 'Grenade', tenCost: s.grenadeMod.energy, fiveCost: s.minorGrenadeMod.energy,
      others: [s.firepower, s.firepower], last: s.firepower,
    }),
  },
  { title: 'Save a loadout in game', blurb: 'Save your gear, subclass and artifact perks so one button puts it all back.' },
  { title: 'Pick an artifact and its perks', blurb: 'Choose the artifact that fits your build, then fill its 3 tiers.' },
  { title: 'Change aspects and fragments', blurb: 'Open your subclass and swap what it does.' },
  { title: 'Use tuning and artifice slots', blurb: 'Move stat points around on Tier 5 and artifice armor.' },
];
