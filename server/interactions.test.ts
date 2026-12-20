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
const { analyze } = await import('./synergy.js');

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
assert.ok(!song.missing.some((m) => m.id === 'radiant'), 'Song of Flame does not need Radiant');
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
assert.ok(analyze([part('Spark of Frequency', 1)]).missing.some((m) => m.id === 'boltCharge'), 'Spark of Frequency needs a Bolt Charge source');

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

console.log(`interactions: ${INTERACTIONS.length} confirmed rows checked`);
