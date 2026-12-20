/**
 * Confirmed interactions: what a part really makes and needs, in our own words.
 *
 * Reading Bungie's descriptions (synergy.ts read()) gets some wordings backwards, for example
 * "fires slowing projectiles" read as needing Slow. A row here wins over the reader for that part.
 * Only add a row the owner has confirmed. Ideas from research go in the private notes first, for
 * the owner to approve. Every row is checked by interactions.test.ts.
 *
 * Interactions, not numbers: say what each part makes and needs, not how much or how often.
 */

export interface Interaction {
  /** In-game name. For an exotic armor piece or weapon, the item's name (e.g. "Getaway Artist"). */
  name: string;
  /** Keyword ids (synergy.ts KEYWORDS) it makes. Replaces what the reader found. */
  makes: string[];
  /** Keyword ids it needs or is triggered by. Replaces what the reader found. */
  uses: string[];
  /**
   * What happens only while your Super is active. Kept out of "What feeds what" and the loops,
   * and shown in its own "While your Super is active" section.
   */
  superOnly?: string;
  /** Who confirmed it and when. */
  source: string;
}

export const INTERACTIONS: Interaction[] = [
  {
    name: 'Song of Flame',
    makes: [],
    uses: [],
    superOnly:
      'You are Radiant and your Solar and Kinetic weapons scorch, only while Song of Flame is active. Your grenade becomes the Super\'s flame wisp while it lasts, so you can\'t eat your grenade with Getaway Artist to become Amplified and make an Arc Soul until it ends. Outside the Super you need another way to be Radiant, such as Facet of Dawn on Prismatic.',
    source: 'Jason, 2026.12.20',
  },
  {
    name: 'Bleak Watcher',
    // Turns your grenade into a Stasis turret. Its shots slow targets; enough of them freeze.
    // Its kills still count as grenade kills, so grenade-kill perks (Echo of Instability, Facet of
    // Mending, Facet of Bravery, Ember of Resolve) keep working: it stays a user of your grenade.
    makes: ['slow', 'freeze'],
    uses: ['grenade'],
    source: 'Jason, 2026.12.20',
  },
  {
    name: 'Getaway Artist',
    // With an Arc grenade: eat the grenade to make an Arc Soul and become Amplified.
    makes: ['amplified'],
    uses: ['grenade'],
    source: 'Jason, 2026.12.19 and 2026.12.20',
  },
  {
    name: 'Feed the Void',
    // Any ability final blow gives Devour. On Prismatic that includes kills by your Arc Soul.
    makes: ['devour'],
    uses: ['ability'],
    source: 'Jason, 2026.12.19',
  },
  {
    name: 'Facet of Dawn',
    // Powered melee hits make you Radiant: the Prismatic way to be Radiant outside a Super.
    makes: ['radiant'],
    uses: ['melee'],
    source: 'Jason, 2026.12.20',
  },
  {
    name: 'Ascension',
    // Spends class ability energy in the air: jolts targets and makes you and nearby allies Amplified.
    makes: ['jolt', 'amplified'],
    uses: ['classAbility'],
    source: 'Jason, 2026.12.20',
  },
  {
    name: 'Lightning Surge',
    // "Slide lock": slide, then charged melee to blink forward. Jolts targets, makes you Amplified and
    // gives Bolt Charge. Warlock, Arc or Prismatic.
    makes: ['jolt', 'amplified', 'boltCharge'],
    uses: ['melee'],
    source: 'Jason, 2026.12.20',
  },
  {
    name: 'Spark of Frequency',
    // Makes no Bolt Charge by itself. While Amplified you get more Bolt Charge from your other sources.
    // Its melee-hit reload boost is a small detail, so it is not a link.
    makes: [],
    uses: ['amplified', 'boltCharge'],
    source: 'Jason, 2026.12.20',
  },
  {
    name: 'Spark of Discharge',
    // Arc weapon kills make Ionic Traces, and picking them up gives Bolt Charge. It is a source of
    // Ionic Traces, not something that waits on another part's traces.
    makes: ['ionicTrace', 'boltCharge'],
    uses: ['weapons'],
    source: 'Jason, 2026.12.20',
  },
];

const byName = new Map(INTERACTIONS.map((i) => [i.name, i]));

/** The confirmed row for a part. Exotic parts are named "Item: Perk", so they match on the item. */
export function interactionFor(partName: string): Interaction | undefined {
  return byName.get(partName) ?? byName.get(partName.split(':')[0].trim());
}
