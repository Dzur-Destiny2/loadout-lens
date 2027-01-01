/**
 * Every confirmed interaction is checked here against Bungie's own text, so a fix stays fixed.
 * Runs with `npm run check` (and so in CI). No Bungie data needed: the text is copied below.
 */
import assert from 'node:assert/strict';
import type { Part } from './synergy.js';

// synergy.ts loads the app's settings, which want Bungie keys. This check never talks to Bungie, and CI
// and the Docker build have no keys, so give it placeholders before loading.
for (const k of ['BUNGIE_API_KEY', 'BUNGIE_CLIENT_ID', 'BUNGIE_CLIENT_SECRET']) process.env[k] ||= 'not-used-by-this-check';
const { INTERACTIONS } = await import('./interactions.js');
const { analyze, makesOf, needsText, read, satisfies, weaponType } = await import('./synergy.js');

/** Bungie's description of each part, as the app sees it. */
const TEXT: Record<string, { kind: string; text: string; partName?: string }> = {
  'Song of Flame': { kind: 'Super', text: 'Unleash your inner fire, making your equipped weapons radiant and enhancing your abilities.\n\n[Melee] : Release a supercharged melee attack that launches additional projectiles.\n\n[Grenade] : Create a sentient flame wisp that seeks out targets and detonates in a scorching explosion, then seeks out other nearby targets.\n\nWhile Song of Flame is active, you and nearby allies regenerate abilities more quickly, are more resistant to incoming damage, and your [Solar] Solar and Kinetic weapons scorch targets.' },
  'Bleak Watcher': { kind: 'Aspect', text: '[Grenade] : Hold to convert your grenade into a [Stasis] Stasis turret that fires slowing projectiles at nearby targets.' },
  'Getaway Artist': { kind: 'Exotic armor', partName: 'Getaway Artist: Dynamic Duo', text: '[Grenade] : Convert your Arc grenade into a Arc Soul and become amplified. The Arc Soul functions as an autonomous turret.' },
  'Feed the Void': { kind: 'Aspect', text: 'Defeat a target with any ability to activate Devour. Your Devour effects are improved, restoring additional health and grenade energy.' },
  'Facet of Dawn': { kind: 'Fragment', text: 'Powered melee hits against targets makes you radiant. Powered melee final blows make you and nearby allies radiant.' },
  'Ascension': { kind: 'Aspect', text: '[Air Move] While airborne, consume your class ability energy to summon your Arc Staff, propelling yourself upward and creating a burst of energy around you that amplifies allies and jolts targets. This ability\'s damage increases with your Class stat when your Class stat is 100 or higher.' },
  'Lightning Surge': { kind: 'Aspect', text: 'While sliding, activate your charged melee ability to blink forward, calling down lightning strikes that jolt targets as you rematerialize. This ability also makes you amplified and grants Bolt Charge.' },
  'Spark of Frequency': { kind: 'Fragment', text: 'Melee hits increase your equipped weapon\'s reload speed and stability for a short duration. While amplified, the effects are increased and you gain increased stacks of Bolt Charge from all sources.' },
  'Spark of Discharge': { kind: 'Fragment', text: 'Arc weapon final blows have a chance to create an Ionic Trace. Collecting an Ionic Trace grants you a stack of Bolt Charge.' },
};

/** Parts used by the extra checks below (not confirmed rows; the reader handles them). */
const OTHER: Record<string, { kind: string; text: string }> = {
  'Echo of Instability': { kind: 'Fragment', text: 'Defeating targets with grenades grants Volatile Rounds to your Void weapons.' },
  'Ember of Combustion': { kind: 'Fragment', text: 'Final blows with a Solar Super causes targets to ignite and creates a Firesprite.' },
  'Golden Gun: Marksman': { kind: 'Super', text: 'Summon a precision flaming pistol that scorches and disintegrates targets with Solar Light. Your Golden Gun deals massively increased precision damage, overpenetrates targets, and creates Orbs of Power on precision hits. Benefits from being radiant.' },
};
OTHER['Spark of Ions'] = { kind: 'Fragment', text: 'Defeating a jolted target or defeating a target with Bolt Charge creates an Ionic Trace.' };
OTHER['Electrostatic Mind'] = { kind: 'Aspect', text: 'Defeating targets with Arc abilities or defeating jolted or blinded targets creates an Ionic Trace. Collecting an Ionic Trace makes you amplified.' };
const other = (name: string, i: number): Part => ({ key: `p${i}`, hash: i, name, icon: '', kind: OTHER[name].kind, text: OTHER[name].text, count: 1 });

