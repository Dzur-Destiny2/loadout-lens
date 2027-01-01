import { playClip, type ClipMod } from './clips.js';
import { saveLoadoutClip, socketClip, tradeClip } from './gearclips.js';
import { GROUP_LINKS, HOWTOS, type Samples } from './howto.js';
import { hasJourneys, openJourneys } from './journeys.js';

// ---------- Types (mirror server/compare.ts) ----------
type StatKey = 'weapons' | 'health' | 'class' | 'grenade' | 'super' | 'melee';
type Status = 'done' | 'change' | 'missing';
interface Targets { order: StatKey[]; target: Record<StatKey, number> }
interface Character { id: string; className: string; race: string; light: number; emblemBackground: string; lastPlayed: string }
interface AccountResponse { signedIn: boolean; error?: string; displayName?: string; platform?: string; characters?: Character[] }
interface PieceRow { upgradeLevel: number;
  slot: string; name: string; icon: string; archetype: string; tier: number; set?: string; where: string;
  equipped: boolean; base: Record<StatKey, number>; tuning?: string; statMod?: string; artifice?: string;
}
interface Result { totals: Record<StatKey, number>; baseTotals: Record<StatKey, number>; moves: number; setsMet: boolean; combosChecked: number; pieceRows: PieceRow[] }
interface HowToGet { source?: string; dbUrl: string; guideUrl: string }
interface Tile { hash: number; name: string; icon: string; effect?: string; energy?: number; done: boolean; label?: string; replaces?: string; link?: string; insight?: string[]; copies?: string }
interface SynPart { key: string; hash: number; name: string; icon: string; kind: string; count: number; link?: string; uses: string[]; makes: string[]; fromSuper?: boolean }
interface Synergy {
  parts: SynPart[];
  keywords: { id: string; label: string; help: string; makers: string[]; sources?: string[]; users: string[] }[];
  loops: { steps: { from: string; to: string; parts: string[]; rule?: string }[] }[];
  missing: { needs: { id: string; label: string }[]; all: boolean; users: string[]; confirmed: boolean }[];
  stats: { stat: StatKey; parts: string[] }[];
  labels: Record<string, { label: string; help: string }>;
  inactive: { part: string; what: 'grenade' | 'weapon' | 'super'; wants: string[]; reason: string; dead: boolean }[];
  damage: { id: 'empower' | 'debuff' | 'surge'; label: string; help: string; parts: string[] }[];
  superActive?: { part: string; text: string }[];
  pairs?: { part: string; with: string[]; have: string[] }[];
  notes?: { part: string; text: string }[];
}
interface TileLite { hash: number; name: string; icon: string; effect?: string; label?: string; energy?: number; link?: string; insight?: string[]; copies?: string }
interface ArtifactFit { hash: number; name: string; icon: string; elements: string[]; weapons: string[]; score: number; matches: string[] }
interface Checkup {
  character: { id: string; className: string; light: number };
  characters: { id: string; className: string; light: number }[];
  subclass?: { name: string; icon: string; tiles: TileLite[] };
  weapons: { slot: string; name: string; icon: string; typeName: string; perks: TileLite[]; champion?: string; exotic?: ExoticInfo }[];
  armor: { exotic?: ExoticInfo; slot: string; name: string; icon: string; tier: number; upgradeLevel: number; energyUsed: number; energyCapacity: number; mods: TileLite[] }[];
  artifact: TileLite[];
  artifactInfo: { equipped?: { name: string; icon: string; elements: string[]; weapons: string[] }; slots: number; ranked: ArtifactFit[] };
  stats: Record<StatKey, number>;
  fontBonus?: Partial<Record<StatKey, number>>;
  synergy: Synergy;
  findings: { level: 'fix' | 'improve' | 'info'; title: string; detail: string; tiles?: TileLite[] }[];
  champions: { type: string; covered: { what: string; via: string }[] }[];
  compendium: { home: string; mechanics: string };
}
interface Cost { hash: number; name: string; icon: string; count: number; have: number }
interface ExoticInfo { perks: { hash: number; name: string; icon: string; bungie: string; insight?: string[] }[]; catalyst?: { name: string; icon: string; adds: { name: string; text: string }[]; applied?: boolean } }
interface GuideArmor { exotic?: ExoticInfo; upgrade?: { level: number; gain: string; cost?: Cost[] }; slot: string; name: string; icon: string; screenshot?: string; tier: number; archetype: string; strongest: string; set?: string; where: string; equipped: boolean; mods: Tile[]; energyUsed: number; energyCapacity: number; statSwap?: { stat: string; tenCost: number; fiveCost: number } }
interface GuideWeapon { exotic?: ExoticInfo; slot: string; name: string; icon: string; screenshot?: string; typeName: string; where?: string; equipped: boolean; owned: boolean; copies: number; standIn?: { name: string; icon: string; where: string }; howToGet?: HowToGet }
interface Guide {
  className: string;
  subclass?: { name: string; icon: string; equipped: boolean; owned: boolean; tiles: Tile[] };
  weapons: GuideWeapon[];
  armorByResult: GuideArmor[][];
  upgradeTotalByResult: Cost[][];
  artifact: Tile[];
  artifactInfo: { pick?: ArtifactFit; fromCreator: boolean; ranked: ArtifactFit[]; broken: string[] };
  statInfo?: Record<StatKey, { name: string; description: string; icon: string }>;
}
interface Gap { name: string; icon: string; text: string; stops: { loop: string[]; also: string[] }[] }
interface Comparison {
  synergy: Synergy;
  gaps: Gap[];
  guide: Guide;
  build: { shareId: string; name: string; url: string; className: string };
  character?: { id: string; className: string; light: number };
  targets: Targets;
  targetsInferred: boolean;
  weapons: { slot: string; want: { name: string; icon: string; isExotic: boolean }; status: Status; yours?: { name: string; where: string; tier: number }; standIn?: { name: string; where: string }; howToGet?: HowToGet; note?: string }[];
  armor: { exotic?: { name: string; slot: string; owned: number; howToGet?: HowToGet }; sets: { name: string; need: number; have: number; perks: string[]; howToGet?: HowToGet }[]; results: Result[]; note?: string };
  slotMods: { slot: string; mods: { name: string; icon: string; count: number }[] }[];
  creatorStatMods: string[];
  subclass: { name: string; owned: boolean; rows: { kind: string; want: string; icon: string; current: string; status: Status }[] };
  artifact: { artifact?: { name: string; icon: string }; perks: { name: string; icon: string }[] };
  cosmetics: { name: string; typeName: string; owned: boolean; howToGet?: HowToGet }[];
  checklist: { group: string; text: string; status: Status }[];
}

const STATS: StatKey[] = ['weapons', 'health', 'class', 'grenade', 'super', 'melee'];
const LABEL: Record<StatKey, string> = { weapons: 'Weapons', health: 'Health', class: 'Class', grenade: 'Grenade', super: 'Super', melee: 'Melee' };
const STATUS_LABEL: Record<Status, string> = { done: 'Matches', change: 'Change', missing: 'Missing' };

const app = document.querySelector<HTMLElement>('#app')!;
const user = document.querySelector<HTMLElement>('#user')!;
const banner = document.querySelector<HTMLElement>('#banner')!;

// ---------- Helpers ----------
/** Element helper. Uses textContent so text from Bungie or DIM is never parsed as HTML. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...(children.filter((c) => c !== null && c !== undefined && c !== false) as (Node | string)[]));
  return el;
}
const icon = (src: string) => (src ? h('img', { className: 'icon', src, alt: '', loading: 'lazy' }) : h('span', { className: 'icon blank' }));
const pill = (s: Status) => h('span', { className: `pill ${s}` }, STATUS_LABEL[s]);

function showError(text: string): void {
  banner.textContent = text;
  banner.hidden = false;
}
function clearError(): void {
  banner.hidden = true;
}

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// ---------- Signed out ----------
function renderSignedOut(): void {
  user.replaceChildren();
  const journeysView = h('div', { hidden: true });
  const tabJourneys = h('button', { className: 'mode-tab', type: 'button' }, '🧭 Journeys');
  tabJourneys.addEventListener('click', () => {
    journeysView.hidden = !journeysView.hidden;
    tabJourneys.classList.toggle('active', !journeysView.hidden);
    if (!journeysView.hidden) openJourneys(journeysView);
  });
  app.replaceChildren(
    h('section', { className: 'card intro' },
      h('h2', {}, 'Build any Destiny 2 build from the gear you already have'),
      h('ol', { className: 'how-it-works' },
        h('li', {}, h('strong', {}, 'Find a build you want to try. '), 'Content creators share builds as DIM links (they look like dim.gg/…), usually in the video description or post.'),
        h('li', {}, h('strong', {}, 'Paste the link here. '), 'Loadout Lens checks your gear and vault and works out the closest version you can make right now.'),
        h('li', {}, h('strong', {}, 'Follow the steps. '), 'Every piece, mod and ability is shown with its in-game picture and name. It can also move and equip things for you.'),
      ),
      h('p', { className: 'muted' }, 'Sign in with your Bungie account so Loadout Lens can see your characters, gear and vault. It does not change anything unless you ask it to.'),
      h('a', { className: 'button', href: '/auth/login' }, 'Sign in with Bungie'),
    ),
    h('nav', { className: 'mode-tabs' }, hasJourneys && tabJourneys, howToTab()),
    journeysView,
  );
}

/** Opens the "How do I…?" clip list. Sits with the mode tabs; it opens a pop-up rather than switching views. */
function howToTab() {
  const b = h('button', { className: 'mode-tab', type: 'button' }, '▶ How do I…?');
  b.setAttribute('aria-haspopup', 'dialog');
  b.addEventListener('click', openHowTo);
  return b;
}

