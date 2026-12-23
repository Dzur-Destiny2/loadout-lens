/**
 * Menu walkthrough clips: a stand-in for each game screen, laid out like the real one (checked
 * against an in-game recording on an Xbox controller: screen names, positions, button prompts and
 * the order of screens). Drawn in our own style. Item icons come from Bungie's item database through
 * /api/howto and are linked from bungie.net; without them the clips draw plain shapes.
 */
import { esc, WORLD, type Clip, type Q, type St, type Step } from './clips.js';

/** Mirrors server/howto.ts. */
export interface Look {
  icons: Partial<Record<string, string>>;
  armor: string[];
  weapons: string[];
  shaders: string[];
  emotes: string[];
  artifacts: { name: string; icon: string }[];
  artifact?: { name: string; icon: string; slots: number[]; perks: { name: string; icon: string }[][] };
}
export const NONE: Look = { icons: {}, armor: [], weapons: [], shaders: [], emotes: [], artifacts: [] };

export type Kind = 'tile' | 'slot' | 'row' | 'btn' | 'tab' | 'tip' | 'label' | 'banner' | 'guard' | 'wide' | 'diamond' | 'dot' | 'art' | 'deco' | 'pane' | 'meter';
/**
 * x, y, w, h in % of the 16:10 scene (a square tile is h = w × 1.6).
 * img: icon shown always; fill: icon shown once the box is marked; done: text that replaces the
 * label once marked (a check badge on tiles); pop: hidden until named in st.show.
 * html: extra markup we build ourselves (escaped), for parts a clip's paint() updates; c: extra class.
 */
export interface Box { id: string; k: Kind; x: number; y: number; w: number; h: number; t?: string; s?: string; img?: string; fill?: string; done?: string; pop?: boolean; html?: string; c?: string }
type Bg = 'char' | 'orbit' | 'world' | 'map' | 'grey' | 'teal' | 'purple' | 'arc' | 'dark';
export interface Screen { title?: string; sub?: string; icon?: string; bar?: string; bg?: Bg; nav?: 'CHARACTER' | 'INVENTORY'; boxes: Box[] }
/** base: extra state a clip keeps; paint: updates the parts that change with it; extra: markup over every screen. */
export interface FlowDef { title: string; note: string; credit?: Clip['credit']; screens: Record<string, Screen>; steps: Step[]; base?: St; paint?: (q: Q, st: St) => void; extra?: string }

const GUARD = '<svg viewBox="0 0 200 260"><path d="M100 18c-26 0-44 22-44 50 0 14 5 26 13 34-30 10-50 36-56 76l-5 82h184l-5-82c-6-40-26-66-56-76 8-8 13-20 13-34 0-28-18-50-44-50z"/><circle cx="90" cy="70" r="3.5"/><circle cx="110" cy="70" r="3.5"/></svg>';
const SHIP = '<svg class="fl-ship" viewBox="0 0 200 80"><path d="M10 44 60 30l40-14h30l30 10 30 6-30 8-30 12h-40L60 48Z"/><circle cx="132" cy="38" r="6"/></svg>';
export const img = (src?: string) => (src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '');
const NAV_TABS = ['CLAN', 'COLLECTIONS', 'JOURNEY', 'CHARACTER', 'INVENTORY'];

function boxHtml(scr: string, b: Box): string {
  const inner = b.k === 'guard' ? GUARD
    : `${img(b.img)}${b.fill ? `<span class="fl-fill">${img(b.fill)}</span>` : ''}${b.t ? `<b>${esc(b.t)}</b>` : ''}${b.s ? `<small>${esc(b.s)}</small>` : ''}${b.done ? `<em>${esc(b.done)}</em>` : ''}${b.html ?? ''}`;
  // Tooltips size to their text, so they never spill out of a fixed box on a small screen.
  const size = b.k === 'tip' ? `width:${b.w}%` : `width:${b.w}%;height:${b.h}%`;
  return `<div class="fl-b fl-${b.k}${b.pop ? ' pop' : ''}${b.img ? ' has-img' : ''}${b.c ? ` ${b.c}` : ''}" data-t="${scr}.${b.id}" style="left:${b.x}%;top:${b.y}%;${size}">${inner}</div>`;
}

function screenHtml(n: string, s: Screen): string {
  const nav = s.nav
    ? `<div class="fl-nav"><span class="fl-me">Guardian</span><span class="fl-tabs">${NAV_TABS.map((t) => `<i class="${t === s.nav ? 'on' : ''}">${t}</i>`).join('')}</span></div>`
    : '';
  const head = s.title
    ? `<div class="fl-title">${s.icon ? `<span class="fl-ticon">${img(s.icon)}</span>` : ''}<span>${esc(s.title)}${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</span></div>`
    : '';
  return `<div class="fl-scr fl-${s.bg ?? 'grey'}" data-s="${n}">${s.bg === 'world' ? WORLD : ''}${s.bg === 'orbit' ? SHIP : ''}${nav}${head}
    ${s.boxes.map((b) => boxHtml(n, b)).join('')}${s.bar ? `<div class="fl-bar">${esc(s.bar)}</div>` : ''}</div>`;
}

/**
 * State: screen; sel (box pointed at); show (pop-up boxes and tooltips shown); mark (boxes done);
 * fx ('dark' dims the screen). Boxes are named "screen.id"; show and mark take several, space-separated.
 */
export function flowClip(d: FlowDef): Clip {
  const names = Object.keys(d.screens);
  return {
    title: d.title,
    note: d.note,
    credit: d.credit,
    scene: names.map((n) => screenHtml(n, d.screens[n])).join('') + (d.extra ?? ''),
    base: { screen: names[0], sel: null, show: '', mark: '', fx: null, ...d.base },
    steps: d.steps,
    render(q, st) {
      const show = String(st.show ?? '').split(' '), marks = String(st.mark ?? '').split(' ');
      q('.cl-scene').dataset.screen = String(st.screen);
      q('.cl-scene').querySelectorAll<HTMLElement>('.fl-scr').forEach((el) => {
        const on = el.dataset.s === st.screen;
        el.classList.toggle('on', on);
        el.classList.toggle('dark', on && st.fx === 'dark');
      });
      q('.cl-scene').querySelectorAll<HTMLElement>('.fl-b').forEach((el) => {
        const t = el.dataset.t!;
        el.classList.toggle('sel', st.sel === t);
        el.classList.toggle('show', show.includes(t));
        el.classList.toggle('marked', marks.includes(t));
      });
      d.paint?.(q, st);
    },
  };
}

// ---------- building blocks

export const sq = (w: number) => +(w * 1.6).toFixed(2);
/** Mod socket size and position (% of the scene): far enough apart that the cursor covers one square, not three. */
export const SW = 5.2;
export const SX = (i: number) => +(3 + i * 6.4).toFixed(2);
/** Same idea for the subclass and artifact screens, which fit more in: 5 wide squares starting at x0. */
const AX = (x0: number, i: number) => +(x0 + i * 6.1).toFixed(2);
export const tile = (id: string, x: number, y: number, w: number, o: Partial<Box> = {}): Box => ({ id, k: 'tile', x, y, w, h: sq(w), ...o });
const grid = (pre: string, x: number, y: number, cols: number, rows: number, w: number, imgs: string[] = [], gap = 0.7, o: Partial<Box> = {}): Box[] =>
  Array.from({ length: cols * rows }, (_, i) => tile(`${pre}${i}`, +(x + (i % cols) * (w + gap)).toFixed(2), +(y + Math.floor(i / cols) * (sq(w) + gap * 1.6)).toFixed(2), w, { img: imgs[i], ...o }));
