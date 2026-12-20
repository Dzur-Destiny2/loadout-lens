/**
 * Short animated how-to clips, filled with the player's own gear.
 * Drawn in our own simple style (a stand-in Character screen); the only game art used is the
 * item and mod icons the Bungie API already gives us. Opens in a pop-up and stops when closed.
 */
import './clips.css';

export interface ClipMod { name: string; icon: string; energy: number }
/** sample: the gear is an example (the "How do I…?" list), not the player's own. */
export interface SocketClipData { sample?: boolean; slot: string; name: string; icon: string; cap: number; done: ClipMod[]; mod: ClipMod; pendingAfter: number }
/** last.insight: Clarity's Community Insights for the mod, exactly as written there. */
export interface TradeClipData { sample?: boolean; slot: string; name: string; icon: string; cap: number; stat: string; tenCost: number; fiveCost: number; others: ClipMod[]; last: ClipMod & { effect?: string; insight?: string[] } }
/** icon: shown on the new loadout slot (the player's subclass, when we know it). */
export interface LoadoutClipData { sample?: boolean; icon?: string }

export type Key = 'menu' | 'A' | 'B' | 'X' | 'Y' | 'LT' | 'RB' | 'stick' | 'left' | 'right' | 'up' | 'down';
export type Keys = Record<Key, [glyph: string, name: string]>;
export type St = Record<string, string | number | null>;
export interface Act { to?: string; key?: Key; label?: string; st?: St }
export interface Step { txt: (k: Keys) => string; acts: Act[]; hold?: number }
/** credit: a source to name and link under the steps (Clarity asks for a link). */
export interface Clip { title: string; note: string; credit?: { text: string; url: string }; scene: string; base: St; steps: Step[]; render: (q: Q, st: St) => void }
type Q = <E extends Element = HTMLElement>(sel: string) => E;

const DPAD = { left: ['◀', 'left on the D-pad'], right: ['▶', 'right on the D-pad'], up: ['▲', 'up on the D-pad'], down: ['▼', 'down on the D-pad'] } satisfies Partial<Keys>;
const PADS: Record<'xb' | 'ps', Keys> = {
  xb: { menu: ['☰', 'Menu'], A: ['A', 'A'], B: ['B', 'B'], X: ['X', 'X'], Y: ['Y', 'Y'], LT: ['LT', 'the left trigger (LT)'], RB: ['RB', 'RB'], stick: ['L', 'left stick'], ...DPAD },
  ps: { menu: ['≡', 'Options'], A: ['✕', 'Cross'], B: ['○', 'Circle'], X: ['□', 'Square'], Y: ['△', 'Triangle'], LT: ['L2', 'L2'], RB: ['R1', 'R1'], stick: ['L', 'left stick'], ...DPAD },
};
const PAD_KEY = 'lens-pad';

export const esc = (s: string | number) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sum = (m: ClipMod[]) => m.reduce((n, x) => n + x.energy, 0);
const modPic = (m: ClipMod) => (m.icon ? `<img src="${esc(m.icon)}" alt="">` : '<i class="dot"></i>');
const DUMMY = ['#8fd3ff', '#7ee0a8', '#ff9a6b', '#c9d4f5', '#b689ff'];

/** Stand-in shapes for the armor column; the piece being changed shows its real icon instead. */
const SLOT_GLYPH: Record<string, string> = {
  Helmet: 'M8 32C8 18 15 8 24 8s16 10 16 24v8H31l-2-9h-10l-2 9H8z',
  Arms: 'M14 42V22l4-9h4v11h2V10h4v13h2V12h4v15l4-4 3 3-9 12v4z',
  Chest: 'M10 14l8-6h12l8 6-3 28H13z',
  Legs: 'M12 6h9v30l4 6H10zM27 6h9v36H23l4-6z',
  'Class item': 'M24 5l14 10v18L24 43 10 33V15z',
};
const ARMOR = Object.keys(SLOT_GLYPH);

/** Energy bar: `used` solid, then `add` gold (red past the cap), with `free` of the used shown as about to be freed. */
function pips(cap: number, used: number, add = 0, free = 0): string {
  const n = Math.max(cap, used + add);
  return Array.from({ length: n }, (_, i) => {
    let c = '';
    if (i < used) c = i >= used - free ? 'free' : 'on';
    else if (i < used + add) c = i < cap ? 'pre' : 'over';
    return `<i class="${c}${i === cap ? ' cap' : ''}"></i>`;
  }).join('');
}

