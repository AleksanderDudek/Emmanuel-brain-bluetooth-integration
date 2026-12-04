/**
 * Achievements (DESIGN.md §19): the engine's public face.  `evaluate` is pure; `AchievementCenter` keeps the event
 * log and the "first seen" stamps and tells the app what a session or an action has just unlocked.
 *
 * Everything is computed, not stored: the history's numbers are read once per evaluation (stats.ts), the catalog
 * (catalog.ts) turns them into each achievement's have / need, and the level follows the points.  Only the dates on
 * the tiles are kept (`achievements:seen`).
 */
import { ARCADE, type ArcadeEntry } from '../arcade/registry';
import { lang, LANGS } from '../i18n';
import { t, type AchKey } from '../i18n/achievements';
import { CATALOGS as ARCADE_TEXTS } from '../i18n/arcade';
import type { SessionDB } from '../storage/db';
import type { TrainingResult } from '../training/score';
import { CATALOG, CATALOG_BY_ID, totalStars, type AchDef, type AchFacts } from './catalog';
import { EventLog, SEEN_KEY, type AppEventKind, type AppEvents } from './events';
import { historyStats, type GameStat, type HistoryStats } from './stats';
import { STAR_POINTS, TIER_POINTS, type AchContext, type AchState, type AchSummary, type AchTier, type Achievement, type GameRecord, type Level } from './types';

export type { AchState, AchSummary, Achievement, GameRecord, Level } from './types';

// ── levels ────────────────────────────────────────────────────────

/**
 * Where each level starts (points).  Ten levels named after the mustard seed's growth (Mt 13,31–32).  Measured with a
 * player who trains three times a week (test/achievements.test.ts "paces the levels"): level 3 in the first week,
 * 5 in about a month, 8 in about half a year, 10 only after a long road.
 */
export const LEVEL_POINTS: readonly number[] = [0, 15, 50, 120, 200, 290, 400, 520, 850, 1400];

export function levelFor(points: number): Level {
  let i = 0;
  while (i + 1 < LEVEL_POINTS.length && points >= LEVEL_POINTS[i + 1]) i++;
  return { n: i + 1, name: t(`level.${i + 1}` as AchKey), points, from: LEVEL_POINTS[i], to: LEVEL_POINTS[i + 1] ?? null };
}

/** Every point there is: all tiers plus three stars for every game. */
export const MAX_POINTS = CATALOG.reduce((s, d) => s + TIER_POINTS[d.tier], 0) + STAR_POINTS * 3 * ARCADE.length;

// ── the games' lines ──────────────────────────────────────────────

/** Stars: 1 = played, 2 = five sessions, 3 = three records beaten (each needs the one before). */
export const STAR_SESSIONS = 5;
export const STAR_RECORDS = 3;

export function starsOf(s: Pick<GameStat, 'sessions' | 'records'>): 0 | 1 | 2 | 3 {
  if (s.sessions < 1) return 0;
  if (s.sessions < STAR_SESSIONS) return 1;
  return s.records >= STAR_RECORDS ? 3 : 2;
}

/**
 * The best's unit as it was saved (its plural form fits the number), unless it is recognisably another language's
 * word for this game's unit: then this language's.
 */
function unitFor(entry: ArcadeEntry, saved: string | null): string {
  if (!saved) return entry.unit;
  const key = `${entry.id}.unit` as keyof (typeof ARCADE_TEXTS)['pl'];
  const foreign = LANGS.some(l => l !== lang && ARCADE_TEXTS[l][key] === saved);
  return foreign && saved !== entry.unit ? entry.unit : saved;
}

export function gameRecords(stats: HistoryStats): GameRecord[] {
  return ARCADE.map(entry => {
    const s = stats.games.get(entry.id);
    if (!s) return { id: entry.id, title: entry.title, sessions: 0, best: null, unit: entry.unit, records: 0, stars: 0, lastAt: null };
    return { id: entry.id, title: entry.title, sessions: s.sessions, best: s.best, unit: unitFor(entry, s.unit), records: s.records, stars: starsOf(s), lastAt: s.lastAt };
  });
}

// ── evaluation ────────────────────────────────────────────────────

const TIER_RANK: Readonly<Record<AchTier, number>> = { bronze: 0, silver: 1, gold: 2 };

/** An achievement's words and look, in the page's language. */
export function achievementOf(d: AchDef): Achievement {
  const a: Achievement = {
    id: d.id, category: d.category, tier: d.tier, glyph: d.glyph,
    title: t(`${d.id}.title` as AchKey), text: t(`${d.id}.text` as AchKey),
  };
  if (d.secret) a.secret = true;
  if (d.measure && d.measure !== 'count') a.measure = d.measure;
  return a;
}

function stateOf(d: AchDef, f: AchFacts, seen: Readonly<Record<string, number>>): AchState {
  const [rawHave, need] = d.progress(f);
  const unlocked = rawHave >= need;
  const have = Math.max(0, Math.min(need, rawHave));
  const at = unlocked && typeof seen[d.id] === 'number' ? seen[d.id] : null;
  return { ...achievementOf(d), unlocked, have: unlocked ? need : have, need, at };
}

/** Up to three locked, not secret achievements closest to done (ties: the lower tier, then the catalog's order). */
export function nextWithinReach(states: readonly AchState[], n = 3): AchState[] {
  const order = new Map(CATALOG.map((d, i) => [d.id, i]));
  return states.filter(s => !s.unlocked && !s.secret && s.need > 0)
    .sort((a, b) => b.have / b.need - a.have / a.need || TIER_RANK[a.tier] - TIER_RANK[b.tier] || order.get(a.id)! - order.get(b.id)!)
    .slice(0, n);
}