const part = (name: string, i: number): Part => {
  const t = TEXT[name];
  return { key: `p${i}`, hash: i, name: t.partName ?? name, icon: '', kind: t.kind, text: t.text, count: 1 };
};
const sorted = (a: string[]) => [...a].sort();

const all = analyze(INTERACTIONS.map((row, i) => part(row.name, i)));
for (const [i, row] of INTERACTIONS.entries()) {
  assert.ok(TEXT[row.name], `${row.name}: add Bungie's text to interactions.test.ts`);
  for (const id of [...row.makes, ...row.uses]) assert.ok(all.labels[id], `${row.name}: "${id}" is not a keyword in synergy.ts`);
  const got = all.parts.find((p) => p.key === `p${i}`)!;
  assert.deepEqual(sorted(got.makes), sorted(row.makes), `${row.name} makes`);
  assert.deepEqual(sorted(got.uses), sorted(row.uses), `${row.name} uses`);
  assert.equal(all.superActive.some((s) => s.part === `p${i}`), !!row.superOnly, `${row.name}: While your Super is active`);
}

// Song of Flame's Radiant is not a steady buff: it is not in "Buffs on you" and nothing waits on it.
const song = analyze([part('Song of Flame', 1)]);
assert.ok(!song.damage.find((d) => d.id === 'empower')!.parts.length, 'Song of Flame is not a steady buff on you');
assert.ok(!song.missing.length, 'Song of Flame does not need Radiant, or anything else');
assert.equal(song.superActive.length, 1);

// Outside the Super, Facet of Dawn is what makes you Radiant.
const dawn = analyze([part('Song of Flame', 1), part('Facet of Dawn', 2)]);
assert.deepEqual(dawn.damage.find((d) => d.id === 'empower')!.parts, ['p2'], 'Facet of Dawn is the Radiant source');

// Slide lock: Lightning Surge makes the Amplified and Bolt Charge that Spark of Frequency needs.
const slide = analyze([part('Lightning Surge', 1), part('Spark of Frequency', 2)]);
for (const id of ['amplified', 'boltCharge']) {
  const k = slide.keywords.find((x) => x.id === id);
  assert.ok(k && k.makers.includes('p1') && k.users.includes('p2'), `Lightning Surge feeds Spark of Frequency (${id})`);
}
// Alone, Spark of Frequency makes no Bolt Charge: it waits on another source.
const waits = (s: ReturnType<typeof analyze>, key: string) => s.missing.find((m) => m.users.includes(key));
assert.ok(waits(analyze([part('Spark of Frequency', 1)]), 'p1')?.needs.some((n) => n.id === 'boltCharge'), 'Spark of Frequency needs a Bolt Charge source');

// ---- Waiting on something (Jason approved the rules, 2026.12.23) ----
OTHER['Elemental Charge'] = { kind: 'Armor mod', text: 'Collecting an Elemental pickup or destroying a Tangle has an escalating chance to give you Armor Charge.\n\nElemental pickups include [Solar]Firesprites, [Void]Void Breaches, [Arc]Ionic Traces, [Stasis]Stasis Shards, and [Strand]Strand Tangles.' };
OTHER['Squad Goals'] = { kind: 'Artifact perk', text: 'Performing a finisher while you are amplified grants Amplified to nearby allies. \n\nPerforming a finisher while you have Woven Mail grants Woven Mail to nearby allies. \n\nPerforming a finisher while you have Devour grants Devour to nearby allies.' };
OTHER['Facet of Hope'] = { kind: 'Fragment', text: 'While you have an elemental buff, your class ability regenerates more quickly.' };
OTHER['Facet of Bravery'] = { kind: 'Fragment', text: 'Defeating targets with grenade final blows grants Volatile Rounds to your [Void] Void weapons. Defeating targets with powered melee final blows grants Unraveling Rounds to your [Strand] Strand weapons.' };
OTHER['Arc Weapon Surge'] = { kind: 'Armor mod', text: 'Your Arc weapons gain a small bonus to damage while you have any Armor Charge. Your Armor Charge now decays over time.' };
OTHER['Arc Siphon'] = { kind: 'Armor mod', text: 'Rapid Arc weapon final blows create an Orb of Power.' };