export const tip = (id: string, x: number, y: number, w: number, t: string, s: string): Box => ({ id, k: 'tip', x, y, w, h: 0, t, s, pop: true });
export const label = (id: string, x: number, y: number, w: number, t: string): Box => ({ id, k: 'label', x, y, w, h: 4, t });
const row = (id: string, x: number, y: number, w: number, t: string, o: Partial<Box> = {}): Box => ({ id, k: 'row', x, y, w, h: 5.6, t, ...o });
const btn = (id: string, x: number, y: number, w: number, t: string): Box => ({ id, k: 'btn', x, y, w, h: 6, t });
export const ids = (scr: string, pre: string, n: number) => Array.from({ length: n }, (_, i) => `${scr}.${pre}${i}`).join(' ');

/** The Character screen: subclass and weapons left of your Guardian, armor right. */
function charBoxes(L: Look): Box[] {
  return [
    { id: 'sub', k: 'diamond', x: 24, y: 12, w: 6.4, h: sq(6.4), img: L.icons.prismatic },
    tile('w1', 25, 30, 4.6, { img: L.icons.kinetic, s: 'Kinetic' }), tile('w2', 25, 41, 4.6, { img: L.icons.energy, s: 'Energy' }),
    tile('w3', 25, 52, 4.6, { img: L.icons.power, s: 'Power' }), tile('gh', 25, 63, 4.6, { img: L.icons.ghost, s: 'Ghost' }),
    tile('art', 25, 74, 4.6, { img: L.artifact?.icon, s: 'Artifact' }),
    { id: 'me', k: 'guard', x: 39, y: 12, w: 21, h: 72 },
    { id: 'pow', k: 'deco', x: 63, y: 12, w: 10, h: 6, t: '◆550', s: 'POWER' },
    ...['Helmet', 'Arms', 'Chest', 'Legs', 'Class item'].map((s, i) => tile(`a${i + 1}`, 74, 19 + i * 11, 4.6, { img: L.armor[i], s })),
  ];
}
export const charScreen = (L: Look, extra: Box[] = []): Screen => ({ bg: 'char', nav: 'CHARACTER', bar: 'Toggle: Vault · ✚ Vault · Gear Stats · Dismiss', boxes: [...charBoxes(L), ...extra] });

/** The lower half of the Character screen (D-pad down): cosmetics either side of your Guardian. */
const cosScreen = (L: Look, extra: Box[] = []): Screen => ({
  bg: 'char', nav: 'CHARACTER', bar: 'Toggle: Vault · Gear Stats · Dismiss',
  boxes: [
    { id: 'me', k: 'guard', x: 39, y: 14, w: 21, h: 72 },
    tile('emb', 22, 30, 4.6, { img: L.icons.emblem, s: 'Emblem' }), tile('spar', 22, 42, 4.6, { img: L.icons.sparrow, s: 'Sparrow' }),
    tile('ship', 22, 54, 4.6, { img: L.icons.ship, s: 'Ship' }),
    tile('look', 22, 68, 4.6, { t: '✦', s: 'Appearance' }),
    tile('trans', 70, 30, 4.6, { img: L.icons.transmat, s: 'Transmat' }), tile('fin', 70, 42, 4.6, { img: L.icons.finisher, s: 'Finisher' }),
    tile('emote', 70, 54, 4.6, { img: L.icons.emote, s: 'Emotes' }),
    ...extra,
  ],
});

/** The Inventory tab: Accessories and Consumables left, Engrams and Wrapped Items right. */
function invBoxes(L: Look, list: 'cons' | 'mods'): Box[] {
  const engrams = Array.from({ length: 10 }, (_, i) => (i < 4 ? L.icons.brightEngram : i < 9 ? L.icons.evEngram : '') ?? '');
  return [
    label('lacc', 25, 12, 36, 'ACCESSORIES'),
    { id: 'att', k: 'wide', x: 25, y: 16, w: 11, h: 7, t: 'Attunement', s: '⏻' },
    label('lcons', 25, 27, 36, list === 'cons' ? 'CONSUMABLES' : 'MODIFICATIONS'),
    tile('tc', 20.5, 31, 3, { t: '▲', s: 'Consumables' }), tile('tm', 20.5, 37, 3, { t: '⚙', s: 'Modifications' }),
    ...(list === 'cons' ? grid('c', 25, 31, 10, 4, 3.2, [], 0.5) : grid('m', 25, 31, 10, 1, 3.2, [L.icons.ornament ?? '', L.icons.ornament ?? ''], 0.5)),
    { id: 'cur', k: 'deco', x: 68, y: 10, w: 28, h: 4, t: '◆ 500,000   ✦ 7,600   ◉ 900' },
    label('leng', 68, 15, 28, 'ENGRAMS'),
    ...grid('e', 68, 19, 5, 2, 3.6, engrams, 0.6),
    label('lwr', 68, 38, 28, 'WRAPPED ITEMS'),
    ...grid('w', 68, 42, 5, 1, 3.6, [], 0.6, { k: 'slot' }),
  ];
}

export const openChar: Step = { txt: (k) => `Press ${k.menu[1]} to open your Character screen.`, acts: [{ key: 'menu', label: 'Character screen', st: { screen: 'char' } }] };
const backOut = (what = 'back out'): Step => ({ txt: (k) => `Press ${k.B[1]} to ${what}. Done.`, acts: [{ key: 'B', label: 'Back' }], hold: 3000 });
const toInventory: Step = { txt: (k) => `Press ${k.menu[1]}, then ${k.RB[1]} to move to the Inventory tab.`, acts: [{ key: 'menu', label: 'Menu', st: { screen: 'char' } }, { key: 'RB', label: 'Inventory', st: { screen: 'inv' } }] };

// ---------- Open my vault from the Character screen

