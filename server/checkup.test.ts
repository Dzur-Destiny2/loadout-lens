/**
 * Checks what the checkup page suggests, on a tiny made-up account, so a fixed suggestion stays fixed.
 * Runs with `npm run check` (and so in CI). No Bungie data needed: the few items used are written out below.
 */
import assert from 'node:assert/strict';
import type { Element, ItemDef, Manifest } from './manifest.js';
import type { Inventory, Stats } from './profile.js';

for (const k of ['BUNGIE_API_KEY', 'BUNGIE_CLIENT_ID', 'BUNGIE_CLIENT_SECRET']) process.env[k] ||= 'not-used-by-this-check';
const { checkup } = await import('./checkup.js');
const { exoticPerks } = await import('./parts.js');
const { exoticInfo } = await import('./exotics.js');
const { BUCKET } = await import('./manifest.js');

// ---------- The made-up game data

const items: Record<number, ItemDef> = {};
let next = 1;
const add = (name: string, over: Partial<ItemDef>): number => {
  items[next] = { name, icon: '/x.png', itemType: 19, typeName: '', classType: 3, bucket: 0, tier: '', ...over };
  return next++;
};
const plug = (name: string, plugCategory: string, effect: string, element?: Element) => add(name, { plugCategory, effect, element });
const mod = (slot: string, name: string, energyCost: number, effect: string, over: Partial<ItemDef> = {}) => add(name, { plugCategory: `enhancements.v2_${slot}`, energyCost, effect, ...over });
const armorItem = (name: string, bucket: number, over: Partial<ItemDef> = {}) => add(name, { itemType: 2, bucket, classType: 1, ...over });
const exotic = (name: string, bucket: number, effect: string) => armorItem(name, bucket, { tier: 'Exotic', intrinsics: [plug(`${name} perk`, 'intrinsics', effect)] });
const gun = (name: string, bucket: number, typeName: string, element: Element) => add(name, { itemType: 3, bucket, typeName, element, breaker: 'Barrier' });

const HUNTER = add('Prismatic Hunter', { itemType: 16, classType: 1 });
const ARC_SUPER = plug('Test Arc Super', 'hunter.prism.supers', 'A Super.', 'arc');
const SOLAR_SUPER = plug('Test Solar Super', 'hunter.prism.supers', 'A Super.', 'solar');
const DUSKFIELD = plug('Duskfield Grenade', 'hunter.prism.grenades', 'A grenade that shatters on impact and creates a Stasis field that slows targets.', 'stasis');
const ARCBOLT = plug('Arcbolt Grenade', 'hunter.prism.grenades', 'A grenade that chains bolts of lightning to nearby targets.', 'arc');
const GRAPPLE = plug('Grapple', 'hunter.prism.grenades', 'Launch a grapple tether that pulls you.', 'strand');
const DOMINANCE = plug('Facet of Dominance', 'hunter.prism.fragments', 'Your [Void] Void grenades weaken targets, and your [Arc] Arc grenades jolt targets.');

const LAST: [string, number][] = [['helmet', BUCKET.helmet], ['arms', BUCKET.arms], ['chest', BUCKET.chest], ['legs', BUCKET.legs], ['class_item', BUCKET.classItem]];
const plain = Object.fromEntries(LAST.map(([n, b]) => [n, armorItem(`Plain ${n}`, b)]));
const emptySocket = add('Empty Mod Socket', { plugCategory: 'enhancements.v2_legs' });
const emptyHead = add('Empty Mod Socket', { plugCategory: 'enhancements.v2_head' });
const RENEWAL = exotic('Renewal Grasps', BUCKET.arms, 'Your Duskfield Grenades have a much larger effect radius. Allies inside the area take reduced damage while targets inside the area deal reduced damage.');
const LORELEY = exotic('Test Solar Helm', BUCKET.helmet, 'While you have a Solar Super equipped, casting your Barricade creates a Sunspot at your location.');
const SPIRITS = ['Assassin', 'Liar', 'Dragon', 'Cyrtarachne'].map((n) => plug(`Spirit of the ${n}`, 'intrinsics', `Text of the ${n}.`));
const CLOAK = armorItem('Relativism', BUCKET.classItem, { tier: 'Exotic', typeName: 'Hunter Cloak', intrinsics: [SPIRITS[2], SPIRITS[3]] });

