import { ELEMENT_LABEL, STAT_KEYS, STAT_LABEL, type Element, type StatKey } from './manifest.js';
import { interactionFor, NO_GRENADE, superExoticFor } from './interactions.js';

/**
 * Reads Bungie's own perk text and works out what each part of a setup needs and what it
 * produces (Orbs of Power, jolt, grenade energy, Woven Mail, ...). Linking producers to
 * consumers shows why a build works: its loops ("grenades -> Orbs -> grenade energy"),
 * what feeds what, and anything that is waiting on something nothing provides.
 *
 * Text is split into sentences. In each sentence the part before the action verb is the
 * trigger ("Defeating a jolted target ...") and the rest is the result ("... creates an Ionic Trace").
 */

export interface Part {
  /** Unique key; the same mod twice is one part with count 2. */
  key: string;
  hash: number;
  name: string;
  icon: string;
  /** "Aspect", "Fragment", "Armor mod", "Artifact perk", "Exotic armor", "Set bonus", ... */
  kind: string;
  text: string;
  count: number;
  /** Where the Data Compendium covers this kind of thing. */
  link?: string;
}

export interface PartInfo extends Omit<Part, 'text'> {
  uses: string[];
  makes: string[];
  /**
   * What it makes comes from your Super: a Super itself, or a part that only Super kills trigger
   * (Ember of Combustion, Thread of Binding). It feeds the build, but a Super isn't guaranteed to
   * make it, so "What feeds what" says so.
   */
  fromSuper?: boolean;
}

/** What the setup has equipped, so text that only applies to another element can be switched off. */
export interface Context {
  grenade?: { name: string; element?: Element; /** Prismatic: the Transcendence grenade swapped in while Transcendent. */ transcendence?: { name: string; elements: Element[] } };
  /** Elements of the equipped weapons. Leave out when the weapons are not all known. */
  weapons?: Element[];
  /** Types of the equipped weapons, as perks name them (see weaponType). Leave out when not all known. */
  weaponTypes?: string[];
  /** Elements of the equipped grenade, melee, Super and aspects (Prismatic ones by their home subclass). */
  abilities?: Element[];
  /** Lowercase first words of every "X Grenade" in the game, for lists like "Arc Flux, Magnetic, and Fusion Grenades". */
  grenadeStems?: string[];
  /** Element of the equipped Super (Prismatic ones by their home subclass). */
  superElement?: Element;
  /** Names of other things equipped that are not parts, such as an exotic class item's Spirit perks. For pairings. */
  equipped?: string[];
  /** Whose gear this is, for wording: the player's own, or a creator's build. */
  whose?: 'mine' | 'build';
}

/** Part of a part's text that does nothing with this setup. */
export interface Inactive {
  part: string;
  what: 'grenade' | 'weapon' | 'super';
  /** What it works with, e.g. ["Void", "Arc"], ["Magnetic", "Fusion"] or, with `types`, ["Grenade Launcher"]. */
  wants: string[];
  /** `wants` are weapon types, not elements. */
  types?: true;
  reason: string;
  /** Nothing useful is left: the whole part does nothing here. */
  dead: boolean;
}

export type DamageKind = 'empower' | 'debuff' | 'surge';
export interface DamageGroup { id: DamageKind; label: string; help: string; parts: string[] }

export interface KeywordInfo {
  id: string;
  label: string;
  help: string;
  makers: string[];
  /** Keywords that make this by a game rule, not a perk (Orbs of Power give Armor Charge). */
  sources: string[];
  users: string[];
}

/** Parts with nothing in the setup to set them off. */
export interface Waiting {
  /** What would set them off. */
  needs: { id: string; label: string }[];
  /** They need all of `needs`. Otherwise any one is enough. */
  all: boolean;
  users: string[];
  /** From the confirmed list. False means the text reader worked it out, so it may be wrong: say so, and never call it a Fix. */
  confirmed: boolean;
}

export interface LoopStep {
  from: string;
  to: string;
  /** Part keys that turn "from" into "to". */
  parts: string[];
  /** A built-in game rule instead of a part (e.g. Orbs of Power give Super energy). */
  rule?: string;
}

export interface Synergy {
  parts: PartInfo[];
  keywords: KeywordInfo[];
  loops: { steps: LoopStep[] }[];
  /** Parts waiting on something nothing else in the setup makes. */
  missing: Waiting[];
  /** Parts that get better with a stat (e.g. "scaled by your Grenade stat"). */
  stats: { stat: StatKey; parts: string[] }[];
  /** Plain names and one-line help for every keyword id used above. */
  labels: Record<string, { label: string; help: string }>;
  /** Parts (or parts of them) that need a different grenade or weapon element. */
  inactive: Inactive[];
  /** The three kinds of damage boost and which parts give each. */
  damage: DamageGroup[];
  /** What a Super does only while it is active (from the confirmed interactions list). */
  superActive: { part: string; text: string }[];
  /** Exotics that pair well with a part (confirmed list), and which of them are equipped. */
  pairs: { part: string; with: string[]; have: string[] }[];
  /** Things worth telling about a part that aren't links (confirmed list, and what still works with Grapple). */
  notes: { part: string; text: string }[];
}

interface Keyword {
  id: string;
  label: string;
  re: RegExp;
  help: string;
  /** Always available (you always have grenades and guns), so never "missing". */
  free?: boolean;
  /** Group keywords are satisfied by any of their members. */
  members?: string[];
  ability?: boolean;
}

