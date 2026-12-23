/**
 * The how-to clip player: a pop-up with a cursor, button prompts, and play / pause / step.
 * The clips themselves are in flows.ts (menu walkthroughs) and gearclips.ts (mods and loadouts),
 * drawn in our own style to match the game's screens.
 */
import './clips.css';

export interface ClipMod { name: string; icon: string; energy: number }

export type Key = 'menu' | 'A' | 'B' | 'X' | 'Y' | 'LT' | 'RB' | 'stick' | 'left' | 'right' | 'up' | 'down';
export type Keys = Record<Key, [glyph: string, name: string]>;
export type St = Record<string, string | number | null>;
export interface Act { to?: string; key?: Key; label?: string; st?: St }
export interface Step { txt: (k: Keys) => string; acts: Act[]; hold?: number }
/** credit: a source to name and link under the steps (Clarity asks for a link). */
export interface Clip { title: string; note: string; credit?: { text: string; url: string }; scene: string; base: St; steps: Step[]; render: (q: Q, st: St) => void }
export type Q = <E extends Element = HTMLElement>(sel: string) => E;

const DPAD = { left: ['◀', 'left on the D-pad'], right: ['▶', 'right on the D-pad'], up: ['▲', 'up on the D-pad'], down: ['▼', 'down on the D-pad'] } satisfies Partial<Keys>;
const PADS: Record<'xb' | 'ps', Keys> = {
  xb: { menu: ['☰', 'Menu'], A: ['A', 'A'], B: ['B', 'B'], X: ['X', 'X'], Y: ['Y', 'Y'], LT: ['LT', 'the left trigger (LT)'], RB: ['RB', 'RB'], stick: ['L', 'left stick'], ...DPAD },
  ps: { menu: ['≡', 'Options'], A: ['✕', 'Cross'], B: ['○', 'Circle'], X: ['□', 'Square'], Y: ['△', 'Triangle'], LT: ['L2', 'L2'], RB: ['R1', 'R1'], stick: ['L', 'left stick'], ...DPAD },
};
const PAD_KEY = 'lens-pad';

export const esc = (s: string | number) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const WORLD = `<svg class="cl-world" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="clsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#140f3a"/><stop offset=".62" stop-color="#4a2f7a"/><stop offset="1" stop-color="#e0845c"/></linearGradient></defs><rect width="800" height="500" fill="url(#clsky)"/><circle cx="590" cy="150" r="92" fill="#f3e6dc"/><path d="M0 330 L90 270 L170 310 L260 240 L360 300 L450 255 L560 315 L660 260 L800 320 V500 H0Z" fill="#6a4a8e" opacity=".75"/><path d="M0 380 L120 320 L210 360 L320 300 L430 370 L540 330 L650 380 L800 340 V500 H0Z" fill="#3a2860"/><path d="M0 430 Q200 395 400 420 T800 415 V500 H0Z" fill="#1a1236"/></svg>`;

// ---------- Player: pop-up, cursor, button prompts, play / pause / step

