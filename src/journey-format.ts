/**
 * Journeys: guided walkthroughs with checklists. This file is the format and the rules for what counts as done.
 * No page code in here, so the checker (server/journeys.test.ts) can use the same rules the page does.
 */

/** Where a game fact comes from. `url` is null only when a person confirmed it in the game. */
export interface Fact { says: string; source: string; url: string | null; checked: string }

/** A clip is an exact title from HOWTOS, a group is an exact name from GROUP_LINKS (src/howto.ts). */
export type StepLink = { type: 'clip'; title: string } | { type: 'group'; name: string };

export interface JourneyStep {
  id: string;
  do: string;
  where: string;
  tip: string | null;
  links: StepLink[];
  facts: Fact[];
  status: 'draft' | 'confirmed';
  by: string | null;
  /** What still has to be checked. Drafts only, never shipped. */
  ask?: string;
}

/** What ends a section. The numbers live in the content files, because they change with the game. */
export type Gate = { type: 'guardianRank'; value: number } | { type: 'power'; value: number } | { type: 'steps' };

export interface JourneySection { id: string; title: string; goal: string; gate: Gate; gateFacts: Fact[]; steps: JourneyStep[] }

export interface Journey {
  id: string;
  title: string;
  intro: string;
  /** The journey that opens this one. */
  after: string | null;
  checked: string;
  status: 'draft' | 'confirmed';
  sections: JourneySection[];
}

/** What Bungie says about a signed-in player. Empty when signed out, or when Bungie didn't answer. */
export interface Progress { guardianRank?: number; power?: number }

/** Steps ticked by hand, as "<journey id>.<step id>". */
export type Ticks = ReadonlySet<string>;
export const tickKey = (j: Journey, s: JourneyStep): string => `${j.id}.${s.id}`;

/** Bungie's answer for a section's goal: reached, not yet, or unknown (ticks decide). */
export function gateState(gate: Gate, p: Progress): 'met' | 'not-yet' | 'unknown' {
  const now = gate.type === 'steps' ? undefined : p[gate.type];
  if (gate.type === 'steps' || now === undefined) return 'unknown';
  return now >= gate.value ? 'met' : 'not-yet';
}

export const allTicked = (j: Journey, s: JourneySection, ticks: Ticks): boolean => s.steps.every((x) => ticks.has(tickKey(j, x)));

/** When Bungie knows the answer it decides. Otherwise the section is done once every step is ticked. */
export function sectionDone(j: Journey, s: JourneySection, p: Progress, ticks: Ticks): boolean {
  const g = gateState(s.gate, p);
  return g === 'unknown' ? allTicked(j, s, ticks) : g === 'met';
}

export const journeyDone = (j: Journey, p: Progress, ticks: Ticks): boolean => j.sections.every((s) => sectionDone(j, s, p, ticks));

/** The section to work on now: the first one that isn't done. */
export const currentSection = (j: Journey, p: Progress, ticks: Ticks): JourneySection | undefined => j.sections.find((s) => !sectionDone(j, s, p, ticks));

/** The journey that has to be finished before this one opens, if any. */
export function waitsFor(j: Journey, all: Journey[], p: Progress, ticks: Ticks): Journey | undefined {
  const first = all.find((x) => x.id === j.after);
  return first && !journeyDone(first, p, ticks) ? first : undefined;
}