const DEBUFFS = ['scorch', 'jolt', 'blind', 'weaken', 'suppress', 'volatile', 'slow', 'freeze', 'shatter', 'unravel', 'sever', 'suspend'];
const DARKNESS_DEBUFFS = ['slow', 'freeze', 'shatter', 'unravel', 'sever', 'suspend'];
// Volatile Rounds and Unraveling Rounds are not here: they put a debuff on the target, not a buff on you (Jason, 2026.12.23).
const BUFFS = ['amplified', 'boltCharge', 'radiant', 'restoration', 'cure', 'wovenMail', 'frostArmor', 'overshield', 'invisibility', 'devour'];
/** The element of each buff and debuff, as in Bungie's keyword list. */
const EFFECT_ELEMENT: Record<string, Element> = {
  amplified: 'arc', boltCharge: 'arc', jolt: 'arc', blind: 'arc',
  radiant: 'solar', restoration: 'solar', cure: 'solar', scorch: 'solar',
  overshield: 'void', invisibility: 'void', devour: 'void', weaken: 'void', suppress: 'void', volatile: 'void',
  frostArmor: 'stasis', slow: 'stasis', freeze: 'stasis', shatter: 'stasis',
  wovenMail: 'strand', unravel: 'strand', sever: 'strand', suspend: 'strand',
};
const ofElement = (ids: string[], ...els: Element[]) => ids.filter((i) => els.includes(EFFECT_ELEMENT[i]));
/** "While you have a Void elemental buff", "Arc debuffed targets": only that element's effects count, not any buff. */
const ELEMENT_EFFECTS: Keyword[] = (Object.entries(ELEMENT_LABEL) as [Element, string][]).filter(([el]) => ofElement(BUFFS, el).length).flatMap(([el, label]) => [
  { id: `${el}Buff`, label: `${label} buffs`, re: new RegExp(`\\b${el} (?:elemental )?buffs?`, 'g'), help: `Any ${label} effect that helps you.`, members: ofElement(BUFFS, el) },
  { id: `${el}Debuff`, label: `${label} debuffs`, re: new RegExp(`\\b${el} (?:elemental )?debuff(?:s|ed)?`, 'g'), help: `Any ${label} effect on enemies.`, members: ofElement(DEBUFFS, el) },
]);
const PICKUPS = ['ionicTrace', 'firesprite', 'voidBreach', 'stasisShard', 'tangle'];

/** Order matters: longer phrases are matched (and blanked out) before the words inside them. */
const KEYWORDS: Keyword[] = [
  { id: 'unravelingRounds', label: 'Unraveling Rounds', re: /unraveling rounds/g, help: 'Your Strand weapon hits unravel enemies.' },
  { id: 'volatileRounds', label: 'Volatile Rounds', re: /volatile rounds/g, help: 'Your Void weapon hits make enemies volatile.' },
  { id: 'boltCharge', label: 'Bolt Charge', re: /bolt charges?/g, help: 'Arc stacks. When full, your next hit calls down a lightning strike.' },
  { id: 'armorCharge', label: 'Armor Charge', re: /armor charges?/g, help: 'Stacks you build up (shown near your health). Some mods give a bonus while you have it, or spend it for an effect.' },
  { id: 'wovenMail', label: 'Woven Mail', re: /woven mail/g, help: 'Strand buff: you take less damage.' },
  { id: 'frostArmor', label: 'Frost Armor', re: /frost armor/g, help: 'Stasis stacks that reduce the damage you take.' },
  { id: 'ionicTrace', label: 'Ionic Traces', re: /ionic traces?/g, help: 'Arc pickup that flies to you and gives ability energy.' },
  { id: 'voidBreach', label: 'Void Breaches', re: /void breach(?:es)?/g, help: 'Void pickup that gives grenade energy.' },
  { id: 'stasisShard', label: 'Stasis Shards', re: /stasis shards?/g, help: 'Stasis pickup that gives melee energy.' },
  { id: 'stasisCrystal', label: 'Stasis crystals', re: /stasis crystals?|stasis lance/g, help: 'Ice crystals that freeze nearby enemies and can be shattered.' },
  { id: 'firesprite', label: 'Firesprites', re: /firesprites?/g, help: 'Solar pickup that gives grenade energy.' },
  { id: 'elementalPickup', label: 'Elemental pickups', re: /elemental pickups?/g, help: 'Firesprites, Void Breaches, Ionic Traces, Stasis Shards and Tangles.', members: PICKUPS },
  { id: 'orb', label: 'Orbs of Power', re: /orbs? of power/g, help: 'Small glowing pickups. They give Super energy, and many mods trigger when you pick one up.' },
  { id: 'darknessDebuff', label: 'Darkness debuffs', re: /darkness debuffs?|(?:stasis|strand) (?:or|and) (?:stasis|strand) debuff(?:s|ed)?/g, help: 'Stasis and Strand effects on enemies: slow, freeze, sever, suspend, unravel.', members: DARKNESS_DEBUFFS },
  { id: 'lightBuff', label: 'Arc, Solar or Void buffs', re: /arc, solar, or void buffs?/g, help: 'Radiant, Restoration, Amplified, Bolt Charge, Devour, Invisibility and Overshield.', members: ofElement(BUFFS, 'arc', 'solar', 'void') },
  ...ELEMENT_EFFECTS,
  { id: 'elementalBuff', label: 'Elemental buffs', re: /elemental buffs?/g, help: 'Any subclass buff on you: Radiant, Amplified, Woven Mail, Frost Armor, Restoration, Overshield and so on.', members: BUFFS },
  { id: 'elementalDebuff', label: 'Elemental debuffs', re: /elemental debuffs?|debuffs?/g, help: 'Any subclass effect on enemies: scorch, jolt, weaken, slow, sever and so on.', members: DEBUFFS },
  { id: 'transcendence', label: 'Transcendence', re: /transcenden\w*/g, help: 'Prismatic: a powered-up state with stronger abilities, charged by Light and Darkness kills.', free: true },
  { id: 'classAbility', label: 'Class ability', re: /class abilit(?:y|ies)|\brifts?\b|\bbarricades?\b|\bdodg(?:e|es|ing)\b/g, help: 'Your Rift, Barricade or Dodge.', free: true, ability: true },
  { id: 'grenade', label: 'Grenades', re: /\bgrenades?\b(?! launcher)/g, help: 'Your grenade ability.', free: true, ability: true },
  { id: 'melee', label: 'Melee', re: /\bmelee\b/g, help: 'Your melee ability.', free: true, ability: true },
  { id: 'super', label: 'Super', re: /\bsupers?\b/g, help: 'Your Super.', free: true, ability: true },
  { id: 'ability', label: 'Abilities', re: /\babilit(?:y|ies)\b/g, help: 'Any of your abilities.', free: true, ability: true },
  { id: 'finisher', label: 'Finishers', re: /\bfinish(?:er|ers|ing)\b/g, help: 'The special takedown on a low-health enemy.', free: true },
  { id: 'tangle', label: 'Tangles', re: /\btangles?\b/g, help: 'Strand ball you can shoot or throw to make it explode.' },
  { id: 'threadling', label: 'Threadlings', re: /threadlings?/g, help: 'Small Strand creatures that seek out and attack enemies.' },
  { id: 'amplified', label: 'Amplified', re: /\bamplified\b/g, help: 'Arc buff: you move faster and some Arc abilities get stronger.' },
  { id: 'radiant', label: 'Radiant', re: /\bradiant\b/g, help: 'Solar buff: more weapon damage.' },
  { id: 'restoration', label: 'Restoration', re: /\brestoration\b/g, help: 'Solar buff: heals you over time.' },
  { id: 'cure', label: 'Cure', re: /\bcure[sd]?\b/g, help: 'Solar: an instant burst of healing.' },
  { id: 'overshield', label: 'Overshield', re: /overshields?/g, help: 'Extra shield on top of your normal one.' },
  { id: 'invisibility', label: 'Invisibility', re: /invisib(?:le|ility)/g, help: 'Void: enemies lose track of you.' },
  { id: 'devour', label: 'Devour', re: /\bdevour\b/g, help: 'Void: defeating enemies heals you.' },
  { id: 'scorch', label: 'Scorch', re: /\bscorch(?:es|ed|ing)?\b|\bignit(?:e|es|ed|ion|ions)\b/g, help: 'Solar: burns enemies. Enough stacks make them ignite (explode).' },
  { id: 'jolt', label: 'Jolt', re: /\bjolt(?:s|ed|ing)?\b/g, help: 'Arc: hitting a jolted enemy sends chain lightning to enemies nearby.' },
  { id: 'blind', label: 'Blind', re: /\bblind(?:s|ed|ing)?\b/g, help: 'Arc: blinded enemies cannot see or fight back well.' },
  { id: 'weaken', label: 'Weaken', re: /\bweaken(?:s|ed|ing)?\b/g, help: 'Void: weakened enemies take more damage.' },
  { id: 'suppress', label: 'Suppress', re: /\bsuppress(?:es|ed|ing|ion)?\b/g, help: 'Void: suppressed enemies cannot use abilities.' },
  { id: 'volatile', label: 'Volatile', re: /\bvolatile\b/g, help: 'Void: volatile enemies explode when damaged.' },
  { id: 'slow', label: 'Slow', re: /\bslow(?:s|ed|ing)?\b/g, help: 'Stasis: slows enemies. Enough slow freezes them.' },
  { id: 'freeze', label: 'Freeze', re: /\bfreez(?:e|es|ing)\b|\bfrozen\b/g, help: 'Stasis: frozen enemies cannot move and can be shattered.' },
  { id: 'shatter', label: 'Shatter', re: /\bshatter\w*/g, help: 'Stasis: breaking frozen enemies or crystals causes a damaging burst.' },
  { id: 'unravel', label: 'Unravel', re: /\bunravel(?:s|ed|ing)?\b/g, help: 'Strand: hitting an unraveled enemy sends out damaging threads.' },
  { id: 'sever', label: 'Sever', re: /\bsever(?:s|ed|ing)?\b/g, help: 'Strand: severed enemies deal less damage.' },
  { id: 'suspend', label: 'Suspend', re: /\bsuspend(?:s|ed|ing)?\b/g, help: 'Strand: lifts enemies into the air, helpless.' },
  { id: 'weapons', label: 'Weapon kills', re: /\bweapons?\b|\brounds\b|precision (?:hits|final blows)/g, help: 'Your guns.', free: true },
];
const KW = new Map(KEYWORDS.map((k) => [k.id, k]));