function charScreen(slot: string, icon: string): string {
  return `<div class="cl-char">
    <div class="cl-tab">CHARACTER</div>
    <div class="cl-weap">${[0, 1, 2].map(() => '<div class="cl-tile wide"><svg viewBox="0 0 64 32"><path d="M2 12h40l8-5h8v8h-7l-3 5H30l-3 10h-8l3-10H2z"/></svg></div>').join('')}</div>
    <svg class="cl-guardian" data-t="me" viewBox="0 0 200 260"><path d="M100 18c-26 0-44 22-44 50 0 14 5 26 13 34-30 10-50 36-56 76l-5 82h184l-5-82c-6-40-26-66-56-76 8-8 13-20 13-34 0-28-18-50-44-50z"/><circle cx="90" cy="70" r="3.5"/><circle cx="110" cy="70" r="3.5"/></svg>
    <div class="cl-armor">${ARMOR.map((s) => (s === slot
      ? `<div class="cl-tile" data-t="piece">${icon ? `<img src="${esc(icon)}" alt="">` : `<svg viewBox="0 0 48 48"><path d="${SLOT_GLYPH[s]}"/></svg>`}</div>`
      : `<div class="cl-tile"><svg viewBox="0 0 48 48"><path d="${SLOT_GLYPH[s]}"/></svg></div>`)).join('')}</div>
  </div>`;
}

function panel(d: { slot: string; name: string; icon: string }, inner: string): string {
  return `<div class="cl-panel">
    <div class="cl-show"><div class="cl-spin">${d.icon ? `<img src="${esc(d.icon)}" alt="">` : `<svg viewBox="0 0 48 48"><path d="${SLOT_GLYPH[d.slot] ?? SLOT_GLYPH.Helmet}"/></svg>`}</div><div class="cl-floor"></div></div>
    <div class="cl-info"><h4>${esc(d.name)}</h4><div class="cl-lbl">${esc(d.slot)} · energy <b data-r="en"></b></div><div class="cl-pips" data-r="pips"></div>${inner}</div>
  </div>`;
}

/** Out in the world, before the menu opens. */
export const WORLD = `<svg class="cl-world" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="clsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#140f3a"/><stop offset=".62" stop-color="#4a2f7a"/><stop offset="1" stop-color="#e0845c"/></linearGradient></defs><rect width="800" height="500" fill="url(#clsky)"/><circle cx="590" cy="150" r="92" fill="#f3e6dc"/><path d="M0 330 L90 270 L170 310 L260 240 L360 300 L450 255 L560 315 L660 260 L800 320 V500 H0Z" fill="#6a4a8e" opacity=".75"/><path d="M0 380 L120 320 L210 360 L320 300 L430 370 L540 330 L650 380 L800 340 V500 H0Z" fill="#3a2860"/><path d="M0 430 Q200 395 400 420 T800 415 V500 H0Z" fill="#1a1236"/></svg>`;

// ---------- Clip 1: socket a mod (checked against an in-game recording: Y opens details, A applies)