const STACKS = 'Multiple copies of this mod stack and improve its effects.';
mod('legs', 'Recuperation', 1, 'Replenishes health each time you pick up an Orb of Power.', { copies: STACKS });
mod('legs', 'Better Already', 1, 'Health begins regenerating immediately when you pick up an Orb of Power.');
mod('head', 'Kinetic Siphon', 1, 'Rapid Kinetic weapon final blows create an Orb of Power.', { oldArtifact: true });
mod('head', 'Kinetic Siphon', 3, 'Rapid Kinetic weapon final blows create an Orb of Power.');
mod('head', 'Solar Siphon', 3, 'Rapid Solar weapon final blows create an Orb of Power.');
mod('head', 'Powerful Friends', 1, 'When you collect an Orb of Power, nearby allies also gain the effects of that Orb of Power.');
const FIREPOWER = mod('arms', 'Firepower', 3, 'Your grenade final blows create Orbs of Power.');
const MOMENTUM = mod('arms', 'Momentum Transfer', 2, 'Causing damage with a grenade reduces your melee cooldown.');
const CHILL = plug('Creeping Chill', 'artifact_perks', 'Defeating a frozen target freezes nearby targets.');
const CLEAR = plug('Weakened Clear', 'artifact_perks', "When using a Grenade Launcher, damaging a boss, damaging a Champion, or breaking a combatant's shield reloads your stowed weapons and weakens the combatant.");

const GUNS = [gun('Hand Cannon', BUCKET.kinetic, 'Hand Cannon', 'kinetic' as Element), gun('Bow', BUCKET.energy, 'Combat Bow', 'void'), gun('Sword', BUCKET.power, 'Sword', 'arc')];
const ART_FIT = 9001;
const manifest = {
  version: 'test', items, sets: {}, buckets: {},
  artifacts: [{ hash: ART_FIT, name: 'Test Artifact', icon: '/a.png', elements: ['void', 'arc'], weapons: ['Bow'], tiers: [{ slots: 7, perks: [CHILL, CLEAR] }] }],
} as unknown as Manifest;

// ---------- The made-up account

interface Setup { sub?: number[]; available?: number[]; armor?: Partial<Record<string, { item?: number; plugs?: number[]; level?: number }>>; perks?: number[]; vault?: number[]; noArtifact?: boolean }
const flat = (n: number): Stats => ({ weapons: n, health: n, class: n, grenade: n, super: n, melee: n });
function look(s: Setup) {
  const own = (hash: number, over = {}) => ({ instanceId: `i${hash}`, hash, name: items[hash].name, icon: '', bucket: items[hash].bucket, itemType: items[hash].itemType, classType: 1, isExotic: items[hash].tier === 'Exotic', location: 'c', equipped: true, gearTier: 5, power: 500, ...over });
  const armor = LAST.map(([slot]) => {
    const a = s.armor?.[slot];
    return { ...own(a?.item ?? plain[slot]), base: flat(20), upgradeLevel: a?.level ?? 5, upgradeGain: a?.level === undefined ? {} : { health: 5 - a.level }, upgradeCost: a?.level === undefined ? undefined : [{ hash: DOMINANCE, count: 10 }], archetype: '', hasTuningSocket: true, artificeUnlocked: false, energyCapacity: 11, tuningOptions: [],
      sockets: (a?.plugs ?? []).map((plugHash, index) => ({ index, plugHash, category: items[plugHash].plugCategory ?? '' })) };
  });
  const sockets = s.sub ?? [ARC_SUPER, ARCBOLT];
  return checkup({
    account: { displayName: 'Test', characters: [{ id: 'c', className: 'Hunter', lastPlayed: '' }] }, fetchedAt: 0,
    items: [...GUNS.map((g) => own(g)), ...armor.map((a) => own(a.hash)), ...(s.vault ?? []).map((h) => own(h, { location: 'vault', equipped: false }))],
    armor,
    subclasses: { c: [{ instanceId: 's', hash: HUNTER, name: 'Prismatic Hunter', equipped: true, sockets, available: { 0: s.available ?? sockets } }] },
    artifacts: s.noArtifact ? {} : { c: { hash: ART_FIT, perks: s.perks ?? [], emptySlots: 0 } },
    equippedPlugs: {}, equippedStats: {}, materials: {}, emptyPlugs: {},
  } as unknown as Inventory, manifest);
}
const find = (c: ReturnType<typeof look>, re: RegExp) => c.findings.find((f) => re.test(f.title));
const names = (f: { tiles?: { name: string }[] } | undefined) => (f?.tiles ?? []).map((t) => t.name);

// ---------- 1. Exotic class items: your own two Spirits, never the sample ones in Bungie's item record
assert.deepEqual(exoticPerks(manifest, CLOAK, [null, SPIRITS[0], SPIRITS[1]]), [SPIRITS[0], SPIRITS[1]]);
assert.deepEqual(exoticPerks(manifest, CLOAK), [], 'none rather than the samples when we cannot see them');
assert.ok(!JSON.stringify(exoticInfo(manifest, CLOAK, [SPIRITS[0], SPIRITS[1]])).includes('Dragon'));
const cloak = look({ armor: { class_item: { item: CLOAK, plugs: [SPIRITS[0], SPIRITS[1]] } } });
assert.deepEqual(cloak.synergy.parts.filter((p) => p.name.startsWith('Relativism')).map((p) => p.name), ['Relativism: Spirit of the Assassin', 'Relativism: Spirit of the Liar']);

