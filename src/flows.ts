/**
 * Menu walkthrough clips: a stand-in screen made of labelled boxes, a cursor that moves between them,
 * and the controller button for each step. Each clip below was checked against an in-game recording
 * (Xbox controller): screen names, button prompts and the order of screens.
 * Drawn in our own simple style; no game art.
 */
import { esc, WORLD, type Clip, type Step } from './clips.js';

type Kind = 'tile' | 'btn' | 'row' | 'tab' | 'tip' | 'label' | 'banner' | 'guard' | 'slot';
/** x, y, w, h in % of the scene (16:10, so a square tile is h = w × 1.6). done: text shown once marked. */
interface Box { id: string; k: Kind; x: number; y: number; w: number; h: number; t?: string; s?: string; done?: string }
interface Screen { title?: string; sub?: string; bar?: string; bg?: 'menu' | 'orbit' | 'world' | 'dark'; boxes: Box[] }
interface FlowDef { title: string; note: string; screens: Record<string, Screen>; steps: Step[] }

const GUARD = '<svg viewBox="0 0 200 260"><path d="M100 18c-26 0-44 22-44 50 0 14 5 26 13 34-30 10-50 36-56 76l-5 82h184l-5-82c-6-40-26-66-56-76 8-8 13-20 13-34 0-28-18-50-44-50z"/><circle cx="90" cy="70" r="3.5"/><circle cx="110" cy="70" r="3.5"/></svg>';

function boxHtml(scr: string, b: Box): string {
  const inner = b.k === 'guard' ? GUARD
    : `${b.t ? `<b>${esc(b.t)}</b>` : ''}${b.s ? `<small>${esc(b.s)}</small>` : ''}${b.done ? `<em>${esc(b.done)}</em>` : ''}`;
  return `<div class="fl-b fl-${b.k}" data-t="${scr}.${b.id}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%">${inner}</div>`;
}

/**
 * State keys: screen (name), sel (box being pointed at), tip (tooltips shown), mark (boxes done),
 * fx ('dark' dims the screen). Boxes are named "screen.id"; tip and mark take several, space-separated.
 */