// ---------- Signed in ----------
const compareOut = h('div', { id: 'compare' });
let currentLink = localStorage.getItem('lastLink') ?? '';
let currentTargets: Targets | undefined;
let selectedResult = 0;
const applyOut = h('div', {});

function renderAccount(acc: AccountResponse): void {
  const signOutBtn = h('button', { className: 'link' }, 'Sign out');
  signOutBtn.addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST' });
    load();
  });
  user.replaceChildren(h('span', {}, `${acc.displayName} · ${acc.platform}`), signOutBtn);

  const chars = acc.characters ?? [];
  const input = h('input', { type: 'url', placeholder: 'https://dim.gg/abc1234/Build-Name', value: currentLink, className: 'link-input' });
  const go = h('button', { className: 'button', type: 'submit' }, 'Compare');
  const form = h('form', { className: 'build-form' }, input, go);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    currentLink = input.value.trim();
    currentTargets = undefined;
    localStorage.setItem('lastLink', currentLink);
    runCompare();
  });

  const buildView = h('div', {});
  const checkView = h('div', {});
  const journeysView = h('div', {});
  const tabBuild = h('button', { className: 'mode-tab' }, '📋 Follow a build');
  const tabCheck = h('button', { className: 'mode-tab' }, '🩺 Check my setup');
  const tabJourneys = h('button', { className: 'mode-tab' }, '🧭 Journeys');
  const setMode = (m: 'build' | 'check' | 'journeys') => {
    localStorage.setItem('mode', m);
    tabBuild.classList.toggle('active', m === 'build');
    tabCheck.classList.toggle('active', m === 'check');
    tabJourneys.classList.toggle('active', m === 'journeys');
    buildView.hidden = m !== 'build';
    checkView.hidden = m !== 'check';
    journeysView.hidden = m !== 'journeys';
    if (m === 'journeys') openJourneys(journeysView);
    if (m === 'check' && !checkView.childElementCount) runCheckup(checkView);
    if (m === 'build' && currentLink && !compareOut.childElementCount) runCompare();
  };
  tabBuild.addEventListener('click', () => setMode('build'));
  tabCheck.addEventListener('click', () => setMode('check'));
  tabJourneys.addEventListener('click', () => setMode('journeys'));

  buildView.append(
    h('section', { className: 'card' },
      h('h2', {}, 'Paste a build link'),
      form,
      glossaryItem('What is a DIM link and where do I find one?', 'DIM (Destiny Item Manager) is a popular app for managing gear. Build creators share a build as a dim.gg link: look in the description of a build video, a Reddit post, or a creator\'s site. You do not need to use DIM yourself: just copy the link and paste it here.'),
    ),
    compareOut,
  );

  app.replaceChildren(
    h('div', { className: 'characters' },
      ...chars.map((c) => {
        const card = h('article', { className: 'character' },
          h('div', { className: 'class' }, c.className),
          h('div', { className: 'meta' }, `${c.race} · played ${timeAgo(c.lastPlayed)}`),
          h('div', { className: 'light' }, `◆ ${c.light}`),
        );
        if (c.emblemBackground) card.style.backgroundImage = `url("${c.emblemBackground}")`;
        return card;
      }),
    ),
    h('nav', { className: 'mode-tabs' }, tabBuild, tabCheck, hasJourneys && tabJourneys, howToTab()),
    buildView,
    checkView,
    journeysView,
  );
  const last = localStorage.getItem('mode');
  setMode(last === 'check' || (last === 'journeys' && hasJourneys) ? last : 'build');
}

async function runCompare(refresh = false): Promise<void> {
  if (!currentLink) return;
  clearError();
  compareOut.replaceChildren(h('p', { className: 'muted' }, 'Reading your gear and searching armor combinations… (the first run downloads Bungie\'s item database and can take a minute)'));
  try {
    const res = await fetch('/api/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: currentLink, targets: currentTargets, refresh }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
    renderComparison(data as Comparison);
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
    compareOut.replaceChildren();
  }
}

// ---------- Comparison ----------
function renderComparison(c: Comparison): void {
  currentTargets = c.targets;
  selectedResult = 0;
  applyOut.replaceChildren();
  const refresh = h('button', { className: 'link' }, 'Re-read my gear');
  refresh.addEventListener('click', () => runCompare(true));

  compareOut.replaceChildren(
    h('section', { className: 'build-head' },
      h('div', {},
        h('h2', {}, c.build.name),
        h('div', { className: 'muted' },
          `${c.build.className} build · `,
          h('a', { href: c.build.url, target: '_blank', rel: 'noopener' }, 'see it on dim.gg'),
          c.character ? ` · comparing against your ${c.character.className}` : ` · you have no ${c.build.className}`,
        ),
      ),
      refresh,
    ),
    renderSynergy(c.synergy, 'Why the build you linked works', 'How the pieces of this build feed each other. Learn this and the build plays itself.', c.gaps),
    renderGuide(c),
    h('details', { className: 'advanced' },
      h('summary', {}, 'Advanced: stat targets, other armor options and full lists'),
      ...([
        renderArmor(c),
        renderChecklist(c),
        renderWeapons(c),
        renderSubclass(c),
        renderMods(c),
        renderArtifact(c),
        renderCosmetics(c),
      ].filter(Boolean) as Node[]),
    ),
  );
}

/** "Get it from: X · light.gg · find a guide" */
function howToGetEl(g: HowToGet | undefined, lead = 'Get it from') {
  if (!g) return null;
  const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  return h('div', { className: 'how-to-get small' },
    g.source ? h('span', {}, `${lead}: `, h('strong', {}, g.source), ' · ') : h('span', { className: 'muted' }, 'Bungie lists no source for this. '),
    link(g.dbUrl, 'drop details on light.gg'),
    ' · ',
    link(g.guideUrl, 'find a guide'),
  );
}

function section(title: string, ...children: (Node | string | null | undefined | false)[]) {
  return h('section', { className: 'card' }, h('h3', {}, title), ...children);
}

function renderChecklist(c: Comparison) {
  const key = `checked:${c.build.shareId}`;
  const checked = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]'));
  const groups = [...new Set(c.checklist.map((s) => s.group))];
  const todo = c.checklist.filter((s) => s.status !== 'done').length;
  return section(`In-game checklist (${todo} to do)`,
    h('p', { className: 'muted' }, 'Work top to bottom. Ticks are saved on this PC.'),
    ...groups.map((g) =>
      h('div', { className: 'check-group' },
        h('h4', {}, g),
        ...c.checklist.filter((s) => s.group === g).map((s) => {
          const box = h('input', { type: 'checkbox', checked: s.status === 'done' || checked.has(s.text), disabled: s.status === 'done' });
          box.addEventListener('change', () => {
            box.checked ? checked.add(s.text) : checked.delete(s.text);
            localStorage.setItem(key, JSON.stringify([...checked]));
          });
          return h('label', { className: `check ${s.status}` }, box, h('span', {}, s.text));
        }),
      ),
    ),
  );
}

