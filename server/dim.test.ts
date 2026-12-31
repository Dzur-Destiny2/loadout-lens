/**
 * Checks how the app asks DIM for a shared build: with a key, without one, and when DIM says no.
 * Runs with `npm run check` (and so in CI). It never contacts DIM: `fetch` is replaced below.
 */
import assert from 'node:assert/strict';
import type { Manifest } from './manifest.js';

for (const k of ['BUNGIE_API_KEY', 'BUNGIE_CLIENT_ID', 'BUNGIE_CLIENT_SECRET']) process.env[k] ||= 'not-used-by-this-check';
const { env } = await import('./env.js');
const { fetchBuild } = await import('./dim.js');

const manifest: Manifest = { version: 'test', items: {}, sets: {}, buckets: {} };
const LINK = 'https://dim.gg/abc1234/Test-Build';
let sent: { url: string; headers: Record<string, string> } | undefined;

/** Ask for the test link with this key ('' = none set), with DIM answering `status`. */
async function ask(key: string, status = 200) {
  env.dimApiKey = key;
  sent = undefined;
  globalThis.fetch = (async (url: unknown, init?: { headers?: Record<string, string> }) => {
    sent = { url: String(url), headers: init?.headers ?? {} };
    return new Response(JSON.stringify({ loadout: { name: 'Test Build', classType: 1, equipped: [], unequipped: [] } }), { status });
  }) as typeof fetch;
  return fetchBuild(LINK, manifest);
}

assert.equal((await ask('')).name, 'Test Build', 'a site without a DIM key can still open a link');
assert.match(sent!.url, /loadout_share\?shareId=abc1234$/);
assert.ok(!('X-API-Key' in sent!.headers), 'no key set, so no key is sent, not even a blank one');

await ask('made-up-key');
assert.equal(sent!.headers['X-API-Key'], 'made-up-key', 'a key that is set is still used');

for (const status of [401, 403]) await assert.rejects(ask('', status), /not letting this site read shared builds/);
await assert.rejects(ask('', 404), /no shared build with the id "abc1234"/);
await assert.rejects(ask('', 500), /HTTP 500/);

console.log('dim: shared builds open with or without a key');