export function flowClip(d: FlowDef): Clip {
  const names = Object.keys(d.screens);
  const scene = names.map((n) => {
    const s = d.screens[n];
    return `<div class="fl-scr fl-${s.bg ?? 'menu'}" data-s="${n}">${s.bg === 'world' ? WORLD : ''}
      ${s.title ? `<div class="fl-title">${esc(s.title)}${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</div>` : ''}
      ${s.boxes.map((b) => boxHtml(n, b)).join('')}
      ${s.bar ? `<div class="fl-bar">${esc(s.bar)}</div>` : ''}</div>`;
  }).join('');
  return {
    title: d.title,
    note: d.note,
    scene,
    base: { screen: names[0], sel: null, tip: '', mark: '', fx: null },
    steps: d.steps,
    render(q, st) {
      const tips = String(st.tip ?? '').split(' '), marks = String(st.mark ?? '').split(' ');
      q('.cl-scene').querySelectorAll<HTMLElement>('.fl-scr').forEach((el) => {
        const on = el.dataset.s === st.screen;
        el.classList.toggle('on', on);
        el.classList.toggle('dark', on && st.fx === 'dark');
      });
      q('.cl-scene').querySelectorAll<HTMLElement>('.fl-b').forEach((el) => {
        const t = el.dataset.t!;
        el.classList.toggle('sel', st.sel === t);
        el.classList.toggle('show', tips.includes(t));
        el.classList.toggle('marked', marks.includes(t));
      });
    },
  };
}

// ---------- shared pieces

const sq = (w: number) => w * 1.6;
const tile = (id: string, x: number, y: number, w = 6, t = '', s?: string): Box => ({ id, k: 'tile', x, y, w, h: sq(w), t, s });
const grid = (pre: string, x: number, y: number, cols: number, rows: number, w = 4.4, gap = 0.9): Box[] =>
  Array.from({ length: cols * rows }, (_, i) => tile(`${pre}${i}`, x + (i % cols) * (w + gap), y + Math.floor(i / cols) * (sq(w) + gap * 1.6), w));
const tip = (id: string, x: number, y: number, w: number, h: number, t: string, s: string): Box => ({ id, k: 'tip', x, y, w, h, t, s });

/** The Character screen: subclass, weapons and artifact on the left, armor on the right. */
const charBoxes = (): Box[] => [
  tile('sub', 27, 9, 6, '◆', 'Subclass'),
  tile('w1', 27, 22, 6, '', 'Kinetic'), tile('w2', 27, 35, 6, '', 'Energy'), tile('w3', 27, 48, 6, '', 'Power'),
  tile('art', 27, 64, 6, '', 'Artifact'),
  { id: 'me', k: 'guard', x: 40, y: 12, w: 20, h: 62 },
  tile('a1', 67, 9, 6, '', 'Helmet'), tile('a2', 67, 22, 6, '', 'Arms'), tile('a3', 67, 35, 6, '', 'Chest'),
  tile('a4', 67, 48, 6, '', 'Legs'), tile('a5', 67, 61, 6, '', 'Class item'),
];
const CHAR: Screen = { title: 'CHARACTER', bar: 'Toggle: Vault · ✚ Vault · Gear Stats · Dismiss', boxes: charBoxes() };
const WORLD_SCR: Screen = { bg: 'world', boxes: [] };

const openChar: Step = { txt: (k) => `Press ${k.menu[1]} to open your Character screen.`, acts: [{ key: 'menu', label: 'Character screen', st: { screen: 'char' } }] };
const backOut = (what = 'back out'): Step => ({ txt: (k) => `Press ${k.B[1]} to ${what}. Done.`, acts: [{ key: 'B', label: 'Back' }], hold: 3000 });

// ---------- Open my vault from the Character screen

export const vaultFromCharacter = (): Clip => flowClip({
  title: 'How to open your vault from the Character screen',
  note: 'Two ways: store things fast in vault mode, or open the full vault to take things out. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: { ...CHAR, boxes: [...charBoxes(), tip('tipw', 34, 34, 22, 22, 'Store · Details', 'Vault mode: A stores this in your vault.')] },
    vault: {
      title: 'VAULT', bar: 'Open Character · Gear Stats · Dismiss',
      boxes: [
        { id: 'cats', k: 'row', x: 6, y: 18, w: 18, h: 7, t: 'All · Weapons · Armor · Other' },
        { id: 'filters', k: 'row', x: 6, y: 28, w: 18, h: 7, t: 'Filters', s: '0 Applied' },
        { id: 'sort', k: 'row', x: 6, y: 38, w: 18, h: 7, t: 'Sort By', s: 'Date Added' },
        ...grid('v', 28, 16, 10, 5),
        tip('tipv', 52, 46, 24, 18, 'Take · Details · Dismantle', 'A takes it, Y shows its details.'),
      ],
    },
    filt: {
      title: 'FILTERS', bar: 'Select All · Deselect All · Dismiss',
      boxes: ['Slot', 'Archetype', 'Damage Type', 'Ammo Type', 'Anti-Champion', 'Gear Tier', 'Rarity', 'Duplicates']
        .map((t, i): Box => ({ id: `f${i}`, k: 'row', x: 6, y: 14 + i * 8.4, w: 20, h: 7, t }))
        .concat([{ id: 'opt0', k: 'row', x: 30, y: 14, w: 18, h: 7, t: 'Kinetic Weapons', done: '✓' }, { id: 'opt1', k: 'row', x: 50, y: 14, w: 18, h: 7, t: 'Energy Weapons' }, { id: 'opt2', k: 'row', x: 70, y: 14, w: 18, h: 7, t: 'Power Weapons' }]),
    },
  },
  steps: [
    openChar,
    { txt: (k) => `Press ${k.LT[1]} to switch to vault mode. The screen goes dark.`, acts: [{ key: 'LT', label: 'Toggle: Vault', st: { fx: 'dark' } }] },
    { txt: (k) => `Move to a weapon or armor piece and press ${k.A[1]} to store it in your vault right away.`, acts: [{ to: 'char.w2', key: 'stick', label: 'Store', st: { sel: 'char.w2', tip: 'char.tipw' } }, { key: 'A', label: 'Store', st: { mark: 'char.w2', tip: '' } }] },
    { txt: (k) => `To see the whole vault, press ${k.up[1]}.`, acts: [{ key: 'up', label: 'Vault', st: { screen: 'vault', fx: null, sel: null } }] },
    { txt: (k) => `Press ${k.A[1]} on an item to take it, or ${k.Y[1]} to see its details.`, acts: [{ to: 'vault.v13', key: 'stick', label: 'Take', st: { sel: 'vault.v13', tip: 'vault.tipv' } }, { key: 'A', label: 'Take', st: { mark: 'vault.v13', tip: '' } }] },
    { txt: (k) => `Use Filters to narrow it down: slot, weapon type, damage type, ammo type, anti-champion and more. Press ${k.A[1]} on one to turn it on.`, acts: [{ to: 'vault.filters', key: 'A', label: 'Filters', st: { sel: 'vault.filters', screen: 'filt' } }, { to: 'filt.opt0', key: 'A', label: 'Select', st: { sel: 'filt.opt0', mark: 'filt.opt0' } }] },
    backOut('go back'),
  ],
});