function renderTargets(c: Comparison) {
  const t: Targets = { order: [...c.targets.order], target: { ...c.targets.target } };
  const rows = h('div', { className: 'targets' });
  const draw = () => {
    const dump = STATS.filter((k) => !t.order.includes(k));
    rows.replaceChildren(
      ...t.order.map((k, i) => {
        const num = h('input', { type: 'number', min: '0', max: '200', step: '5', value: String(t.target[k]) });
        num.addEventListener('change', () => (t.target[k] = Number(num.value)));
        const up = h('button', { className: 'mini', type: 'button', title: 'Higher priority', disabled: i === 0 }, '▲');
        const down = h('button', { className: 'mini', type: 'button', title: 'Lower priority', disabled: i === t.order.length - 1 }, '▼');
        const drop = h('button', { className: 'mini', type: 'button', title: 'Make this a dump stat' }, '✕');
        up.addEventListener('click', () => { t.order.splice(i - 1, 0, t.order.splice(i, 1)[0]); draw(); });
        down.addEventListener('click', () => { t.order.splice(i + 1, 0, t.order.splice(i, 1)[0]); draw(); });
        drop.addEventListener('click', () => { t.order.splice(i, 1); t.target[k] = 0; draw(); });
        return h('div', { className: 'target-row' }, h('span', { className: 'rank' }, `${i + 1}`), h('span', { className: 'stat-name' }, LABEL[k]), num, up, down, drop);
      }),
      dump.length ? h('div', { className: 'dump' }, 'Dump stats: ', ...dump.map((k) => {
        const add = h('button', { className: 'chip', type: 'button', title: 'Add as lowest priority' }, `+ ${LABEL[k]}`);
        add.addEventListener('click', () => { t.order.push(k); t.target[k] = 100; draw(); });
        return add;
      })) : '',
    );
  };
  draw();
  const rerun = h('button', { className: 'button', type: 'button' }, 'Re-run optimizer');
  rerun.addEventListener('click', () => { currentTargets = t; runCompare(); });
  return h('div', { className: 'targets-box' },
    h('h4', {}, 'Stat targets'),
    h('p', { className: 'muted small' }, c.targetsInferred
      ? "Guessed from the linked build's stat and tuning mods (DIM links don't include stat targets). Higher rows always win over lower ones."
      : 'Your targets. Higher rows always win over lower ones.'),
    rows,
    rerun,
  );
}

function statBars(totals: Record<StatKey, number>, targets: Targets, font?: Partial<Record<StatKey, number>>) {
  const anyFont = STATS.some((k) => font?.[k]);
  return h('div', { className: 'stat-bars' },
    ...STATS.map((k) => {
      const v = totals[k];
      const f = font?.[k] ?? 0;
      const tgt = targets.target[k];
      const met = tgt > 0 && v >= tgt;
      const short = tgt > 0 && v < tgt;
      return h('div', { className: 'stat-bar' },
        h('span', { className: 'stat-name' }, LABEL[k]),
        h('div', { className: 'bar' },
          h('div', { className: `fill ${met ? 'met' : short ? 'short' : ''}`, style: `width:${(v / 200) * 100}%` } as any),
          f ? h('div', { className: 'fill font', style: `left:${(v / 200) * 100}%;width:${(f / 200) * 100}%`, title: `+${f} from Font mods while you have Armor Charge` } as any) : null,
          tgt > 0 ? h('div', { className: 'target-mark', style: `left:${(tgt / 200) * 100}%`, title: `Target ${tgt}` } as any) : null,
        ),
        h('span', { className: 'stat-val' }, `${v}${tgt > 0 ? ` / ${tgt}` : ''}`, f ? h('span', { className: 'font-val' }, ` → ${v + f}`) : null),
      );
    }),
    anyFont ? h('p', { className: 'small muted' }, h('span', { className: 'font-val' }, 'Blue'), ' = extra from your Font mods while you have Armor Charge (+20, +40 or +50 for 1, 2 or 3 of the same Font). Orbs of Power give Armor Charge, so a build that makes lots of orbs keeps it up most of the time. Numbers from Clarity.') : null,
  );
}

function renderArmor(c: Comparison) {
  const a = c.armor;
  const tabs = h('div', { className: 'tabs' });
  const body = h('div', {});
  const show = (i: number) => {
    const r = a.results[i];
    selectedResult = i;
    applyOut.replaceChildren();
    onArmorOption(i);
    [...tabs.children].forEach((b, j) => b.classList.toggle('active', i === j));
    body.replaceChildren(
      statBars(r.totals, c.targets),
      h('p', { className: 'muted small' }, `${r.moves} piece${r.moves === 1 ? '' : 's'} to equip · ${r.combosChecked.toLocaleString()} combinations checked · stats include the mods and tuning below`),
      h('table', { className: 'grid' },
        h('thead', {}, h('tr', {}, ...['Slot', 'Piece', 'Where', ...STATS.map((k) => LABEL[k].slice(0, 3)), 'Tuning', 'Stat mod'].map((t) => h('th', {}, t)))),
        h('tbody', {}, ...r.pieceRows.map((p) =>
          h('tr', { className: p.equipped ? 'is-equipped' : '' },
            h('td', {}, p.slot),
            h('td', {}, h('div', { className: 'item' }, icon(p.icon), h('div', {}, h('div', {}, p.name), h('div', { className: 'muted small' }, [p.archetype, p.tier ? `Tier ${p.tier}` : '', p.upgradeLevel < 5 ? `upgrade ${p.upgradeLevel}/5` : 'Masterwork', p.set].filter(Boolean).join(' · '))))),
            h('td', {}, p.where),
            ...STATS.map((k) => h('td', { className: 'num' }, String(p.base[k]))),
            h('td', {}, p.tuning ?? '—'),
            h('td', {}, [p.statMod, p.artifice].filter(Boolean).join(', ') || '—'),
          ),
        )),
      ),
    );
  };
  a.results.forEach((_, i) => {
    const b = h('button', { className: 'tab', type: 'button' }, i === 0 ? 'Best' : `Option ${i + 1}`);
    b.addEventListener('click', () => show(i));
    tabs.append(b);
  });

  const out = section('Armor',
    a.exotic ? h('div', { className: 'exotic-line' }, h('p', {}, `Exotic: ${a.exotic.name} (${a.exotic.slot}) — `, a.exotic.owned ? `you have ${a.exotic.owned}` : h('strong', {}, 'not owned')), howToGetEl(a.exotic.howToGet)) : null,
    a.sets.length ? h('ul', { className: 'sets' }, ...a.sets.map((s) => h('li', {},
      h('strong', {}, `${s.name} ×${s.need}`), ' — ', s.perks.join(' '),
      s.have < s.need ? h('div', { className: 'warn small' }, `You can fill ${s.have} of ${s.need} slots from this set.`) : null,
      howToGetEl(s.howToGet, 'Get more from'),
    ))) : null,
    a.note ? h('p', { className: 'warn' }, a.note) : null,
    h('div', { className: 'armor-layout' },
      h('div', {}, a.results.length ? tabs : null, a.results.length ? body : h('p', { className: 'warn' }, 'No armor combination found.')),
      renderTargets(c),
    ),
    c.creatorStatMods.length ? h('p', { className: 'muted small' }, `For reference, the linked build uses: ${c.creatorStatMods.join(', ')}. The optimizer picks its own for your pieces.`) : null,
  );
  if (a.results.length) show(0);
  return out;
}

function renderWeapons(c: Comparison) {
  return section('Weapons',
    h('table', { className: 'grid' },
      h('tbody', {}, ...c.weapons.map((w) =>
        h('tr', {},
          h('td', {}, w.slot),
          h('td', {}, h('div', { className: 'item' }, icon(w.want.icon), h('div', {}, h('div', {}, w.want.name), w.note ? h('div', { className: 'muted small' }, w.note) : null, howToGetEl(w.howToGet)))),
          h('td', {}, w.yours ? w.yours.where : w.standIn ? `Stand-in: ${w.standIn.where}` : '—'),
          h('td', {}, pill(w.status)),
        ),
      )),
    ),
  );
}