// Any one way in is enough. Spark of Ions works with Jolt or Bolt Charge; Elemental Charge with pickups or Tangles.
assert.ok(!waits(analyze([other('Spark of Ions', 1), part('Ascension', 2)]), 'p1'), 'Spark of Ions: Jolt alone is enough');
assert.ok(!waits(analyze([other('Elemental Charge', 1), part('Spark of Discharge', 2)]), 'p1'), 'Elemental Charge: Ionic Traces are enough, no Tangles needed');
const ions = waits(analyze([other('Spark of Ions', 1)]), 'p1')!;
assert.equal(needsText(ions), 'Bolt Charge or Jolt', 'with neither, both are named, as either/or');
// Unless a confirmed row says it needs them all: Spark of Frequency needs to be Amplified and a Bolt Charge source.
const amped = waits(analyze([part('Spark of Frequency', 1), part('Getaway Artist', 2)]), 'p1')!;
assert.equal(needsText(amped), 'Bolt Charge', 'Spark of Frequency: Amplified alone is not enough');
assert.equal(needsText(waits(analyze([part('Spark of Frequency', 1)]), 'p1')!), 'Bolt Charge and Amplified');
// Only a confirmed row is certain. The checkup makes a Fix from nothing else.
assert.ok(amped.confirmed && !ions.confirmed, 'Spark of Frequency is confirmed, Spark of Ions is read from its text');
// A part can't feed itself: Squad Goals only passes on a buff you already have.
assert.ok(waits(analyze([other('Squad Goals', 1)]), 'p1'), 'Squad Goals waits on a buff from something else');
assert.ok(!analyze([other('Squad Goals', 1)]).keywords.some((k) => k.id === 'devour'), '"What feeds what" does not show Squad Goals feeding itself');
assert.ok(!waits(analyze([other('Squad Goals', 1), part('Feed the Void', 2)]), 'p1'), 'Squad Goals with Devour from Feed the Void');
// Volatile and Unraveling Rounds are not buffs on you, so they don't feed Facet of Hope (Jason, 2026.12.23).
assert.ok(waits(analyze([other('Facet of Hope', 1), other('Facet of Bravery', 2)]), 'p1'), 'Volatile and Unraveling Rounds do not feed Facet of Hope');
assert.ok(!waits(analyze([other('Facet of Hope', 1), part('Facet of Dawn', 2)]), 'p1'), 'Radiant feeds Facet of Hope');
// Weapons make no Orbs of Power on their own (Jason, 2026.12.23), so nothing gives Armor Charge without an Orb source.
const surge = analyze([other('Arc Weapon Surge', 1)]);
assert.ok(waits(surge, 'p1') && !surge.keywords.some((k) => k.id === 'armorCharge'), 'no Orb source: Armor Charge is missing, not "made by Orbs of Power"');
assert.deepEqual(analyze([other('Arc Weapon Surge', 1), other('Arc Siphon', 2)]).keywords.find((k) => k.id === 'armorCharge')?.sources, ['orb'], 'a siphon makes Orbs, which give Armor Charge');

// Suggestions read the confirmed list first: Bleak Watcher slows and freezes, Spark of Frequency makes no Bolt Charge.
for (const row of INTERACTIONS) {
  const t = TEXT[row.name];
  assert.deepEqual(makesOf(t.partName ?? row.name, t.text), { makes: row.makes, confirmed: true }, `${row.name}: suggestions use the confirmed row`);
}
assert.equal(makesOf('Arc Siphon', OTHER['Arc Siphon'].text).confirmed, false, 'anything else is not confirmed');