// ---------- Open my vault in Orbit

export const vaultInOrbit = (): Clip => flowClip({
  title: 'How to open your vault in Orbit',
  note: 'Tip: a full vault slows you down. Clear out duplicates and gear you never use. The screen parts are simplified.',
  screens: {
    orbit: { bg: 'orbit', bar: 'Announcements · Menu · ✚ Vault', boxes: [{ id: 'jour', k: 'btn', x: 30, y: 74, w: 18, h: 6, t: 'VIEW JOURNEY' }, { id: 'dir', k: 'btn', x: 52, y: 74, w: 18, h: 6, t: 'OPEN DIRECTOR' }] },
    vault: {
      title: 'VAULT', bar: 'Open Character · Gear Stats · Dismiss',
      boxes: [
        { id: 'filters', k: 'row', x: 6, y: 18, w: 18, h: 7, t: 'Filters', s: '0 Applied' },
        { id: 'dup', k: 'row', x: 6, y: 28, w: 18, h: 7, t: 'Duplicates', s: 'With Duplicates', done: '✓' },
        ...grid('v', 28, 16, 10, 5),
        tip('tipv', 52, 46, 24, 18, 'Take · Details · Dismantle', 'Dismantle what you will never use.'),
      ],
    },
  },
  steps: [
    { txt: (k) => `In Orbit, press ${k.down[1]}. The bar at the bottom says Vault.`, acts: [{ key: 'down', label: 'Vault', st: { screen: 'vault' } }] },
    { txt: (k) => `Your vault opens. Press ${k.A[1]} on an item to move it to your character.`, acts: [{ to: 'vault.v4', key: 'A', label: 'Take', st: { sel: 'vault.v4', mark: 'vault.v4' } }] },
    { txt: () => 'Vault full? Filter by Duplicates, then dismantle the copies and gear types you never use.', acts: [{ to: 'vault.dup', key: 'stick', label: 'Duplicates', st: { sel: 'vault.dup', mark: 'vault.v4 vault.dup' } }, { to: 'vault.v22', label: 'Dismantle', st: { sel: 'vault.v22', tip: 'vault.tipv' } }], hold: 2600 },
    { txt: () => 'A guide, not a rule: keep Tier 3 and up while leveling, Tier 4 and up from about 450 Power, Tier 5 from about 500. Exotics are the exception.', acts: [{ label: 'Tier 3 → 4 → 5', st: { tip: '' } }], hold: 4200 },
    backOut('close the vault'),
  ],
});

// ---------- Change my attunement