function renderSubclass(c: Comparison) {
  const s = c.subclass;
  if (!s.name) return null;
  return section(`Subclass: ${s.name}`,
    !s.owned ? h('p', { className: 'warn' }, `${s.name} was not found on this character.`) : null,
    h('table', { className: 'grid' },
      h('thead', {}, h('tr', {}, ...['Slot', 'Build wants', 'You have now', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, ...s.rows.map((r) =>
        h('tr', {}, h('td', {}, r.kind), h('td', {}, h('div', { className: 'item' }, icon(r.icon), r.want)), h('td', {}, r.current), h('td', {}, pill(r.status))),
      )),
    ),
  );
}

function renderMods(c: Comparison) {
  if (!c.slotMods.length) return null;
  return section('Armor mods (from the build)',
    h('div', { className: 'mod-grid' },
      ...c.slotMods.map((s) =>
        h('div', { className: 'mod-slot' }, h('h4', {}, s.slot),
          ...s.mods.map((m) => h('div', { className: 'item' }, icon(m.icon), `${m.count > 1 ? `${m.count}× ` : ''}${m.name}`)),
        ),
      ),
    ),
  );
}

function renderArtifact(c: Comparison) {
  if (!c.artifact.perks.length) return null;
  return section(c.artifact.artifact ? `Artifact: ${c.artifact.artifact.name}` : 'Artifact perks',
    h('div', { className: 'perk-grid' }, ...c.artifact.perks.map((p) => h('div', { className: 'item' }, icon(p.icon), p.name))),
  );
}

function renderCosmetics(c: Comparison) {
  if (!c.cosmetics.length) return null;
  return section('Cosmetics (optional)',
    ...c.cosmetics.map((x) => h('div', { className: 'cosmetic small' },
      h('span', {}, `${x.name} (${x.typeName})`), x.owned ? h('span', { className: 'muted' }, ' — owned') : h('span', { className: 'warn' }, ' — not owned'),
      howToGetEl(x.howToGet),
    )),
  );
}

// ---------- Synergy ----------
function partChip(p: SynPart | undefined) {
  if (!p) return null;
  const pic = p.icon ? h('img', { src: p.icon, alt: '', loading: 'lazy' }) : null;
  const label = `${p.name}${p.count > 1 ? ` ×${p.count}` : ''}`;
  return p.link
    ? h('a', { className: 'part-chip', href: p.link, target: '_blank', rel: 'noopener', title: `${p.kind} (exact numbers in the Data Compendium)` }, pic, label)
    : h('span', { className: 'part-chip', title: p.kind }, pic, label);
}

function kwChip(s: Synergy, id: string) {
  const k = s.labels[id];
  return h('span', { className: 'kw-chip', title: k?.help ?? '' }, k?.label ?? id);
}

/** `gaps`: only for a linked build. What works comes first, then what the player's version can't match. */
function renderSynergy(s: Synergy, title: string, intro: string, gaps?: Gap[]) {
  const part = (key: string) => s.parts.find((p) => p.key === key);
  const names = (keys: string[]) => keys.map((k) => part(k)?.name ?? k).join(' and ');
  const used = new Set([...s.loops.flatMap((l) => l.steps.flatMap((st) => [st.from, st.to])), ...s.keywords.map((k) => k.id)]);

  const loops = s.loops.map((l) =>
    h('div', { className: 'loop' },
      h('div', { className: 'loop-chain' },
        ...l.steps.flatMap((st, i) => [
          i === 0 ? kwChip(s, st.from) : null,
          h('span', { className: 'loop-arrow' },
            st.parts.length ? h('span', { className: 'loop-parts' }, ...st.parts.map((k) => partChip(part(k)))) : h('em', { className: 'small muted' }, 'game rule'),
            '→'),
          kwChip(s, st.to),
        ]),
        h('span', { className: 'loop-back', title: 'and round again' }, '↺'),
      ),
      h('p', { className: 'small' }, ...l.steps.map((st) =>
        st.parts.length
          ? `${names(st.parts)} turn${st.parts.length > 1 ? '' : 's'} ${s.labels[st.from]?.label ?? st.from} into ${s.labels[st.to]?.label ?? st.to}. `
          : `${st.rule}. `)),
    ));

  const feeds = s.keywords
    .filter((k) => !['grenade', 'melee', 'classAbility', 'super', 'ability'].includes(k.id) || k.makers.length)
    .map((k) =>
      h('div', { className: 'feed' },
        h('div', {}, kwChip(s, k.id), h('span', { className: 'small muted' }, ` ${k.help}`)),
        h('div', { className: 'feed-row' }, h('span', { className: 'feed-label' }, 'Made by'), ...(k.sources ?? []).map((id) => kwChip(s, id)), ...k.makers.flatMap((m) => [partChip(part(m)), part(m)?.fromSuper ? h('span', { className: 'small muted' }, '(from your Super, not guaranteed)') : null])),
        h('div', { className: 'feed-row' }, h('span', { className: 'feed-label' }, 'Used by'), ...k.users.map((m) => partChip(part(m)))),
      ));

  const covered = s.damage.filter((d) => d.parts.length).length;
  const damage = h('div', {},
    h('h3', {}, 'Your damage boosts'),
    h('p', { className: 'small muted' }, 'Damage boosts come in kinds. Two of the same kind do not add up (only the strongest counts), but one of each kind multiplies together. ',
      covered === s.damage.length ? 'This setup has all three.' : `This setup has ${covered} of ${s.damage.length}.`),
    h('div', { className: 'dmg-groups' }, ...s.damage.map((d) =>
      h('div', { className: `dmg-group ${d.parts.length ? '' : 'none'}` },
        h('div', {}, h('strong', {}, d.label), d.parts.length > 1 && d.id !== 'surge' ? h('span', { className: 'badge' }, 'only the strongest counts') : null),
        h('p', { className: 'small muted' }, d.help),
        d.parts.length ? h('div', { className: 'feed-row' }, ...d.parts.map((k) => partChip(part(k)))) : h('p', { className: 'small' }, 'None in this setup.'),
      ))),
  );
  const shortfall = gaps && h('div', {},
    h('h3', {}, 'Where your version falls short'),
    gaps.length
      ? h('div', { className: 'element-warn' }, ...gaps.map((g) => h('div', { className: 'gap' },
          h('div', { className: 'feed-row' }, h('span', { className: 'part-chip' }, g.icon ? h('img', { src: g.icon, alt: '', loading: 'lazy' }) : null, g.name), h('span', { className: 'small' }, g.text)),
          ...g.stops.map(({ loop, also }) => h('p', { className: 'small muted' }, `${also.length ? `With ${also.join(' and ')} missing too` : 'Without it'}, this loop stops: ${[...loop, loop[0]].map((id) => s.labels[id]?.label ?? id).join(' → ')}.`)))))
      : h('p', { className: 'small ok-text' }, '✓ You have every weapon, armor piece and ability this build asks for.'));
  const offs = s.inactive.length
    ? h('div', { className: 'element-warn' },
        h('h3', {}, gaps ? '⚠ Does not fit, even in the linked build' : '⚠ Does not fit the grenade, weapons or Super'),
        gaps ? h('p', { className: 'small muted' }, 'This is not about your gear. You can swap these for something that fits.') : null,
        ...s.inactive.map((i) => h('div', { className: 'feed-row' }, partChip(part(i.part)), h('span', { className: 'small' }, i.reason))))
    : null;

  return h('section', { className: 'card synergy' },
    h('h2', {}, title),
    h('p', { className: 'muted' }, intro),
    gaps ? null : offs,
    s.loops.length
      ? h('div', {}, h('h3', {}, 'The engine'), h('p', { className: 'small muted' }, 'These loops keep themselves going: each step pays for the next.'), ...loops)
      : h('p', { className: 'small muted' }, 'No self-feeding loop found. The pieces still work, but each one needs its own trigger.'),
    shortfall,
    gaps ? offs : null,
    feeds.length ? h('div', {}, h('h3', {}, 'What feeds what'), h('div', { className: 'feeds' }, ...feeds)) : null,
    s.notes?.length
      ? h('div', {}, h('h3', {}, 'Worth knowing'),
          ...s.notes.map((x) => h('div', { className: 'feed-row' }, partChip(part(x.part)), h('span', { className: 'small' }, x.text))))
      : null,
    s.superActive?.length
      ? h('div', {}, h('h3', {}, 'While your Super is active'),
          h('p', { className: 'small muted' }, 'These only last while your Super is up, so they are not part of the loops above.'),
          ...s.superActive.map((x) => h('div', { className: 'feed-row' }, partChip(part(x.part)), h('span', { className: 'small' }, x.text))))
      : null,
    s.pairs?.length
      ? h('div', {}, h('h3', {}, 'Exotics that pair with it'),
          ...s.pairs.map((x) => {
            const name = (n: string) => (/^Spirit of /.test(n) ? `an exotic class item with ${n}` : n);
            const list = x.with.map(name);
            const or = list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`;
            return h('div', { className: 'feed-row' }, partChip(part(x.part)),
              h('span', { className: 'small' }, `Pairs with ${or}.${x.have.length ? ` This setup has ${x.have.map(name).join(' and ')}.` : ''}`));
          }))
      : null,
    damage,
    s.stats.length
      ? h('div', {}, h('h3', {}, 'Stats that matter'), ...s.stats.map((st) => h('p', { className: 'small' }, h('strong', {}, LABEL[st.stat]), ` makes ${names(st.parts)} stronger.`)))
      : null,
    s.missing.length
      ? h('div', {}, h('h3', {}, 'Waiting on something'), ...s.missing.map((m) =>
          h('p', { className: 'small' }, names(m.users), m.confirmed ? (m.users.length > 1 ? ' need ' : ' needs ') : ' might be waiting on ',
            ...m.needs.flatMap((n, i) => [i === 0 ? '' : i < m.needs.length - 1 ? ', ' : m.all ? ' and ' : ' or ', kwChip(s, n.id)]),
            m.confirmed ? ', and nothing else here makes that.' : '. Nothing else here seems to make that (not confirmed yet).')))
      : null,
    glossaryItem('Words used here', [...used].map((id) => `${s.labels[id]?.label}: ${s.labels[id]?.help}`).filter(Boolean).join('  ·  ')),
    h('p', { className: 'small muted' }, 'Worked out from Bungie\'s own perk descriptions. Click any part for its exact numbers in the ',
      h('a', { href: 'https://docs.google.com/spreadsheets/d/1WaxvbLx7UoSZaBqdFr1u32F2uWVLo-CJunJB4nlGUE4/edit', target: '_blank', rel: 'noopener' }, 'Destiny Data Compendium'), ' by Pip1n.'),
  );
}

// ---------- Check my setup ----------
let checkCharacter = localStorage.getItem('checkCharacter') ?? '';

async function runCheckup(out: HTMLElement, refresh = false): Promise<void> {
  clearError();
  out.replaceChildren(h('p', { className: 'muted' }, 'Reading what you have equipped…'));
  try {
    const q = new URLSearchParams({ ...(checkCharacter ? { character: checkCharacter } : {}), ...(refresh ? { refresh: '1' } : {}) });
    const res = await fetch(`/api/checkup?${q}`);
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
    renderCheckup(out, data as Checkup);
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
    out.replaceChildren();
  }
}

const liteTile = (t: TileLite) => tileEl({ ...t, done: false });
const LEVEL_LABEL = { fix: 'Fix', improve: 'Improve', info: 'Good to know' } as const;

function renderCheckup(out: HTMLElement, c: Checkup): void {
  const pick = h('div', { className: 'char-pick' },
    ...c.characters.map((ch) => {
      const b = h('button', { className: `mode-tab ${ch.id === c.character.id ? 'active' : ''}` }, `${ch.className} ◆ ${ch.light}`);
      b.addEventListener('click', () => {
        checkCharacter = ch.id;
        localStorage.setItem('checkCharacter', ch.id);
        runCheckup(out);
      });
      return b;
    }),
  );
  const refresh = h('button', { className: 'link' }, 'Re-read my gear');
  refresh.addEventListener('click', () => runCheckup(out, true));

  const counts = { fix: 0, improve: 0, info: 0 };
  for (const f of c.findings) counts[f.level]++;

  out.replaceChildren(
    h('section', { className: 'build-head' },
      h('div', {}, h('h2', {}, `Checkup: your ${c.character.className}`), h('div', { className: 'muted' }, 'What you have equipped right now, how it works together, and what to improve.')),
      refresh,
    ),
    pick,

    h('section', { className: 'card' },
      h('h2', {}, 'Suggestions'),
      h('p', { className: 'small muted' }, `${counts.fix} to fix · ${counts.improve} to improve · ${counts.info} good to know`),
      ...c.findings.map((f) =>
        h('div', { className: `finding ${f.level}` },
          h('div', { className: 'finding-head' }, h('span', { className: `badge ${f.level === 'fix' ? 'bad' : f.level === 'info' ? 'ok' : ''}` }, LEVEL_LABEL[f.level]), h('strong', {}, f.title)),
          h('p', { className: 'small' }, f.detail),
          f.tiles?.length ? h('div', { className: 'tiles' }, ...f.tiles.map(liteTile)) : null,
        )),
    ),

    renderSynergy(c.synergy, 'How your setup works', 'What you have equipped, and how each piece feeds the others.'),

    h('section', { className: 'card' },
      h('h2', {}, 'Champions'),
      h('p', { className: 'small muted' }, 'Champions are tough enemies in harder activities that you have to stun. Every weapon stuns one kind on its own, built in. You don\'t need artifact perks for this. Here is what your equipped weapons cover.'),
      h('div', { className: 'champs' }, ...c.champions.map((ch) =>
        h('div', { className: `champ ${ch.covered.length ? 'ok' : ''}` },
          h('div', { className: 'champ-head' }, ch.covered.length ? '✓ ' : '', h('strong', {}, ch.type)),
          ...ch.covered.map((v) => h('div', { className: 'small' }, `${v.what} (${v.via})`)),
          !ch.covered.length ? h('div', { className: 'small muted' }, 'None of your equipped weapons stun these. See Suggestions for ones you own.') : null,
        ))),
      h('p', { className: 'small muted' }, 'How champions, buffs and debuffs work in detail: ', h('a', { href: c.compendium.mechanics, target: '_blank', rel: 'noopener' }, 'Game Mechanics in the Data Compendium'), '.'),
    ),

    h('section', { className: 'card' },
      h('h2', {}, 'What you have equipped'),
      c.subclass ? h('div', {}, h('h3', {}, c.subclass.name), h('div', { className: 'tiles' }, ...c.subclass.tiles.map(liteTile))) : null,
      h('h3', {}, 'Weapons'),
      h('div', { className: 'weapon-cards' }, ...c.weapons.map((w) =>
        h('article', { className: 'weapon-card' },
          h('div', { className: 'tile-label' }, w.slot),
          h('div', { className: 'armor-piece' }, icon(w.icon), h('div', {}, h('div', { className: 'piece-name' }, w.name), h('div', { className: 'small muted' }, w.typeName), w.champion ? h('div', { className: 'small' }, `Stuns ${w.champion} Champions`) : null)),
          w.perks.length ? h('div', { className: 'tiles one-col' }, ...w.perks.map(liteTile)) : null,
          exoticEl(w.exotic),
        ))),
      h('h3', {}, 'Armor'),
      h('div', { className: 'armor-cards' }, ...c.armor.map((a) =>
        h('article', { className: 'armor-card' },
          h('div', { className: 'armor-piece' },
            h('img', { className: 'piece-icon', src: a.icon, alt: '', loading: 'lazy' }),
            h('div', {},
              h('div', { className: 'tile-label' }, a.slot),
              h('div', { className: 'piece-name' }, a.name),
              h('div', { className: 'small muted' }, `Tier ${a.tier} · ${a.upgradeLevel >= 5 ? 'Masterwork' : `upgrade ${a.upgradeLevel}/5`} · ${a.energyUsed} of ${a.energyCapacity} energy used`),
            ),
          ),
          exoticEl(a.exotic),
          a.mods.length ? h('div', { className: 'tiles' }, ...a.mods.map(liteTile)) : h('p', { className: 'small muted' }, 'No mods.'),
        ))),
      checkupArtifact(c),
      h('h3', {}, 'Stats'),
      statBars(c.stats, { order: [], target: { weapons: 0, health: 0, class: 0, grenade: 0, super: 0, melee: 0 } }, c.fontBonus),
    ),
  );
}

// ---------- Beginner guide ----------
let onArmorOption: (i: number) => void = () => {};

function glossaryItem(q: string, a: string) {
  return h('details', { className: 'help' }, h('summary', {}, q), h('p', {}, a));
}

/** Bungie text uses tokens like "[Solar] Solar" and "[Melee] :"; drop the bracketed token. */
function cleanText(t: string): string {
  return t.replace(/\[([^\]]+)\]\s*/g, (m, word: string, offset: number, all: string) => {
    const next = all.slice(offset + m.length);
    if (next.toLowerCase().startsWith(word.toLowerCase())) return '';
    return /^\s*:/.test(next) ? word : word + ' ';
  }).replace(/\s+:/g, ':').replace(/\s{2,}/g, ' ');
}

/**
 * Clarity's measured numbers, shown exactly as written there, clearly marked as theirs,
 * with a link to report a mistake to them (their usage rules: d2clarity.com/partnerships).
 */
function insightEl(lines: string[]) {
  return h('details', { className: 'insight' },
    h('summary', {}, 'Community Insights'),
    ...lines.map((l) => h('p', {}, l)),
    h('p', { className: 'insight-src' },
      'From ', h('a', { href: 'https://d2clarity.com', target: '_blank', rel: 'noopener' }, 'Clarity'),
      ', not Loadout Lens. Numbers split by | go with 1|2|3 copies. ',
      h('a', { href: 'https://d2clarity.com/discord', target: '_blank', rel: 'noopener' }, 'Report a mistake to Clarity'), '.'),
  );
}

/** An exotic's perk (Bungie's words, then Clarity's), and for weapons the catalyst and what it adds. */
function exoticEl(x?: ExoticInfo) {
  if (!x) return null;
  const c = x.catalyst;
  return h('div', { className: 'exotic-info' },
    ...x.perks.map((p) => h('div', { className: 'exotic-perk' },
      h('div', { className: 'armor-piece' }, icon(p.icon), h('div', {}, h('div', { className: 'tile-label' }, 'Exotic perk'), h('strong', {}, p.name))),
      h('p', { className: 'small' }, h('span', { className: 'muted' }, 'Bungie: '), p.bungie),
      p.insight?.length ? insightEl(p.insight) : null,
    )),
    c ? h('div', { className: 'exotic-perk' },
      h('div', { className: 'armor-piece' }, c.icon ? icon(c.icon) : null, h('div', {},
        h('div', { className: 'tile-label' }, 'Catalyst'), h('strong', {}, c.name),
        c.applied === true ? h('span', { className: 'badge ok' }, '✓ Applied') : c.applied === false ? h('span', { className: 'badge bad' }, 'Not applied yet') : null)),
      ...c.adds.map((a) => h('p', { className: 'small' }, h('strong', {}, `Adds ${a.name}: `), a.text)),
    ) : null,
  );
}

/** One mod / ability / perk: picture, exact in-game name, what it does. */
const ARTIFACT_TIERS = 'Perks come in 3 tiers. Fill the 2 tier-1 slots (◆) to open 3 tier-2 slots (◆◆), then fill those to open 2 tier-3 slots (◆◆◆). Tier 3 holds the strongest finishers. A later slot can also take a perk from an earlier tier, and it still counts toward opening the next one.';

function artifactCard(a: { name: string; icon: string; elements: string[]; weapons: string[] }) {
  return h('div', { className: 'armor-piece' },
    h('img', { className: 'piece-icon', src: a.icon, alt: '', loading: 'lazy' }),
    h('div', {},
      h('div', { className: 'tile-label' }, 'Artifact'),
      h('div', { className: 'piece-name' }, a.name),
      h('div', { className: 'small muted' }, `Works best with ${[...a.elements, ...a.weapons].join(', ')}`),
    ),
  );
}

function checkupArtifact(c: Checkup) {
  const a = c.artifactInfo;
  const fits = a.ranked.filter((r) => r.score > 0).slice(0, 3);
  return h('div', {},
    h('h3', {}, 'Artifact'),
    a.equipped ? artifactCard(a.equipped) : h('p', { className: 'small muted' }, 'No artifact equipped.'),
    c.artifact.length ? h('div', { className: 'tiles' }, ...c.artifact.map(liteTile)) : a.equipped ? h('p', { className: 'small muted' }, 'No perks picked yet.') : null,
    fits.length ? h('details', { className: 'small' },
      h('summary', {}, 'Best artifacts for this setup'),
      h('p', { className: 'small muted' }, "Every past season's artifact can be equipped. Each works best with certain elements and weapons. These fit what you have on now."),
      h('ol', {}, ...fits.map((r) => h('li', {}, h('strong', {}, r.name), `: fits your ${r.matches.join(', ')}`))),
      h('p', { className: 'small muted' }, ARTIFACT_TIERS),
    ) : null,
  );
}

function tileEl(t: Tile) {
  const pic = t.icon ? h('img', { className: 'tile-icon', src: t.icon, alt: '', loading: 'lazy' }) : h('div', { className: 'tile-icon blank' }, '?');
  return h('div', { className: `tile ${t.done ? 'is-done' : ''}` },
    h('div', { className: 'tile-pic' }, pic, t.energy ? h('span', { className: 'energy', title: 'Energy cost' }, String(t.energy)) : null, t.done ? h('span', { className: 'tick', title: 'Already done' }, '✓') : null),
    h('div', { className: 'tile-body' },
      t.label ? h('div', { className: 'tile-label' }, t.label) : null,
      h('div', { className: 'tile-name' }, t.name),
      t.effect ? h('div', { className: 'tile-effect', title: cleanText(t.effect) }, cleanText(t.effect)) : null,
      t.copies ? h('div', { className: 'tile-copies' }, h('strong', {}, 'More than one: '), t.copies) : null,
      t.insight?.length ? insightEl(t.insight) : null,
      t.link ? h('a', { className: 'tile-link', href: t.link, target: '_blank', rel: 'noopener', title: 'Exact numbers in the Destiny Data Compendium' }, 'Numbers ↗') : null,
      t.done ? h('div', { className: 'tile-status ok' }, 'Already set') : t.replaces ? h('div', { className: 'tile-status' }, `Replaces: ${t.replaces}`) : null,
    ),
  );
}

function stepEl(n: number, title: string, where: string, ...children: (Node | string | null | undefined | false)[]) {
  return h('section', { className: 'card step' },
    h('div', { className: 'step-head' }, h('span', { className: 'step-num' }, String(n)), h('div', {}, h('h3', {}, title), h('p', { className: 'where' }, where))),
    ...children,
  );
}

function whereBadge(where: string | undefined, equipped: boolean) {
  if (equipped) return h('span', { className: 'badge ok' }, '✓ Already equipped');
  if (!where) return null;
  return h('span', { className: 'badge' }, where === 'Vault' ? 'In your Vault' : where);
}

/** "[icon] 12,300 Glimmer  (you have 250,000)" lines; short ones are flagged. */
function costList(cost: Cost[]) {
  return h('div', { className: 'costs' }, ...cost.map((m) =>
    h('div', { className: `cost ${m.have < m.count ? 'short' : ''}` },
      m.icon ? h('img', { src: m.icon, alt: '', loading: 'lazy' }) : null,
      h('strong', {}, m.count.toLocaleString()), ` ${m.name}`,
      h('span', { className: 'have' }, m.have < m.count ? ` (you have ${m.have.toLocaleString()}, need ${(m.count - m.have).toLocaleString()} more)` : ` (you have ${m.have.toLocaleString()})`),
    ),
  ));
}

function upgradeBox(u: NonNullable<GuideArmor['upgrade']>) {
  return h('div', { className: 'upgrade-box' },
    h('div', { className: 'upgrade-title' }, `⚠ Not fully upgraded: level ${u.level} of 5`),
    h('p', { className: 'small' },
      `The stats on this page assume you finish upgrading it to Masterwork. Until you do, this piece is short ${u.gain}. `,
      'To upgrade: inspect the piece, select the Upgrade Armor socket, and upgrade it until it says Masterwork.'),
    u.cost?.length
      ? h('div', {}, h('div', { className: 'small muted' }, 'Cost to finish:'), costList(u.cost))
      : h('p', { className: 'small muted' }, 'Bungie did not list the upgrade cost for this piece. Check it in game.'),
  );
}

/** "Show me how" buttons under an armor card: animated clips that use this piece's real mods and energy. */
function clipButtons(p: GuideArmor) {
  const asMod = (m: Tile): ClipMod => ({ name: m.name, icon: m.icon, energy: m.energy ?? 0 });
  const sockets = p.mods.filter((m) => (m.label === 'Mod' || m.label === 'Stat mod') && m.energy !== undefined);
  const pending = sockets.filter((m) => !m.done);
  const btns: HTMLButtonElement[] = [];
  const add = (text: string, open: () => void) => {
    const b = h('button', { className: 'clip-btn', type: 'button' }, text);
    b.addEventListener('click', open);
    btns.push(b);
  };
  if (pending.length) {
    add('▶ Show me how to add a mod', () => playClip(socketClip({
      slot: p.slot, name: p.name, icon: p.icon, cap: p.energyCapacity,
      done: sockets.filter((m) => m.done && (m.energy ?? 0) > 0).map(asMod),
      mod: asMod(pending[0]), pendingAfter: pending.length - 1,
    })));
  }
  if (p.statSwap) {
    const others = p.mods.filter((m) => m.label !== 'Stat mod' && (m.energy ?? 0) > 0);
    const at = others.map((m) => m.label).lastIndexOf('Mod');
    if (at >= 0) {
      const last = others.splice(at, 1)[0];
      add(`▶ Why +5 ${p.statSwap.stat}, not +10?`, () => playClip(tradeClip({
        slot: p.slot, name: p.name, icon: p.icon, cap: p.energyCapacity, ...p.statSwap!,
        others: others.map(asMod), last: { ...asMod(last), effect: last.effect ? cleanText(last.effect) : undefined, insight: last.insight },
      })));
    }
  }
  return btns.length ? h('div', { className: 'clip-btns' }, ...btns) : null;
}

/** "Show me how" for saving the finished setup as an in-game loadout (private issue #8). */
function loadoutButton(subclassIcon?: string) {
  const b = h('button', { className: 'clip-btn', type: 'button' }, '▶ Show me how to save a loadout');
  b.addEventListener('click', () => playClip(saveLoadoutClip({ icon: subclassIcon })));
  return h('div', { className: 'clip-btns' }, b);
}

function renderGuide(c: Comparison) {
  const g = c.guide;
  const cls = c.character?.className ?? g.className;
  let step = 0;
  const armorBox = h('div', { className: 'armor-cards' });
  const statsBox = h('div', {});

  const upgradeSummary = h('div', {});
  const drawArmor = (i: number) => {
    const pieces = g.armorByResult[i] ?? [];
    const needUp = pieces.filter((p) => p.upgrade);
    const total = g.upgradeTotalByResult[i] ?? [];
    upgradeSummary.replaceChildren(
      needUp.length
        ? h('div', { className: 'upgrade-box' },
            h('div', { className: 'upgrade-title' }, `⚠ ${needUp.length} of these pieces ${needUp.length === 1 ? 'is' : 'are'} not fully upgraded`),
            h('p', { className: 'small' }, `The stats shown are what you get once every piece is upgraded to Masterwork. To finish ${needUp.map((p) => p.name).join(', ')}, you need:`),
            total.length ? costList(total) : h('p', { className: 'small muted' }, 'Upgrade costs were not listed by Bungie; check them in game.'),
          )
        : h('p', { className: 'small ok-text' }, '✓ Every piece in this option is already fully upgraded (Masterwork).'),
    );
    armorBox.replaceChildren(...pieces.map((p) =>
      h('article', { className: 'armor-card' },
        h('div', { className: 'armor-piece' },
          h('img', { className: 'piece-icon', src: p.icon, alt: '', loading: 'lazy' }),
          h('div', {},
            h('div', { className: 'tile-label' }, p.slot),
            h('div', { className: 'piece-name' }, p.name),
            h('div', { className: 'small muted' }, [p.tier ? `Tier ${p.tier}` : '', p.archetype, p.set ? `${p.set} set` : ''].filter(Boolean).join(' · ')),
            h('div', { className: 'small' }, `Strongest stats: ${p.strongest}${p.upgrade ? ' (when fully upgraded)' : ''}`),
            whereBadge(p.where, p.equipped),
            p.upgrade ? h('span', { className: 'badge bad' }, `Upgrade level ${p.upgrade.level}/5`) : h('span', { className: 'badge ok' }, '✓ Masterwork'),
          ),
        ),
        p.upgrade ? upgradeBox(p.upgrade) : null,
        exoticEl(p.exotic),
        p.mods.length
          ? h('div', {},
              h('div', { className: `mods-head small ${p.energyUsed > p.energyCapacity ? 'warn' : 'muted'}` },
                `Mods for this piece: ${p.energyUsed} of ${p.energyCapacity} energy`,
                p.energyUsed > p.energyCapacity ? ' (too much: drop the lowest-value mod)' : ''),
              h('div', { className: 'tiles' }, ...p.mods.map(tileEl)),
              clipButtons(p),
            )
          : h('p', { className: 'muted small' }, 'No mods needed on this piece.'),
      ),
    ));
    const r = c.armor.results[i];
    statsBox.replaceChildren(
      r ? statBars(r.totals, c.targets) : '',
      g.statInfo ? h('div', { className: 'stat-help' }, ...STATS.map((k) => h('div', { className: 'small' }, h('strong', {}, `${g.statInfo![k].name}: `), g.statInfo![k].description || ''))) : '',
    );
  };
  onArmorOption = drawArmor;
  drawArmor(selectedResult);

  const missingWeapons = g.weapons.filter((w) => !w.owned);
  const toFarm: Node[] = [
    ...missingWeapons.map((w) => h('div', { className: 'farm-row' }, icon(w.icon), h('div', {}, h('strong', {}, w.name), ` (${w.typeName})`, howToGetEl(w.howToGet)))),
    ...(c.armor.exotic && !c.armor.exotic.owned ? [h('div', { className: 'farm-row' }, h('div', {}, h('strong', {}, c.armor.exotic.name), ' (exotic armor)', howToGetEl(c.armor.exotic.howToGet)))] : []),
    ...c.armor.sets.filter((s) => s.have < s.need).map((s) => h('div', { className: 'farm-row' }, h('div', {}, h('strong', {}, `${s.name} armor set`), ` (you can fill ${s.have} of ${s.need} slots)`, howToGetEl(s.howToGet, 'Get more from')))),
  ];

  return h('div', { className: 'guide' },
    h('h2', { className: 'guide-title' }, 'Your step-by-step guide'),
    h('p', { className: 'muted' }, `This is the closest version of the build you can make with your gear right now. Do the steps in order. Anything already done has a ✓.`),

    stepEl(++step, `Get ready on your ${cls}`, 'Before you start',
      h('ul', { className: 'plain' },
        h('li', {}, `Log in on your ${cls}.`),
        h('li', {}, 'Go to orbit or the Tower. You cannot change some gear in the middle of an activity.'),
        h('li', {}, 'Items marked "In your Vault" can be pulled from the Vault in the Tower, or use "Preview changes", just above the armor step, and Loadout Lens will move and equip everything for you.'),
      ),
    ),

    g.subclass ? stepEl(++step, `Subclass: ${g.subclass.name}`, 'Character screen → select your subclass (the large icon next to your weapons)',
      !g.subclass.owned ? h('p', { className: 'warn' }, `${g.subclass.name} was not found on this character.`) : null,
      h('div', { className: 'subclass-head' }, icon(g.subclass.icon), h('div', {}, g.subclass.equipped ? h('span', { className: 'badge ok' }, '✓ Already your active subclass') : h('span', {}, `Switch to ${g.subclass.name}, then set each slot to the one shown below.`))),
      glossaryItem('What are abilities, aspects and fragments?', 'Abilities are your grenade, melee, class ability, jump and super. Aspects are big passive effects (you pick two). Fragments are smaller bonuses; how many you can slot depends on your aspects. Pick aspects first, then fragments.'),
      h('div', { className: 'tiles' }, ...g.subclass.tiles.map(tileEl)),
    ) : null,

    stepEl(++step, 'Weapons', 'Character screen → select each weapon slot',
      h('div', { className: 'weapon-cards' }, ...g.weapons.map((w) =>
        h('article', { className: 'weapon-card' },
          h('div', { className: 'tile-label' }, w.slot),
          h('div', { className: 'armor-piece' },
            icon(w.icon),
            h('div', {},
              h('div', { className: 'piece-name' }, w.name),
              h('div', { className: 'small muted' }, w.typeName),
              w.owned ? whereBadge(w.where, w.equipped) : h('span', { className: 'badge bad' }, 'You don\'t have this yet'),
              w.owned && w.copies > 1 ? h('div', { className: 'small muted' }, `You have ${w.copies} copies; this is the best one.`) : null,
            ),
          ),
          !w.owned && w.standIn ? h('div', { className: 'standin' }, h('div', { className: 'small' }, 'Use this instead for now:'), h('div', { className: 'armor-piece' }, icon(w.standIn.icon), h('div', {}, h('div', {}, w.standIn.name), h('div', { className: 'small muted' }, w.standIn.where)))) : null,
          !w.owned ? howToGetEl(w.howToGet, 'Get the real one from') : null,
          exoticEl(w.exotic),
        ),
      )),
    ),

    renderApplyCard(c),

    stepEl(++step, 'Armor and mods', 'Character screen → select each armor slot to equip the piece → then inspect the piece to add its mods',
      h('p', { className: 'small' }, 'Equip each piece, then open it and fill its mod sockets with the mods shown. The number on a mod is its energy cost. Mods marked ✓ are already on.'),
      glossaryItem('What are tuning, stat mods, energy and set bonuses?', 'Stat mods add points to one stat (+10, or +5 for a "Minor" mod). Tuning is a small socket on Tier 5 armor that moves 5 points from one stat into another. Each piece has limited energy, and every mod costs some. Set bonuses are extra perks you get from wearing 2 or 4 pieces of the same armor set.'),
      c.armor.sets.length ? h('p', { className: 'small' }, 'Set bonuses this build uses: ', ...c.armor.sets.map((s, i) => h('span', {}, i ? ', ' : '', h('strong', {}, `${s.name} (${s.need} pieces)`)))) : null,
      upgradeSummary,
      armorBox,
    ),

    g.artifactInfo.pick ? stepEl(++step, 'Artifact', 'Character screen → Artifact slot → pick the artifact, then its perks',
      artifactCard(g.artifactInfo.pick),
      h('p', { className: 'small' }, g.artifactInfo.fromCreator
        ? `The linked build uses ${g.artifactInfo.pick.name}.`
        : `This build doesn't name an artifact. ${g.artifactInfo.pick.name} fits it best${g.artifactInfo.pick.matches.length ? `: it works with your ${g.artifactInfo.pick.matches.join(', ')}` : ''}.`,
        ' All 7 artifacts are open to everyone.'),
      h('p', { className: 'small' }, ARTIFACT_TIERS),
      g.artifact.length ? h('div', { className: 'tiles' }, ...g.artifact.map(tileEl)) : null,
      ...g.artifactInfo.broken.map((b) => h('p', { className: 'small warn' }, `⚠ ${b} Pick another perk from the same tier or an earlier one.`)),
      h('p', { className: 'small' }, "Each artifact keeps its own perks on each character. Once it is set up, save it in an in-game loadout: those swap the artifact and its perks for you. DIM loadouts don't."),
      loadoutButton(g.subclass?.icon),
      h('p', { className: 'small muted' }, "Loadout Lens can't set these for you; pick them by hand. Artifact perks are switched off in Competitive and Trials of Osiris."),
    ) : null,

    stepEl(++step, 'Check your stats', 'Character screen → your stats are shown next to your character',
      h('p', { className: 'small' }, `With all of the above in place, and every armor piece fully upgraded, your stats should look like this. ${c.targetsInferred ? 'The targets (white marks) were worked out from the linked build\'s mods, because DIM links do not include them.' : 'The white marks are your targets.'}`),
      statsBox,
    ),

    toFarm.length ? stepEl(++step, 'Still to get', 'Go and farm these to finish the build', ...toFarm) : null,
  );
}

// ---------- Apply to game ----------
interface PlanStep { id: string; group: string; label: string; kind: string }
interface Plan { id: string; buildName: string; characterName: string; steps: PlanStep[]; notes: string[] }

function renderApplyCard(c: Comparison) {
  if (!c.character || !c.armor.results.length) return null;
  const btn = h('button', { className: 'button', type: 'button' }, 'Preview changes');
  btn.addEventListener('click', () => previewPlan(btn));
  return section(`Apply to your ${c.character.className}`,
    h('p', {}, 'Want to see each piece? Scroll down. Otherwise, preview the changes here.'),
    h('p', { className: 'small muted' }, 'Loadout Lens can move, equip and slot mods for you. You will see every change first, and nothing happens until you press Apply. It uses the Best armor option unless you pick another one under Advanced, at the end.'),
    btn,
    applyOut,
  );
}

async function previewPlan(btn: HTMLButtonElement) {
  clearError();
  btn.disabled = true;
  applyOut.replaceChildren(h('p', { className: 'muted' }, 'Reading your current gear and planning changes…'));
  try {
    const res = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: currentLink, targets: currentTargets, resultIndex: selectedResult }),
    });
    const plan = await res.json();
    if (!res.ok || plan.error) throw new Error(plan.error ?? `HTTP ${res.status}`);
    renderPlan(plan as Plan);
  } catch (e) {
    applyOut.replaceChildren(h('p', { className: 'warn' }, e instanceof Error ? e.message : String(e)));
  } finally {
    btn.disabled = false;
  }
}