// Bleak Watcher kills count as grenade kills: grenade-kill perks still use your grenade alongside it.
const bleak = analyze([part('Bleak Watcher', 1), other('Echo of Instability', 2)]);
assert.ok(bleak.parts.every((p) => p.uses.includes('grenade')), 'Bleak Watcher and Echo of Instability both use your grenade');
assert.ok(!bleak.inactive.length && !bleak.missing.length, 'nothing in a Bleak Watcher + grenade-kill setup is switched off');

// Spark of Discharge makes Ionic Traces from Arc weapon kills; it does not wait on other parts' traces.
const dis = analyze([part('Spark of Discharge', 1), other('Spark of Ions', 2), other('Electrostatic Mind', 3)]);
assert.ok(!dis.keywords.find((k) => k.id === 'ionicTrace')!.users.includes('p1'), 'Spark of Discharge is not a user of Ionic Traces');
assert.ok(dis.keywords.find((k) => k.id === 'ionicTrace')!.makers.includes('p1'), 'Spark of Discharge makes Ionic Traces');
assert.ok(!dis.loops.some((l) => l.steps.some((s) => s.from === 'ionicTrace' && s.parts.includes('p1'))), 'no loop feeds Ionic Traces into Spark of Discharge');

// What a Super leaves behind still feeds the build, marked as not guaranteed.
const sup = analyze([other('Golden Gun: Marksman', 1), other('Ember of Combustion', 2), part('Facet of Dawn', 3)]);
assert.ok(sup.parts.find((p) => p.key === 'p1')!.makes.includes('orb') && sup.parts.find((p) => p.key === 'p1')!.fromSuper, 'Marksman orbs: from your Super');
assert.ok(sup.parts.find((p) => p.key === 'p2')!.makes.includes('firesprite') && sup.parts.find((p) => p.key === 'p2')!.fromSuper, 'Ember of Combustion: from your Super');
assert.ok(!sup.parts.find((p) => p.key === 'p3')!.fromSuper, 'Facet of Dawn is not from your Super');

// ---- Exotic rules (Jason, 2026.12.20) ----
const EXO: Record<string, string> = {
  "Khepri's Horn: Solar Rampart": 'Solar final blows recharge your Barricade. While you have a Solar Super equipped, casting your Barricade unleashes waves of Solar energy that damage and scorch targets. Combatants damaged and Guardians defeated by these waves are enveloped in a Sunspot.',
  'Mask of Bakris: Light Shift': 'While you have a Stasis or Arc Super equipped, your Dodge becomes a longer range, faster moving shift that partially cloaks you during use. After shifting, your Stasis and Arc weapons gain a stacking damage bonus for a short time. Final blows with this bonus active refund class ability energy.',
  'Loreley Splendor Helm: Cauterizing Flame': 'While you have a Solar Super equipped, casting your Barricade or becoming critically wounded with full class ability energy creates a Sunspot at your location.',
  'Vesper of Radius: Planetary Torrent': 'Rifts periodically release Arc shockwaves. Final blows with these shockwaves create an Arc explosion. While an Arc Super is equipped, the shockwaves and subsequent explosions blind nearby targets. Rift energy recharges faster when you are surrounded by targets.',
  'The Bombardiers: Parting Gift': "Dodging leaves behind an explosive that detonates after a short delay, damaging targets around it and creating a secondary effect based on your Super's element:\n• [Arc] Blinds targets.\n• [Solar] Scorches targets.\n• [Void] Suppresses targets.\n• [Stasis] Slows targets.\n• [Strand] Severs targets.",
  'Chromatic Fire: Crystalline Transistor': 'Final blows from Kinetic weapons create an explosion in the element of your equipped Super that deals damage and applies a matching elemental effect:\n• [Arc] Blinds targets.\n• [Solar] Scorches targets.\n• [Void] Weakens targets.\n• [Stasis] Slows targets.\n• [Strand] Severs targets.\nElemental final blows temporarily increase the explosion\'s size. Precision final blows always maximum the explosion\'s size.',
  'Eternal Warrior: Resolute': '[Arc]Arc final blows grant an escalating damage bonus with Arc weapons. While using Fist of Havoc, activating your Super grants an overshield; final blows extend its duration. When it ends, gain a damage bonus to your Arc weapons.',
  'Phoenix Protocol: Battle-Hearth': 'Kills and assists you make while standing in your Well of Radiance return Super energy.',
  "Felwinter's Helm: Warlord's End": 'Powered melee hits weaken targets. Powered melee final blows create a burst of energy that dramatically weakens nearby targets. Finishers and final blows against more powerful targets increase the radius of the burst and the length of the weakening effect.',
};
const exo = (name: string, i: number): Part => ({ key: `x${i}`, hash: 100 + i, name, icon: '', kind: 'Exotic armor', text: EXO[name], count: 1 });

