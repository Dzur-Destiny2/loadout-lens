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

// ---------- Pick an artifact and its perks

const perkRow = (pre: string, y: number): Box[] => [0, 1, 2, 3, 4, 5, 6].map((i) => ({ id: `${pre}${i}`, k: 'slot', x: 8 + i * 6.4 + (i >= 2 ? 1.6 : 0) + (i >= 5 ? 1.6 : 0), y, w: 5.2, h: 8.3, t: '+', done: '✓' }));

export const artifactClip = (): Clip => flowClip({
  title: 'How to pick an artifact and its perks',
  note: 'All 7 artifacts are free to equip, and each keeps its own perks. Save the finished setup as a loadout. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: {
      ...CHAR,
      boxes: [
        ...charBoxes(),
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => tile(`l${i}`, 6 + (i % 2) * 6.6, 30 + Math.floor(i / 2) * 11, 5.6)),
        tip('tipa', 36, 40, 26, 22, 'Tablet of Ruin · Equip · Details', 'Works best with: the elements and weapons shown. Pick the one that fits your build.'),
      ],
    },
    art: {
      title: 'TABLET OF RUIN', sub: 'Artifact · Tier 1 · Tier 2 · Tier 3',
      boxes: [
        ...perkRow('p', 22),
        { id: 'reset', k: 'btn', x: 62, y: 23, w: 16, h: 7, t: 'RESET ARTIFACT' },
        ...grid('o', 8, 40, 7, 2, 5.2),
        tip('tipr', 60, 34, 26, 16, 'Reset Artifact', 'Clears the perks so you can pick again. Free.'),
        tip('tipo', 52, 44, 30, 16, 'Photonic Flare · Apply', 'Hover a perk to read it. Press A to apply.'),
      ],
    },
  },
  steps: [
    openChar,
    { txt: () => 'Move to your artifact slot, below your weapons. The artifacts you can use show next to it.', acts: [{ to: 'char.art', key: 'stick', label: 'Artifact', st: { sel: 'char.art' } }] },
    { txt: (k) => `Hover each one to see what it works best with. Press ${k.A[1]} to equip the one that fits. It's free.`, acts: [{ to: 'char.l3', key: 'stick', label: 'Equip', st: { sel: 'char.l3', tip: 'char.tipa' } }, { key: 'A', label: 'Equip', st: { mark: 'char.l3' } }] },
    { txt: (k) => `Press ${k.Y[1]} for its details. That's where its perks are.`, acts: [{ key: 'Y', label: 'Details', st: { screen: 'art', tip: '', sel: null } }] },
    { txt: (k) => `To start over, select Reset Artifact and hold ${k.A[1]}. It costs nothing.`, acts: [{ to: 'art.reset', key: 'A', label: 'Reset (hold)', st: { sel: 'art.reset', tip: 'art.tipr' } }] },
    { txt: (k) => `Select a slot in tier 1, hover a perk to read it, and press ${k.A[1]} to apply it.`, acts: [{ to: 'art.p0', key: 'A', label: 'Tier 1 slot', st: { sel: 'art.p0', tip: '' } }, { to: 'art.o4', key: 'stick', label: 'Photonic Flare', st: { sel: 'art.o4', tip: 'art.tipo' } }, { key: 'A', label: 'Apply', st: { mark: 'art.p0', tip: '' } }] },
    { txt: () => 'Fill tier 1, then tier 2. Tier 3 opens every perk, so a later slot can also take an earlier tier\'s perk.', acts: [{ to: 'art.p2', label: 'Tier 2', st: { sel: 'art.p2', mark: 'art.p0 art.p1 art.p2 art.p3 art.p4' } }, { to: 'art.p6', label: 'Tier 3', st: { sel: 'art.p6', mark: 'art.p0 art.p1 art.p2 art.p3 art.p4 art.p5 art.p6' } }], hold: 2600 },
    backOut(),
  ],
});

// ---------- Change aspects and fragments