/** Game rules that link things without any perk: shown in loops as "game rule". */
const RULES: { from: string; to: string; rule: string }[] = [
  { from: 'orb', to: 'super', rule: 'Orbs of Power always give Super energy' },
  { from: 'unravelingRounds', to: 'unravel', rule: 'Unraveling Rounds unravel the enemies they hit' },
  { from: 'volatileRounds', to: 'volatile', rule: 'Volatile Rounds make the enemies they hit volatile' },
  { from: 'orb', to: 'armorCharge', rule: 'Picking up an Orb of Power gives Armor Charge when you wear a mod that uses it' },
  { from: 'ionicTrace', to: 'ability', rule: 'Ionic Traces give ability energy' },
  { from: 'firesprite', to: 'grenade', rule: 'Firesprites give grenade energy' },
  { from: 'voidBreach', to: 'grenade', rule: 'Void Breaches give grenade energy' },
  { from: 'stasisShard', to: 'melee', rule: 'Stasis Shards give melee energy' },
];

// Words that start the "result" half of a sentence.
const VERB = /\b(grant(?:s|ing)?|creat(?:es?|ing)|generat(?:es?|ing)|spawns?|makes?|causes?|reduc(?:es?|ing)|restor(?:es?|ing)|emits?|appl(?:y|ies)|gives?|gains?|increases?|replenish(?:es)?|summons?|(?:re)?weaves?|extends?|refunds?|recharges?|activate|tethers?|launch(?:es)?|releases?|detonates?|chains?|jolts?|scorch(?:es)?|weakens?|slows?|freezes?|suppress(?:es)?|severs?|unravels?|blinds?|suspends?|cures?|heals?|regenerates?|begins|jolting|scorching|weakening|slowing|freezing|suppressing|severing|unraveling|blinding|suspending)\b/g;
// "...embed in your target, unraveling them": an -ing debuff word is a result only right after a
// comma or "and". At the start ("Weakening a target grants ...") it is the trigger.
const DEBUFF_ING = /ing$/;
const RESULT_LEAD = /(?:,|\band)\s*$/;
// "Activate your class ability to ..." is a trigger, not a result.
const TRIGGER_USE = /^(?:activat\w*|cast\w*|using|use)\s+(?:your\s+)?(?:class ability|grenade|melee|super|rift|barricade|dodge|air move|finisher)/;
const PASSIVE = /\b(?:are|is|become|becomes)\s+(scorched|jolted|blinded|weakened|suppressed|volatile|slowed|frozen|severed|suspended|unraveled|amplified|radiant)\b/g;
const ENERGY = /(energy|cooldown|regenerat|recharg|restore|refund)/;
const CONNECTOR = /\b(each time|whenever|when|after|while|(?<!based )on)\b/;

function clean(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\s*:/g, '$1:')
    .replace(/\[[^\]]*\]\s*/g, '')
    .replace(/[+-]\d+\s+\w+\s*[▲▼]/g, '')
    .toLowerCase();
}