function renderPlan(plan: Plan) {
  if (!plan.steps.length) {
    applyOut.replaceChildren(h('p', {}, 'Nothing to change: your character already matches.'), ...plan.notes.map((n) => h('p', { className: 'warn small' }, n)));
    return;
  }
  const boxes = new Map<string, HTMLInputElement>();
  const status = new Map<string, HTMLElement>();
  const groups = [...new Set(plan.steps.map((s) => s.group))];
  const applyBtn = h('button', { className: 'button', type: 'button' }, `Apply ${plan.steps.length} changes`);
  const cancel = h('button', { className: 'link', type: 'button' }, 'Cancel');
  cancel.addEventListener('click', () => applyOut.replaceChildren());
  const recount = () => {
    const n = [...boxes.values()].filter((b) => b.checked).length;
    applyBtn.textContent = `Apply ${n} change${n === 1 ? '' : 's'}`;
    applyBtn.disabled = n === 0;
  };

  applyOut.replaceChildren(
    h('div', { className: 'plan' },
      h('p', { className: 'warn' }, `These changes happen live in your game on your ${plan.characterName}. Be in orbit or a social space (not mid-activity), and keep the game running.`),
      ...groups.map((g) =>
        h('div', { className: 'check-group' }, h('h4', {}, g),
          ...plan.steps.filter((s) => s.group === g).map((s) => {
            const box = h('input', { type: 'checkbox', checked: true });
            box.addEventListener('change', recount);
            boxes.set(s.id, box);
            const st = h('span', { className: 'step-status' });
            status.set(s.id, st);
            return h('label', { className: 'check' }, box, h('span', {}, s.label), st);
          }),
        ),
      ),
      plan.notes.length ? h('div', {}, h('h4', {}, 'Do these by hand'), ...plan.notes.map((n) => h('p', { className: 'small' }, '• ' + n))) : '',
      h('div', { className: 'plan-actions' }, applyBtn, cancel),
    ),
  );

  applyBtn.addEventListener('click', async () => {
    const stepIds = [...boxes.entries()].filter(([, b]) => b.checked).map(([id]) => id);
    applyBtn.disabled = true;
    cancel.hidden = true;
    boxes.forEach((b) => (b.disabled = true));
    stepIds.forEach((id) => { const st = status.get(id)!; st.textContent = 'waiting'; st.className = 'step-status pending'; });
    let ok = 0;
    let failed = 0;
    let trouble = '';
    try {
      const res = await fetch('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId: plan.id, stepIds }) });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const r = JSON.parse(line) as { id: string; ok: boolean; message?: string };
          if (r.id === 'fatal') { trouble = r.message ?? 'Apply failed.'; continue; }
          const st = status.get(r.id);
          r.ok ? ok++ : failed++;
          if (st) { st.textContent = r.ok ? 'done' : `failed: ${r.message}`; st.className = `step-status ${r.ok ? 'ok' : 'bad'}`; }
        }
      }
    } catch (e) {
      trouble = e instanceof Error ? e.message : String(e);
    }
    const summary = h('p', { className: failed || trouble ? 'warn' : '' }, trouble ? `${trouble} ` : '', `Finished: ${ok} done${failed ? `, ${failed} failed (see red lines above)` : ''}.`);
    const again = h('button', { className: 'button', type: 'button' }, 'Re-read my gear and compare again');
    again.addEventListener('click', () => runCompare(true));
    applyOut.querySelector('.plan-actions')!.replaceChildren(summary, again);
  });
}