export function socketClip(d: SocketClipData): Clip {
  const before = sum(d.done), after = before + d.mod.energy;
  const empties = Math.min(d.pendingAfter, Math.max(0, 5 - d.done.length - 1));
  return {
    title: `How to add ${d.mod.name}`,
    note: d.sample ? `Sample gear: ${d.name}. On your own armor the steps are the same. The other screen parts are simplified.` : `Uses your ${d.name}. The other screen parts are simplified.`,
    scene: `${WORLD}
      ${charScreen(d.slot, d.icon)}
      ${panel(d, `<div class="cl-lbl">Mods</div><div class="cl-slots" data-r="slots"></div><div class="cl-picker" data-r="picker"></div><div class="cl-tip" data-r="tip"></div>`)}`,
    base: { screen: 'world', sel: 0, panel: 0, picker: 0, hover: 0, socketed: 0 },
    steps: [
      { txt: (k) => `Press ${k.menu[1]} to open your Character screen.`, acts: [{ key: 'menu', label: 'Character screen', st: { screen: 'char' } }] },
      { txt: (k) => `Move the cursor to ${d.sample ? 'the' : 'your'} ${d.slot.toLowerCase()} (${d.name}) with the ${k.stick[1]}.`, acts: [{ to: 'me' }, { to: 'piece', key: 'stick', label: 'Move cursor', st: { sel: 1 } }] },
      { txt: (k) => `Press ${k.Y[1]} to open its details.`, acts: [{ key: 'Y', label: 'Details', st: { panel: 1 } }] },
      { txt: (k) => `Move to an empty mod slot (the + square) and press ${k.A[1]}. The mods that fit it show below.`, acts: [{ to: 'slot', key: 'A', label: 'Open mod slot', st: { picker: 1 } }] },
      { txt: () => `Find ${d.mod.name}. The list can have more than one page. The gold squares show the ${d.mod.energy} energy it will use.`, acts: [{ to: 'mod', key: 'stick', label: d.mod.name, st: { hover: 1 } }] },
      { txt: (k) => `Press ${k.A[1]} to apply it. Mods are free, so you can swap them any time.`, acts: [{ key: 'A', label: 'Apply', st: { picker: 0, hover: 0, socketed: 1 } }, { to: 'slot' }] },
      { txt: (k) => `Press ${k.B[1]} to back out. Done.`, acts: [{ key: 'B', label: 'Back', st: { panel: 0 } }, { to: 'piece' }], hold: 3200 },
    ],
    render(q, st) {
      const stage = q('.cl-scene');
      stage.dataset.screen = String(st.screen);
      stage.classList.toggle('sel', !!st.sel);
      stage.classList.toggle('panel', !!st.panel);
      const used = st.socketed ? after : before;
      q('[data-r=en]').textContent = st.hover ? `${before} + ${d.mod.energy} = ${after} / ${d.cap}` : `${used} / ${d.cap}`;
      q('[data-r=pips]').innerHTML = pips(d.cap, used, st.hover ? d.mod.energy : 0);
      q('[data-r=slots]').innerHTML = [
        ...d.done.map((m) => `<div class="cl-sq full">${modPic(m)}</div>`),
        `<div class="cl-sq ${st.socketed ? 'full flash' : 'empty'}" data-t="slot">${st.socketed ? modPic(d.mod) : '+'}</div>`,
        ...Array.from({ length: empties }, () => '<div class="cl-sq empty">+</div>'),
      ].join('');
      const pk = q('[data-r=picker]');
      pk.innerHTML = [0, 1, 2, 3, 4, 5].map((i) => (i === 1
        ? `<div class="cl-pm${st.hover ? ' hov' : ''}" data-t="mod">${modPic(d.mod)}</div>`
        : `<div class="cl-pm"><i class="dot" style="background:${DUMMY[i % DUMMY.length]}"></i></div>`)).join('');
      pk.classList.toggle('open', !!st.picker);
      q('[data-r=tip]').textContent = st.hover ? `${d.mod.name} · uses ${d.mod.energy} energy` : '';
    },
  };
}

// ---------- Clip 2: why +5 instead of +10 (checked against an in-game recording)

/** When a mod's worth depends on the activity. Owner's advice (private issue #7). */
const ADVICE: Record<string, string> = {
  Firepower: 'Lots of enemies (Onslaught, Renegades): 3 Firepower is worth it. Nightfalls: 2 Firepower plus a mod for your class ability, grenade or melee may serve you better.',
};