function keywordsIn(region: string): string[] {
  let s = region
    .replace(/\b(weapons?|health|class|grenade|super|melee) stat\b/g, ' ')
    .replace(/(?:your )?equipped super|super equipped/g, ' ');
  const found: string[] = [];
  for (const k of KEYWORDS) {
    k.re.lastIndex = 0;
    if (k.re.test(s)) {
      found.push(k.id);
      s = s.replace(k.re, (m) => ' '.repeat(m.length));
    }
  }
  return found;
}

/** The part of a sentence that sets it off, and what then happens. No result: the sentence has no verb we know. */
function halvesOf(sentence: string): { trigger: string; result?: string } {
  let trigger = '';
  let result = '';

  const lead = sentence.match(/^(while|when|whenever|after|if|each time|upon)\b([^,]*),(.*)$/);
  if (lead) {
    trigger = lead[2];
    result = lead[3];
  } else {
    let verbAt = -1;
    VERB.lastIndex = 0;
    for (let m = VERB.exec(sentence); m; m = VERB.exec(sentence)) {
      if (TRIGGER_USE.test(sentence.slice(m.index))) continue;
      if (DEBUFF_ING.test(m[1]) && !/^(?:creating|generating|granting|reducing|restoring)$/.test(m[1]) && !RESULT_LEAD.test(sentence.slice(0, m.index))) continue;
      verbAt = m.index;
      break;
    }
    const passive = sentence.search(PASSIVE);
    if (passive >= 0 && (verbAt < 0 || passive < verbAt)) verbAt = passive;
    if (verbAt < 0) return { trigger: sentence };
    trigger = sentence.slice(0, verbAt);
    result = sentence.slice(verbAt);
    const c = result.match(CONNECTOR);
    if (c && c.index! > 0) {
      trigger += ' ' + result.slice(c.index! + c[0].length);
      result = result.slice(0, c.index);
    }
  }
  return { trigger, result };
}

function readSentence(sentence: string): { uses: string[]; makes: string[] } {
  const { trigger, result } = halvesOf(sentence);
  const uses: string[] = keywordsIn(trigger);
  const makes: string[] = [];
  if (result === undefined) return { uses, makes };
  const spends = /consum|spend|expend/.test(result);
  for (const k of keywordsIn(result)) {
    const kw = KW.get(k)!;
    if (k === 'armorCharge' && spends) uses.push(k);
    else if (kw.ability && spends) uses.push(k);
    else if (kw.ability) {
      if (ENERGY.test(result)) makes.push(...(k === 'ability' ? ['grenade', 'melee', 'classAbility'] : [k]));
    } else if (k !== 'weapons' && k !== 'finisher') makes.push(k);
  }
  PASSIVE.lastIndex = 0;
  for (const m of sentence.matchAll(PASSIVE)) makes.push(...keywordsIn(m[1]));
  return { uses, makes };
}

/**
 * Things you hit are not things you need. "Increased damage to combatant shields, overshields,
 * vehicles, and constructs" (the Techsec set's Wrecker) names enemy targets, and "Constructs include
 * barricades, turrets, Stasis crystals..." only defines a word. Blank both before reading.
 */
const TARGET_NOUN = '(?:other |all )?(?:combatant |enemy |enemies\x27? )?(?:shields?|overshields?|vehicles?|constructs?|barricades?|turrets?|stasis crystals?|targets with (?:shields?|overshields?))';
const TARGETS = new RegExp(`\\b(?:to|against)\\s+(?:combatant|enemy|enemies|opposing|hostile)\\s+${TARGET_NOUN}(?:\\s*,\\s*(?:and\\s+|or\\s+)?${TARGET_NOUN}|\\s+(?:and|or)\\s+${TARGET_NOUN})*`, 'g');
function stripTargets(sentence: string): string {
  if (/^\s*[a-z][\w\s-]* include\b/.test(sentence)) return '';
  return sentence.replace(TARGETS, (m) => ' '.repeat(m.length));
}

/** What a part makes: the confirmed row if there is one, otherwise what the text reader finds. */
export function makesOf(name: string, text: string): { makes: string[]; confirmed: boolean } {
  const known = interactionFor(name);
  return known ? { makes: known.makes, confirmed: true } : { makes: read(text).makes, confirmed: false };
}

interface Off { what: 'grenade' | 'weapon' | 'super'; wants: string[]; types?: true }
type Gate = (clause: string) => Off | null;

/** "This shockwave can stun ...", "While active, ...": says more about the sentence before it, so it goes off with it. */
const FOLLOWS = /^\s*(?:this|these|while active|strong against|awards bonus progress)\b/;

export function read(text: string, gate?: Gate): { uses: string[]; makes: string[]; stats: StatKey[]; off: Off[]; activeMakes: number; live: number } {
  const t = clean(text);
  const uses = new Set<string>();
  const makes = new Set<string>();
  const off: Off[] = [];
  let wasOff = false;
  let activeMakes = 0;
  /** Sentences (or halves) that are not switched off. */
  let live = 0;
  for (const raw of t.split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = stripTargets(raw);
    // "Your Void grenades weaken targets, and your Arc grenades jolt targets": judge each half alone.
    const halves = sentence.split(/,\s*and\s+(?=your\s)/);
    const clauses = gate && halves.length > 1 && halves.every((c) => gate(c) || /grenades?|weapons?/.test(c)) ? halves : [sentence];
    for (const clause of clauses) {
      const g = gate?.(clause);
      if (g) off.push(g);
      if (g || (wasOff && FOLLOWS.test(clause))) {
        wasOff = true;
        continue;
      }
      if (clause.trim()) wasOff = false;
      if (clause.trim()) live++;
      const r = readSentence(clause.trim());
      r.uses.forEach((k) => uses.add(k));
      r.makes.forEach((k) => makes.add(k));
      activeMakes += r.makes.length;
    }
  }
  // Only text that grows WITH a stat ("damage increases with your Melee stat", "scaled by the
  // enhanced benefit of the Grenade stat"). "A bonus to your Class stat" (Class Font,
  // Radiolaria Breach) gives the stat, it doesn't scale with it.
  // Data Compendium, Armor Charge: picking up an Orb of Power gives the charge; Charged Up only raises
  // the maximum stacks. So "increases the maximum ... Armor Charges" needs charge, it doesn't make it.
  if (/\bmaximum\b[^.]*\barmor charges?\b/.test(t)) {
    makes.delete('armorCharge');
    uses.add('armorCharge');
  }
  const stats = STAT_KEYS.filter((k) => new RegExp(`\\b(?:increases? with|scaled? (?:by|with)|scales with|enhanced benefit of|based on) (?:the |your )?${k === 'weapons' ? 'weapons?' : k} stat\\b`).test(t));
  return { uses: [...uses], makes: [...makes], stats, off, activeMakes, live };
}