export const subclassClip = (): Clip => flowClip({
  title: 'How to change aspects and fragments',
  note: 'Each aspect shows how many fragment slots it adds. Abilities (grenade, melee, class ability, Super) change the same way. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: CHAR,
    pick: {
      title: 'CHARACTER', sub: 'Select Light or Darkness subclasses',
      boxes: [
        ...['Solar', 'Arc', 'Void', 'Strand', 'Stasis'].map((t, i) => tile(`s${i}`, 14 + i * 9, 30, 7, '◆', t)),
        tip('tips', 58, 22, 26, 20, 'Stormcaller · Equip · Details', 'Arc subclass. A equips it, Y opens its details.'),
      ],
    },
    sub: {
      title: 'STORMCALLER', sub: 'Abilities · Aspects · Fragments',
      boxes: [
        { id: 'la', k: 'label', x: 8, y: 18, w: 20, h: 4, t: 'Abilities' }, ...grid('b', 8, 23, 5, 1, 4.6),
        { id: 'lb', k: 'label', x: 42, y: 18, w: 20, h: 4, t: 'Aspects' }, ...grid('x', 42, 23, 2, 1, 4.6).map((b) => ({ ...b, done: '✓' })),
        { id: 'lc', k: 'label', x: 8, y: 37, w: 20, h: 4, t: 'Fragments' },
        ...[0, 1, 2, 3, 4].map((i): Box => ({ id: `f${i}`, k: i < 3 ? 'tile' : 'slot', x: 8 + i * 5.5, y: 42, w: 4.6, h: 7.4, t: i < 3 ? '' : '+', done: '✓' })),
        ...grid('o', 8, 58, 8, 1, 4.6),
        tip('tipx', 56, 30, 30, 18, 'Arc Soul · Fragment Slots (2) · Apply', 'The dots show how many fragment slots this aspect adds.'),
        tip('tipf', 56, 50, 30, 16, 'Empty Fragment Socket', 'Fragments change how your abilities work.'),
      ],
    },
  },
  steps: [
    openChar,
    { txt: (k) => `Move to your subclass (the big icon above your weapons) and press ${k.A[1]}.`, acts: [{ to: 'char.sub', key: 'A', label: 'Subclass', st: { sel: 'char.sub', screen: 'pick' } }] },
    { txt: (k) => `Pick a subclass. Press ${k.A[1]} to equip it, or ${k.Y[1]} for its details.`, acts: [{ to: 'pick.s1', key: 'stick', label: 'Stormcaller', st: { sel: 'pick.s1', tip: 'pick.tips' } }, { key: 'Y', label: 'Details', st: { screen: 'sub', tip: '', sel: null } }] },
    { txt: () => 'Move to an aspect slot. The aspects you can use show below it.', acts: [{ to: 'sub.x1', key: 'stick', label: 'Aspect', st: { sel: 'sub.x1' } }] },
    { txt: (k) => `Hover one to read it, including how many fragment slots it adds. Press ${k.A[1]} to apply it.`, acts: [{ to: 'sub.o2', key: 'stick', label: 'Arc Soul', st: { sel: 'sub.o2', tip: 'sub.tipx' } }, { key: 'A', label: 'Apply', st: { mark: 'sub.x1', tip: '' } }] },
    { txt: (k) => `Move to an empty fragment slot (+), pick a fragment and press ${k.A[1]}.`, acts: [{ to: 'sub.f3', key: 'stick', label: 'Fragment', st: { sel: 'sub.f3', tip: 'sub.tipf' } }, { to: 'sub.o5', key: 'A', label: 'Apply', st: { sel: 'sub.o5', tip: '', mark: 'sub.x1 sub.f3' } }] },
    { txt: () => 'Grenade, melee, class ability and Super change the same way: move to the slot and pick one.', acts: [{ to: 'sub.b4', key: 'stick', label: 'Abilities', st: { sel: 'sub.b4' } }], hold: 2400 },
    backOut(),
  ],
});

// ---------- Use the Fireteam Finder

