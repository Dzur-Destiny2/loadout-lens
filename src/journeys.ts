/**
 * The Journeys page: one card per journey, with folded sections and steps to tick off.
 * Guardian Rank and Power come from Bungie when signed in. Ticks made by hand are kept in this browser only.
 */
import './journeys.css';
import { playClip } from './clips.js';
import { GROUP_LINKS, HOWTOS, type Samples } from './howto.js';
import { JOURNEYS } from './journey-files.js';
import { allTicked, currentSection, gateState, journeyDone, sectionDone, tickKey, waitsFor, type Journey, type JourneySection, type JourneyStep, type Progress, type StepLink } from './journey-format.js';

/** With no confirmed journey there is nothing to open, so the button stays away. */
export const hasJourneys = JOURNEYS.length > 0;

const PREFIX = 'journeys.';

/** Element helper, the same as in main.ts: text is never parsed as HTML. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...(children.filter((c) => c !== null && c !== undefined && c !== false) as (Node | string)[]));
  return el;
}

// ---------- Ticks, in this browser ----------
const ticks = new Set<string>();
let canSave = true;

function readTicks(): void {
  try {
    ticks.clear();
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) ticks.add(k.slice(PREFIX.length));
  } catch {
    canSave = false;
  }
}

function setTick(key: string, on: boolean): void {
  if (on) ticks.add(key);
  else ticks.delete(key);
  try {
    if (on) localStorage.setItem(PREFIX + key, '1');
    else localStorage.removeItem(PREFIX + key);
  } catch {
    canSave = false;
  }
}

// ---------- Rank and Power, from Bungie ----------
interface Seen { signedIn: boolean; progress: Progress; problem?: boolean }

async function askBungie(): Promise<Seen> {
  try {
    const res = await fetch('/api/account');
    const acc = (await res.json()) as { signedIn: boolean; error?: string; guardianRank?: number; characters?: { light: number }[] };
    if (!acc.signedIn) return { signedIn: false, progress: {} };
    if (!res.ok || acc.error) return { signedIn: true, progress: {}, problem: true };
    const power = Math.max(0, ...(acc.characters ?? []).map((c) => c.light));
    return { signedIn: true, progress: { guardianRank: acc.guardianRank, power: power || undefined } };
  } catch {
    return { signedIn: true, progress: {}, problem: true };
  }
}

// ---------- The page ----------
let samples: Promise<Samples> | undefined;

/** A step's link: plays a "How do I…?" clip here, or opens a community in a new tab. */
function linkEl(l: StepLink): HTMLElement | null {
  if (l.type === 'group') {
    const g = GROUP_LINKS.find((x) => x.name === l.name);
    return g ? h('a', { className: 'journey-link', href: g.url, target: '_blank', rel: 'noopener noreferrer', title: g.blurb }, `${g.name} ↗`) : null;
  }
  const make = HOWTOS.find((x) => x.title === l.title)?.make;
  if (!make) return null;
  const b = h('button', { className: 'journey-link', type: 'button' }, `▶ ${l.title}`);
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      samples ??= fetch('/api/howto').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));
      playClip(make(await samples));
      b.textContent = `▶ ${l.title}`;
    } catch {
      samples = undefined;
      b.textContent = 'Could not load the clip. Try again';
    } finally {
      b.disabled = false;
    }
  });
  return b;
}

const month = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const WHAT = { guardianRank: 'Guardian Rank', power: 'Power' } as const;

