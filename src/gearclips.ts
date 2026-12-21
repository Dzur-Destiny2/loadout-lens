/**
 * The gear clips: add a mod, fit one more mod, save a loadout. Same game-matched screens as the menu
 * walkthroughs (flows.ts): the Character screen, and an armor piece's details with its Armor Mods row
 * (checked against an in-game recording). Drawn in our own style. In the guide they use the player's
 * own armor, mods and energy; in the "How do I…?" list, sample gear from Bungie's data.
 */
import { esc, type ClipMod, type Clip, type Q, type St } from './clips.js';
import { charScreen, flowClip, ids, img, label, NONE, openChar, sq, tile, tip, type Box, type Look, type Screen } from './flows.js';

/** sample: the gear is an example (the "How do I…?" list), not the player's own. look: real icons for the rest of the screen. */
export interface SocketClipData { sample?: boolean; slot: string; name: string; icon: string; cap: number; done: ClipMod[]; mod: ClipMod; pendingAfter: number; look?: Look }
/** last.insight: Clarity's Community Insights for the mod, exactly as written there. */
export interface TradeClipData { sample?: boolean; slot: string; name: string; icon: string; cap: number; stat: string; tenCost: number; fiveCost: number; others: ClipMod[]; last: ClipMod & { effect?: string; insight?: string[] } }
/** icon: shown on the new loadout slot (the player's subclass, when we know it). */
export interface LoadoutClipData { sample?: boolean; icon?: string; look?: Look }

const sum = (m: ClipMod[]) => m.reduce((n, x) => n + x.energy, 0);
const SLOTS = ['Helmet', 'Arms', 'Chest', 'Legs', 'Class item'];
/** The line under the item's name on its details screen. */
const SLOT_TYPE: Record<string, string> = { Helmet: 'HELMET', Arms: 'GAUNTLETS', Chest: 'CHEST ARMOR', Legs: 'LEG ARMOR', 'Class item': 'CLASS ITEM' };
const at = (slot: string) => Math.max(0, SLOTS.indexOf(slot));
/** The Character screen with this piece's real icon in its slot. */
const withPiece = (L: Look, slot: string, icon: string): Look => ({ ...L, armor: SLOTS.map((_, i) => (i === at(slot) && icon ? icon : L.armor[i] ?? '')) });

/** Energy cost in the top right of a mod, as in game. later: shown only once the socket is filled. */
const cost = (n: number | string, later = false, r = '') => `<i class="fl-cost${later ? ' fl-later' : ''}"${r ? ` data-r="${r}"` : ''}>${esc(n)}</i>`;
const SX = (i: number) => +(3 + i * 5.1).toFixed(2);

/** Energy bar: `used` solid, then `add` gold (red past the cap), with `free` of the used about to be freed. */
function pips(cap: number, used: number, add = 0, free = 0): string {
  return Array.from({ length: Math.max(cap, used + add) }, (_, i) => {
    let c = '';
    if (i < used) c = i >= used - free ? 'free' : 'on';
    else if (i < used + add) c = i < cap ? 'pre' : 'over';
    return `<i class="${c}${i === cap ? ' cap' : ''}"></i>`;
  }).join('');
}
function energy(q: Q, cap: number, used: number, add = 0, free = 0, bad = false) {
  const en = q('[data-r=en]');
  en.textContent = add ? `Energy ${used} + ${add} = ${used + add}/${cap}` : free ? `Energy ${used} − ${free} = ${used - free}/${cap}` : `Energy ${used}/${cap}`;
  en.classList.toggle('bad', bad);
  q('[data-r=pips]').innerHTML = pips(cap, used, add, free);
}