export const fireteamClip = (): Clip => flowClip({
  title: 'How to use the Fireteam Finder',
  note: 'Another way in: open an activity in the Director (a Nightfall, say) and pick Find. If you join someone else\'s listing, pick Ready Up in the lobby so the leader knows. The screen parts are simplified.',
  screens: {
    orbit: { bg: 'orbit', bar: 'Announcements · Menu · ✚ Vault', boxes: [{ id: 'jour', k: 'btn', x: 30, y: 74, w: 18, h: 6, t: 'VIEW JOURNEY' }, { id: 'dir', k: 'btn', x: 52, y: 74, w: 18, h: 6, t: 'OPEN DIRECTOR' }] },
    dir: {
      title: 'DIRECTOR',
      boxes: [
        { id: 'tabs', k: 'tab', x: 40, y: 4, w: 34, h: 5, t: 'STORE · REWARDS PASS · QUESTS · MAP · DESTINATIONS' },
        { id: 'ff', k: 'tile', x: 76, y: 3.4, w: 3.8, h: 6.1, t: '👥' },
        tip('tipff', 58, 12, 28, 14, 'Fireteam Finder', 'Find players for any activity, or make a listing.'),
      ],
    },
    home: { title: 'FIRETEAM FINDER', boxes: [{ id: 'search', k: 'btn', x: 20, y: 34, w: 24, h: 14, t: 'VIEW LISTINGS', s: 'Search and Apply' }, { id: 'create', k: 'btn', x: 56, y: 34, w: 24, h: 14, t: 'CREATE', s: 'Make your own listing' }] },
    create: {
      title: 'CREATE', sub: 'Create a listing',
      boxes: [
        ...['Dungeons', 'Raids', 'Pantheon', 'Campaign', 'World', 'Fireteam Ops', 'Pinnacle Ops', 'Arena Ops'].map((t, i): Box => ({ id: `c${i}`, k: 'banner', x: 8 + i * 10.4, y: 18, w: 9, h: 56, t })),
      ],
    },
    set: {
      title: 'LISTING SETTINGS',
      boxes: [
        { id: 'title', k: 'row', x: 6, y: 18, w: 26, h: 7, t: 'Title', done: 'Beginner friendly' },
        { id: 'tags', k: 'row', x: 6, y: 27, w: 26, h: 7, t: 'Tags' },
        { id: 'join', k: 'row', x: 6, y: 38, w: 26, h: 7, t: '◀  Auto Join  ▶', done: 'Application Required' },
        { id: 'online', k: 'row', x: 6, y: 47, w: 26, h: 7, t: 'Online Players Only' },
        { id: 'size', k: 'row', x: 6, y: 56, w: 26, h: 7, t: 'Fireteam Size: 3 Players' },
        { id: 'mic', k: 'row', x: 6, y: 65, w: 26, h: 7, t: 'Mic Not Required' },
        { id: 'go', k: 'btn', x: 64, y: 70, w: 22, h: 7, t: 'CREATE LISTING' },
        tip('tipj', 36, 36, 30, 16, 'Application Required', 'Auto Join lets players straight in. Application Required means you review each one.'),
      ],
    },
    lobby: {
      title: 'FIRETEAM FINDER LOBBY', sub: 'Beginner friendly',
      boxes: [
        { id: 'p1', k: 'row', x: 56, y: 20, w: 30, h: 8, t: 'You · Fireteam Leader' },
        { id: 'p2', k: 'row', x: 56, y: 30, w: 30, h: 8, t: 'Player 2', done: '✓ Ready' },
        { id: 'review', k: 'row', x: 56, y: 40, w: 30, h: 7, t: 'Review Applications' },
        { id: 'cancel', k: 'btn', x: 8, y: 72, w: 20, h: 7, t: 'CANCEL LISTING' },
        { id: 'summon', k: 'btn', x: 62, y: 72, w: 24, h: 7, t: 'SUMMON FIRETEAM' },
      ],
    },
  },
  steps: [
    { txt: (k) => `In Orbit, select Open Director and press ${k.A[1]}.`, acts: [{ to: 'orbit.dir', key: 'A', label: 'Open Director', st: { sel: 'orbit.dir', screen: 'dir' } }] },
    { txt: (k) => `Go to the Fireteam Finder tab at the top (the little people) and press ${k.A[1]}.`, acts: [{ to: 'dir.ff', key: 'stick', label: 'Fireteam Finder', st: { sel: 'dir.ff', tip: 'dir.tipff' } }, { key: 'A', label: 'Open', st: { screen: 'home', tip: '' } }] },
    { txt: (k) => `View Listings to find a group and Apply. Or pick Create to make your own: press ${k.A[1]}.`, acts: [{ to: 'home.search', label: 'View Listings', st: { sel: 'home.search' } }, { to: 'home.create', key: 'A', label: 'Create', st: { sel: 'home.create', screen: 'create' } }] },
    { txt: (k) => `Pick the kind of activity, then the activity itself, and press ${k.A[1]} to confirm.`, acts: [{ to: 'create.c5', key: 'A', label: 'Select', st: { sel: 'create.c5', screen: 'set' } }] },
    { txt: () => 'Give it a title. If you\'re new, "beginner friendly" tells people what to expect.', acts: [{ to: 'set.title', key: 'A', label: 'Title', st: { sel: 'set.title', mark: 'set.title' } }] },
    { txt: (k) => `Join settings: press ${k.right[1]} to switch between Auto Join and Application Required.`, acts: [{ to: 'set.join', key: 'right', label: 'Application Required', st: { sel: 'set.join', tip: 'set.tipj', mark: 'set.title set.join' } }], hold: 2200 },
    { txt: (k) => `Select Create Listing and press ${k.A[1]}.`, acts: [{ to: 'set.go', key: 'A', label: 'Create Listing', st: { sel: 'set.go', tip: '', screen: 'lobby' } }] },
    { txt: () => 'In the lobby, Review Applications to accept players. Wait until everyone is Ready.', acts: [{ to: 'lobby.review', key: 'A', label: 'Review Applications', st: { sel: 'lobby.review' } }, { to: 'lobby.p2', label: 'Ready', st: { sel: 'lobby.p2', mark: 'lobby.p2' } }] },
    { txt: () => 'Then pick Summon Fireteam and close your menus. The leader can also invite each player from their details.', acts: [{ to: 'lobby.summon', key: 'A', label: 'Summon Fireteam', st: { sel: 'lobby.summon' } }], hold: 2400 },
    { txt: () => 'When you\'re done, pick Cancel Listing. Listings stay open until you cancel them.', acts: [{ to: 'lobby.cancel', key: 'A', label: 'Cancel Listing', st: { sel: 'lobby.cancel' } }], hold: 3200 },
  ],
});

