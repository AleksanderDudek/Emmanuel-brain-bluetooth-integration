/**
 * Achievements (DESIGN.md §19): the engine's public face.  `evaluate` is pure; `AchievementCenter` keeps the event
 * log and the "first seen" stamps and tells the app what a session or an action has just unlocked.
 *
 * STUB — the catalog and the engine are filled in by the achievements builder (round 27).
 */
import type { SessionDB } from '../storage/db';
import type { TrainingResult } from '../training/score';
import { EventLog, SEEN_KEY, type AppEventKind, type AppEvents } from './events';
import type { AchContext, AchSummary, Achievement } from './types';

export type { AchState, AchSummary, Achievement } from './types';

/** Every achievement's state for this history and event log. */
export function evaluate(ctx: AchContext, seen: Readonly<Record<string, number>> = {}): AchSummary {
  void ctx; void seen;
  return { states: [], unlocked: 0, total: 0, points: 0, level: { n: 1, name: '', points: 0, from: 0, to: 100 }, games: [], next: [] };
}

/** The achievements unlocked in `after` that were not in `before` (pure). */
export function unlockedBetween(before: AchContext, after: AchContext): Achievement[] {
  const was = new Set(evaluate(before).states.filter(s => s.unlocked).map(s => s.id));
  return evaluate(after).states.filter(s => s.unlocked && !was.has(s.id));
}

type Settings = Pick<SessionDB, 'getSetting' | 'setSetting'>;

export class AchievementCenter {
  readonly events: EventLog;
  private seen: Record<string, number> = {};
  private loaded: Promise<void>;
  private listeners: (() => void)[] = [];

  constructor(private readonly db: Settings, private trainings: () => readonly TrainingResult[]) {
    this.events = new EventLog(db);
    this.loaded = Promise.all([this.events.ready(), db.getSetting<Record<string, number>>(SEEN_KEY).catch(() => undefined)])
      .then(([, s]) => { this.seen = s && typeof s === 'object' ? { ...s } : {}; });
  }

  ready(): Promise<void> { return this.loaded; }

  /** The current state (after `ready()`). */
  summary(): AchSummary {
    return evaluate(this.ctx(this.trainings(), this.events.value), this.seen);
  }

  /** A session was saved: what it unlocked (stamped as seen now). */
  async afterSession(before: readonly TrainingResult[], latest: TrainingResult): Promise<Achievement[]> {
    await this.loaded;
    const ev = this.events.value;
    return this.stamp(unlockedBetween(this.ctx(before, ev), this.ctx([latest, ...before], ev)));
  }

  /** An app event happened: what it unlocked. */
  async note(kind: AppEventKind, id?: string): Promise<Achievement[]> {
    await this.loaded;
    const before = this.events.value;
    const after = await this.events.note(kind, id);
    const list = this.trainings();
    return this.stamp(unlockedBetween(this.ctx(list, before), this.ctx(list, after)));
  }

  onChange(fn: () => void): void { this.listeners.push(fn); }

  private ctx(trainings: readonly TrainingResult[], events: AppEvents): AchContext {
    return { trainings, events, nowSec: Date.now() / 1000 };
  }

  private async stamp(list: Achievement[]): Promise<Achievement[]> {
    if (!list.length) return list;
    const now = Math.round(Date.now() / 1000);
    for (const a of list) this.seen[a.id] ??= now;
    try {
      await this.db.setSetting(SEEN_KEY, this.seen);
    } catch (e) {
      console.error(e);
    }
    for (const fn of this.listeners) fn();
    return list;
  }
}