export const vaultFromCharacter = (L: Look = NONE): Clip => flowClip({
  title: 'How to open your vault from the Character screen',
  note: 'Two ways: store things fast in vault mode, or open the full vault to take things out. Drawn to match the game, not a screenshot.',
  screens: {
    world: { bg: 'world', boxes: [] },
    char: charScreen(L, [tip('tipw', 31, 37, 20, 'Store · Details', 'In vault mode, A stores this.')]),
    vault: {
      title: 'VAULT', bar: 'Open Character · Gear Stats · Dismiss',
      boxes: [
        { id: 'count', k: 'deco', x: 4, y: 18, w: 24, h: 4, t: 'All Items  1,280 / 1,300' },
        ...['◎', '⚔', '⛨', '✦'].map((t, i) => tile(`cat${i}`, 4 + i * 6, 23, 4.6, { t })),
        label('lf', 4, 36, 24, 'Filters'), row('filters', 4, 40, 24, '0 Applied'),
        label('ls', 4, 48, 24, 'Sort By'), row('sort', 4, 52, 24, 'Date Added: Newest-Oldest'),
        ...grid('v', 33, 18, 10, 5, 5.6, L.weapons, 0.8),
        tip('tipv', 56, 46, 22, 'Take · Details · Dismantle', 'A takes it. Y shows its details.'),
      ],
    },
    filt: {
      bar: 'Select All · Deselect All · Dismiss',
      boxes: [
        ...['Slot', 'Archetype', 'Damage Type', 'Ammo Type', 'Anti-Champion', 'Gear Tier', 'Rarity', 'Masterwork', 'Duplicates', 'Locked']
          .map((t, i) => row(`f${i}`, 3, 10 + i * 7.6, 20, t)),
        label('lfi', 27, 8, 40, 'FILTERS'),
        { id: 'cnt', k: 'deco', x: 72, y: 8, w: 24, h: 4, t: 'Currently Selected: 0/3' },
        row('opt0', 27, 13, 21, 'Kinetic Weapons', { done: '✓ Kinetic Weapons' }), row('opt1', 50, 13, 21, 'Energy Weapons'), row('opt2', 73, 13, 21, 'Power Weapons'),
      ],
    },
  },
  steps: [
    openChar,
    { txt: (k) => `Press ${k.LT[1]} to switch to vault mode. The screen goes dark.`, acts: [{ key: 'LT', label: 'Toggle: Vault', st: { fx: 'dark' } }] },
    { txt: (k) => `Move to a weapon or armor piece and press ${k.A[1]} to store it in your vault right away.`, acts: [{ to: 'char.w2', key: 'stick', label: 'Store', st: { sel: 'char.w2', show: 'char.tipw' } }, { key: 'A', label: 'Store', st: { mark: 'char.w2', show: '' } }] },
    { txt: (k) => `To see the whole vault, press ${k.up[1]}.`, acts: [{ key: 'up', label: 'Vault', st: { screen: 'vault', fx: null, sel: null } }] },
    { txt: (k) => `Press ${k.A[1]} on an item to take it, or ${k.Y[1]} to see its details.`, acts: [{ to: 'vault.v13', key: 'stick', label: 'Take', st: { sel: 'vault.v13', show: 'vault.tipv' } }, { key: 'A', label: 'Take', st: { mark: 'vault.v13', show: '' } }] },
    { txt: (k) => `Filters narrow it down: slot, weapon type, damage type, ammo type, anti-champion and more. Press ${k.A[1]} on one to turn it on.`, acts: [{ to: 'vault.filters', key: 'A', label: 'Filters', st: { sel: 'vault.filters' } }, { to: 'filt.f0', label: 'Slot', st: { screen: 'filt', sel: 'filt.f0' } }, { to: 'filt.opt0', key: 'A', label: 'Select', st: { sel: 'filt.opt0', mark: 'filt.opt0' } }] },
    backOut('go back'),
  ],
});

// ---------- Open my vault in Orbit

const ORBIT: Screen = { bg: 'orbit', bar: 'Announcements · Menu · ✚ Vault', boxes: [btn('jour', 27, 76, 20, 'VIEW JOURNEY'), btn('dir', 53, 76, 20, 'OPEN DIRECTOR')] };

export const vaultInOrbit = (L: Look = NONE): Clip => flowClip({
  title: 'How to open your vault in Orbit',
  note: 'Tip: a full vault slows you down. Clear out duplicates and gear you never use. Drawn to match the game, not a screenshot.',
  screens: {
    orbit: ORBIT,
    vault: {
      title: 'VAULT', bar: 'Open Character · Gear Stats · Dismiss',
      boxes: [
        { id: 'count', k: 'deco', x: 4, y: 18, w: 24, h: 4, t: 'All Items  1,280 / 1,300' },
        label('lf', 4, 26, 24, 'Filters'), row('filters', 4, 30, 24, '0 Applied', { done: 'Duplicates' }),
        ...grid('v', 33, 18, 10, 5, 5.6, L.weapons, 0.8),
        tip('tipv', 56, 46, 22, 'Take · Details · Dismantle', 'Dismantle what you will never use.'),
      ],
    },
  },
  steps: [
    { txt: (k) => `In Orbit, press ${k.down[1]}. The bar at the bottom says Vault.`, acts: [{ key: 'down', label: 'Vault', st: { screen: 'vault' } }] },
    { txt: (k) => `Your vault opens. Press ${k.A[1]} on an item to move it to your character.`, acts: [{ to: 'vault.v4', key: 'A', label: 'Take', st: { sel: 'vault.v4', mark: 'vault.v4' } }] },
    { txt: () => 'Vault full? Filter by Duplicates, then dismantle the copies and gear you never use.', acts: [{ to: 'vault.filters', key: 'stick', label: 'Duplicates', st: { sel: 'vault.filters', mark: 'vault.v4 vault.filters' } }, { to: 'vault.v22', label: 'Dismantle', st: { sel: 'vault.v22', show: 'vault.tipv' } }], hold: 2600 },
    { txt: () => 'A guide, not a rule: keep Tier 3 and up while leveling, Tier 4 and up from about 450 Power, Tier 5 from about 500. Exotics are the exception.', acts: [{ label: 'Tier 3 → 4 → 5', st: { show: '' } }], hold: 4200 },
    backOut('close the vault'),
  ],
});

// ---------- Change my attunement