/** Every achievement's state for this history and event log. */
export function evaluate(ctx: AchContext, seen: Readonly<Record<string, number>> = {}): AchSummary {
  const stats = historyStats(ctx.trainings);
  const games = gameRecords(stats);
  const facts: AchFacts = { stats, events: ctx.events, games, collected: 0 };
  const states: AchState[] = new Array(CATALOG.length);
  // the collection counts the other sections, so it is read last
  CATALOG.forEach((d, i) => { if (d.category !== 'collection') states[i] = stateOf(d, facts, seen); });
  facts.collected = states.reduce((n, s) => n + (s?.unlocked ? 1 : 0), 0);
  CATALOG.forEach((d, i) => { if (d.category === 'collection') states[i] = stateOf(d, facts, seen); });

  const unlocked = states.filter(s => s.unlocked);
  const points = unlocked.reduce((p, s) => p + TIER_POINTS[s.tier], 0) + STAR_POINTS * totalStars(games);
  return {
    states, unlocked: unlocked.length, total: states.length, points, level: levelFor(points), games,
    next: nextWithinReach(states),
  };
}

/** The achievements unlocked in `after` that were not in `before` (pure). */
export function unlockedBetween(before: AchContext, after: AchContext): Achievement[] {
  const was = new Set(evaluate(before).states.filter(s => s.unlocked).map(s => s.id));
  return evaluate(after).states.filter(s => s.unlocked && !was.has(s.id));
}

/**
 * When each of `want` (unlocked now) was first unlocked: the start of the session that earned it, found by replaying
 * the sessions in order with today's event log (unlocking only grows as sessions are added, so a bisection over the
 * history finds it); an achievement the app's events alone earned takes the first time of its event, else `nowSec`.
 * Only for the one-off silent pass in `AchievementCenter.ready()`.
 */
export function backdate(trainings: readonly TrainingResult[], events: AppEvents, want: readonly string[], nowSec = Date.now() / 1000): Record<string, number> {
  const sorted = [...trainings].sort((a, b) => a.start_time - b.start_time);
  const memo = new Map<number, Set<string>>();
  const at = (k: number): Set<string> => {
    let s = memo.get(k);
    if (!s) {
      s = new Set(evaluate({ trainings: sorted.slice(0, k), events, nowSec }).states.filter(x => x.unlocked).map(x => x.id));
      memo.set(k, s);
    }
    return s;
  };
  const now = Math.round(nowSec);
  const out: Record<string, number> = {};
  const fromEvents = (id: string): number | null => {
    const times = (CATALOG_BY_ID.get(id)?.firstEvent ?? []).map(k => events.first[k]).filter((x): x is number => typeof x === 'number');
    return times.length ? Math.min(...times) : null;
  };
  const base = at(0);
  const all = at(sorted.length);
  const rest: string[] = [];
  for (const id of want) {
    if (base.has(id)) out[id] = fromEvents(id) ?? now;
    else if (all.has(id)) rest.push(id);
    else out[id] = now;
  }
  // invariant: every id in `list` is locked after `lo` sessions and unlocked after `hi`
  const solve = (lo: number, hi: number, list: string[]): void => {
    if (!list.length) return;
    if (hi - lo <= 1) {
      for (const id of list) out[id] = Math.round(sorted[hi - 1].start_time);
      return;
    }
    const mid = (lo + hi) >> 1;
    const s = at(mid);
    solve(lo, mid, list.filter(id => s.has(id)));
    solve(mid, hi, list.filter(id => !s.has(id)));
  };
  solve(0, sorted.length, rest);
  return out;
}

// ── the app's centre ──────────────────────────────────────────────

type Settings = Pick<SessionDB, 'getSetting' | 'setSetting'>;

const cleanSeen = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object') {
    for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = n;
  }
  return out;
};

export class AchievementCenter {
  readonly events: EventLog;
  private seen: Record<string, number> = {};
  private loaded: Promise<void>;
  private listeners: (() => void)[] = [];

  constructor(private readonly db: Settings, private trainings: () => readonly TrainingResult[]) {
    this.events = new EventLog(db);
    this.loaded = Promise.all([this.events.ready(), Promise.resolve().then(() => db.getSetting<unknown>(SEEN_KEY)).catch(() => undefined)])
      .then(([, s]) => { this.seen = cleanSeen(s); return this.stampSilently(); })
      .catch(e => { console.error(e); });
  }

  /** The event log and the stamps are loaded, and achievements earned before this version are dated. */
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

  private async save(): Promise<void> {
    try {
      await this.db.setSetting(SEEN_KEY, this.seen);
    } catch (e) {
      console.error(e);   // a private window without IndexedDB: the dates live as long as the page
    }
  }

  /**
   * Achievements already earned but never seen (a player from before this version, sessions imported or saved
   * elsewhere): dated from the history, without a celebration.
   */
  private async stampSilently(): Promise<void> {
    const list = this.trainings();
    const ev = this.events.value;
    const missing = evaluate(this.ctx(list, ev), this.seen).states.filter(s => s.unlocked && s.at === null).map(s => s.id);
    if (!missing.length) return;
    Object.assign(this.seen, backdate(list, ev, missing));
    await this.save();
  }

  /** Stamp the new ones (earned once, celebrated once: one seen before is not announced again) and tell the listeners. */
  private async stamp(list: Achievement[]): Promise<Achievement[]> {
    const fresh = list.filter(a => !(a.id in this.seen));
    if (fresh.length) {
      const now = Math.round(Date.now() / 1000);
      for (const a of fresh) this.seen[a.id] = now;
      await this.save();
    }
    for (const fn of this.listeners) fn();
    return fresh;
  }
}