export const attunementClip = (): Clip => flowClip({
  title: 'How to change your attunement',
  note: 'Attuning raises the drop chance of one item from an activity. One item per activity at a time. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    inv: {
      title: 'INVENTORY',
      boxes: [
        { id: 'tabs', k: 'tab', x: 30, y: 4, w: 40, h: 5, t: 'CLAN · COLLECTIONS · JOURNEY · CHARACTER · INVENTORY' },
        { id: 'att', k: 'row', x: 8, y: 18, w: 22, h: 8, t: 'Attunement', s: 'Accessories' },
        { id: 'cons', k: 'label', x: 8, y: 32, w: 40, h: 5, t: 'Consumables' }, ...grid('c', 8, 38, 9, 3, 3.8),
      ],
    },
    att: {
      title: 'ATTUNEMENT', sub: 'Gear attunement',
      boxes: [
        ...['Distortions', 'World', 'Fireteam Ops', 'Pinnacle Ops', 'Arena Ops', 'Onslaught'].map((t, i) => tile(`g${i}`, 8 + i * 9, 22, 7, '', t)),
        tip('tipg', 52, 42, 26, 16, 'Onslaught Attunement · Details', 'Attune to one item to raise its drop chance from this activity.'),
      ],
    },
    act: {
      title: 'ONSLAUGHT ATTUNEMENT', sub: 'Weapons',
      boxes: [
        { id: 'off', k: 'tile', x: 6, y: 24, w: 5, h: 8, t: '⊘', s: 'Deactivate' },
        ...grid('i', 13, 24, 10, 1, 5).map((b) => (b.id === 'i3' ? { ...b, done: '✓' } : b)),
        tip('tipi', 34, 42, 28, 16, 'Attune', 'Press A to attune. Pick Deactivate to go back to random drops.'),
      ],
    },
  },
  steps: [
    { txt: (k) => `Press ${k.menu[1]}, then move to the Inventory tab at the top.`, acts: [{ key: 'menu', label: 'Menu', st: { screen: 'inv' } }, { to: 'inv.tabs', label: 'Inventory' }] },
    { txt: (k) => `Select Attunement (under Accessories) and press ${k.A[1]}.`, acts: [{ to: 'inv.att', key: 'A', label: 'Attunement', st: { sel: 'inv.att', screen: 'att' } }] },
    { txt: (k) => `Pick the activity, for example Onslaught Attunement, and press ${k.Y[1]} for its details.`, acts: [{ to: 'att.g5', key: 'stick', label: 'Onslaught', st: { sel: 'att.g5', tip: 'att.tipg' } }, { key: 'Y', label: 'Details', st: { screen: 'act', tip: '' } }] },
    { txt: (k) => `Hover the item you want more of and press ${k.A[1]} to attune to it.`, acts: [{ to: 'act.i3', key: 'stick', label: 'Attune', st: { sel: 'act.i3', tip: 'act.tipi' } }, { key: 'A', label: 'Attune', st: { mark: 'act.i3', tip: '' } }] },
    { txt: () => 'Only one item per activity at a time. To go back to random drops, pick Deactivate Attunement.', acts: [{ to: 'act.off', key: 'stick', label: 'Deactivate', st: { sel: 'act.off' } }], hold: 2600 },
    backOut(),
  ],
});

// ---------- Use a tuning slot

export const tuningClip = (): Clip => flowClip({
  title: 'How to use a tuning slot',
  note: 'Tier 5 armor has a tuning slot in its second row of mods. The tuned stat is set on each piece. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: CHAR,
    item: {
      title: 'CHEST ARMOR', sub: 'Armor mods · Energy 0 / 11',
      boxes: [
        ...grid('m', 8, 22, 7, 1, 5.2),
        { id: 'tune', k: 'slot', x: 8, y: 34, w: 5.2, h: 8.3, t: '◇', done: '+W' },
        ...['+Weapons / −Melee', '+Weapons / −Health', 'Balanced Tuning'].map((t, i): Box => ({ id: `o${i}`, k: 'row', x: 8 + i * 17, y: 48, w: 16, h: 7, t })),
        tip('tipe', 30, 30, 30, 14, 'Empty Tuning Mod Socket', 'The mods you can pick match this armor\'s tuned stat.'),
        tip('tipo', 42, 58, 34, 15, '+Weapons / −Health', 'Raises the tuned stat (+5 Weapons) for a little of another (−5 Health). Apply.'),
        tip('tipb', 42, 58, 34, 15, 'Balanced Tuning', 'Slightly raises the three lowest stats on this piece, at no cost. Apply.'),
      ],
    },
  },
  steps: [
    openChar,
    { txt: (k) => `Move to an armor piece and press ${k.Y[1]} to open its details.`, acts: [{ to: 'char.a3', key: 'Y', label: 'Details', st: { sel: 'char.a3', screen: 'item' } }] },
    { txt: () => 'Move to the tuning slot, in the second row of mods.', acts: [{ to: 'item.tune', key: 'stick', label: 'Tuning slot', st: { sel: 'item.tune', tip: 'item.tipe' } }] },
    { txt: () => 'A tuning mod raises the armor\'s tuned stat by 5 and lowers one other stat by 5. Pick the stat you care least about.', acts: [{ to: 'item.o1', key: 'stick', label: '+Weapons / −Health', st: { sel: 'item.o1', tip: 'item.tipo' } }], hold: 2400 },
    { txt: () => 'Or pick Balanced Tuning: it raises the three lowest stats on the piece a little, at no cost.', acts: [{ to: 'item.o2', key: 'stick', label: 'Balanced Tuning', st: { sel: 'item.o2', tip: 'item.tipb' } }], hold: 2400 },
    { txt: (k) => `Press ${k.A[1]} to apply. Like mods, you can change it any time.`, acts: [{ to: 'item.o1', key: 'A', label: 'Apply', st: { sel: 'item.o1', tip: '', mark: 'item.tune' } }] },
    backOut(),
  ],
});