export const attunementClip = (L: Look = NONE): Clip => {
  const gear = [L.icons.attDistortions, '', '', '', L.icons.attPinnacle, '', '', '', '', '', L.icons.attOnslaught, L.icons.attArena];
  return flowClip({
    title: 'How to change your attunement',
    note: 'Attuning raises the drop chance of one item from an activity. One item per activity at a time. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(L),
      inv: { nav: 'INVENTORY', bar: 'Dismiss', boxes: invBoxes(L, 'cons') },
      att: {
        title: 'ATTUNEMENT', sub: 'ACCESSORIES', icon: '', bar: 'Dismiss',
        boxes: [
          label('lg', 4, 32, 80, 'GEAR ATTUNEMENT'),
          ...gear.map((src, i): Box => ({ id: `g${i}`, k: 'wide', x: 4 + (i % 6) * 13.4, y: 37 + Math.floor(i / 6) * 13, w: 12.6, h: 10, img: src })),
          tip('tipg', 56, 18, 28, 'Onslaught Attunement · Details', 'Attune to an item to raise its drop chance from this activity.'),
        ],
      },
      act: {
        title: 'ONSLAUGHT ATTUNEMENT', icon: L.icons.attOnslaught ?? '', bar: 'Dismiss',
        boxes: [
          label('lw', 3, 36, 60, 'WEAPONS'),
          tile('off', 3, 41, 4.4, { t: '⊘' }),
          ...grid('i', 8.2, 41, 10, 1, 4.4, [L.icons.edgeTransit ?? '', L.icons.forbearance ?? '', ...L.weapons.slice(20)], 0.8, { done: '✓' }),
          tip('tipi', 30, 56, 26, 'Attune', 'Press A to attune to this item.'),
          tip('tipo', 3, 56, 30, 'Deactivate Attunement', 'Back to equal drop rates for everything.'),
        ],
      },
    },
    steps: [
      toInventory,
      { txt: (k) => `Select Attunement (under Accessories) and press ${k.A[1]}.`, acts: [{ to: 'inv.att', key: 'A', label: 'Attunement', st: { sel: 'inv.att' } }, { to: 'att.g10', st: { screen: 'att', sel: null } }] },
      { txt: (k) => `Pick the activity, for example Onslaught, and press ${k.Y[1]} for its details.`, acts: [{ to: 'att.g10', key: 'stick', label: 'Onslaught', st: { sel: 'att.g10', show: 'att.tipg' } }, { key: 'Y', label: 'Details', st: { show: '' } }, { to: 'act.i2', st: { screen: 'act', sel: null } }] },
      { txt: (k) => `Hover the item you want more of and press ${k.A[1]} to attune to it.`, acts: [{ to: 'act.i2', key: 'stick', label: 'Attune', st: { sel: 'act.i2', show: 'act.tipi' } }, { key: 'A', label: 'Attune', st: { mark: 'act.i2', show: '' } }] },
      { txt: () => 'Only one item per activity at a time. To go back to random drops, pick Deactivate Attunement (the first slot).', acts: [{ to: 'act.off', key: 'stick', label: 'Deactivate', st: { sel: 'act.off', show: 'act.tipo' } }], hold: 2600 },
      backOut(),
    ],
  });
};

// ---------- Use a tuning slot

export const tuningClip = (L: Look = NONE): Clip => {
  const opts = ids('item', 'o', 7);
  return flowClip({
    title: 'How to use a tuning slot',
    note: 'Tier 5 armor has a tuning slot. Each piece has one tuned stat, picked at random when it drops. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(L),
      item: {
        title: 'THRIVING SURVIVOR ROBE', sub: 'CHEST ARMOR', icon: L.armor[2] ?? '', bg: 'purple', bar: 'Show Lore · Hide Menu · Lock · Dismiss',
        boxes: [
          { id: 'big', k: 'art', x: 58, y: 8, w: 26, h: sq(26), img: L.armor[2] },
          label('lm', 3, 30, 36, 'ARMOR MODS   Energy 0/11'),
          tile('s0', SX(0), 35, SW, { t: '◆' }), tile('s1', SX(1), 35, SW), tile('s2', SX(2), 35, SW),
          { ...tile('tune', SX(3), 35, SW), k: 'slot', t: '◇', fill: L.icons.tuneHealth },
          tile('s4', SX(4), 35, SW), tile('s5', SX(5), 35, SW), tile('s6', SX(6), 35, SW),
          ...[L.icons.tuneMelee, L.icons.tuneHealth, L.icons.tuneBalanced, '', '', '', ''].map((src, i) => tile(`o${i}`, SX(i + 1), 48, SW, { img: src, pop: true })),
          tip('tipe', 25, 24, 28, 'Empty Tuning Mod Socket', 'The choices match this armor\'s tuned stat.'),
          tip('tipo', 33, 60, 28, '+Weapons / -Health', '+5 to the tuned stat, -5 to another stat.'),
          tip('tipb', 33, 60, 28, 'Balanced Tuning', 'Slightly raises the three lowest stats on this piece, at no cost.'),
          { id: 'pow', k: 'deco', x: 60, y: 70, w: 10, h: 8, t: '550', s: 'POWER' },
          ...['Health', 'Melee', 'Grenade', 'Super', 'Class', 'Weapons'].map((t, i): Box => ({ id: `st${i}`, k: 'deco', x: 72, y: 62 + i * 4.2, w: 24, h: 4, t })),
        ],
      },
    },
    steps: [
      openChar,
      { txt: (k) => `Move to an armor piece and press ${k.Y[1]} to open its details.`, acts: [{ to: 'char.a3', key: 'Y', label: 'Details', st: { sel: 'char.a3' } }, { to: 'item.tune', st: { screen: 'item', sel: null } }] },
      { txt: (k) => `Under Armor Mods, move to the tuning slot and press ${k.A[1]}. The choices show in the row below.`, acts: [{ to: 'item.tune', key: 'stick', label: 'Tuning slot', st: { sel: 'item.tune', show: 'item.tipe' } }, { key: 'A', label: 'Open', st: { show: opts } }] },
      { txt: () => 'A tuning mod raises the armor\'s tuned stat by 5 and lowers one other stat by 5. Pick the stat you care least about.', acts: [{ to: 'item.o1', key: 'stick', label: '+Weapons / -Health', st: { sel: 'item.o1', show: `${opts} item.tipo` } }], hold: 2400 },
      { txt: () => 'Or pick Balanced Tuning: it raises the three lowest stats on the piece a little, at no cost.', acts: [{ to: 'item.o2', key: 'stick', label: 'Balanced Tuning', st: { sel: 'item.o2', show: `${opts} item.tipb` } }], hold: 2400 },
      { txt: (k) => `Press ${k.A[1]} to apply. Like mods, you can change it any time.`, acts: [{ to: 'item.o1', key: 'A', label: 'Apply', st: { sel: 'item.o1', show: '', mark: 'item.tune' } }, { to: 'item.tune', st: { sel: 'item.tune' } }] },
      backOut(),
    ],
  });
};

// ---------- Pick an artifact and its perks

