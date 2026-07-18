// Goal systems & actionables — pure types + bounty math.
// Client-safe: no fs imports, usable from pages and API routes alike.

export type ActionableCadence = 'one-off' | 'daily' | 'weekly';
export type ProofType = 'note' | 'check' | 'journal';
export type Difficulty = 'easy' | 'medium' | 'hard';

/** The heuristics/system diagnosis captured during onboarding. */
export interface GoalSystem {
  /** What actually happens today (e.g. "11pm → phone → insta → mind numb → tired → sleep"). */
  current: string;
  /** The flaw in that system. */
  flaw: string;
  /** The corrected/expected system (e.g. "sleep routine: …"). */
  fix: string;
}

export interface ActionableCompletion {
  date: string; // YYYY-MM-DD
  proof?: string; // proof note, when proofType === 'note'
  xp: number;
}

export interface Actionable {
  id: string;
  title: string;
  cadence: ActionableCadence;
  proofType: ProofType;
  difficulty: Difficulty;
  estMinutes: number;
  bounty: number; // XP paid per completion, derived via computeBounty
  completions: ActionableCompletion[];
  createdAt: string; // ISO timestamp
}

/** A sub-area of a goal (e.g. "DSA" under "Improve job skills") holding its own actionables. */
export interface Track {
  id: string;
  title: string;
  actionables: Actionable[];
}

export const DEFAULT_TRACK_ID = 'general';
export const DEFAULT_TRACK_TITLE = 'General';

/**
 * Resolve a goal's tracks, lifting a legacy flat `actionables` array into a
 * single default track. Actionable ids (and therefore reward keys) are preserved.
 */
export function normalizeTracks(goal: { tracks?: Track[]; actionables?: Actionable[] }): Track[] {
  if (goal.tracks && goal.tracks.length > 0) return goal.tracks;
  if (goal.actionables && goal.actionables.length > 0) {
    return [{ id: DEFAULT_TRACK_ID, title: DEFAULT_TRACK_TITLE, actionables: goal.actionables }];
  }
  return [];
}

/** Flat view over every actionable in a goal, regardless of which track it sits in. */
export function allActionables(goal: { tracks?: Track[]; actionables?: Actionable[] }): { track: Track; actionable: Actionable }[] {
  return normalizeTracks(goal).flatMap((track) => track.actionables.map((actionable) => ({ track, actionable })));
}

/** A goal with only the auto-created default track reads better rendered flat. */
export function isDefaultOnlyTracks(tracks: Track[]): boolean {
  return tracks.length <= 1 && (tracks.length === 0 || tracks[0].title === DEFAULT_TRACK_TITLE);
}

export const DIFFICULTY_BASE: Record<Difficulty, number> = {
  easy: 10,
  medium: 20,
  hard: 35,
};

export const CADENCE_MULTIPLIER: Record<ActionableCadence, number> = {
  'one-off': 1.5, // pays once, so it pays big
  weekly: 1.2,
  daily: 1.0,
};

/** Bounty = (difficulty base + time bonus) × cadence multiplier. */
export function computeBounty(difficulty: Difficulty, estMinutes: number, cadence: ActionableCadence): number {
  const timeBonus = Math.ceil(Math.max(0, estMinutes) / 15) * 5;
  return Math.round((DIFFICULTY_BASE[difficulty] + timeBonus) * CADENCE_MULTIPLIER[cadence]);
}

/** A goal counts as onboarded once its system diagnosis is filled in. */
export function isGoalOnboarded(goal: { system?: GoalSystem; actionables?: Actionable[] }): boolean {
  return !!goal.system && !!goal.system.current.trim() && !!goal.system.fix.trim();
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000);
}

/** Whether the actionable can be completed (and pay its bounty) on the given date. */
export function isClaimableOn(actionable: Actionable, date: string): boolean {
  const completions = actionable.completions;
  if (actionable.cadence === 'one-off') return completions.length === 0;
  if (actionable.cadence === 'daily') return !completions.some((c) => c.date === date);
  // weekly: no completion within the last 7 days
  return !completions.some((c) => daysBetween(c.date, date) < 7 && daysBetween(c.date, date) >= 0);
}

/** Stable reward key so the gamification store never double-pays. */
export function rewardKeyFor(goalId: string, actionable: Actionable, date: string): string {
  if (actionable.cadence === 'one-off') return `actionable-${goalId}-${actionable.id}`;
  return `actionable-${goalId}-${actionable.id}-${date}`;
}

export const CADENCE_LABEL: Record<ActionableCadence, string> = {
  'one-off': 'One-off',
  daily: 'Daily',
  weekly: 'Weekly',
};

export const PROOF_LABEL: Record<ProofType, string> = {
  note: 'Proof note',
  check: 'Checkbox',
  journal: 'Journal entry',
};

export const PROOF_HINT: Record<ProofType, string> = {
  note: 'Completing asks for a one-line proof (what/when/where).',
  check: 'Simple mark-as-done, no proof required.',
  journal: "Requires today's journal entry under this goal — the entry is the proof.",
};