// 2. "While you have a [element] Super equipped": warn when the Super doesn't match, not when it does.
const horn = (el: 'solar' | 'void') => analyze([exo("Khepri's Horn: Solar Rampart", 1)], { superElement: el });
assert.equal(horn('void').inactive[0]?.what, 'super', "Khepri's Horn warns with a Void Super");
assert.match(horn('void').inactive[0].reason, /Solar Super equipped, and yours is Void/);
assert.ok(!horn('void').parts[0].makes.includes('scorch'), "Khepri's Horn makes no Scorch without a Solar Super");
assert.ok(!horn('solar').inactive.length && horn('solar').parts[0].makes.includes('scorch'), "Khepri's Horn scorches with a Solar Super");
assert.ok(!analyze([exo('Mask of Bakris: Light Shift', 1)], { superElement: 'arc' }).inactive.length, 'Mask of Bakris: Arc counts ("Stasis or Arc")');
assert.match(analyze([exo('Mask of Bakris: Light Shift', 1)], { superElement: 'solar' }).inactive[0].reason, /Stasis or Arc Super/);
assert.ok(analyze([exo('Loreley Splendor Helm: Cauterizing Flame', 1)], { superElement: 'arc' }).inactive[0].dead, 'Loreley Splendor Helm does nothing without a Solar Super');
assert.ok(!analyze([exo('Vesper of Radius: Planetary Torrent', 1)], { superElement: 'solar' }).inactive[0].dead, 'Vesper of Radius still works without an Arc Super; only the blind needs one');
assert.ok(!analyze([exo("Khepri's Horn: Solar Rampart", 1)]).inactive.length, 'no warning when the Super is not known');

// 3. The Bombardiers and Chromatic Fire: only the effect matching your Super's element.
assert.deepEqual(analyze([exo('The Bombardiers: Parting Gift', 1)], { superElement: 'void' }).parts[0].makes, ['suppress'], 'Bombardiers + Void Super: Suppress only');
assert.deepEqual(analyze([exo('Chromatic Fire: Crystalline Transistor', 1)], { superElement: 'void' }).parts[0].makes, ['weaken'], 'Chromatic Fire + Void Super: Weaken only');
assert.deepEqual(analyze([exo('Chromatic Fire: Crystalline Transistor', 1)], { superElement: 'strand' }).parts[0].makes, ['sever'], 'Chromatic Fire + Strand Super: Sever only');

// 1. Exotics that change your Super: in "While your Super is active"; what they leave behind is not guaranteed.
const { SUPER_EXOTICS } = await import('./interactions.js');
const ew = analyze([exo('Eternal Warrior: Resolute', 1)]);
assert.equal(ew.superActive[0]?.part, 'x1', 'Eternal Warrior is in While your Super is active');
assert.ok(ew.parts[0].makes.includes('overshield') && ew.parts[0].fromSuper, 'Eternal Warrior Overshield: from your Super, not guaranteed');
assert.equal(analyze([exo('Phoenix Protocol: Battle-Hearth', 1)]).superActive.length, 1, 'Phoenix Protocol is in While your Super is active');
assert.equal(SUPER_EXOTICS.length, 6);