/** An armor piece's details: name and type top left, Armor Mods with the energy bar, the piece large on the right. */
function itemScreen(d: { slot: string; name: string; icon: string }, boxes: Box[]): Screen {
  return {
    title: d.name.toUpperCase(), sub: SLOT_TYPE[d.slot] ?? 'ARMOR', icon: d.icon, bg: 'purple', bar: 'Show Lore · Hide Menu · Lock · Dismiss',
    boxes: [
      { id: 'big', k: 'art', x: 58, y: 8, w: 26, h: sq(26), img: d.icon },
      { id: 'en', k: 'meter', x: 3, y: 24, w: 40, h: 9, html: '<span class="fl-en"><b>ARMOR MODS</b><span data-r="en"></span></span><span class="fl-pips" data-r="pips"></span>' },
      ...boxes,
      { id: 'pow', k: 'deco', x: 60, y: 70, w: 10, h: 8, t: '550', s: 'POWER' },
      ...['Health', 'Melee', 'Grenade', 'Super', 'Class', 'Weapons'].map((t, i): Box => ({ id: `st${i}`, k: 'deco', x: 72, y: 62 + i * 4.2, w: 24, h: 4, t })),
    ],
  };
}
/** A filled mod socket. */
const modBox = (id: string, i: number, m: ClipMod, o: Partial<Box> = {}): Box => tile(id, SX(i), 35, 4.4, { img: m.icon, t: m.icon ? undefined : '◆', html: cost(m.energy), ...o });
/** An empty socket that shows `m` once marked. */
const emptyBox = (id: string, i: number, m?: ClipMod): Box => ({ ...tile(id, SX(i), 35, 4.4), k: 'slot', t: '+', fill: m?.icon || undefined, done: m && !m.icon ? '✓' : undefined, html: m ? cost(m.energy, true) : undefined });
/** The choices row under the sockets; the given ones first, then plain squares. */
const options = (pre: string, first: Partial<Box>[], n = 7): Box[] =>
  Array.from({ length: n }, (_, i) => tile(`${pre}${i}`, SX(i), 48, 4.4, { pop: true, ...first[i] }));

// ---------- Add a mod to my armor (checked against an in-game recording: Y opens details, A applies)

export function socketClip(d: SocketClipData): Clip {
  const before = sum(d.done), after = before + d.mod.energy;
  const empties = Math.min(d.pendingAfter, Math.max(0, 5 - d.done.length - 1));
  const piece = `char.a${at(d.slot) + 1}`, mod = d.done.length, opts = ids('item', 'o', 7);
  return flowClip({
    title: `How to add ${d.mod.name}`,
    note: d.sample ? `Sample gear: ${d.name}. On your own armor the steps are the same. Drawn to match the game, not a screenshot.` : `Uses your ${d.name}. Drawn to match the game, not a screenshot.`,
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(withPiece(d.look ?? NONE, d.slot, d.icon)),
      item: itemScreen(d, [
        ...d.done.map((m, i) => modBox(`d${i}`, i, m)),
        emptyBox('slot', mod, d.mod),
        ...Array.from({ length: empties }, (_, i) => emptyBox(`e${i}`, mod + 1 + i)),
        ...options('o', [{}, { img: d.mod.icon, t: d.mod.icon ? undefined : '◆', html: cost(d.mod.energy) }]),
        tip('tipe', 25, 60, 28, 'Empty Mod Socket', 'Press A to see the mods that fit here.'),
        tip('tipm', 25, 60, 28, d.mod.name, `Uses ${d.mod.energy} energy. The gold bars show where it goes.`),
      ]),
    },
    base: { hover: 0, socketed: 0 },
    steps: [
      openChar,
      { txt: (k) => `Move the cursor to ${d.sample ? 'the' : 'your'} ${d.slot.toLowerCase()} (${d.name}) with the ${k.stick[1]}.`, acts: [{ to: 'char.me' }, { to: piece, key: 'stick', label: 'Move cursor', st: { sel: piece } }] },
      { txt: (k) => `Press ${k.Y[1]} to open its details.`, acts: [{ key: 'Y', label: 'Details' }, { to: 'item.slot', st: { screen: 'item', sel: null } }] },
      { txt: (k) => `Under Armor Mods, move to an empty socket (the + square) and press ${k.A[1]}. The mods that fit it show below.`, acts: [{ to: 'item.slot', key: 'stick', label: 'Empty socket', st: { sel: 'item.slot', show: 'item.tipe' } }, { key: 'A', label: 'Open mod socket', st: { show: opts } }] },
      { txt: () => `Find ${d.mod.name}. The list can have more than one page. The gold bars show the ${d.mod.energy} energy it will use.`, acts: [{ to: 'item.o1', key: 'stick', label: d.mod.name, st: { sel: 'item.o1', show: `${opts} item.tipm`, hover: 1 } }] },
      { txt: (k) => `Press ${k.A[1]} to apply it. Mods are free, so you can swap them any time.`, acts: [{ key: 'A', label: 'Apply', st: { show: '', hover: 0, socketed: 1, mark: 'item.slot' } }, { to: 'item.slot', st: { sel: 'item.slot' } }] },
      { txt: (k) => `Press ${k.B[1]} to back out. Done.`, acts: [{ key: 'B', label: 'Back', st: { screen: 'char', sel: piece } }, { to: piece }], hold: 3200 },
    ],
    paint(q, st) {
      energy(q, d.cap, st.socketed ? after : before, st.hover ? d.mod.energy : 0, 0, !!st.hover && after > d.cap);
    },
  });
}