export const artifactClip = (L: Look = NONE): Clip => {
  const a = L.artifact ?? { name: 'Artifact', icon: '', slots: [2, 3, 2], perks: [[], [], []] };
  const slots: Box[] = [];
  const dots: Box[] = [];
  let x = 3;
  a.slots.forEach((n, tier) => {
    dots.push({ id: `d${tier}`, k: 'deco', x, y: 32, w: n * 6.1 - 1.1, h: 4, t: '•'.repeat(tier + 1) });
    for (let i = 0; i < n; i++, x += 6.1) slots.push({ ...tile(`p${slots.length}`, +x.toFixed(2), 37, 5), k: 'slot', t: '+', fill: a.perks[tier]?.[i]?.icon });
    x += 1.6;
  });
  const all = slots.map((s) => `art.${s.id}`).join(' ');
  const first = a.perks[0] ?? [];
  const pick = first[4]?.name || 'a perk';
  const list = `char.lart ${ids('char', 'l', Math.min(9, L.artifacts.length || 7))}`;
  const opts = ids('art', 'o', 7);
  return flowClip({
    title: 'How to pick an artifact and its perks',
    note: 'All artifacts are free to equip, and each keeps its own perks. Save the finished setup as a loadout. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(L, [
        { id: 'lart', k: 'label', x: 8, y: 62, w: 14, h: 4, t: '/ARTIFACTS', pop: true },
        ...grid('l', 8, 66, 3, 3, 4.2, L.artifacts.map((v) => v.icon), 0.6, { pop: true }).slice(0, Math.min(9, L.artifacts.length || 7)),
        tip('tipa', 31, 50, 22, `${a.name} · Equip · Details`, 'Works best with the elements and weapons it lists. Pick the one that fits your build.'),
      ]),
      art: {
        title: a.name.toUpperCase(), sub: 'ARTIFACT', icon: a.icon, bg: 'teal', bar: 'Show Lore · Dismiss',
        boxes: [
          { id: 'big', k: 'art', x: 62, y: 6, w: 30, h: sq(30), img: a.icon },
          ...dots, ...slots,
          { ...tile('reset', x + 1, 37.6, 3.6, { t: '↺' }), k: 'dot' },
          ...first.slice(0, 7).map((p, i) => tile(`o${i}`, AX(3, i), 52, 5, { img: p.icon, pop: true })),
          tip('tipr', x - 8, 50, 26, 'Reset Artifact', 'Hold A. Clears the perks so you can pick again. Free.'),
          tip('tipo', 22, 66, 30, pick, 'Hover a perk to read it. Press A to apply.'),
        ],
      },
    },
    steps: [
      openChar,
      { txt: () => 'Move to your artifact slot, at the bottom left under your Ghost. The artifacts you can use show next to it.', acts: [{ to: 'char.art', key: 'stick', label: 'Artifact', st: { sel: 'char.art', show: list } }] },
      { txt: (k) => `Hover each one to see what it works best with. Press ${k.A[1]} to equip the one that fits. It's free.`, acts: [{ to: 'char.l2', key: 'stick', label: 'Equip', st: { sel: 'char.l2', show: `${list} char.tipa` } }, { key: 'A', label: 'Equip', st: { mark: 'char.l2', show: list } }] },
      { txt: (k) => `Press ${k.Y[1]} on your artifact for its details. That's where its perks are.`, acts: [{ to: 'char.art', key: 'Y', label: 'Details', st: { sel: 'char.art', show: '' } }, { to: 'art.p0', st: { screen: 'art', sel: null } }] },
      { txt: (k) => `To start over, select Reset Artifact (right of the slots) and hold ${k.A[1]}. It costs nothing.`, acts: [{ to: 'art.reset', key: 'A', label: 'Reset (hold)', st: { sel: 'art.reset', show: 'art.tipr' } }] },
      { txt: (k) => `Select a slot in tier 1. The perks show below it: hover one to read it, and press ${k.A[1]} to apply it.`, acts: [{ to: 'art.p0', key: 'A', label: 'Tier 1 slot', st: { sel: 'art.p0', show: opts } }, { to: 'art.o4', key: 'stick', label: pick, st: { sel: 'art.o4', show: `${opts} art.tipo` } }, { key: 'A', label: 'Apply', st: { mark: 'art.p0', show: '' } }, { to: 'art.p0', st: { sel: 'art.p0' } }] },
      { txt: () => 'Fill tier 1, then tier 2. Tier 3 opens every perk, so a later slot can also take an earlier tier\'s perk.', acts: [{ to: 'art.p3', label: 'Tier 2', st: { sel: 'art.p3', mark: 'art.p0 art.p1 art.p2 art.p3 art.p4' } }, { to: 'art.p6', label: 'Tier 3', st: { sel: 'art.p6', mark: all } }], hold: 2600 },
      backOut(),
    ],
  });
};

// ---------- Change aspects and fragments

export const subclassClip = (L: Look = NONE): Clip => {
  const I = L.icons;
  const subs = ids('pick', 's', 5);
  return flowClip({
    title: 'How to change aspects and fragments',
    note: 'Each aspect shows how many fragment slots it adds. Abilities (grenade, melee, class ability, Super) change the same way. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(L),
      pick: charScreen(L, [
        ...[I.dawnblade, I.stormcaller, I.voidwalker, I.broodweaver, I.shadebinder].map((src, i): Box => ({ id: `s${i}`, k: 'diamond', x: 7 + (i % 2) * 7, y: 10 + Math.floor(i / 2) * 9, w: 5.4, h: sq(5.4), img: src, pop: true })),
        tip('tipl', 31, 14, 24, 'Select Light or Darkness subclasses', 'Choose an element.'),
        tip('tips', 31, 14, 24, 'Stormcaller · Equip · Details', 'Arc subclass. A equips it, Y opens its details.'),
      ]),
      sub: {
        title: 'STORMCALLER', sub: 'WARLOCK SUBCLASS', icon: I.stormcaller ?? '', bg: 'arc', bar: 'Show Lore · Hide Menu · Dismiss',
        boxes: [
          { id: 'big', k: 'diamond', x: 5, y: 30, w: 15, h: sq(15), img: I.stormcaller },
          label('la', 26, 26, 29.4, 'ABILITIES'),
          ...[I.chaosReach, I.healingRift, '', '', I.flashbang].map((src, i) => tile(`b${i}`, AX(26, i), 30, 5, { img: src })),
          label('lx', 60, 26, 20, 'ASPECTS'),
          tile('x0', AX(60, 0), 30, 5, { img: I.lightningSurge }), tile('x1', AX(60, 1), 30, 5, { img: I.ionicSentry, fill: I.arcSoul }),
          label('lf', 26, 46, 29.4, 'FRAGMENTS'),
          ...[I.frag1, I.frag2, I.frag3].map((src, i) => tile(`f${i}`, AX(26, i), 50, 5, { img: src })),
          { ...tile('f3', AX(26, 3), 50, 5), k: 'slot', t: '+', fill: I.frag4 }, { ...tile('f4', AX(26, 4), 50, 5), k: 'slot', t: '+' },
          ...[I.arcSoul, I.lightningSurge, I.ionicSentry].map((src, i) => tile(`o${i}`, AX(60, i), 43, 5, { img: src, pop: true })),
          ...[I.frag4, I.frag5, I.frag1, I.frag2, I.frag3].map((src, i) => tile(`q${i}`, AX(26, i), 64, 5, { img: src, pop: true })),
          tip('tipx', 73, 30, 25, 'Arc Soul · Fragment Slots (2)', 'Each aspect lists how many fragment slots it adds. Apply.'),
          tip('tipf', 58, 62, 28, 'Empty Fragment Socket', 'Fragments change how your abilities work.'),
        ],
      },
    },
    steps: [
      openChar,
      { txt: (k) => `Move to your subclass (the diamond above your weapons) and press ${k.A[1]}.`, acts: [{ to: 'char.sub', key: 'A', label: 'Subclass', st: { sel: 'char.sub' } }, { to: 'pick.s1', st: { screen: 'pick', sel: null, show: `${subs} pick.tipl` } }] },
      { txt: (k) => `Pick a subclass. Press ${k.A[1]} to equip it, or ${k.Y[1]} for its details.`, acts: [{ to: 'pick.s1', key: 'stick', label: 'Stormcaller', st: { sel: 'pick.s1', show: `${subs} pick.tips` } }, { key: 'Y', label: 'Details', st: { show: '' } }, { to: 'sub.x1', st: { screen: 'sub', sel: null } }] },
      { txt: (k) => `Move to an aspect and press ${k.A[1]}. The aspects you can use show next to it.`, acts: [{ to: 'sub.x1', key: 'A', label: 'Aspect', st: { sel: 'sub.x1', show: ids('sub', 'o', 3) } }] },
      { txt: (k) => `Hover one to read it, including how many fragment slots it adds. Press ${k.A[1]} to apply it.`, acts: [{ to: 'sub.o0', key: 'stick', label: 'Arc Soul', st: { sel: 'sub.o0', show: `${ids('sub', 'o', 3)} sub.tipx` } }, { key: 'A', label: 'Apply', st: { mark: 'sub.x1', show: '' } }, { to: 'sub.x1', st: { sel: 'sub.x1' } }] },
      { txt: (k) => `Move to an empty fragment slot (+) and press ${k.A[1]}. Pick a fragment and press ${k.A[1]} again.`, acts: [{ to: 'sub.f3', key: 'A', label: 'Fragment', st: { sel: 'sub.f3', show: `${ids('sub', 'q', 5)} sub.tipf` } }, { to: 'sub.q0', key: 'A', label: 'Apply', st: { sel: 'sub.q0', show: '', mark: 'sub.x1 sub.f3' } }, { to: 'sub.f3', st: { sel: 'sub.f3' } }] },
      { txt: () => 'Grenade, melee, class ability and Super change the same way: move to the slot and pick one.', acts: [{ to: 'sub.b4', key: 'stick', label: 'Abilities', st: { sel: 'sub.b4' } }], hold: 2400 },
      backOut(),
    ],
  });
};

