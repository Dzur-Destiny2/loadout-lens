import { ELEMENT_LABEL, type ArtifactDef, type Element, type Manifest } from './manifest.js';
import { weaponType } from './synergy.js';

/**
 * Artifacts. Every past season's artifact can be equipped, and each one is made for certain
 * elements and weapon types ("Works best with"). You pick the artifact that fits your build,
 * then its perks: 2 from the first tier, 3 from the second, 2 from the third.
 *
 * All 7 are open to every player from the start, and artifact level no longer gates anything: a tier
 * opens once the one before it is full, and a later slot holding an earlier tier's perk still counts.
 * Each character keeps its own artifact and perks per artifact. In-game loadouts swap them; DIM doesn't.
 *
 * Bungie's profile still sends an old "seasonal artifact" with perks the game no longer shows
 * (like Anti-Barrier Hand Cannon). We never read it: perks come from the equipped artifact's sockets.
 */

export interface ArtifactSummary {
  hash: number;
  name: string;
  icon: string;
  /** "Arc, Void, Kinetic" */
  elements: string[];
  weapons: string[];
}

export interface ArtifactFit extends ArtifactSummary {
  score: number;
  /** What in the build it fits: "Arc subclass", "Sword", "Void weapons". */
  matches: string[];
}

/** What the build leans on, to pick an artifact for it. */
export interface BuildFocus {
  /** The subclass element; undefined for Prismatic. */
  subclass?: Element;
  /** Weapon type names ("Sword", "Auto Rifle"). */
  weaponTypes: string[];
  weaponElements: Element[];
}

/** Perks that are broken in game: never suggested, and flagged when used. Keyed by name (perks have several hashes). */
const BROKEN: Record<string, string> = {
  Riposte: 'It is broken in game right now and does nothing.',
  'Creeping Chill': 'It does not seem to work in game right now.',
};

export function brokenReason(manifest: Manifest, hash: number): string | undefined {
  return BROKEN[manifest.items[hash]?.name ?? ''];
}

export function summary(a: ArtifactDef): ArtifactSummary {
  return { hash: a.hash, name: a.name, icon: a.icon, elements: a.elements.map((e) => ELEMENT_LABEL[e]), weapons: a.weapons };
}

export function artifactDef(manifest: Manifest, hash: number | undefined): ArtifactDef | undefined {
  return hash ? manifest.artifacts?.find((a) => a.hash === hash) : undefined;
}

/** Every perk the artifact can hold. */
export function perksOf(a: ArtifactDef): Set<number> {
  return new Set(a.tiers.flatMap((t) => t.perks));
}

export function isArtifactPerk(manifest: Manifest, hash: number): boolean {
  return (manifest.artifacts ?? []).some((a) => a.tiers.some((t) => t.perks.includes(hash)));
}

/** Score each artifact against the build, best first. The subclass counts most, then weapon types. */
export function rankArtifacts(manifest: Manifest, focus: BuildFocus): ArtifactFit[] {
  const types = new Set(focus.weaponTypes.map((t) => weaponType(t).toLowerCase()));
  const elements = new Set(focus.weaponElements);
  return (manifest.artifacts ?? [])
    .map((a) => {
      const matches: string[] = [];
      let score = 0;
      if (focus.subclass && a.elements.includes(focus.subclass)) {
        score += 3;
        matches.push(`${ELEMENT_LABEL[focus.subclass]} subclass`);
      }
      for (const w of a.weapons) {
        if (types.has(w.toLowerCase())) {
          score += 2;
          matches.push(w);
        }
      }
      for (const e of a.elements) {
        if (elements.has(e) && e !== focus.subclass) {
          score += 1;
          matches.push(`${ELEMENT_LABEL[e]} weapons`);
        }
      }
      return { ...summary(a), score, matches };
    })
    .sort((x, y) => y.score - x.score || x.name.localeCompare(y.name));
}

/**
 * Which artifact a list of perks belongs to (a creator's DIM build saves only perk hashes).
 * Perks no artifact holds any more are dropped.
 */
export function artifactForPerks(manifest: Manifest, hashes: number[]): { artifact?: ArtifactDef; perks: number[] } {
  let best: { artifact?: ArtifactDef; perks: number[] } = { perks: [] };
  for (const a of manifest.artifacts ?? []) {
    const pool = perksOf(a);
    const perks = hashes.filter((h) => pool.has(h));
    if (perks.length > best.perks.length) best = { artifact: a, perks };
  }
  return best;
}