export function tradeClip(d: TradeClipData): Clip {
  const others = sum(d.others), withTen = d.tenCost + others, withFive = d.fiveCost + others;
  const left = d.cap - withTen, saves = d.tenCost - d.fiveCost;
  const L = d.last, advice = ADVICE[L.name];
  return {
    title: `Why +5 ${d.stat}, not +10?`,
    note: d.sample ? `Sample gear: ${d.name}. Real costs from Bungie's game data.` : `Real costs for your ${d.name}, from Bungie's game data.`,
    credit: L.insight?.length ? { text: `${L.name} numbers: Clarity Community Insights (numbers split by | go with 1|2|3 copies)`, url: 'https://d2clarity.com' } : undefined,
    scene: panel(d, `<div class="cl-slots" data-r="slots"></div><div class="cl-picker" data-r="picker"></div><div class="cl-tip" data-r="tip"></div>`) +
      `<div class="cl-verdict" data-r="verdict">
        <div class="cl-trade"><div class="cl-card lose"><b>−5 ${esc(d.stat)}</b><p>+10 ${esc(d.stat)} Mod → Minor ${esc(d.stat)} Mod (+5)</p></div><div class="cl-arrow">→</div>
        <div class="cl-card gain"><b>${esc(L.name)}</b><p>${esc(L.effect || 'Keeps every mod the build asks for on this piece')}</p>${L.insight?.length ? `<p class="cl-ins">${L.insight.map(esc).join('<br>')}<span>Clarity</span></p>` : ''}</div></div>
        <div class="cl-rules" data-r="rules"><div class="yes"><b>Why Loadout Lens chose this</b>The build puts ${esc(L.name)} here, so keeping it is worth 5 points of ${esc(d.stat)}.</div><div class="nope"><b>Your call</b>${advice ? `${esc(advice)} ` : ''}If you'd rather have the stat, keep the +10 and leave ${esc(L.name)} off.</div></div>
      </div>`,
    base: { gen: 10, last: 0, picker: null, hover: null, flash: null, verdict: 0 },
    steps: [
      { txt: () => `${d.sample ? 'This' : 'Your'} ${d.name} has ${d.cap} energy. With a +10 ${d.stat} Mod (${d.tenCost}) and ${d.sample ? 'the' : 'your'} other mods (${others}), ${withTen} is used.`, acts: [{ to: 'en', label: `${withTen} of ${d.cap} used` }] },
      { txt: (k) => `Move to the empty slot and press ${k.A[1]}.`, acts: [{ to: 'last', key: 'A', label: 'Open slot', st: { picker: 'mods' } }] },
      { txt: () => `Hover ${L.name}. The game says Not Enough Energy: it needs ${L.energy} and only ${left} is left.`, acts: [{ to: 'pick', key: 'stick', label: 'Not Enough Energy', st: { hover: 'last' } }] },
      { txt: (k) => `Press ${k.B[1]} to close the list. Then select the stat mod (+10) and press ${k.A[1]}.`, acts: [{ key: 'B', label: 'Close', st: { picker: null, hover: null } }, { to: 'gen', key: 'A', label: 'Open stat slot', st: { picker: 'stat' } }] },
      { txt: () => `Hover Minor ${d.stat} Mod (+5). It costs ${d.fiveCost} instead of ${d.tenCost}, which frees ${saves} energy.`, acts: [{ to: 'minor', key: 'stick', label: `Saves ${saves} energy`, st: { hover: 'minor' } }] },
      { txt: (k) => `Press ${k.A[1]} to swap it in. Energy used drops from ${withTen} to ${withFive}.`, acts: [{ key: 'A', label: 'Swap', st: { gen: 5, picker: null, hover: null, flash: 'gen' } }] },
      { txt: (k) => `Back to the empty slot. ${L.name} fits now. Press ${k.A[1]} to apply it.`, acts: [{ to: 'last', key: 'A', label: 'Open slot', st: { picker: 'mods', flash: null } }, { to: 'pick', key: 'stick', label: 'Fits', st: { hover: 'last' } }, { key: 'A', label: 'Apply', st: { last: 1, picker: null, hover: null, flash: 'last' } }] },
      { txt: () => `The trade: 5 points of ${d.stat} for ${L.name}.`, acts: [{ label: 'The trade', st: { verdict: 1, flash: null } }], hold: 3800 },
      { txt: () => `Loadout Lens keeps the mods the build asks for.${advice ? ` ${advice}` : ''} If you'd rather have the stat, keep the +10 and leave ${L.name} off.`, acts: [{ label: 'Your call', st: { verdict: 2 } }], hold: advice ? 7000 : 5200 },
    ],
    render(q, st) {
      const used = (st.gen === 10 ? d.tenCost : d.fiveCost) + others + (st.last ? L.energy : 0);
      const tryLast = st.picker === 'mods' && st.hover === 'last', fits = used + L.energy <= d.cap, minor = st.picker === 'stat' && st.hover === 'minor';
      const en = q('[data-r=en]');
      en.dataset.t = 'en';
      en.textContent = tryLast ? `${used} + ${L.energy} = ${used + L.energy} / ${d.cap}` : minor ? `${used} − ${saves} = ${used - saves} / ${d.cap}` : `${used} / ${d.cap}`;
      en.classList.toggle('bad', tryLast && !fits);
      q('[data-r=pips]').innerHTML = pips(d.cap, used, tryLast ? L.energy : 0, minor ? saves : 0);
      const sq = (t: string, inner: string, cost: string, kind: string, cls = 'full') =>
        `<div class="cl-slot"><div class="cl-sq ${cls}${st.flash === t ? ' flash' : ''}" data-t="${t}">${inner}</div><div class="cl-cost">${cost}</div><div class="cl-kind">${esc(kind)}</div></div>`;
      q('[data-r=slots]').innerHTML = [
        sq('gen', `<span>+${st.gen}</span>`, `<b>${st.gen === 10 ? d.tenCost : d.fiveCost}</b> energy`, d.stat),
        ...d.others.map((m, i) => sq(`o${i}`, modPic(m), `<b>${m.energy}</b> energy`, m.name)),
        st.last ? sq('last', modPic(L), `<b>${L.energy}</b> energy`, L.name) : sq('last', '+', '—', 'empty', 'empty'),
      ].join('');
      const pk = q('[data-r=picker]');
      pk.innerHTML = st.picker === 'mods'
        ? `<div class="cl-pm${st.hover === 'last' ? (fits ? ' hov' : ' hov no') : ''}" data-t="pick">${modPic(L)}</div>` + DUMMY.slice(0, 3).map((c) => `<div class="cl-pm"><i class="dot" style="background:${c}"></i></div>`).join('')
        : st.picker === 'stat'
          ? `<div class="cl-pm"><span>+10</span></div><div class="cl-pm${st.hover === 'minor' ? ' hov' : ''}" data-t="minor"><span>+5</span></div>` + DUMMY.slice(0, 2).map((c) => `<div class="cl-pm"><i class="dot" style="background:${c}"></i></div>`).join('')
          : '';
      pk.classList.toggle('open', !!st.picker);
      const tip = q('[data-r=tip]');
      tip.textContent = tryLast ? (fits ? `${L.name} · uses ${L.energy} · fits` : `${L.name} · Not Enough Energy (needs ${L.energy}, ${d.cap - used} left)`) : minor ? `Minor ${d.stat} Mod · +5 ${d.stat} · uses ${d.fiveCost} (saves ${saves})` : '';
      tip.classList.toggle('bad', tryLast && !fits);
      q('[data-r=verdict]').classList.toggle('on', Number(st.verdict) > 0);
      q('[data-r=rules]').classList.toggle('on', Number(st.verdict) > 1);
    },
  };
}