// 4. Slide lock pairs with Felwinter's Helm, Winter's Guile and the Synthoceps class item.
const lone = analyze([part('Lightning Surge', 1)]);
assert.deepEqual(lone.pairs[0]?.have, [], 'Lightning Surge alone: pairings listed, none equipped');
assert.deepEqual(analyze([part('Lightning Surge', 1), exo("Felwinter's Helm: Warlord's End", 2)]).pairs[0].have, ["Felwinter's Helm"]);
assert.deepEqual(analyze([part('Lightning Surge', 1)], { equipped: ['Spirit of Synthoceps'] }).pairs[0].have, ['Spirit of Synthoceps']);

// ---- Plain bugs (Jason, 2026.12.23 and 24) ----
const art = (name: string, text: string, i: number): Part => ({ key: `a${i}`, hash: 200 + i, name, icon: '', kind: 'Artifact perk', text, count: 1 });
const guns = (...weaponTypes: string[]) => ({ weaponTypes });
const dead = (s: ReturnType<typeof analyze>, key: string) => s.inactive.find((x) => x.part === key)?.dead ?? false;

// An artifact perk that needs a weapon type you don't have does nothing, whatever else its text mentions.
const clear = art('Weakened Clear', "When using a Grenade Launcher, damaging a boss, damaging a Champion, or breaking a combatant's shield reloads your stowed weapons and weakens the combatant.", 1);
const impacts = art('Kinetic Impacts', 'Sustained damage with a Grenade Launcher increases the reload speed of Grenade Launchers and triggers a damaging Kinetic shockwave.\n\nThis shockwave can stun [Stagger] Unstoppable Champions.', 2);
const noGl = analyze([clear, impacts], guns('Sword', 'Sniper Rifle', 'Submachine Gun'));
assert.ok(dead(noGl, 'a1') && dead(noGl, 'a2'), 'Weakened Clear and Kinetic Impacts do nothing without a Grenade Launcher');
assert.match(noGl.inactive[0].reason, /needs a Grenade Launcher, and you have none equipped/);
assert.ok(!noGl.parts[0].makes.length, 'a perk that does nothing here feeds nothing');
assert.ok(!analyze([clear, impacts], guns('Grenade Launcher', 'Sword', 'Bow')).inactive.length, 'with one, both work');
assert.ok(!analyze([clear, impacts]).inactive.length, 'no warning when the weapons are not all known');
// Not when there is another way in, or something else gains too.
const blade = art('Singularity Blade', 'While you have a Void elemental buff, melee and Sword hits weaken targets, while melee and Sword final blows create a weakening burst.', 3);
assert.ok(!analyze([blade], guns('Bow')).inactive.length, 'Singularity Blade works with melee, no Sword needed');
const thick = art('The Thick of It', 'Rapid final blows while surrounded grant you Armor Charge. While you are surrounded, your weapons have increased handling; Swords gain increased charge rate.', 4);
assert.ok(!analyze([thick], guns('Bow')).inactive.length, 'The Thick of It helps any weapon');
const press = art('Press The Advantage', "Breaking a combatant's shield grants increased weapon stability, handling, and reload speed. Swords gain increased guard resistance.", 5);
assert.ok(!analyze([press], guns('Bow')).inactive.length, 'one line about Swords does not call off the whole perk');
// Bungie's item type is "Combat Bow"; perks say "Bow". And "Snipers" are Sniper Rifles.
assert.equal(weaponType('Combat Bow'), 'Bow');
const striker = art('Semi-Auto Striker', 'If you have fewer than 2 stacks of Armor Charge, rapid precision shots with Bows, Snipers, and Scout Rifles generate an Armor Charge.', 6);
assert.ok(!analyze([striker], guns('Sniper Rifle')).inactive.length && dead(analyze([striker], guns('Shotgun')), 'a6'), 'Semi-Auto Striker: a sniper is enough, a Shotgun is not');

// A confirmed row doesn't bring a part back to life when it does nothing with this grenade.
const soulless = analyze([part('Getaway Artist', 1)], { grenade: { name: 'Vortex Grenade', element: 'void' } });
assert.ok(dead(soulless, 'p1') && !soulless.parts[0].makes.length, 'Getaway Artist without an Arc grenade makes nothing');