// ---------- 2. An exotic for another Super says so, and offers a Super that fits
const helm = find(look({ armor: { helmet: { item: LORELEY } }, available: [ARC_SUPER, SOLAR_SUPER] }), /Test Solar Helm/)!;
assert.match(helm.title, /does nothing with your Arc Super/);
assert.deepEqual(names(helm).slice(1), ['Test Solar Super']);

// ---------- 3. Mod picks
const legs = find(look({ armor: { legs: { plugs: [emptySocket] }, helmet: { plugs: [FIREPOWER] } } }), /^Legs/)!;
assert.deepEqual(names(legs), ['Better Already', 'Recuperation'], 'Better Already comes first');
assert.equal(legs.tiles![1].copies, STACKS, 'and says whether copies add up');
const head = find(look({ armor: { helmet: { plugs: [emptyHead] }, legs: { plugs: [Number(Object.keys(items).find((h) => items[+h].name === 'Better Already'))] } } }), /^Helmet/)!;
assert.deepEqual(names(head), ['Kinetic Siphon', 'Powerful Friends'], 'no Solar Siphon without a Solar weapon, and the fireteam mod goes last');
assert.equal(head.tiles![0].energy, 3, 'the real cost, not the old artifact copy');
assert.match(head.tiles![1].label!, /only helps in a fireteam/);

// ---------- 4. Order: wasted parts, exotic and artifact as one pick, empty sockets, upgrades last and in one line
const messy = look({ sub: [ARC_SUPER, DUSKFIELD, DOMINANCE], noArtifact: true, vault: [RENEWAL], armor: { legs: { plugs: [emptySocket], level: 2 }, chest: { level: 0 } } });
const order = messy.findings.filter((f) => f.level === 'improve').map((f) => f.title);
const at = (re: RegExp) => order.findIndex((t) => re.test(t));
assert.ok(at(/Dominance does nothing/) === 0 && at(/No exotic armor and no artifact/) === 1 && at(/empty mod socket/) > 1, order.join(' | '));
assert.equal(at(/2 armor pieces are not fully upgraded/), order.length - 1, 'upgrades come last');
assert.match(find(messy, /fully upgraded/)!.detail, /Cost to finish: 20 /, 'one bill for all pieces');
assert.deepEqual(names(find(messy, /No exotic armor/)), ['Renewal Grasps', 'Test Artifact'], 'the exotic that fits, with the artifact that fits');
assert.ok(!names(find(look({ vault: [LORELEY] }), /No exotic armor/)).includes('Test Solar Helm'), 'never an exotic that would do nothing');

// ---------- 5. Grapple is no grenade, and a grenade your exotic needs stays
const grapple = look({ sub: [ARC_SUPER, GRAPPLE], armor: { arms: { plugs: [FIREPOWER, MOMENTUM] } } });
assert.ok(find(grapple, /^Momentum Transfer does nothing with Grapple$/) && !find(grapple, /Firepower/));
assert.ok(grapple.synergy.notes.some((n) => /melee right after grappling/.test(n.text)));
const swap = find(look({ sub: [ARC_SUPER, DUSKFIELD, DOMINANCE], available: [DUSKFIELD, ARCBOLT] }), /Dominance/)!;
assert.ok(names(swap).includes('Arcbolt Grenade'), 'another grenade is fine when nothing needs this one');
const keep = find(look({ sub: [ARC_SUPER, DUSKFIELD, DOMINANCE], available: [DUSKFIELD, ARCBOLT], armor: { arms: { item: RENEWAL } } }), /Dominance/)!;
assert.ok(!names(keep).includes('Arcbolt Grenade'));
assert.match(keep.detail, /Renewal Grasps needs your Duskfield Grenade, so keep that/);

// ---------- 6. A broken perk is red, and nothing is built on it
const chill = look({ perks: [CHILL] });
assert.equal(find(chill, /Swap out Creeping Chill/)?.level, 'fix');
assert.ok(!chill.synergy.parts.some((p) => p.name === 'Creeping Chill'));

// ---------- 8 and 9. "Doing nothing" lines for weapon types (more in interactions.test.ts)
assert.match(find(look({ perks: [CLEAR] }), /Weakened Clear does nothing/)!.detail, /needs a Grenade Launcher, and you have none equipped/);

console.log('checkup: suggestions checked on a made-up account');