// ---------- Clip 3: save a loadout (checked against an in-game recording: D-pad left opens the
// Loadouts tab, A on an empty slot saves, D-pad left / right / up change icon / name / color)

const LO_SLOTS = 20, LO_AT = 0;
const LO_COLORS = ['#3a4a88', '#c2417f', '#1f9bb8', '#c9962c'];
const LO_ICONS = [
  'M24 4l6 14 15 1-11 10 4 15-14-8-14 8 4-15L3 19l15-1z',
  'M27 3L9 27h12l-4 18 22-26H26z',
  'M24 4c8 9 14 15 14 24a14 14 0 0 1-28 0c0-6 3-10 7-14 0 5 2 8 5 9-2-7 0-13 2-19z',
];

export function saveLoadoutClip(d: LoadoutClipData): Clip {
  const loIcon = (n: number) => (n === 0 && d.icon ? `<img src="${esc(d.icon)}" alt="">` : `<svg viewBox="0 0 48 48"><path d="${LO_ICONS[n % LO_ICONS.length]}"/></svg>`);
  return {
    title: 'How to save a loadout',
    note: d.sample
      ? 'A loadout saves your subclass, artifact and its perks, weapons, armor and mods. One button puts it all back. The other screen parts are simplified.'
      : 'Save this setup before you try something new, so one button puts it all back. The other screen parts are simplified.',
    scene: `${WORLD}
      ${charScreen('', '')}
      <div class="cl-lo-edge" data-t="edge">◀ Loadouts</div>
      <div class="cl-lo"><div class="cl-lo-h">LOADOUTS</div><div class="cl-lo-grid" data-r="grid"></div><div class="cl-lo-foot">Dismiss</div></div>
      <div class="cl-lo-tip" data-r="lotip"></div>`,
    base: { screen: 'world', lo: 0, hover: 0, saved: 0, icon: 0, color: 0, named: 0, flash: 0 },
    steps: [
      { txt: (k) => `Press ${k.menu[1]} to open your Character screen.`, acts: [{ key: 'menu', label: 'Character screen', st: { screen: 'char' } }] },
      { txt: (k) => `Press ${k.left[1]} to open the Loadouts tab.`, acts: [{ to: 'edge' }, { key: 'left', label: 'Loadouts', st: { lo: 1 } }] },
      { txt: (k) => `Move to an empty slot with the ${k.stick[1]}. If you're new, they're all empty.`, acts: [{ to: 'new', key: 'stick', label: 'Save New Loadout', st: { hover: 1 } }] },
      { txt: (k) => `Press ${k.A[1]} to save what you have on now: subclass, artifact and perks, weapons, armor and mods.`, acts: [{ key: 'A', label: 'Save New', st: { saved: 1, flash: 1 } }] },
      { txt: (k) => `Press ${k.left[1]} to change its icon and ${k.up[1]} to change its color, so it's easy to spot. ${k.right[1][0].toUpperCase()}${k.right[1].slice(1)} picks a name.`,
        acts: [{ key: 'left', label: 'Swap Icon', st: { icon: 1, flash: 0 } }, { key: 'up', label: 'Swap Color', st: { color: 1 } }, { key: 'right', label: 'Swap Name', st: { named: 1 } }] },
      { txt: (k) => `Later, select it and press ${k.A[1]} to put it all back on. ${k.X[1]} saves over it with what you're wearing then.`,
        acts: [{ key: 'A', label: 'Equip' }, { key: 'X', label: 'Overwrite' }], hold: 2600 },
      { txt: (k) => `Press ${k.B[1]} to close the tab. Done.`, acts: [{ key: 'B', label: 'Dismiss', st: { lo: 0, hover: 0 } }, { to: 'me' }], hold: 3200 },
    ],
    render(q, st) {
      const stage = q('.cl-scene');
      stage.dataset.screen = String(st.screen);
      stage.classList.toggle('lo', !!st.lo);
      q('[data-r=grid]').innerHTML = Array.from({ length: LO_SLOTS }, (_, i) => {
        if (i !== LO_AT) return `<div class="cl-lo-sq"><span>${i + 1}</span></div>`;
        const on = st.saved ? ` style="background:${LO_COLORS[Number(st.color) % LO_COLORS.length]}"` : '';
        return `<div class="cl-lo-sq${st.saved ? ' full' : ''}${st.flash ? ' flash' : ''}${st.hover ? ' hov' : ''}" data-t="new"${on}>${st.saved ? loIcon(Number(st.icon)) : '+'}<span>${i + 1}</span></div>`;
      }).join('');
      const tip = q('[data-r=lotip]');
      tip.classList.toggle('on', !!(st.lo && st.hover));
      tip.innerHTML = st.saved
        ? `<b>${st.named ? 'PVE' : 'Custom Loadout'}</b><small>Slot ${LO_AT + 1}</small>
           <div class="cl-lo-rows"><i class="sub"></i><i class="art"></i>${'<i></i>'.repeat(3)}<br>${'<i></i>'.repeat(5)}</div>
           <em>Equip · Preview · Overwrite</em>`
        : `<b>Save New Loadout</b><small>Slot ${LO_AT + 1}</small><p>Saves the gear you have on now to this slot. Equip it any time to put it all back.</p><em>Save New</em>`;
    },
  };
}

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
    const r = el.getBoundingClientRect(), s = stage.getBoundingClientRect();
    if (instant) cur.classList.add('jump');
    cur.style.transform = `translate(${r.left - s.left + r.width / 2}px,${r.top - s.top + r.height / 2}px)`;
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
