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
};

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

console.log(`interactions: ${INTERACTIONS.length} confirmed rows checked`);
