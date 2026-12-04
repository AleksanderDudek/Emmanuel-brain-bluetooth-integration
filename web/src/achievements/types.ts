/**
 * Achievements (DESIGN.md §19): the shapes shared by the catalog, the engine, the view and the share card.
 * Every achievement is a pure function of the saved sessions and the app's event log (events.ts).
 */
import type { TrainingResult } from '../training/score';
import type { AppEvents } from './events';

/** The view's sections, in this order. */
export type AchCategory = 'games' | 'consistency' | 'training' | 'explore' | 'collection';
export const ACH_CATEGORIES: readonly AchCategory[] = ['games', 'consistency', 'training', 'explore', 'collection'];

export type AchTier = 'bronze' | 'silver' | 'gold';

/** What a tier is worth toward the level. A game's star counts STAR_POINTS. */
export const TIER_POINTS: Readonly<Record<AchTier, number>> = { bronze: 10, silver: 25, gold: 50 };
export const STAR_POINTS = 5;

export interface Achievement {
  /** stable: saved in `achievements:seen` (e.g. "streak7", "explore5") */
  id: string;
  category: AchCategory;
  tier: AchTier;
  /** in the page's language */
  title: string;
  /** how it is earned, one short line */
  text: string;
  /** a glyph id for the medal (see medal.ts) */
  glyph: string;
  /** hidden ("???") until earned */
  secret?: boolean;
  /** what have / need count when it is not a plain count: hours (one decimal), minutes or seconds */
  measure?: 'h' | 'min' | 'sec';
}

export interface AchState extends Achievement {
  unlocked: boolean;
  /** progress toward it: have / need (have ≤ need once unlocked) */
  have: number;
  need: number;
  /** when it was first seen unlocked (epoch s), null while locked or not yet stamped */
  at: number | null;
}

/** A game's personal line: its best, sessions and stars (played · five sessions · three records beaten). */
export interface GameRecord {
  id: string;
  /** in the page's language */
  title: string;
  sessions: number;
  /** the best headline number and its unit (null: never played) */
  best: number | null;
  unit: string;
  /** how many sessions beat the game's previous best */
  records: number;
  stars: 0 | 1 | 2 | 3;
  /** the last session (epoch s), null: never */
  lastAt: number | null;
}

export interface Level {
  /** 1… */
  n: number;
  /** in the page's language: the mustard seed's growth, "Ziarno" … "Schronienie" (Mt 13,31–32) */
  name: string;
  points: number;
  /** the points where this level starts and the next one does (null: the last level) */
  from: number;
  to: number | null;
}

export interface AchContext {
  trainings: readonly TrainingResult[];
  events: AppEvents;
  nowSec: number;
}

export interface AchSummary {
  states: AchState[];
  unlocked: number;
  total: number;
  points: number;
  level: Level;
  /** every arcade game in the registry's order, played or not */
  games: GameRecord[];
  /** up to three locked, not secret achievements closest to done */
  next: AchState[];
}