// ---------- Boot ----------
async function load(): Promise<void> {
  try {
    const res = await fetch('/api/account');
    const acc = (await res.json()) as AccountResponse;
    if (acc.error) showError(acc.error);
    if (!acc.signedIn) renderSignedOut();
    else if (!acc.error) renderAccount(acc);
    else app.replaceChildren();
  } catch (e) {
    showError(`Could not reach the Loadout Lens server: ${e instanceof Error ? e.message : e}`);
    app.replaceChildren();
  }
}

const params = new URLSearchParams(location.search);
const redirectError = params.get('error');
if (redirectError) {
  showError(redirectError);
  history.replaceState(null, '', '/');
}

load();


// "How do I…?": every how-to clip, from a button next to the mode tabs (also on the signed-out page). Plays with sample gear, so no sign-in needed.
let howtoSamples: Promise<Samples> | undefined;
function openHowTo() {
  howtoSamples ??= fetch('/api/howto').then((r) => (r.ok ? r.json() : Promise.reject(new Error('Could not load the sample gear.'))));
  const dlg = h('dialog', { className: 'clip howto' });
  const close = h('button', { type: 'button', className: 'cl-x', ariaLabel: 'Close' }, '✕');
  close.addEventListener('click', () => dlg.close());
  const list = h('ul', { className: 'howto-list' }, ...HOWTOS.map((t) => {
    if (!t.make) return h('li', { className: 'soon' }, h('div', {}, h('b', {}, t.title), h('p', {}, t.blurb)), h('span', { className: 'howto-soon' }, 'Coming soon'));
    const play = h('button', { type: 'button' }, '▶ Play');
    play.addEventListener('click', async () => {
      play.disabled = true;
      try {
        const clip = t.make!(await howtoSamples!);
        dlg.close();
        playClip(clip);
      } catch (e) {
        howtoSamples = undefined;
        play.textContent = 'Could not load. Try again';
      } finally {
        play.disabled = false;
      }
    });
    return h('li', {}, h('div', {}, h('b', {}, t.title), h('p', {}, t.blurb)), play);
  }));
  const suggest = document.querySelector<HTMLAnchorElement>('#suggest');
  const foot = h('p', { className: 'howto-foot' }, 'These clips use sample gear. In a build guide, the same clips use your own armor. ',
    suggest && !suggest.hidden ? h('a', { href: suggest.href, target: '_blank', rel: 'noopener' }, 'Tell us what was unclear, or which clip to make next.') : '');
  const groups = h('div', { className: 'howto-groups' },
    h('h4', {}, 'Find people to play with'),
    h('p', { className: 'howto-foot' }, 'Public communities, not run by Loadout Lens. Links open in a new tab.'),
    h('ul', { className: 'howto-list' }, ...GROUP_LINKS.map((g) => h('li', {},
      h('div', {}, h('b', {}, g.name), h('p', {}, g.blurb)),
      h('a', { className: 'howto-link', href: g.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open ↗'),
    ))),
  );
  dlg.append(h('div', { className: 'cl-head' }, h('h3', {}, 'How do I…?'), close), list, foot, groups);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// The "Suggest an idea" link appears only when the server has somewhere to send it (SUGGEST_URL).
fetch('/api/config')
  .then((r) => r.json())
  .then((c: { suggestUrl?: string | null }) => {
    const a = document.querySelector<HTMLAnchorElement>('#suggest');
    if (a && c.suggestUrl) {
      a.href = c.suggestUrl;
      a.hidden = false;
    }
  })
  .catch(() => {});