// ---------- Character screen, cosmetics half (D-pad down)

const COS: Screen = {
  title: 'CHARACTER', sub: 'Cosmetics', bar: 'Gear Stats · Dismiss',
  boxes: [
    { id: 'me', k: 'guard', x: 40, y: 12, w: 20, h: 62 },
    tile('ghost', 27, 12, 6, '', 'Ghost'), tile('spar', 27, 26, 6, '', 'Sparrow'), tile('ship', 27, 40, 6, '', 'Ship'),
    tile('emote', 67, 12, 6, '☺', 'Emotes'), tile('fin', 67, 26, 6, '', 'Finisher'),
    { id: 'look', k: 'row', x: 64, y: 44, w: 24, h: 9, t: 'Appearance Customization', s: 'Apply to all armor' },
    tip('tipe', 34, 18, 26, 16, 'Emote Collection · Details', 'Pick which emotes go on your wheel.'),
  ],
};

// ---------- Find what I unpacked from an engram

export const engramClip = (): Clip => flowClip({
  title: 'How to find what you got from an engram',
  note: 'New weapons and armor show in their slot on the Character screen. Cosmetics, like ornaments, go to your inventory. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: { ...CHAR, boxes: [...charBoxes(), ...[0, 1, 2].map((i) => tile(`n${i}`, 6 + i * 6.6, 35, 5.6)), tip('tipn', 34, 30, 24, 16, 'New · Equip · Details', 'New items have a mark until you look at them.')] },
    inv: {
      title: 'INVENTORY',
      boxes: [
        { id: 'tabs', k: 'tab', x: 30, y: 4, w: 40, h: 5, t: 'CLAN · COLLECTIONS · JOURNEY · CHARACTER · INVENTORY' },
        { id: 'la', k: 'label', x: 6, y: 16, w: 20, h: 4, t: 'Consumables' }, ...grid('c', 6, 21, 7, 2, 4),
        { id: 'mods', k: 'row', x: 6, y: 42, w: 22, h: 7, t: 'Modifications', s: 'Ornaments and other cosmetics' },
        { id: 'lb', k: 'label', x: 62, y: 16, w: 20, h: 4, t: 'Engrams' }, ...grid('e', 62, 21, 5, 2, 4),
        { id: 'lw', k: 'label', x: 62, y: 46, w: 20, h: 4, t: 'Wrapped Items' }, ...grid('w', 62, 51, 5, 1, 4),
      ],
    },
    mods: {
      title: 'MODIFICATIONS',
      boxes: [
        ...grid('m', 8, 20, 9, 2, 4.6).map((b) => (b.id === 'm2' ? { ...b, done: '✓' } : b)),
        tip('tipm', 40, 46, 30, 16, 'Ornament · Details · Unlock', 'Hold A to unlock it. Then apply it from the item\'s details.'),
      ],
    },
    dir: {
      title: 'DIRECTOR',
      boxes: [
        { id: 'pass', k: 'tab', x: 40, y: 4, w: 34, h: 5, t: 'STORE · REWARDS PASS · QUESTS · MAP' },
        { id: 'focus', k: 'btn', x: 18, y: 30, w: 26, h: 16, t: 'FOCUSED DECODING', s: 'Choose what it turns into' },
        { id: 'rand', k: 'btn', x: 56, y: 30, w: 26, h: 16, t: 'BRIGHT ENGRAM', s: 'Random' },
      ],
    },
  },
  steps: [
    openChar,
    { txt: () => 'Weapons and armor you unpack land in their slot. Move to the slot to see them next to it, marked as new.', acts: [{ to: 'char.w2', key: 'stick', label: 'Energy slot', st: { sel: 'char.w2' } }, { to: 'char.n1', label: 'New', st: { sel: 'char.n1', tip: 'char.tipn' } }] },
    { txt: (k) => `For everything else, press ${k.right[1]} to move to the Inventory tab.`, acts: [{ key: 'right', label: 'Inventory', st: { screen: 'inv', tip: '', sel: null } }] },
    { txt: () => 'Engrams you haven\'t opened yet sit at the top right. Wrapped Items are below them.', acts: [{ to: 'inv.e0', key: 'stick', label: 'Engrams', st: { sel: 'inv.e0' } }], hold: 2200 },
    { txt: (k) => `Ornaments and other cosmetics go to Modifications. Press ${k.A[1]} to open it.`, acts: [{ to: 'inv.mods', key: 'A', label: 'Modifications', st: { sel: 'inv.mods', screen: 'mods' } }] },
    { txt: (k) => `Hold ${k.A[1]} on an ornament to unlock it.`, acts: [{ to: 'mods.m2', key: 'stick', label: 'Unlock', st: { sel: 'mods.m2', tip: 'mods.tipm' } }, { key: 'A', label: 'Unlock (hold)', st: { mark: 'mods.m2', tip: '' } }] },
    { txt: () => 'Bright Engrams open in the Rewards Pass tab of the Director. Focused decoding lets you choose, which is usually better if you still need exotics.', acts: [{ label: 'Rewards Pass', st: { screen: 'dir', sel: null } }, { to: 'dir.focus', label: 'Focused decoding', st: { sel: 'dir.focus' } }], hold: 3600 },
    backOut(),
  ],
});