const EL = '(?:kinetic|arc|solar|void|stasis|strand)';
const EL_LIST = new RegExp(`\\b(${EL}(?:(?:,\\s*|,?\\s+(?:and|or)\\s+)${EL})*)\\s+(grenade|weapon)s?\\b`, 'g');
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const SUPER_NEEDS = new RegExp(`\\b(?:while|with) (?:you have )?an? (${EL}(?:\\s+or\\s+${EL})*) super (?:is )?equipped\\b`);

/** Named grenades right before "grenade(s)": "arc flux, magnetic, and fusion grenades" -> flux, magnetic, fusion. */
function namedGrenades(clause: string, stems: Set<string>): string[] {
  const out: string[] = [];
  for (const m of clause.matchAll(/\bgrenades?\b/g)) {
    const words = clause.slice(0, m.index).replace(/,/g, ' ').trim().split(/\s+/).reverse();
    const got: string[] = [];
    for (const w of words) {
      if (stems.has(w)) got.unshift(w);
      else if (!['and', 'or', 'arc', 'your', 'charged'].includes(w)) break;
    }
    out.push(...got);
  }
  return out;
}

// ---------- Weapon types ("Final blows with Machine Guns ...")

/** Longer names first: they are blanked before the names inside them. */
const WEAPON_TYPES = [
  'Linear Fusion Rifle', 'Auto Rifle', 'Bow', 'Fusion Rifle', 'Glaive', 'Grenade Launcher', 'Hand Cannon', 'Machine Gun',
  'Pulse Rifle', 'Rocket Launcher', 'Scout Rifle', 'Shotgun', 'Sidearm', 'Sniper Rifle', 'Submachine Gun', 'Sword', 'Trace Rifle',
];
const TYPE_RE = WEAPON_TYPES.map((name) => ({ name, re: new RegExp(`\\b${name === 'Sniper Rifle' ? 'sniper(?: rifle)?' : name.toLowerCase()}s?\\b(?: melee\\b)?`, 'g') }));

/** A weapon's type the way perks write it: Bungie calls the weapon a "Combat Bow" and perks say "Bow". */
export const weaponType = (typeName: string) => (typeName === 'Combat Bow' ? 'Bow' : typeName);

/** Weapon types a text names ("Your Hand Cannons ..." -> ["Hand Cannon"]), and the text with each one blanked to "#". */
export function typesIn(text: string): { types: string[]; rest: string } {
  let rest = text.toLowerCase();
  const types: string[] = [];
  for (const { name, re } of TYPE_RE) {
    const next = rest.replace(re, '#');
    if (next !== rest) types.push(name);
    rest = next;
  }
  return { types, rest };
}

/** Anything besides a weapon type that a perk can work with. */
const OTHER_WAY = /\b(?:melee|grenades?|abilit(?:y|ies)|finishers?|supers?|weapons?)\b/;

/**
 * The weapon types a sentence can't do without. None when there is another way in ("melee and Sword hits weaken
 * targets") or when something else gains from it too ("your weapons handle faster; Swords charge faster").
 */
function neededTypes(clause: string): string[] {
  const { trigger, result = '' } = halvesOf(clause);
  const t = typesIn(trigger);
  if (t.types.length) return OTHER_WAY.test(t.rest) ? [] : t.types;
  const halves = result.split(';').map(typesIn);
  return halves.every((h) => h.types.length && !OTHER_WAY.test(h.rest)) ? [...new Set(halves.flatMap((h) => h.types))] : [];
}

// ---------- Grapple (see NO_GRENADE)

/** Needs a grenade that hits, or that you throw. */
const GRENADE_HIT = /\b(?:damag\w*|hits?|hitting)\b[^.]*\b(?:with|from|by) (?:a |an |your )?grenades?\b|\bgrenade (?:hits?|damage|throw)|\bthrow\w* (?:a |an |your )?grenades?\b/;
/** Is set off by a grenade kill. */
const GRENADE_KILL = /\bgrenades? (?:final blows?|kills?)\b|\b(?:final blows?|kills?|defeat\w*)\b[^.]*\b(?:with|using) (?:a |an |your )?grenades?\b/;
export const isGrapple = (ctx: Context) => ctx.grenade?.name === NO_GRENADE.name;
/** How a part gets on with Grapple: 'hit' does nothing, 'kill' only works through the melee, the rest isn't affected. */
export function withGrapple(text: string): 'hit' | 'kill' | undefined {
  const t = clean(text);
  return GRENADE_KILL.test(t) ? 'kill' : GRENADE_HIT.test(t) ? 'hit' : undefined;
}
export const grappleNote = (name: string) =>
  `With ${NO_GRENADE.name} you have no normal grenade. ${NO_GRENADE.seen.includes(name) ? 'A kill with the melee right after grappling still sets this off.' : 'A kill with the melee right after grappling may still set this off (not checked in game yet).'}`;

