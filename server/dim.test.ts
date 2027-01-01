/**
 * Checks how the app asks DIM for a shared build: always with our key, and what the page says when DIM refuses.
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

assert.equal((await ask('made-up-key')).name, 'Test Build');
assert.match(sent!.url, /loadout_share\?shareId=abc1234$/);
assert.equal(sent!.headers['X-API-Key'], 'made-up-key', 'every request carries the key');

await assert.rejects(ask(''), /DIM_API_KEY is not set/);
assert.equal(sent, undefined, 'no key set, so DIM is not asked at all');

for (const status of [401, 403]) await assert.rejects(ask('made-up-key', status), /not letting this site read shared builds/);
await assert.rejects(ask('made-up-key', 404), /no shared build with the id "abc1234"/);
await assert.rejects(ask('made-up-key', 500), /HTTP 500/);

console.log('dim: shared builds are always asked for with the key');