// ---------- Change my shaders

export const shaderClip = (): Clip => flowClip({
  title: 'How to change your shaders',
  note: 'Shaders change colors only. Preview before you apply. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: CHAR,
    item: {
      title: 'CHEST ARMOR', sub: 'Armor cosmetics',
      boxes: [
        tile('shader', 8, 22, 5.6, '◐', 'Shader'), tile('orn', 15, 22, 5.6, '', 'Ornament'),
        ...grid('s', 8, 44, 10, 1, 4.6).map((b) => ({ ...b, done: '✓' })),
        tip('tips', 46, 58, 30, 14, 'Shader · Preview · Apply', 'Y shows it on your gear first. A applies it.'),
      ],
    },
    cos: COS,
    look: {
      title: 'APPEARANCE CUSTOMIZATION', sub: 'Apply to all armor',
      boxes: [
        { id: 'set', k: 'tile', x: 8, y: 24, w: 6, h: 9.6, t: '◐', s: 'Shader', done: '✓' },
        ...grid('s', 8, 44, 10, 1, 4.6),
        { id: 'apply', k: 'btn', x: 64, y: 70, w: 22, h: 7, t: 'APPLY' },
        tip('tipl', 46, 24, 32, 14, 'Configure', 'Press Y to set one look for every armor piece.'),
      ],
    },
  },
  steps: [
    openChar,
    { txt: (k) => `One piece: move to it and press ${k.Y[1]} for its details.`, acts: [{ to: 'char.a3', key: 'Y', label: 'Details', st: { sel: 'char.a3', screen: 'item' } }] },
    { txt: (k) => `Press ${k.down[1]} to reach the armor cosmetics, then pick the shader slot.`, acts: [{ key: 'down', label: 'Armor Cosmetics' }, { to: 'item.shader', key: 'A', label: 'Shader', st: { sel: 'item.shader' } }] },
    { txt: (k) => `Hover a shader and press ${k.Y[1]} to preview it, then ${k.A[1]} to apply. Weapons work the same way, from the weapon's details.`, acts: [{ to: 'item.s5', key: 'Y', label: 'Preview', st: { sel: 'item.s5', tip: 'item.tips' } }, { key: 'A', label: 'Apply', st: { mark: 'item.s5', tip: '' } }] },
    { txt: (k) => `All your armor at once: press ${k.B[1]} back to the Character screen, then ${k.down[1]} to the cosmetics.`, acts: [{ key: 'B', label: 'Back', st: { screen: 'char', sel: null, mark: '' } }, { key: 'down', label: 'Cosmetics', st: { screen: 'cos' } }] },
    { txt: (k) => `Select Appearance Customization and press ${k.Y[1]} to configure it.`, acts: [{ to: 'cos.look', key: 'stick', label: 'Appearance Customization', st: { sel: 'cos.look' } }, { to: 'look.set', key: 'Y', label: 'Configure', st: { sel: 'look.set', screen: 'look', tip: 'look.tipl' } }] },
    { txt: (k) => `Pick a shader, preview it with ${k.Y[1]}, then Apply. It goes on every armor piece.`, acts: [{ to: 'look.s3', key: 'A', label: 'Shader', st: { sel: 'look.s3', tip: '', mark: 'look.set' } }, { to: 'look.apply', key: 'A', label: 'Apply', st: { sel: 'look.apply' } }] },
    backOut(),
  ],
});