function makeGate(ctx: Context, kind: string): Gate | undefined {
  const stems = new Set(ctx.grenadeStems ?? []);
  const myStem = ctx.grenade?.name.toLowerCase().replace(/ grenade$/, '');
  const grenadeElements = new Set<string>([...(ctx.grenade?.element ? [ctx.grenade.element] : []), ...(ctx.grenade?.transcendence?.elements ?? [])]);
  const checkGrenade = !!ctx.grenade?.element && kind !== 'Grenade' && kind !== 'Super';
  // A Super's text describes what happens while it is active, not a choice the build made.
  const checkWeapon = ctx.weapons && kind !== 'Exotic weapon' && kind !== 'Weapon perk' && kind !== 'Super';
  // "While you have a Solar Super equipped" (Khepri's Horn, Hoarfrost-Z, ...): needs that Super.
  const checkSuper = !!ctx.superElement && kind !== 'Super';
  // Artifact perks are picked for the weapons you use. Exotics that name a type are for the tables.
  const checkType = !!ctx.weaponTypes && kind === 'Artifact perk';
  if (!checkGrenade && !checkWeapon && !checkSuper && !checkType) return undefined;
  return (clause) => {
    if (checkType) {
      const types = neededTypes(clause);
      if (types.length && !types.some((t) => ctx.weaponTypes!.includes(t))) return { what: 'weapon', wants: types, types: true };
    }
    if (checkGrenade && isGrapple(ctx) && GRENADE_HIT.test(clause) && !GRENADE_KILL.test(clause)) return { what: 'grenade', wants: [] };
    if (checkSuper) {
      const m = SUPER_NEEDS.exec(clause);
      const wants: string[] = m ? m[1].match(new RegExp(EL, 'g')) ?? [] : [];
      if (wants.length && !wants.includes(ctx.superElement!)) return { what: 'super', wants: wants.map(cap) };
    }
    const want = { grenade: new Set<string>(), weapon: new Set<string>() };
    EL_LIST.lastIndex = 0;
    for (const m of clause.matchAll(EL_LIST)) for (const e of m[1].match(new RegExp(EL, 'g')) ?? []) want[m[2] as 'grenade' | 'weapon'].add(e);
    if (checkGrenade && want.grenade.size && ![...want.grenade].some((e) => grenadeElements.has(e))) return { what: 'grenade', wants: [...want.grenade].map(cap) };
    if (checkGrenade && !want.grenade.size && stems.size) {
      const named = namedGrenades(clause, stems);
      if (named.length && !named.includes(myStem!)) return { what: 'grenade', wants: named.map(cap) };
    }
    // "Kinetic weapon" may mean the Kinetic slot (which holds Strand and Stasis weapons too), so it is not checked.
    // Text with another way in ("or a weapon matching your Super") is not checked either.
    want.weapon.delete('kinetic');
    if (/matching your/.test(clause)) want.weapon.clear();
    if (checkWeapon && want.weapon.size && !ctx.weapons!.some((e) => want.weapon.has(e))) return { what: 'weapon', wants: [...want.weapon].map(cap) };
    return null;
  };
}

const listOr = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);
/** "Jolt or Bolt Charge", or "Amplified and Bolt Charge" when it needs both. */
export const needsText = (w: Waiting) => {
  const xs = w.needs.map((n) => n.label);
  return w.all && xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : listOr(xs);
};

const EMPOWER = /^(Empowering Rift|Well of Radiance|Ward of Dawn)$/;
const DAMAGE: Omit<DamageGroup, 'parts'>[] = [
  { id: 'empower', label: 'Buffs on you', help: 'Radiant, Empowering Rift, Weapons of Light and the like. They do not add up: only the strongest one counts at a time.' },
  { id: 'debuff', label: 'Debuffs on enemies', help: 'Weaken and the like make enemies take more damage. Only the strongest one counts on an enemy.' },
  { id: 'surge', label: 'Weapon surges', help: 'Armor mods that boost one element of weapon while you have Armor Charge.' },
];

/** Does anything in `made` satisfy a need for `need` (directly, through a group, or "any ability")? */
/** Text whose buff depends on your Super's element, and the buff each element gives (Facet of Purpose). */
export const SUPER_PICKS = /damage type of your equipped super/i;
export const BUFF_BY_SUPER: Partial<Record<Element, string>> = { arc: 'boltCharge', solar: 'restoration', void: 'overshield', stasis: 'frostArmor', strand: 'wovenMail' };

export function satisfies(made: Set<string>, need: string): boolean {
  if (made.has(need)) return true;
  const kw = KW.get(need);
  if (kw?.members?.some((m) => made.has(m))) return true;
  if (need === 'ability') return ['grenade', 'melee', 'classAbility', 'super'].some((m) => made.has(m));
  return false;
}

/** How many sentences of a part do nothing with this grenade, weapons and Super. */
export const offCount = (part: { text: string; kind: string }, ctx: Context) => read(part.text, makeGate(ctx, part.kind)).off.length;