// ---------- Use the Fireteam Finder

export const fireteamClip = (): Clip => flowClip({
  title: 'How to use the Fireteam Finder',
  note: 'Another way in: open an activity in the Director (a Nightfall, say) and pick Find, next to Invite. If you join someone else\'s listing, pick Ready Up in the lobby. Drawn to match the game, not a screenshot.',
  screens: {
    orbit: ORBIT,
    dir: {
      bg: 'map', bar: 'Announcements · Invite Friends · Menu · Dismiss',
      boxes: [
        { id: 'tabs', k: 'deco', x: 40, y: 3, w: 44, h: 5, t: 'STORE   REWARDS PASS   QUESTS   MAP   DESTINATIONS' },
        tile('ff', 86, 2.6, 3.6, { t: '👥' }),
        tip('tipff', 62, 12, 30, 'Fireteam Finder', 'Find players for any activity, or make a listing.'),
      ],
    },
    home: { title: 'FIRETEAM FINDER', bg: 'dark', bar: 'Dismiss', boxes: [btn('search', 18, 40, 26, 'VIEW LISTINGS'), btn('create', 56, 40, 26, 'CREATE')] },
    create: {
      title: 'CREATE', sub: 'CREATE A LISTING', bg: 'dark', bar: 'Dismiss',
      boxes: ['Dungeons', 'Raids', 'Pantheon', 'Campaign', 'World', 'Fireteam Ops', 'Pinnacle Ops', 'Arena Ops']
        .map((t, i): Box => ({ id: `c${i}`, k: 'banner', x: 4 + i * 11.6, y: 22, w: 10.6, h: 50, t })),
    },
    set: {
      title: 'LISTING SETTINGS', bg: 'dark', bar: 'Preview Listing · Dismiss',
      boxes: [
        row('re', 3, 15, 24, 'Reselect Activity'),
        label('ld', 3, 22, 24, 'Listing Display'), row('title', 3, 26, 24, 'Title', { done: 'Beginner friendly' }), row('tags', 3, 32.5, 24, 'Tags'),
        label('lj', 3, 40, 24, 'Join Settings'), row('join', 3, 44, 24, '◀ Auto Join ▶', { done: '◀ Application Required ▶' }),
        row('online', 3, 50.5, 24, 'Online Players Only'), row('plat', 3, 57, 24, 'All Platforms'),
        label('ls', 3, 64, 24, 'Fireteam Size'), row('size', 3, 68, 24, '◀ 3 Players ▶'),
        { id: 'act', k: 'deco', x: 31, y: 15, w: 40, h: 5, t: 'FIRETEAM OPS' },
        { id: 'lfg', k: 'deco', x: 31, y: 21, w: 40, h: 5, t: 'Looking for Group' },
        { id: 'flag', k: 'banner', x: 82, y: 0, w: 9, h: 36 },
        btn('go', 70, 82, 26, 'CREATE LISTING'),
        tip('tipj', 31, 40, 30, 'Application Required', 'Auto Join lets players straight in. Application Required means you review each one.'),
      ],
    },
    lobby: {
      title: 'FIRETEAM FINDER LOBBY', bg: 'dark', bar: 'Text Chat · Dismiss',
      boxes: [
        { id: 'lfg', k: 'deco', x: 4, y: 20, w: 40, h: 5, t: 'Beginner friendly' },
        row('p1', 62, 18, 32, 'You · Fireteam Leader'), row('p2', 62, 25, 32, 'Player 2', { done: 'Player 2 · ✓ Ready' }),
        row('review', 62, 32, 32, 'Review Applications'),
        btn('cancel', 4, 84, 22, 'CANCEL LISTING'), btn('summon', 66, 84, 28, 'SUMMON FIRETEAM'),
      ],
    },
  },
  steps: [
    { txt: (k) => `In Orbit, select Open Director and press ${k.A[1]}.`, acts: [{ to: 'orbit.dir', key: 'A', label: 'Open Director', st: { sel: 'orbit.dir', screen: 'dir' } }] },
    { txt: (k) => `Go to the Fireteam Finder tab at the top right (the little people) and press ${k.A[1]}.`, acts: [{ to: 'dir.ff', key: 'stick', label: 'Fireteam Finder', st: { sel: 'dir.ff', show: 'dir.tipff' } }, { key: 'A', label: 'Open', st: { show: '' } }, { to: 'home.create', st: { screen: 'home', sel: null } }] },
    { txt: (k) => `View Listings to find a group and Apply. Or pick Create to make your own: press ${k.A[1]}.`, acts: [{ to: 'home.search', label: 'View Listings', st: { sel: 'home.search' } }, { to: 'home.create', key: 'A', label: 'Create', st: { sel: 'home.create' } }, { to: 'create.c5', st: { screen: 'create', sel: null } }] },
    { txt: (k) => `Pick the kind of activity, then the activity itself, and press ${k.A[1]} to confirm.`, acts: [{ to: 'create.c5', key: 'A', label: 'Select', st: { sel: 'create.c5' } }, { to: 'set.title', st: { screen: 'set', sel: null } }] },
    { txt: () => 'Give it a title. If you\'re new, "beginner friendly" tells people what to expect.', acts: [{ to: 'set.title', key: 'A', label: 'Title', st: { sel: 'set.title', mark: 'set.title' } }] },
    { txt: (k) => `Join settings: press ${k.right[1]} to switch between Auto Join and Application Required.`, acts: [{ to: 'set.join', key: 'right', label: 'Application Required', st: { sel: 'set.join', show: 'set.tipj', mark: 'set.title set.join' } }], hold: 2200 },
    { txt: (k) => `Select Create Listing and press ${k.A[1]}.`, acts: [{ to: 'set.go', key: 'A', label: 'Create Listing', st: { sel: 'set.go', show: '' } }, { to: 'lobby.review', st: { screen: 'lobby', sel: null } }] },
    { txt: () => 'In the lobby, Review Applications to accept players. Wait until everyone is Ready.', acts: [{ to: 'lobby.review', key: 'A', label: 'Review Applications', st: { sel: 'lobby.review' } }, { to: 'lobby.p2', label: 'Ready', st: { sel: 'lobby.p2', mark: 'lobby.p2' } }] },
    { txt: () => 'Then pick Summon Fireteam and close your menus. The leader can also invite each player from their details.', acts: [{ to: 'lobby.summon', key: 'A', label: 'Summon Fireteam', st: { sel: 'lobby.summon' } }], hold: 2400 },
    { txt: () => 'When you\'re done, pick Cancel Listing. Listings stay open until you cancel them.', acts: [{ to: 'lobby.cancel', key: 'A', label: 'Cancel Listing', st: { sel: 'lobby.cancel' } }], hold: 3200 },
  ],
});

