/**
 * Checks every journey in content/journeys/ and the rules for ticking them off. Runs with `npm run check` (and so in CI).
 * To check drafts somewhere else: npx tsx server/journeys.test.ts <folder> --drafts
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { allTicked, currentSection, gateState, journeyDone, sectionDone, tickKey, waitsFor, type Fact, type Journey } from '../src/journey-format.js';

const args = process.argv.slice(2);
const drafts = args.includes('--drafts');
const dir = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(import.meta.dirname, '../content/journeys'));

// howto.ts pulls in the clips and their styles, which only load in a browser, so its names are read as text.
const howto = readFileSync(path.join(import.meta.dirname, '../src/howto.ts'), 'utf8');
const names = (key: string) => new Set([...howto.matchAll(new RegExp(`\\b${key}: (['"])(.*?)\\1`, 'g'))].map((m) => m[2]));
const CLIPS = names('title');
const GROUPS = names('name');
assert(CLIPS.has('Use the Fireteam Finder') && GROUPS.has('Destiny 2 LFG'), 'could not read the clip and community names from src/howto.ts');

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const today = new Date().toISOString().slice(0, 10);
const isDate = (d: unknown) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d));

/** Everything wrong with a set of journeys, in plain words. */
export function problems(all: { file: string; j: Journey }[], allowDrafts: boolean): string[] {
  const out: string[] = [];
  for (const { file, j } of all) {
    const bad = (s: string) => out.push(`${file}: ${s}`);
    const dates: string[] = [];
    const facts = (where: string, list: Fact[] | undefined) => {
      if (!list?.length) bad(`${where} has no source`);
      for (const f of list ?? []) {
        if (!f.says || !f.source) bad(`${where}: a fact needs "says" and "source"`);
        if (f.url === null ? !f.source?.startsWith('Jason') : !/^https:\/\//.test(f.url ?? '')) bad(`${where}: a fact needs a link, unless Jason confirmed it`);
        if (!isDate(f.checked)) bad(`${where}: a fact needs the date it was checked`);
        else dates.push(f.checked);
      }
    };
    if (j.id !== file.replace(/\.json$/, '') || !ID.test(j.id)) bad(`the id "${j.id}" must match the file name`);
    if (!j.title || !j.intro) bad('needs a title and an intro');
    if (j.after !== null && !all.some((x) => x.j.id === j.after)) bad(`"after" names "${j.after}", which doesn't exist`);
    const chain = new Set([j.id]);
    for (let a = j.after; a; a = all.find((x) => x.j.id === a)?.j.after ?? null) {
      if (chain.has(a)) { bad('"after" goes round in a circle, so it could never open'); break; }
      chain.add(a);
    }
    if (!j.sections?.length) bad('needs at least one section');
    const ids = new Set<string>();
    const once = (id: string) => { if (!ID.test(id ?? '') || ids.has(id)) bad(`the id "${id}" is missing, badly written or used twice`); ids.add(id); };
    for (const s of j.sections ?? []) {
      once(s.id);
      if (!s.title || !s.goal) bad(`${s.id}: needs a title and a goal`);
      if (!['guardianRank', 'power', 'steps'].includes(s.gate?.type)) bad(`${s.id}: unknown gate`);
      else if (s.gate.type !== 'steps') {
        if (!Number.isInteger(s.gate.value) || s.gate.value < 1) bad(`${s.id}: the gate needs a whole number`);
        facts(`${s.id} (goal)`, s.gateFacts);
      }
      if (!s.steps?.length) bad(`${s.id}: needs at least one step`);
      for (const x of s.steps ?? []) {
        once(x.id);
        if (!x.do || !x.where) bad(`${x.id}: needs "do" and "where"`);
        facts(x.id, x.facts);
        for (const l of x.links ?? []) {
          if (l.type === 'clip' ? !CLIPS.has(l.title) : l.type === 'group' ? !GROUPS.has(l.name) : true) bad(`${x.id}: no such clip or community: ${JSON.stringify(l)}`);
        }
        if (x.status !== 'draft' && x.status !== 'confirmed') bad(`${x.id}: unknown status`);
        if (x.status === 'confirmed' && !x.by?.startsWith('Jason')) bad(`${x.id}: confirmed without Jason`);
        if (!allowDrafts && x.status !== 'confirmed') bad(`${x.id}: still a draft, so it can't ship`);
        if (!allowDrafts && 'ask' in x) bad(`${x.id}: take out "ask" before it ships`);
      }
    }
    const steps = (j.sections ?? []).flatMap((s) => s.steps ?? []);
    if ((j.status === 'confirmed') !== steps.every((x) => x.status === 'confirmed')) bad('is confirmed exactly when every step is');
    if (dates.length && j.checked !== dates.sort()[0]) bad(`"checked" must be its oldest check date, ${dates[0]}`);
    if (dates.some((d) => d > today)) bad('a check date is in the future');
    if (/loadout\s*lens/i.test(JSON.stringify(j))) bad("leave this app's name out of the text");
  }
  return out;
}

// ---------- The files ----------
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
const found = files.map((file) => ({ file, j: JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as Journey }));
const wrong = problems(found, drafts);
if (wrong.length) {
  console.error(wrong.join('\n'));
  process.exit(1);
}

// ---------- The rules, on made-up journeys ----------
const fact: Fact = { says: 'x', source: 'x', url: 'https://example.com', checked: '2026-01-01' };
const step = (id: string) => ({ id, do: 'x', where: 'x', tip: null, links: [], facts: [fact], status: 'confirmed' as const, by: 'Jason, 2026-01-01' });
const a: Journey = {
  id: 'a', title: 'A', intro: 'x', after: null, checked: '2026-01-01', status: 'confirmed',
  sections: [
    { id: 's1', title: 'x', goal: 'x', gate: { type: 'guardianRank', value: 2 }, gateFacts: [fact], steps: [step('one'), step('two')] },
    { id: 's2', title: 'x', goal: 'x', gate: { type: 'power', value: 100 }, gateFacts: [fact], steps: [step('three')] },
  ],
};
const b: Journey = { ...a, id: 'b', after: 'a', sections: [{ ...a.sections[0], gate: { type: 'steps' }, steps: [step('four')] }] };
const none = new Set<string>();
const [s1, s2] = a.sections;
const s1Ticks = new Set(s1.steps.map((x) => tickKey(a, x)));
const aTicks = new Set([...s1Ticks, 'a.three']);

assert.equal(gateState(s1.gate, { guardianRank: 1 }), 'not-yet');
assert.equal(gateState(s1.gate, { guardianRank: 2 }), 'met');
assert.equal(gateState(s1.gate, {}), 'unknown');
assert.equal(gateState(s2.gate, { power: 99 }), 'not-yet');
assert.equal(gateState(s2.gate, { power: 100 }), 'met');
// Signed out: ticks decide, and every step counts.
assert.equal(sectionDone(a, s1, {}, new Set(['a.one'])), false);
assert.equal(sectionDone(a, s1, {}, s1Ticks), true);
// Signed in: Bungie decides, with or without ticks.
assert.equal(sectionDone(a, s1, { guardianRank: 2 }, none), true);
assert.equal(sectionDone(a, s1, { guardianRank: 1 }, s1Ticks), false);
assert.equal(allTicked(a, s1, s1Ticks), true);
// The first section that isn't done is the one to work on.
assert.equal(currentSection(a, {}, none), s1);
assert.equal(currentSection(a, { guardianRank: 5, power: 50 }, none), s2);
assert.equal(currentSection(a, { guardianRank: 5, power: 550 }, none), undefined);
// The next journey opens when the first is done.
assert.equal(waitsFor(b, [a, b], {}, none), a);
assert.equal(waitsFor(b, [a, b], {}, aTicks), undefined);
assert.equal(waitsFor(b, [a, b], { guardianRank: 6, power: 300 }, none), undefined);
assert.equal(waitsFor(a, [a, b], {}, none), undefined);
assert.equal(journeyDone(b, { guardianRank: 11, power: 550 }, none), false); // only ticks finish a "steps" section

// ---------- The checker itself: each of these has to be caught ----------
const ok = [{ file: 'a.json', j: a }, { file: 'b.json', j: b }];
assert.deepEqual(problems(ok, false), []);
const breaks: [string, (j: any) => void][] = [
  ['still a draft', (j) => { j.sections[0].steps[0].status = 'draft'; j.status = 'draft'; }],
  ['confirmed without Jason', (j) => { j.sections[0].steps[0].by = null; }],
  ['has no source', (j) => { j.sections[0].steps[0].facts = []; }],
  ['the date it was checked', (j) => { j.sections[0].steps[0].facts = [{ ...fact, checked: 'soon' }]; }],
  ['needs a link', (j) => { j.sections[0].steps[0].facts = [{ ...fact, url: null }]; }],
  ['used twice', (j) => { j.sections[0].steps[1].id = 'one'; }],
  ['no such clip', (j) => { j.sections[0].steps[0].links = [{ type: 'clip', title: 'No clip like this' }]; }],
  ['no such clip', (j) => { j.sections[0].steps[0].links = [{ type: 'group', name: 'No Discord like this' }]; }],
  ['unknown gate', (j) => { j.sections[0].gate = { type: 'raid' }; }],
  ["doesn't exist", (j) => { j.after = 'nowhere'; }],
  ['in a circle', (j) => { j.after = 'b'; }],
  ['take out "ask"', (j) => { j.sections[0].steps[0].ask = 'x'; }],
  ['name out of the text', (j) => { j.intro = 'Welcome to Loadout Lens'; }],
];
for (const [want, spoil] of breaks) {
  const j = structuredClone(a);
  spoil(j);
  const got = problems([{ file: 'a.json', j }, ok[1]], false);
  assert(got.some((p) => p.includes(want)), `the checker missed: ${want} (got ${JSON.stringify(got)})`);
}

const count = found.reduce((n, { j }) => n + j.sections.reduce((m, s) => m + s.steps.length, 0), 0);
console.log(`journeys: ${found.length} ${drafts ? 'in the drafts folder' : 'confirmed'}, ${count} steps checked`);