// ---------- Change my emotes

const wheel = (pre: string): Box[] => [['u', 50, 22], ['r', 60, 38], ['d', 50, 54], ['l', 40, 38]].map(([d, x, y]): Box => ({ id: `${pre}${d}`, k: 'slot', x: (x as number) + 14, y: y as number, w: 6, h: 9.6, t: '', done: '☺' }));

export const emoteClip = (): Clip => flowClip({
  title: 'How to change your emotes',
  note: 'Your emote wheel has four directions. Use one in game by pressing that way on the D-pad. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: CHAR,
    cos: COS,
    em: {
      title: 'EMOTES', bar: 'Select · Preview · Favorite',
      boxes: [
        ...grid('e', 6, 20, 6, 3, 4.6),
        ...wheel('w'),
        tip('tipp', 30, 64, 32, 14, 'Preview Emote', 'Y plays it on your character. Press again to restart.'),
        tip('tipa', 30, 64, 32, 14, 'Assign Direction', 'Pick a direction on the D-pad for this emote.'),
      ],
    },
  },
  steps: [
    openChar,
    { txt: (k) => `Press ${k.down[1]} to reach the cosmetics.`, acts: [{ key: 'down', label: 'Cosmetics', st: { screen: 'cos' } }] },
    { txt: (k) => `Move to Emotes and press ${k.Y[1]} for details.`, acts: [{ to: 'cos.emote', key: 'stick', label: 'Emotes', st: { sel: 'cos.emote', tip: 'cos.tipe' } }, { key: 'Y', label: 'Details', st: { screen: 'em', tip: '', sel: null } }] },
    { txt: (k) => `Hover an emote and press ${k.Y[1]} to preview it.`, acts: [{ to: 'em.e7', key: 'Y', label: 'Preview Emote', st: { sel: 'em.e7', tip: 'em.tipp' } }], hold: 2200 },
    { txt: (k) => `Press ${k.A[1]} to select it, then press a direction on the D-pad to put it there. Here, ${k.right[1]}.`, acts: [{ key: 'A', label: 'Select', st: { tip: 'em.tipa' } }, { to: 'em.wr', key: 'right', label: 'Assign Direction', st: { sel: 'em.wr', mark: 'em.wr', tip: '' } }] },
    backOut(),
  ],
});