// ---------- Fit one more mod: +5 instead of +10 (checked against an in-game recording)

/** When a mod's worth depends on the activity. Owner's advice (private issue #7). */
const ADVICE: Record<string, string> = {
  Firepower: 'Lots of enemies (Onslaught, Renegades): 3 Firepower is worth it. Nightfalls: 2 Firepower plus a mod for your class ability, grenade or melee may serve you better.',
};

export function tradeClip(d: TradeClipData): Clip {
  const others = sum(d.others), withTen = d.tenCost + others, withFive = d.fiveCost + others;
  const left = d.cap - withTen, saves = d.tenCost - d.fiveCost, fits = withFive + d.last.energy <= d.cap;
  const L = d.last, advice = ADVICE[L.name], n = d.others.length;
  const mods = ids('item', 'o', 7), stats = ids('item', 'p', 7);
  const lastOpt = { img: L.icon, t: L.icon ? undefined : '◆', html: cost(L.energy) };
  return flowClip({
    title: `Why +5 ${d.stat}, not +10?`,
    note: d.sample ? `Sample gear: ${d.name}. Real costs from Bungie's game data. Drawn to match the game, not a screenshot.` : `Real costs for your ${d.name}, from Bungie's game data. Drawn to match the game, not a screenshot.`,
    credit: L.insight?.length ? { text: `${L.name} numbers: Clarity Community Insights (numbers split by | go with 1|2|3 copies)`, url: 'https://d2clarity.com' } : undefined,
    screens: {
      item: itemScreen(d, [
        tile('gen', SX(0), 35, 4.4, { html: `<b data-r="gen">+10</b>${cost(d.tenCost, false, 'gencost')}` }),
        ...d.others.map((m, i) => modBox(`m${i}`, i + 1, m)),
        emptyBox('last', n + 1, L),
        ...options('o', [lastOpt]),
        ...options('p', [{ t: '+10', html: cost(d.tenCost) }, { t: '+5', html: cost(d.fiveCost) }]),
        { ...tip('tipno', 25, 60, 30, L.name, `Not Enough Energy. Needs ${L.energy}, only ${left} left.`), c: 'red' },
        tip('tipmi', 25, 60, 30, `Minor ${d.stat} Mod`, `+5 ${d.stat}. Uses ${d.fiveCost} instead of ${d.tenCost}, which frees ${saves}.`),
        tip('tipfit', 25, 60, 30, L.name, `Uses ${L.energy} energy. ${fits ? 'Fits.' : 'Still too much.'}`),
      ]),
    },
    extra: `<div class="cl-verdict" data-r="verdict">
        <div class="cl-trade"><div class="cl-card lose"><b>−5 ${esc(d.stat)}</b><p>+10 ${esc(d.stat)} Mod → Minor ${esc(d.stat)} Mod (+5)</p></div><div class="cl-arrow">→</div>
        <div class="cl-card gain"><b>${esc(L.name)}</b><p>${esc(L.effect || 'Keeps every mod the build asks for on this piece')}</p>${L.insight?.length ? `<p class="cl-ins">${L.insight.map(esc).join('<br>')}<span>Clarity</span></p>` : ''}</div></div>
        <div class="cl-rules" data-r="rules"><div class="yes"><b>Why Loadout Lens chose this</b>The build puts ${esc(L.name)} here, so keeping it is worth 5 points of ${esc(d.stat)}.</div><div class="nope"><b>Your call</b>${advice ? `${esc(advice)} ` : ''}If you'd rather have the stat, keep the +10 and leave ${esc(L.name)} off.</div></div>
      </div>`,
    base: { gen: 10, last: 0, hover: null, verdict: 0 },
    steps: [
      { txt: () => `${d.sample ? 'This' : 'Your'} ${d.name} has ${d.cap} energy. With a +10 ${d.stat} Mod (${d.tenCost}) and ${d.sample ? 'the' : 'your'} other mods (${others}), ${withTen} is used.`, acts: [{ to: 'item.en', label: `Energy ${withTen}/${d.cap}` }] },
      { txt: (k) => `Move to the empty socket and press ${k.A[1]}.`, acts: [{ to: 'item.last', key: 'A', label: 'Open socket', st: { sel: 'item.last', show: mods } }] },
      { txt: () => `Hover ${L.name}. The game says Not Enough Energy: it needs ${L.energy} and only ${left} is left.`, acts: [{ to: 'item.o0', key: 'stick', label: 'Not Enough Energy', st: { sel: 'item.o0', show: `${mods} item.tipno`, hover: 'last' } }] },
      { txt: (k) => `Press ${k.B[1]} to close the list. Then select the stat mod (+10) and press ${k.A[1]}.`, acts: [{ key: 'B', label: 'Close', st: { show: '', hover: null, sel: null } }, { to: 'item.gen', key: 'A', label: 'Open stat socket', st: { sel: 'item.gen', show: stats } }] },
      { txt: () => `Hover Minor ${d.stat} Mod (+5). It costs ${d.fiveCost} instead of ${d.tenCost}, which frees ${saves} energy.`, acts: [{ to: 'item.p1', key: 'stick', label: `Saves ${saves} energy`, st: { sel: 'item.p1', show: `${stats} item.tipmi`, hover: 'minor' } }] },
      { txt: (k) => `Press ${k.A[1]} to swap it in. Energy used drops from ${withTen} to ${withFive}.`, acts: [{ key: 'A', label: 'Swap', st: { gen: 5, show: '', hover: null, mark: 'item.gen' } }, { to: 'item.gen', st: { sel: 'item.gen' } }] },
      { txt: (k) => `Back to the empty socket. ${L.name} fits now. Press ${k.A[1]} to apply it.`,
        acts: [{ to: 'item.last', key: 'A', label: 'Open socket', st: { sel: 'item.last', show: mods, mark: '' } }, { to: 'item.o0', key: 'stick', label: 'Fits', st: { sel: 'item.o0', show: `${mods} item.tipfit`, hover: 'last' } }, { key: 'A', label: 'Apply', st: { last: 1, show: '', hover: null, mark: 'item.last' } }, { to: 'item.last', st: { sel: 'item.last' } }] },
      { txt: () => `The trade: 5 points of ${d.stat} for ${L.name}.`, acts: [{ label: 'The trade', st: { verdict: 1 } }], hold: 3800 },
      { txt: () => `Loadout Lens keeps the mods the build asks for.${advice ? ` ${advice}` : ''} If you'd rather have the stat, keep the +10 and leave ${L.name} off.`, acts: [{ label: 'Your call', st: { verdict: 2 } }], hold: advice ? 7000 : 5200 },
    ],
    paint(q, st) {
      const used = (st.gen === 10 ? d.tenCost : d.fiveCost) + others + (st.last ? L.energy : 0);
      const tryLast = st.hover === 'last', minor = st.hover === 'minor';
      energy(q, d.cap, used, tryLast ? L.energy : 0, minor ? saves : 0, tryLast && used + L.energy > d.cap);
      q('[data-r=gen]').textContent = `+${st.gen}`;
      q('[data-r=gencost]').textContent = String(st.gen === 10 ? d.tenCost : d.fiveCost);
      q('[data-t="item.o0"]').classList.toggle('no', tryLast && used + L.energy > d.cap);
      q('[data-r=verdict]').classList.toggle('on', Number(st.verdict) > 0);
      q('[data-r=rules]').classList.toggle('on', Number(st.verdict) > 1);
    },
  });
}