export function analyze(input: Part[], ctx: Context = {}): Synergy {
  // Merge duplicates (the same mod on two pieces).
  const byKey = new Map<string, Part>();
  for (const p of input) {
    const had = byKey.get(p.key);
    if (had) had.count += p.count;
    else byKey.set(p.key, { ...p });
  }
  const statLinks = new Map<StatKey, string[]>();
  const inactive: Inactive[] = [];
  const superActive: Synergy['superActive'] = [];
  const notes: Synergy['notes'] = [];
  const parts: PartInfo[] = [...byKey.values()].map(({ text, ...p }) => {
    const r = read(text, makeGate(ctx, p.kind));
    let deadHere = false;
    // A perk that names a weapon type only gets a line when nothing is left of it: the rest is small print.
    const offs = r.live === 0 ? r.off : r.off.filter((o) => !o.types);
    if (offs.length) {
      const { what, types } = offs[0];
      const wants = [...new Set(offs.filter((o) => o.what === what && o.types === types).flatMap((o) => o.wants))];
      const named = what === 'grenade' && !wants.some((w) => (ELEMENT_LABEL as Record<string, string>)[w.toLowerCase()]);
      const have = what === 'super'
        ? `${ctx.whose === 'build' ? 'the build\'s Super is' : 'yours is'} ${ELEMENT_LABEL[ctx.superElement!]}`
        : what === 'grenade'
        ? `${ctx.whose === 'build' ? 'the build uses' : 'yours is'} ${ctx.grenade!.name}${ctx.grenade!.element ? ` (${ELEMENT_LABEL[ctx.grenade!.element]})` : ''}${ctx.grenade!.transcendence ? `, or ${ctx.grenade!.transcendence.name} (${ctx.grenade!.transcendence.elements.map((e) => ELEMENT_LABEL[e]).join(' and ')}) while Transcendent` : ''}`
        : `none of ${ctx.whose === 'build' ? 'the build\'s' : 'your'} weapons are ${listOr(wants)}`;
      // A Super gate: only say "Works only with" when every sentence needs that Super (Vesper of Radius's
      // shockwaves work with any Super; only their blind needs an Arc one).
      const dead = what === 'super' || types ? r.live === 0 : r.activeMakes === 0;
      deadHere = dead;
      inactive.push({
        part: p.key,
        what,
        wants,
        ...(types ? { types } : {}),
        dead,
        reason: types
          ? `It needs ${/^[AEIOU]/.test(wants[0]) ? 'an' : 'a'} ${listOr(wants)}, and ${ctx.whose === 'build' ? 'the build has' : 'you have'} none equipped.`
          : what === 'grenade' && !wants.length
          ? `It needs a grenade that hits enemies. ${NO_GRENADE.name} doesn't count as one.`
          : what === 'super'
          ? `${dead ? 'Works' : 'Part of it works'} only with ${/^[AEIOU]/.test(listOr(wants)) ? 'an' : 'a'} ${listOr(wants)} Super equipped, and ${have}.`
          : `${dead ? 'Works' : 'Part of it works'} only with ${named ? `${listOr(wants)} Grenades` : `${listOr(wants)} ${what}s`}, and ${have}.`,
      });
    }
    // A Super's text describes the special grenade and melee it gives you while it lasts,
    // not grenades you throw normally, so ability words there are not links.
    if (p.kind === 'Super') {
      const notAbility = (k: string) => !KW.get(k)?.ability;
      r.uses = r.uses.filter(notAbility);
      r.makes = r.makes.filter(notAbility);
    }
    // "Based on the damage type of your equipped Super" (Facet of Purpose): only that element's buff.
    if (ctx.superElement && SUPER_PICKS.test(text)) {
      const keep = BUFF_BY_SUPER[ctx.superElement];
      const all = Object.values(BUFF_BY_SUPER);
      r.makes = r.makes.filter((k) => !all.includes(k) || k === keep);
    }
    // "A secondary effect based on your Super's element" with one line per element (The Bombardiers,
    // Chromatic Fire): only the line for your Super's element counts (Jason, 2026.12.20).
    const perElement = byElementLines(text);
    if (ctx.superElement && perElement.size && SUPER_ELEMENT.test(text)) {
      const keep = perElement.get(ctx.superElement) ?? [];
      const drop = new Set([...perElement.values()].flat().filter((k) => !keep.includes(k)));
      r.makes = r.makes.filter((k) => !drop.has(k));
    }
    // A confirmed interaction wins over what the text reader found.
    const known = interactionFor(p.name);
    if (known) {
      r.uses = [...known.uses];
      r.makes = [...known.makes];
      if (known.note) notes.push({ part: p.key, text: known.note });
      if (known.superOnly) superActive.push({ part: p.key, text: known.superOnly });
    }
    // It does nothing here, so it feeds nothing: no loops or links through it.
    if (deadHere) {
      r.uses = [];
      r.makes = [];
    }
    // A grenade-kill part works through the melee you get after grappling, not through your grenade.
    if (isGrapple(ctx) && p.kind !== 'Grenade' && p.kind !== 'Super' && r.uses.includes('grenade') && withGrapple(text) === 'kill') {
      r.uses = [...new Set(r.uses.map((u) => (u === 'grenade' ? 'melee' : u)))];
      notes.push({ part: p.key, text: grappleNote(p.name) });
    }
    const changesSuper = p.kind === 'Exotic armor' ? superExoticFor(p.name) : undefined;
    if (changesSuper) superActive.push({ part: p.key, text: changesSuper.superOnly });
    for (const s of r.stats) statLinks.set(s, [...(statLinks.get(s) ?? []), p.key]);
    const fromSuper = r.makes.length > 0 && (p.kind === 'Super' || !!changesSuper || (r.uses.length > 0 && r.uses.every((u) => u === 'super')));
    return { ...p, uses: r.uses, makes: r.makes, ...(fromSuper ? { fromSuper } : {}) };
  });

  const madeBy = (from: PartInfo[]) => {
    const out = new Set(from.flatMap((p) => p.makes));
    for (const r of RULES) if (satisfies(out, r.from) || KW.get(r.from)?.free) out.add(r.to);
    // Data Compendium, Prismatic "Elemental Effects": equipping any Strand ability or aspect lets you
    // make Tangles, and any Arc one lets you become Amplified (from multiple Arc kills).
    if (ctx.abilities?.includes('strand')) out.add('tangle');
    if (ctx.abilities?.includes('arc')) out.add('amplified');
    return out;
  };
  const made = madeBy(parts);

  const keywords: KeywordInfo[] = KEYWORDS.filter((k) => k.id !== 'weapons')
    .map((k) => {
      const inGroup = (ids: string[]) => ids.includes(k.id) || (k.members ?? []).some((m) => ids.includes(m));
      return {
        id: k.id,
        label: k.label,
        help: k.help,
        makers: parts.filter((p) => inGroup(p.makes)).map((p) => p.key),
        // Orbs of Power count only when something makes them: weapons don't on their own (Jason, 2026.12.23).
        sources: RULES.filter((r) => r.to === k.id && satisfies(made, r.from)).map((r) => r.from),
        users: parts.filter((p) => p.uses.includes(k.id)).map((p) => p.key),
      };
    })
    // A part can't feed itself, so something only one part both makes and uses is not a link.
    .filter((k) => k.users.length && (k.sources.length || k.makers.some((m) => k.users.some((u) => u !== m))))
    // Orbs of Power feed the most, so they lead.
    .sort((a, b) => Number(b.id === 'orb') - Number(a.id === 'orb'));

  const labels = Object.fromEntries(KEYWORDS.map((k) => [k.id, { label: k.label, help: k.help }]));
  const deadParts = new Set(inactive.filter((i) => i.dead).map((i) => i.part));

  // Any one way in is enough, unless a confirmed row says the part needs them all. A part can't feed
  // itself, and a part that does nothing here can't feed another.
  const waiting = new Map<string, Waiting>();
  for (const p of parts) {
    const needs = KEYWORDS.filter((k) => !k.free && p.uses.includes(k.id));
    // A part that does nothing here has its own line already (see `inactive`).
    if (!needs.length || deadParts.has(p.key)) continue;
    const fed = madeBy(parts.filter((o) => o.key !== p.key && !deadParts.has(o.key)));
    const row = interactionFor(p.name);
    const all = !!row?.needsAll;
    const hungry = needs.filter((k) => !satisfies(fed, k.id));
    if (all ? !hungry.length : hungry.length < needs.length) continue;
    // "Void buffs" already covers Overshield, so don't list both.
    const unfed = all ? hungry : hungry.filter((k) => !hungry.some((g) => g.members?.includes(k.id)));
    const key = `${!!row}|${all}|${unfed.map((k) => k.id).join()}`;
    const w = waiting.get(key) ?? { needs: unfed.map((k) => ({ id: k.id, label: k.label })), all, users: [], confirmed: !!row };
    w.users.push(p.key);
    waiting.set(key, w);
  }
  const missing = [...waiting.values()];

  const textOf = new Map([...byKey.values()].map((p) => [p.key, clean(p.text)]));
  const damage = DAMAGE.map((d) => ({
    ...d,
    parts: parts
      .filter((p) => !deadParts.has(p.key))
      .filter((p) =>
        d.id === 'empower' ? p.makes.includes('radiant') || EMPOWER.test(p.name) || /weapons of light/.test(textOf.get(p.key) ?? '')
        : d.id === 'debuff' ? p.makes.includes('weaken')
        : / Weapon Surge$/.test(p.name))
      .map((p) => p.key),
  }));
  // Pairings: the item part of "Item: Perk" names, plus things like an exotic class item's Spirit perks.
  const haveNames = new Set([...parts.flatMap((p) => [p.name, p.name.split(':')[0].trim()]), ...(ctx.equipped ?? [])]);
  const pairs = parts.flatMap((p) => {
    const w = interactionFor(p.name)?.pairsWith;
    return w?.length ? [{ part: p.key, with: w, have: w.filter((n) => haveNames.has(n)) }] : [];
  });
  return { parts, keywords, loops: findLoops(parts, startable(parts, ctx)), missing, stats: [...statLinks].map(([stat, ps]) => ({ stat, parts: ps })), labels, inactive, damage, superActive, pairs, notes };
}

