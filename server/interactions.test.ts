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
const { analyze, makesOf, needsText } = await import('./synergy.js');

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

console.log(`interactions: ${INTERACTIONS.length} confirmed rows and the exotic rules checked`);
