import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './env.js';

/**
 * Community Insights from Clarity (https://d2clarity.com): measured numbers for armor mods,
 * exotic perks, aspects, fragments and weapon perks, which Bungie's own text leaves out.
 *
 * Usage rules (https://www.d2clarity.com/partnerships): credit Clarity and link d2clarity.com
 * next to the text, make clear it is not ours, link their Discord for feedback, never change
 * the text without saying so, and keep our copy up to date. A public site with more than
 * 150 possible users needs a (free) partnership first: see private/DEPLOY.md.
 *
 * The text is shown exactly as Clarity wrote it; we only join its pieces into lines.
 */

const BASE = 'https://raw.githubusercontent.com/Database-Clarity/Live-Clarity-Database/live';
const VERSION_URL = `${BASE}/versions.json`;
const DATA_URL = `${BASE}/descriptions/dim.json`;
const FILE = path.join(DATA_DIR, '.manifest', 'clarity.json');
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

interface Line { text?: string; classNames?: string[] }
interface Block { linesContent?: Line[]; classNames?: string[] }
interface Entry { hash: number; name: string; descriptions?: { en?: Block[] } }
interface Store { version: number; insights: Record<string, string[]> }

let store: Store | null = null;
let checking: Promise<void> | null = null;

/** Clarity's lines for one item (mod, perk, aspect, fragment), or undefined if it has none. */
export function insightFor(hash: number): string[] | undefined {
  return store?.insights[hash];
}

/** Turn Clarity's blocks into plain lines. Spacers and empty blocks are dropped. */
export function toLines(blocks: Block[]): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    const text = (b.linesContent ?? []).map((l) => l.text ?? '').join('').replace(/\s+/g, ' ').trim();
    if (text) out.push(text);
  }
  return out;
}

async function refresh(): Promise<void> {
  const v = await fetch(VERSION_URL, { signal: AbortSignal.timeout(15000) });
  if (!v.ok) throw new Error(`versions.json: HTTP ${v.status}`);
  const version = Number((await v.json() as { descriptions?: number }).descriptions);
  if (store && store.version === version) return;

  const r = await fetch(DATA_URL, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`dim.json: HTTP ${r.status}`);
  const data = await r.json() as Record<string, Entry>;
  const insights: Record<string, string[]> = {};
  for (const [hash, e] of Object.entries(data)) {
    const lines = toLines(e.descriptions?.en ?? []);
    if (lines.length) insights[hash] = lines;
  }
  store = { version, insights };
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(store));
  console.log(`  Clarity Community Insights: version ${version}, ${Object.keys(insights).length} items`);
}

function check(): Promise<void> {
  checking ??= refresh()
    .catch((e: Error) => console.warn(`  Clarity data not updated (${e.message}); ${store ? 'keeping the saved copy' : 'insights are off for now'}.`))
    .finally(() => { checking = null; });
  return checking;
}

/** Load the saved copy, then check Clarity for a newer one now and every few hours. */
export async function startClarity(): Promise<void> {
  if (existsSync(FILE)) {
    try { store = JSON.parse(await readFile(FILE, 'utf8')) as Store; } catch { store = null; }
  }
  void check();
  setInterval(() => void check(), CHECK_EVERY_MS).unref();
}
