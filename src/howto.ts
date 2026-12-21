/**
 * The "How do I…?" library: every how-to clip, reachable from anywhere in the app.
 * Clips here play with sample gear (real names, icons and costs from Bungie's data), so they work
 * signed out too. Inside the guide the same clips use the player's own armor instead.
 * Planned clips are listed as "coming soon" so testers can say which they want first.
 */
import type { Clip, ClipMod } from './clips.js';
import { saveLoadoutClip, socketClip, tradeClip } from './gearclips.js';
import { artifactClip, attunementClip, bannerClip, emoteClip, engramClip, fireteamClip, shaderClip, subclassClip, tuningClip, vaultFromCharacter, vaultInOrbit, type Look } from './flows.js';

export interface Samples {
  armor: ClipMod;
  grenadeMod: ClipMod;
  minorGrenadeMod: ClipMod;
  weaponsMod: ClipMod;
  minorWeaponsMod: ClipMod;
  firepower: ClipMod & { effect?: string; insight?: string[] };
  kickstart: ClipMod;
  /** Real icons for the menu walkthroughs (server/howto.ts). */
  look?: Look;
}

export interface HowTo {
  title: string;
  blurb: string;
  /** Builds the clip; absent for planned clips. */
  make?: (s: Samples) => Clip;
}

/** Armor 3.0 Tier 5 pieces hold 11 energy. */
const CAP = 11;

/**
 * Places to find people to play with. Checked 2026.12.19 through Discord's public invite lookup
 * (name, size, Partnered/Verified) and by opening the Bungie page.
 */
export const GROUP_LINKS: { name: string; url: string; blurb: string }[] = [
  { name: 'Destiny 2 LFG', url: 'https://discord.gg/d2lfg', blurb: 'The biggest Destiny Discord for finding a fireteam: raids, dungeons, PvP and more.' },
  { name: 'Destiny 2 (official)', url: 'https://discord.gg/destinygame', blurb: "Bungie's official Discord. News, help and looking-for-group channels." },
  { name: 'r/DestinyTheGame Discord', url: 'https://discord.gg/DestinyReddit', blurb: "The Reddit community's Discord, with looking-for-group channels." },
  { name: 'Find a clan on Bungie.net', url: 'https://www.bungie.net/7/en/Clan/Search', blurb: 'Search clans by platform, language and play style. Clans are the easiest way to get regular raid groups.' },
];

export const HOWTOS: HowTo[] = [
  {
    title: 'Add a mod to my armor',
    blurb: 'Open a piece of armor, pick an empty socket, and choose a mod. Shows how energy fills up.',
    make: (s) => socketClip({
      sample: true, slot: 'Arms', name: s.armor.name, icon: s.armor.icon, cap: CAP,
      done: [s.grenadeMod, s.firepower], mod: s.kickstart, pendingAfter: 0, look: s.look,
    }),
  },
  {
    title: 'Fit one more mod when I run out of energy',
    blurb: 'Swap a +10 stat mod for a +5 one to free up energy for another perk mod, like a third Firepower.',
    make: (s) => tradeClip({
      sample: true, slot: 'Arms', name: s.armor.name, icon: s.armor.icon, cap: CAP,
      stat: 'Weapons', tenCost: s.weaponsMod.energy, fiveCost: s.minorWeaponsMod.energy,
      others: [s.firepower, s.firepower], last: s.firepower,
    }),
  },
  { title: 'Use the Fireteam Finder', blurb: 'Find other players for raids, dungeons and anything else, right from the game.', make: () => fireteamClip() },
  {
    title: 'Save a loadout in game',
    blurb: 'Save your gear, subclass and artifact perks so one button puts it all back.',
    make: (s) => saveLoadoutClip({ sample: true, look: s.look }),
  },
  { title: 'Pick an artifact and its perks', blurb: 'Choose the artifact that fits your build, then fill its 3 tiers.', make: (s) => artifactClip(s.look) },
  { title: 'Change aspects and fragments', blurb: 'Open your subclass and swap what it does.', make: (s) => subclassClip(s.look) },
  { title: 'Use a tuning slot', blurb: 'Trade a few points of one stat for another on Tier 5 armor, or balance the lowest ones.', make: (s) => tuningClip(s.look) },
  { title: 'Open my vault from the Character screen', blurb: 'Store gear fast in vault mode, or open the full vault and filter it.', make: (s) => vaultFromCharacter(s.look) },
  { title: 'Open my vault in Orbit', blurb: 'Reach your vault from Orbit, between activities, and clear out what you never use.', make: (s) => vaultInOrbit(s.look) },
  { title: 'Change my attunement', blurb: 'Raise the drop chance of one item from an activity.', make: (s) => attunementClip(s.look) },
  { title: 'Find what I unpacked from an engram', blurb: 'Where new gear lands after you open it, and how to find it in your inventory.', make: (s) => engramClip(s.look) },
  { title: 'Change my shaders', blurb: 'Recolor your armor and weapons.', make: (s) => shaderClip(s.look) },
  { title: 'Change my emotes', blurb: 'Pick which emotes are on your quick-select wheel.', make: (s) => emoteClip(s.look) },
  { title: 'Change which stats show on my banner', blurb: 'Choose what other players see on your banner.', make: (s) => bannerClip(s.look) },
];