/** Draws the page into `root`, and asks Bungie again each time it is called. */
export async function openJourneys(root: HTMLElement): Promise<void> {
  readTicks();
  if (!root.childElementCount) root.replaceChildren(h('p', { className: 'muted' }, 'Loading your journeys…'));
  let seen = await askBungie();
  /** Sections the player folded or opened themselves. Everything else follows their progress. */
  const chosen = new Map<string, boolean>();

  const draw = (focus?: string) => {
    root.replaceChildren(statusEl(), ...JOURNEYS.map(journeyEl));
    if (focus) root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`)?.focus();
  };

  const again = async (b: HTMLButtonElement) => {
    b.disabled = true;
    b.textContent = 'Checking…';
    seen = await askBungie();
    draw('again');
  };

  function statusEl(): HTMLElement {
    const { guardianRank, power } = seen.progress;
    const have = [guardianRank !== undefined && `Guardian Rank ${guardianRank}`, power !== undefined && `${power} Power on your strongest character`].filter(Boolean).join(' · ');
    const check = seen.signedIn && h('button', { className: 'link', type: 'button' }, 'Check again');
    if (check) {
      check.dataset.key = 'again';
      check.addEventListener('click', () => again(check));
    }
    return h('div', { className: 'journey-status' },
      h('p', {},
        seen.problem ? h('span', { className: 'warn' }, 'Bungie did not answer, so your rank and Power are missing here. You can still tick steps yourself. ')
          : have ? `From Bungie: ${have}. `
            : 'Tick each step yourself as you go. If you sign in, your Guardian Rank and Power are checked for you. ',
        check,
      ),
      h('p', { className: 'muted small' }, canSave ? 'Steps you tick are saved in this browser only.' : 'This browser does not let the site save anything, so your ticks are gone when you close the page.'),
    );
  }

  function journeyEl(j: Journey): HTMLElement {
    const first = waitsFor(j, JOURNEYS, seen.progress, ticks);
    if (first) {
      return h('section', { className: 'card journey locked' }, h('h2', {}, j.title), h('p', { className: 'muted' }, `Opens when you finish "${first.title}".`));
    }
    const done = journeyDone(j, seen.progress, ticks);
    return h('section', { className: 'card journey' },
      h('h2', {}, j.title, done && h('span', { className: 'badge ok' }, '✓ Done')),
      h('p', {}, j.intro),
      ...j.sections.map((s) => sectionEl(j, s)),
      h('p', { className: 'muted small' }, `Steps last checked ${month(j.checked)}. The game changes, so a step may look different.`),
    );
  }

  function sectionEl(j: Journey, s: JourneySection): HTMLElement {
    const id = `${j.id}/${s.id}`;
    const done = sectionDone(j, s, seen.progress, ticks);
    const now = currentSection(j, seen.progress, ticks) === s;
    const gate = gateState(s.gate, seen.progress);
    const count = s.steps.filter((x) => ticks.has(tickKey(j, x))).length;
    const el = h('details', { className: `journey-section${done ? ' done' : now ? ' now' : ''}`, open: chosen.get(id) ?? now },
      h('summary', {},
        h('span', { className: 'journey-goal' }, h('b', {}, s.title), h('span', { className: 'muted' }, s.goal)),
        h('span', { className: `badge${done ? ' ok' : ''}` }, done ? '✓ Done' : now ? `${count} of ${s.steps.length}` : 'Later'),
      ),
      h('ul', { className: 'journey-steps' }, ...s.steps.map((x) => stepEl(j, x, gate === 'met'))),
      // Every step ticked, but Bungie doesn't agree yet: say so instead of leaving the player stuck.
      gate === 'not-yet' && allTicked(j, s, ticks) && s.gate.type !== 'steps' && h('p', { className: 'warn' },
        `Every step is ticked, but Bungie still says ${WHAT[s.gate.type]} ${seen.progress[s.gate.type]}. Look over the steps again, then use "Check again" at the top. Bungie can take a few minutes.`),
    );
    el.querySelector('summary')!.addEventListener('click', () => chosen.set(id, !el.open));
    return el;
  }

  function stepEl(j: Journey, x: JourneyStep, fromBungie: boolean): HTMLElement {
    const key = tickKey(j, x);
    const box = h('input', { type: 'checkbox', checked: fromBungie || ticks.has(key), disabled: fromBungie });
    box.dataset.key = key;
    box.addEventListener('change', () => {
      setTick(key, box.checked);
      draw(key);
    });
    const links = x.links.map(linkEl).filter((l) => l !== null);
    return h('li', { className: box.checked ? 'ticked' : '' },
      h('label', {}, box, h('span', {}, h('b', {}, x.do), h('span', { className: 'muted small' }, `Where: ${x.where}`))),
      x.tip && h('p', { className: 'journey-tip' }, x.tip),
      links.length > 0 && h('div', { className: 'journey-links' }, ...links),
    );
  }

  draw();
}