// ---------- Change which stats show on my banner

export const bannerClip = (): Clip => flowClip({
  title: 'How to change the stats on your banner',
  note: 'Other players see these when they inspect you. The screen parts are simplified.',
  screens: {
    world: WORLD_SCR,
    char: { ...CHAR, boxes: [{ id: 'emb', k: 'row', x: 6, y: 16, w: 18, h: 9, t: 'Emblem', s: 'Banner stats' }, ...charBoxes(), tip('tipb', 6, 28, 22, 14, 'Emblem · Details', 'Your emblem holds the stats on your banner.')] },
    stats: {
      title: 'EMBLEM', sub: 'Choose what to track',
      boxes: [
        ...['Account', 'Seasons', 'Crucible', 'Gambit', 'Strikes', 'Raids', 'Destination', 'Trials of Osiris'].map((t, i): Box => ({ id: `c${i}`, k: 'row', x: 6, y: 14 + i * 8.4, w: 18, h: 7, t })),
        ...['Weekly Final Blows', 'Arc Final Blows', 'Solar Final Blows', 'Void Final Blows', 'Precision Final Blows', 'Activities Completed'].map((t, i): Box => ({ id: `m${i}`, k: 'row', x: 28 + (i % 2) * 24, y: 14 + Math.floor(i / 2) * 9, w: 22, h: 7.5, t, done: '✓' })),
      ],
    },
  },
  steps: [
    openChar,
    { txt: (k) => `Move to your emblem at the top left and press ${k.Y[1]} for details.`, acts: [{ to: 'char.emb', key: 'stick', label: 'Emblem', st: { sel: 'char.emb', tip: 'char.tipb' } }, { key: 'Y', label: 'Details', st: { screen: 'stats', tip: '', sel: null } }] },
    { txt: () => 'Pick a category on the left: Account, Crucible, Raids and more.', acts: [{ to: 'stats.c0', key: 'stick', label: 'Account', st: { sel: 'stats.c0' } }] },
    { txt: (k) => `Hover a stat and press ${k.A[1]} to equip it. It now shows on your banner.`, acts: [{ to: 'stats.m0', key: 'stick', label: 'Weekly Final Blows', st: { sel: 'stats.m0' } }, { key: 'A', label: 'Equip', st: { mark: 'stats.m0' } }] },
    backOut(),
  ],
});