// ---------- Find what I unpacked from an engram

export const engramClip = (L: Look = NONE): Clip => {
  const flyout = `char.lnew ${ids('char', 'n', 3)}`;
  return flowClip({
    title: 'How to find what you got from an engram',
    note: 'New weapons and armor show in their slot on the Character screen. Cosmetics, like ornaments, go to your inventory. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(L, [
        { id: 'lnew', k: 'label', x: 8, y: 37, w: 16, h: 4, t: '/ENERGY WEAPONS', pop: true },
        ...grid('n', 8, 41, 3, 1, 4.2, L.weapons.slice(40), 0.6, { pop: true }),
        tip('tipn', 31, 40, 20, 'New · Equip · Details', 'New items keep a mark until you look at them.'),
      ]),
      inv: { nav: 'INVENTORY', bar: 'Dismiss', boxes: [...invBoxes(L, 'cons'), tip('tipm', 26, 44, 22, 'Modifications', 'Items that adorn your Guardian, like ornaments.')] },
      mods: { nav: 'INVENTORY', bar: 'Dismiss', boxes: [...invBoxes(L, 'mods'), tip('tipu', 30, 40, 26, 'Ornament · Details · Unlock', 'Hold A to unlock it. Then apply it from the item\'s details.')] },
    },
    steps: [
      openChar,
      { txt: () => 'Weapons and armor you unpack land in their slot. Move to the slot to see them next to it, marked as new.', acts: [{ to: 'char.w2', key: 'stick', label: 'Energy slot', st: { sel: 'char.w2', show: flyout } }, { to: 'char.n1', label: 'New', st: { sel: 'char.n1', show: `${flyout} char.tipn` } }] },
      { txt: (k) => `For everything else, press ${k.RB[1]} to move to the Inventory tab.`, acts: [{ key: 'RB', label: 'Inventory', st: { screen: 'inv', show: '', sel: null } }] },
      { txt: () => 'Engrams you haven\'t opened yet sit at the top right. Wrapped Items are below them.', acts: [{ to: 'inv.e0', key: 'stick', label: 'Engrams', st: { sel: 'inv.e0' } }], hold: 2200 },
      { txt: (k) => `Ornaments and other cosmetics are under Modifications: the second tab left of Consumables. Press ${k.A[1]}.`, acts: [{ to: 'inv.tm', key: 'stick', label: 'Modifications', st: { sel: 'inv.tm', show: 'inv.tipm' } }, { key: 'A', label: 'Modifications', st: { screen: 'mods', show: '', sel: 'mods.tm' } }] },
      { txt: (k) => `Hold ${k.A[1]} on an ornament to unlock it.`, acts: [{ to: 'mods.m1', key: 'stick', label: 'Unlock', st: { sel: 'mods.m1', show: 'mods.tipu' } }, { key: 'A', label: 'Unlock (hold)', st: { mark: 'mods.m1', show: '' } }] },
      { txt: () => 'Bright Engrams open in the Rewards Pass tab of the Director. Focused decoding lets you choose what you get, which is usually better if you still need exotics.', acts: [{ label: 'Rewards Pass' }], hold: 4200 },
      backOut(),
    ],
  });
};

// ---------- Change my shaders

export const shaderClip = (L: Look = NONE): Clip => {
  const itemGrid = ids('item', 's', 28), lookGrid = ids('look', 's', 35);
  return flowClip({
    title: 'How to change your shaders',
    note: 'Shaders change colors only. Preview before you apply. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(L),
      item: {
        title: 'THRIVING SURVIVOR ROBE', sub: 'CHEST ARMOR', icon: L.armor[2] ?? '', bg: 'purple', bar: 'Hide Menu · Lock · Dismiss',
        boxes: [
          { id: 'big', k: 'art', x: 58, y: 8, w: 26, h: sq(26), img: L.armor[2] },
          label('lc', 3, 30, 36, 'ARMOR COSMETICS'),
          { ...tile('shader', 3, 35, 4.4, { t: '◐', fill: L.shaders[5] }) }, tile('orn', 8.1, 35, 4.4, { img: L.icons.ornament }),
          ...grid('s', 3, 48, 7, 4, 4.4, L.shaders, 0.7, { pop: true }),
          tip('tips', 38, 48, 22, 'Shader · Apply · Preview', 'Y shows it on your gear first. A applies it.'),
        ],
      },
      cos: cosScreen(L),
      look: {
        title: 'APPEARANCE CUSTOMIZATION', icon: '', bar: 'Hide Menu · Dismiss',
        boxes: [
          label('lc', 3, 20, 40, 'CUSTOMIZATION // APPLY TO ALL ARMOR'),
          tile('set', 3, 24, 4.4, { t: '◐', fill: L.shaders[8] }), tile('orn', 12, 24, 4.4),
          ...L.armor.slice(0, 5).map((src, i) => tile(`a${i}`, 3, 38 + i * 9.5, 3.6, { img: src })),
          ...grid('s', 12, 38, 7, 5, 4, L.shaders, 0.7, { pop: true }),
          tip('tipl', 46, 22, 28, 'Configure', 'Press Y to set one shader for every armor piece.'),
        ],
      },
    },
    steps: [
      openChar,
      { txt: (k) => `One piece: move to it and press ${k.Y[1]} for its details.`, acts: [{ to: 'char.a3', key: 'Y', label: 'Details', st: { sel: 'char.a3' } }, { to: 'item.shader', st: { screen: 'item', sel: null } }] },
      { txt: (k) => `Press ${k.down[1]} to reach Armor Cosmetics, then select the shader and press ${k.A[1]}.`, acts: [{ key: 'down', label: 'Armor Cosmetics' }, { to: 'item.shader', key: 'A', label: 'Shader', st: { sel: 'item.shader', show: itemGrid } }] },
      { txt: (k) => `Hover a shader and press ${k.Y[1]} to preview it, then ${k.A[1]} to apply. Weapons work the same way, from the weapon's details.`, acts: [{ to: 'item.s5', key: 'Y', label: 'Preview', st: { sel: 'item.s5', show: `${itemGrid} item.tips` } }, { key: 'A', label: 'Apply', st: { mark: 'item.shader', show: '' } }, { to: 'item.shader', st: { sel: 'item.shader' } }] },
      { txt: (k) => `All your armor at once: press ${k.B[1]} back to the Character screen, then ${k.down[1]} to the cosmetics.`, acts: [{ key: 'B', label: 'Back', st: { screen: 'char', sel: null, mark: '' } }, { key: 'down', label: 'Cosmetics', st: { screen: 'cos' } }] },
      { txt: (k) => `Select Appearance Customization and press ${k.A[1]}.`, acts: [{ to: 'cos.look', key: 'A', label: 'Appearance Customization', st: { sel: 'cos.look' } }, { to: 'look.set', st: { screen: 'look', sel: null } }] },
      { txt: (k) => `Select the shader and press ${k.Y[1]} to configure it. Pick a shader, preview it, then apply: it goes on every armor piece.`, acts: [{ to: 'look.set', key: 'Y', label: 'Configure', st: { sel: 'look.set', show: 'look.tipl' } }, { to: 'look.s3', key: 'A', label: 'Apply', st: { sel: 'look.s3', show: lookGrid } }, { to: 'look.set', st: { show: '', mark: 'look.set', sel: 'look.set' } }] },
      backOut(),
    ],
  });
};