// Two perks that only feed each other are not a loop until something else starts them.
const loopA = art('A', 'Rapid final blows against weakened combatants grant you Devour.', 7);
const loopB = art('B', 'While you have a Void elemental buff, melee and Sword hits weaken targets.', 8);
const hasWeakenLoop = (s: ReturnType<typeof analyze>) => s.loops.some((l) => l.steps.some((x) => x.from === 'weaken'));
assert.ok(!hasWeakenLoop(analyze([loopA, loopB])), 'nothing starts Weaken and Devour here');
assert.ok(hasWeakenLoop(analyze([loopA, loopB, part('Feed the Void', 1)])), 'Feed the Void starts it');

// "A Void elemental buff" is a Void one, not any buff, and "Arc debuffed" is an Arc debuff (a real Hunter link showed
// loops through Frost Armor and Weaken that can't happen).
const pain = art('Power from Pain', 'Rapid final blows against weakened combatants grant you Devour.', 9);
const dielectric = art('Dielectric', '[Arc]Arc debuffed targets: defeating them grants Bolt Charge.', 10);
const frost: Part = { ...pain, key: 'f', name: 'Frost', kind: 'Aspect', text: 'Defeating slowed targets grants you Frost Armor. Grenade hits slow targets.' };
assert.ok(!hasWeakenLoop(analyze([blade, pain, dielectric, frost])), 'Frost Armor does not start Singularity Blade');
assert.deepEqual(analyze([blade]).parts[0].uses.filter((u) => /buff/i.test(u)), ['voidBuff']);
assert.deepEqual(read('Defeating targets afflicted with [Stasis] Stasis or [Strand] Strand debuffs grants bonus energy.').uses, ['darknessDebuff']);
assert.ok(satisfies(new Set(['devour']), 'voidBuff') && !satisfies(new Set(['frostArmor']), 'voidBuff') && !satisfies(new Set(['weaken']), 'arcDebuff'));
const persist = art('Echo of Persistence', 'Void buffs applied to you (Invisibility, Overshield, and Devour) have increased duration.', 11);
assert.deepEqual(analyze([persist]).missing[0].needs.map((n) => n.label), ['Void buffs'], 'a group covers its members in the text');

// Grapple is no grenade, except for kills with the melee after grappling.
const grapple = { grenade: { name: 'Grapple', element: 'strand' as const } };
const mod = (name: string, text: string, i: number): Part => ({ key: `m${i}`, hash: 300 + i, name, icon: '', kind: 'Armor mod', text, count: 1 });
const GREN = [mod('Firepower', 'Your grenade final blows create Orbs of Power.', 1), mod('Ashes to Assets', 'Gain bonus Super energy on grenade kills.', 2), mod('Momentum Transfer', 'Causing damage with a grenade reduces your melee cooldown.', 3), mod('Bolstering Detonation', 'Grants class ability energy when you cause damage with a grenade.', 4), mod('Bomber', 'Reduces grenade cooldown when using your class ability.', 5)];
const grap = analyze(GREN, grapple);
assert.deepEqual(grap.inactive.map((x) => x.part), ['m3', 'm4'], 'with Grapple, only mods that need a grenade hit do nothing');
assert.ok(grap.inactive.every((x) => x.dead && /Grapple doesn't count as one/.test(x.reason)));
assert.deepEqual(grap.parts.find((p) => p.key === 'm1')!.uses, ['melee'], 'Firepower works through the melee after grappling');
assert.deepEqual(grap.notes.map((x) => x.part), ['m1', 'm2'], 'and the page says so');
assert.ok(grap.notes.every((x) => !/not checked/.test(x.text)), 'both were seen in game');
assert.match(analyze([other('Echo of Instability', 1)], grapple).notes[0].text, /not checked in game yet/, 'other grenade-kill perks say it is not checked');
assert.ok(!analyze(GREN, { grenade: { name: 'Pulse Grenade', element: 'arc' } }).inactive.length, 'a normal grenade works with all of them');

// Ascension is mentioned: Amplified for you and allies, Jolts, counts as your dodge.
assert.match(analyze([part('Ascension', 1)]).notes[0].text, /nearby allies Amplified.*jolts.*counts as your dodge/);

console.log(`interactions: ${INTERACTIONS.length} confirmed rows and the exotic rules checked`);