// ---------- Save a loadout (checked against an in-game recording: D-pad left opens the Loadouts tab,
// A on an empty slot saves, D-pad left / right / up change icon / name / color)

const LO_SLOTS = 20;
const LO_COLORS = ['#3a4a88', '#c2417f', '#1f9bb8', '#c9962c'];
const LO_ICONS = [
  'M24 4l6 14 15 1-11 10 4 15-14-8-14 8 4-15L3 19l15-1z',
  'M27 3L9 27h12l-4 18 22-26H26z',
  'M24 4c8 9 14 15 14 24a14 14 0 0 1-28 0c0-6 3-10 7-14 0 5 2 8 5 9-2-7 0-13 2-19z',
];

export function saveLoadoutClip(d: LoadoutClipData): Clip {
  const loIcon = (n: number) => (n === 0 && d.icon ? img(d.icon) : `<svg viewBox="0 0 48 48"><path d="${LO_ICONS[n % LO_ICONS.length]}"/></svg>`);
  const num = (i: number) => `<i class="fl-num">${i + 1}</i>`;
  const slots: Box[] = Array.from({ length: LO_SLOTS }, (_, i) => ({
    ...tile(`l${i}`, +(1.6 + (i % 4) * 5.6).toFixed(2), +(15 + Math.floor(i / 4) * 10.2).toFixed(2), 4.8), k: 'slot', pop: true,
    html: i === 0 ? `<span class="fl-lo" data-r="lo"></span>${num(i)}` : num(i),
  }));
  const pane = `char.pane char.llo ${slots.map((s) => `char.${s.id}`).join(' ')}`;
  return flowClip({
    title: 'How to save a loadout',
    note: d.sample
      ? 'A loadout saves your subclass, artifact and its perks, weapons, armor and mods. One button puts it all back. Drawn to match the game, not a screenshot.'
      : 'Save this setup before you try something new, so one button puts it all back. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(d.look ?? NONE, [
        { id: 'edge', k: 'deco', x: 1.5, y: 84, w: 12, h: 4, t: '◀ LOADOUTS' },
        { id: 'pane', k: 'pane', x: 0, y: 6.5, w: 24, h: 93.5, pop: true },
        { ...label('llo', 1.6, 10, 21.6, 'LOADOUTS'), pop: true },
        ...slots,
        { ...tip('lotip', 27, 15, 24, '', ''), html: '<span class="fl-lotip" data-r="lotip"></span>' },
      ]),
    },
    base: { hover: 0, saved: 0, icon: 0, color: 0, named: 0 },
    steps: [
      openChar,
      { txt: (k) => `Press ${k.left[1]} to open the Loadouts tab.`, acts: [{ to: 'char.edge' }, { key: 'left', label: 'Loadouts', st: { show: pane } }] },
      { txt: (k) => `Move to an empty slot with the ${k.stick[1]}. If you're new, they're all empty.`, acts: [{ to: 'char.l0', key: 'stick', label: 'Save New Loadout', st: { sel: 'char.l0', show: `${pane} char.lotip`, hover: 1 } }] },
      { txt: (k) => `Press ${k.A[1]} to save what you have on now: subclass, artifact and perks, weapons, armor and mods.`, acts: [{ key: 'A', label: 'Save New', st: { saved: 1, mark: 'char.l0' } }] },
      { txt: (k) => `Press ${k.left[1]} to change its icon and ${k.up[1]} to change its color, so it's easy to spot. ${k.right[1][0].toUpperCase()}${k.right[1].slice(1)} picks a name.`,
        acts: [{ key: 'left', label: 'Swap Icon', st: { icon: 1 } }, { key: 'up', label: 'Swap Color', st: { color: 1 } }, { key: 'right', label: 'Swap Name', st: { named: 1 } }] },
      { txt: (k) => `Later, select it and press ${k.A[1]} to put it all back on. ${k.X[1]} saves over it with what you're wearing then.`,
        acts: [{ key: 'A', label: 'Equip' }, { key: 'X', label: 'Overwrite' }], hold: 2600 },
      { txt: (k) => `Press ${k.B[1]} to close the tab. Done.`, acts: [{ key: 'B', label: 'Dismiss', st: { show: '', sel: null, hover: 0 } }, { to: 'char.me' }], hold: 3200 },
    ],
    paint(q, st) {
      const lo = q('[data-r=lo]');
      lo.innerHTML = st.saved ? loIcon(Number(st.icon)) : '+';
      lo.style.background = st.saved ? LO_COLORS[Number(st.color) % LO_COLORS.length] : '';
      q('[data-r=lotip]').innerHTML = st.saved
        ? `<b>${st.named ? 'PVE' : 'CUSTOM LOADOUT'}</b><small>Slot 1</small><span class="fl-lorows"><i class="sub"></i><i class="art"></i>${'<i></i>'.repeat(3)}<br>${'<i></i>'.repeat(5)}</span><em>Equip · Preview · Overwrite</em>`
        : '<b>SAVE NEW LOADOUT</b><small>Slot 1</small><small>Saves the gear you have on now to this slot. Equip it any time to put it all back.</small><em>Save New</em>';
    },
  });
}