// ---------- Change my emotes

export const emoteClip = (L: Look = NONE): Clip => {
  const wheel: Box[] = ([['u', 62, 25], ['r', 70.4, 44], ['d', 62, 63], ['l', 53.6, 44]] as const).map(([d, x, y], i) => ({ id: `w${d}`, k: 'slot', x, y, w: 4.4, h: 7, img: L.emotes[30 + i], fill: L.icons.emote, t: L.emotes[30 + i] ? '' : '+' }));
  return flowClip({
    title: 'How to change your emotes',
    note: 'Your emote wheel has four directions. Use one in game by pressing that way on the D-pad. Drawn to match the game, not a screenshot.',
    screens: {
      world: { bg: 'world', boxes: [] },
      char: charScreen(L),
      cos: cosScreen(L, [tip('tipe', 48, 52, 20, 'Emotes · Details', 'Choose which emotes go on your wheel.')]),
      em: {
        title: 'EMOTES', icon: '', bar: 'Assign Direction · Dismiss',
        boxes: [
          ...grid('e', 4, 26, 8, 5, 3.8, L.emotes, 0.6),
          { id: 'hub', k: 'dot', x: 60.6, y: 42, w: 7, h: 11.2, t: '✚' },
          ...wheel,
          tip('tipp', 12, 74, 30, 'Select · Preview · Favorite', 'Y plays it on your Guardian. A selects it.'),
          tip('tipa', 44, 74, 30, 'Assign Direction', 'Press a direction on the D-pad to put the emote there.'),
        ],
      },
    },
    steps: [
      openChar,
      { txt: (k) => `Press ${k.down[1]} to reach the cosmetics.`, acts: [{ key: 'down', label: 'Cosmetics', st: { screen: 'cos' } }] },
      { txt: (k) => `Move to Emotes (right side, bottom) and press ${k.Y[1]} for details.`, acts: [{ to: 'cos.emote', key: 'stick', label: 'Emotes', st: { sel: 'cos.emote', show: 'cos.tipe' } }, { key: 'Y', label: 'Details', st: { show: '' } }, { to: 'em.e9', st: { screen: 'em', sel: null } }] },
      { txt: (k) => `Hover an emote and press ${k.Y[1]} to preview it.`, acts: [{ to: 'em.e9', key: 'Y', label: 'Preview Emote', st: { sel: 'em.e9', show: 'em.tipp' } }], hold: 2200 },
      { txt: (k) => `Press ${k.A[1]} to select it, then press a direction on the D-pad to put it there. Here, ${k.right[1]}.`, acts: [{ key: 'A', label: 'Select', st: { show: 'em.tipa' } }, { to: 'em.wr', key: 'right', label: 'Assign Direction', st: { sel: 'em.wr', mark: 'em.wr', show: '' } }] },
      backOut(),
    ],
  });
};

// ---------- Change which stats show on my banner

export const bannerClip = (L: Look = NONE): Clip => flowClip({
  title: 'How to change the stats on your banner',
  note: 'Other players see these when they inspect you. Drawn to match the game, not a screenshot.',
  screens: {
    world: { bg: 'world', boxes: [] },
    char: charScreen(L),
    cos: cosScreen(L, [tip('tipb', 30, 28, 22, 'Emblem · Details', 'Your emblem holds the stats on your banner.')]),
    stats: {
      title: 'AURORA SEPARATION', sub: 'EMBLEM', icon: L.icons.emblem ?? '', bar: 'Dismiss',
      boxes: [
        { id: 'flag', k: 'wide', x: 62, y: 5, w: 28, h: 9, img: L.icons.emblem, t: 'Guardian' },
        ...['ACCOUNT', 'SEASONS', 'CRUCIBLE', 'GAMBIT', 'STRIKES', 'RAIDS', 'DESTINATION', 'TRIALS OF OSIRIS'].map((t, i) => row(`c${i}`, 4, 28 + i * 6.6, 20, t)),
        { id: 'mt', k: 'deco', x: 44, y: 22, w: 20, h: 4, t: '◎  ◎  ◉  ◎' },
        ...['Arc Final Blows', 'Solar Final Blows', 'Stasis Final Blows', 'Strand Final Blows', 'Void Final Blows'].map((t, i) => row(`m${i}`, 28 + (i % 2) * 33, 28 + Math.floor(i / 2) * 8.5, 31, t, { done: `✓ ${t}` })),
        tip('tipm', 40, 56, 28, 'Arc Final Blows · Equip', 'Shows on your banner for others to see.'),
      ],
    },
  },
  steps: [
    openChar,
    { txt: (k) => `Press ${k.down[1]} to reach the cosmetics.`, acts: [{ key: 'down', label: 'Cosmetics', st: { screen: 'cos' } }] },
    { txt: (k) => `Move to your emblem (left side, top) and press ${k.Y[1]} for details.`, acts: [{ to: 'cos.emb', key: 'stick', label: 'Emblem', st: { sel: 'cos.emb', show: 'cos.tipb' } }, { key: 'Y', label: 'Details', st: { show: '' } }, { to: 'stats.c0', st: { screen: 'stats', sel: null } }] },
    { txt: () => 'Pick a category on the left: Account, Crucible, Raids and more.', acts: [{ to: 'stats.c0', key: 'stick', label: 'Account', st: { sel: 'stats.c0' } }] },
    { txt: (k) => `Hover a stat and press ${k.A[1]} to equip it. It now shows on your banner.`, acts: [{ to: 'stats.m0', key: 'stick', label: 'Arc Final Blows', st: { sel: 'stats.m0', show: 'stats.tipm' } }, { key: 'A', label: 'Equip', st: { mark: 'stats.m0', show: '' } }] },
    backOut(),
  ],
});