export function playClip(clip: Clip): void {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pad: 'xb' | 'ps' = localStorage.getItem(PAD_KEY) === 'ps' ? 'ps' : 'xb';
  const dlg = document.createElement('dialog');
  dlg.className = 'clip';
  dlg.innerHTML = `<div class="cl-head"><h3></h3><button type="button" class="cl-x" aria-label="Close">✕</button></div>
    <div class="cl-body">
      <div class="cl-frame"><div class="cl-scene" role="img">${clip.scene}<div class="cl-cursor"><i></i></div><div class="cl-prompt"><span class="cl-key"></span><span class="cl-ptext"></span></div></div></div>
      <div class="cl-side">
        <div class="cl-ctl"><button type="button" data-c="prev" aria-label="Previous step">◀</button><button type="button" data-c="play"></button><button type="button" data-c="next" aria-label="Next step">▶</button>
          <div class="cl-seg" role="group" aria-label="Controller"><button type="button" data-p="xb">Xbox</button><button type="button" data-p="ps">PlayStation</button></div></div>
        <ol class="cl-steps">${clip.steps.map((_, n) => `<li data-i="${n}"></li>`).join('')}</ol>
        <p class="cl-note"></p>
      </div>
    </div>`;
  const q: Q = (sel) => dlg.querySelector(sel)!;
  q('h3').textContent = clip.title;
  q('.cl-note').textContent = clip.note;
  if (clip.credit) {
    const a = Object.assign(document.createElement('a'), { href: clip.credit.url, target: '_blank', rel: 'noopener', textContent: clip.credit.text });
    const p = document.createElement('p');
    p.className = 'cl-note';
    p.append('Source: ', a, '.');
    q('.cl-side').append(p);
  }
  q('.cl-scene').setAttribute('aria-label', clip.title);
  const stage = q('.cl-scene'), cur = q('.cl-cursor'), list = q('.cl-steps');
  const target = (t: string) => stage.querySelector<HTMLElement>(`[data-t="${t}"]`);

  // Each step starts where the one before ended, so any step can be jumped to.
  const start: St[] = [{ ...clip.base }];
  for (let n = 1; n < clip.steps.length; n++) start.push(Object.assign({ ...start[n - 1] }, ...clip.steps[n - 1].acts.map((a) => a.st ?? {})));
  const endAt = (n: number): string | null => {
    for (let m = n; m >= 0; m--) {
      const t = clip.steps[m].acts.map((a) => a.to).filter(Boolean).pop();
      if (t) return t;
    }
    return null;
  };

  let i = 0, playing = !reduced, timers: number[] = [], last: string | null = null, st: St = {};
  const later = (f: () => void, ms: number) => timers.push(window.setTimeout(f, reduced ? 0 : ms));
  const stop = () => { timers.forEach(clearTimeout); timers = []; };

  function place(t: string | null, instant: boolean) {
    const el = t ? target(t) : null;
    if (!el || st.verdict) { cur.style.opacity = '0'; return; }
    if (cur.style.opacity !== '1') instant = true;
    if (instant) cur.classList.add('jump');
    // Layout position, not getBoundingClientRect: pop-up squares are still sliding in when the cursor is placed.
    cur.style.transform = `translate(${el.offsetLeft + el.offsetWidth / 2}px,${el.offsetTop + el.offsetHeight / 2}px)`;
    cur.style.opacity = '1';
    if (instant) { void cur.offsetWidth; cur.classList.remove('jump'); }
  }
  function prompt(a: Act) {
    if (!a.key && !a.label && q('.cl-ptext').textContent) return; // a cursor-only move keeps the last prompt
    q('.cl-key').textContent = a.key ? PADS[pad][a.key][0] : '';
    q('.cl-ptext').textContent = a.label ?? '';
  }
  function labels() {
    [...list.children].forEach((li, n) => { li.textContent = clip.steps[n].txt(PADS[pad]); li.className = n === i ? 'on' : n < i ? 'done' : ''; });
    // On a phone the scene stays pinned at the top, so bring the step being shown into view under it.
    if (playing && matchMedia('(max-width: 899px)').matches) (list.children[i] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
    dlg.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === pad)));
    const p = q<HTMLButtonElement>('[data-c=play]');
    p.textContent = playing ? '❚❚' : '▶︎ Play';
    p.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  function press() {
    cur.classList.remove('press'); void cur.offsetWidth; cur.classList.add('press');
    const p = q('.cl-prompt'); p.classList.add('bump'); setTimeout(() => p.classList.remove('bump'), 160);
  }
  function go(n: number) {
    stop();
    i = (n + clip.steps.length) % clip.steps.length;
    st = { ...start[i] };
    clip.render(q, st);
    labels();
    prompt(clip.steps[i].acts[0]);
    last = endAt(i - 1);
    place(last, true);
    let t = 150;
    for (const a of clip.steps[i].acts) {
      later(() => { prompt(a); if (a.to) { last = a.to; place(a.to, false); } }, t);
      t += a.to ? 1000 : 500;
      if (a.st || a.key) {
        later(() => {
          if (a.key && a.key !== 'stick') press();
          Object.assign(st, a.st ?? {});
          clip.render(q, st);
          if (typeof st.flash === 'string' && a.st?.flash) { last = st.flash; place(last, false); } else place(last, true);
        }, t);
        t += 700;
      }
    }
    if (playing) later(() => go(i + 1), t + (clip.steps[i].hold ?? 1600));
  }

  dlg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button,li');
    if (!b) { if (e.target === dlg) dlg.close(); return; }
    if (b.classList.contains('cl-x')) dlg.close();
    else if (b.dataset.c === 'prev') go(i - 1);
    else if (b.dataset.c === 'next') go(i + 1);
    else if (b.dataset.c === 'play') { playing = !playing; go(i); }
    else if (b.dataset.p) { pad = b.dataset.p as 'xb' | 'ps'; localStorage.setItem(PAD_KEY, pad); labels(); prompt(clip.steps[i].acts.at(-1)!); }
    else if (b.dataset.i) go(Number(b.dataset.i));
  });
  const ro = new ResizeObserver(() => place(last, true));
  dlg.addEventListener('close', () => { stop(); ro.disconnect(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  ro.observe(stage);
  go(0);
}