const SUPER_ELEMENT = /super's element|element of your equipped super/i;
/** "• [Arc] Blinds targets." lines: what each element's line makes. */
function byElementLines(text: string): Map<Element, string[]> {
  const out = new Map<Element, string[]>();
  for (const m of text.matchAll(/•\s*\[(arc|solar|void|stasis|strand)\]\s*([^\n•]+)/gi)) {
    const made = keywordsIn(m[2].toLowerCase()).filter((k) => !KW.get(k)?.ability && k !== 'weapons');
    if (made.length) out.set(m[1].toLowerCase() as Element, made);
  }
  return out;
}

/**
 * Everything the setup can get going from a standing start: from your abilities and guns, step by step. Two
 * perks that only feed each other (one needs Weaken to give Devour, the other needs Devour to Weaken) aren't in it.
 */
function startable(parts: PartInfo[], ctx: Context): Set<string> {
  const have = new Set(KEYWORDS.filter((k) => k.free).map((k) => k.id));
  if (ctx.abilities?.includes('strand')) have.add('tangle');
  if (ctx.abilities?.includes('arc')) have.add('amplified');
  for (let size = -1; size !== have.size; ) {
    size = have.size;
    for (const p of parts) {
      const met = (u: string) => satisfies(have, u);
      if (!p.uses.length || (interactionFor(p.name)?.needsAll ? p.uses.every(met) : p.uses.some(met))) p.makes.forEach((k) => have.add(k));
    }
    for (const r of RULES) if (satisfies(have, r.from)) have.add(r.to);
  }
  return have;
}

/** Cycles of 2-4 steps through the producer/consumer graph: the build's engine. Only ones something can start. */
function findLoops(parts: PartInfo[], start: Set<string>): Synergy['loops'] {
  // Edge from what a part uses to what it makes. "Any ability" is used by every ability.
  const edges = new Map<string, LoopStep>();
  const add = (from: string, to: string, part?: string, rule?: string) => {
    if (from === to) return;
    const key = `${from}>${to}`;
    const e = edges.get(key) ?? { from, to, parts: [] };
    if (part && !e.parts.includes(part)) e.parts.push(part);
    if (rule && !e.rule) e.rule = rule;
    edges.set(key, e);
  };
  const expandUse = (u: string): string[] => {
    if (u === 'ability') return ['grenade', 'melee', 'classAbility', 'super'];
    return [u, ...(KW.get(u)?.members ?? [])];
  };
  for (const p of parts) for (const u of p.uses) for (const from of expandUse(u)) for (const to of p.makes) add(from, to, p.key);
  for (const r of RULES) for (const to of r.to === 'ability' ? ['grenade', 'melee', 'classAbility'] : [r.to]) add(r.from, to, undefined, r.rule);

  const out = new Map<string, LoopStep[]>();
  const adj = new Map<string, LoopStep[]>();
  for (const e of edges.values()) adj.set(e.from, [...(adj.get(e.from) ?? []), e]);
  const walk = (start: string, at: string, path: LoopStep[]) => {
    if (path.length > 4) return;
    for (const e of adj.get(at) ?? []) {
      if (e.to === start) {
        const cycle = [...path, e];
        // Each step must be done by a different part (or a game rule), so one perk that mentions
        // everything does not count as a loop on its own.
        if (!cycle.some((s) => s.parts.length) || !distinctParts(cycle)) continue;
        const nodes = cycle.map((s) => s.from);
        const rot = nodes.indexOf([...nodes].sort()[0]);
        const key = [...nodes.slice(rot), ...nodes.slice(0, rot)].join('>');
        if (!out.has(key)) out.set(key, cycle);
      } else if (!path.some((s) => s.from === e.to) && e.to !== at) {
        walk(start, e.to, [...path, e]);
      }
    }
  };
  for (const n of adj.keys()) walk(n, n, []);
  return [...out.values()]
    .filter((steps) => steps.some((s) => satisfies(start, s.from)))
    .map((steps) => ({ steps, score: new Set(steps.flatMap((x) => x.parts)).size + steps.filter((x) => x.rule && !x.parts.length).length * 0.5 }))
    .sort((a, b) => b.score - a.score || a.steps.length - b.steps.length)
    .slice(0, 4)
    .map(({ steps }) => ({ steps }));
}

export const keywordLabel = (id: string) => KW.get(id)?.label ?? id;
export const statLabel = (k: StatKey) => STAT_LABEL[k];

/** Can every step be credited to a different part? Steps with only a game rule need no part. */
function distinctParts(steps: LoopStep[]): boolean {
  const need = steps.filter((s) => s.parts.length);
  const taken = new Set<string>();
  const assign = (i: number): boolean => {
    if (i === need.length) return true;
    for (const p of need[i].parts) {
      if (taken.has(p)) continue;
      taken.add(p);
      if (assign(i + 1)) return true;
      taken.delete(p);
    }
    return false;
  };
  return need.length >= 1 && new Set(need.flatMap((s) => s.parts)).size >= Math.min(2, need.length) && assign(0);
}
