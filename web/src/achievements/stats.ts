/**
 * Achievements (DESIGN.md §19): the numbers the catalog reads, derived once per evaluation from the saved sessions.
 * Pure functions in local time.  One sorted pass over the history plus small per-day, per-week and per-game tables,
 * so a history of 2 000 sessions is read in a few milliseconds.
 */
import type { Tool } from '../tools';
import { dayScore, FREEZE_DAYS, streakDays, type TrainingResult } from '../training/score';

const DAY = 86400;

/** A local calendar day as a whole number: days since 1970-01-01, counted in local dates (no DST drift). */
export const dayNumOf = (d: Date): number => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
export const dayNum = (epochSec: number): number => dayNumOf(new Date(epochSec * 1000));
/** Monday-to-Sunday calendar weeks: 1970-01-01 was a Thursday, so day −3 was a Monday. */
export const weekOf = (day: number): number => Math.floor((day + 3) / 7);

/**
 * The longest streak ever reached in these session days (sorted, distinct day numbers), with the app's streak
 * freeze (training/score.ts `streakDays`): walking back from a session day, a single missed day between two
 * session days is forgiven once per FREEZE_DAYS and does not count as a day.  A walk from a day whose next day
 * also has a session is never the longest (the walk from that next day counts the same days and one more), so
 * only the last day of each run is tried.
 */
export function longestStreak(days: readonly number[]): number {
  if (!days.length) return 0;
  const lo = days[0], hi = days[days.length - 1];
  const has = new Uint8Array(hi - lo + 1);
  for (const d of days) has[d - lo] = 1;
  const present = (d: number): boolean => d >= lo && d <= hi && has[d - lo] === 1;
  let best = 0;
  for (const end of days) {
    if (present(end + 1)) continue;
    let n = 0, walked = 0, frozeAt = -Infinity, t = end;
    for (;;) {
      if (present(t)) n++;
      else if (n > 0 && walked - frozeAt >= FREEZE_DAYS && present(t - 1)) frozeAt = walked;
      else break;
      t--;
      walked++;
    }
    best = Math.max(best, n);
  }
  return best;
}

/** Easter Sunday of a Gregorian year (the Western date; the anonymous Gregorian computus). `month` 3 = March, 4 = April. */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const x = h + l - 7 * m + 114;
  return { month: Math.floor(x / 31), day: (x % 31) + 1 };
}

/**
 * The most distinct days on which a session started inside one two-hour window of the day (local time; the
 * window may wrap past midnight).  "A habit grows best in the same soil": seven sessions in one evening are not
 * a habit, seven evenings are.
 */
export function habitDays(starts: readonly { minute: number; day: number }[], windowMin = 120): number {
  if (!starts.length) return 0;
  const s = [...starts].sort((a, b) => a.minute - b.minute);
  const all = [...s, ...s.map(x => ({ minute: x.minute + 1440, day: x.day }))];
  const inWin = new Map<number, number>();
  let best = 0, lo = 0;
  for (let hi = 0; hi < all.length; hi++) {
    inWin.set(all[hi].day, (inWin.get(all[hi].day) ?? 0) + 1);
    while (all[hi].minute - all[lo].minute >= windowMin) {
      const left = inWin.get(all[lo].day)! - 1;
      if (left) inWin.set(all[lo].day, left); else inWin.delete(all[lo].day);
      lo++;
    }
    best = Math.max(best, inWin.size);
  }
  return best;
}

export interface GameStat {
  sessions: number;
  /** the best `game.score` (null: no session with a number) */
  best: number | null;
  /** the unit saved with the best session (the language it was played in) */
  unit: string | null;
  /** sessions that beat the game's previous best, from its second session on */
  records: number;
  /** the last session's start (epoch s) */
  lastAt: number | null;
}

/** What a real band measured: sessions with `source === 'device'` only. */
export interface DeviceStats {
  sessions: number;
  tools: ReadonlySet<Tool>;
  /** focus-training sessions */
  focus: number;
  /** the longest steady hold in one session (s) and their sum over all sessions */
  maxControl: number;
  controlTotal: number;
  /** a session of ≥ 5 min with ≥ 95 % reliable signal */
  steady: boolean;
  /** the longest session played (s) */
  longestSec: number;
  /** the best day score of a day (that day's device sessions, `dayScore` at that day) */
  bestDay: number;
}

export interface HistoryStats {
  sessions: number;
  playedSec: number;
  /** distinct days with a session */
  days: number;
  longestStreak: number;
  /** the most distinct days in one calendar week (Mon–Sun) */
  bestWeek: number;
  /** the longest run of consecutive calendar weeks with at least three days each */
  weekRun: number;
  /** the most distinct days with a session starting in one two-hour window of the day */
  habit: number;
  games: ReadonlyMap<string, GameStat>;
  device: DeviceStats;
  /** the moments of the secret achievements, by a session's local start */
  dawn: boolean;
  vigil: boolean;
  sunday: boolean;
  christmas: boolean;
  easter: boolean;
}

/** Days with at least this many sessions-days make a week count toward `weekRun`. */
export const WEEK_DAYS = 3;
/** The window `dayScore` needs behind a day: the week (7 days) and the streak up to the 5 days it can reward. */
const SCORE_WINDOW_SEC = 10 * DAY;

const easterCache = new Map<number, { month: number; day: number }>();
const easterOf = (year: number) => {
  let e = easterCache.get(year);
  if (!e) easterCache.set(year, (e = easterSunday(year)));
  return e;
};

/** Every number the catalog reads, from the saved sessions (in any order). */
export function historyStats(trainings: readonly TrainingResult[]): HistoryStats {
  const list = [...trainings].sort((a, b) => a.start_time - b.start_time);
  const dayOf: number[] = new Array(list.length);
  const daySet = new Set<number>();
  const weeks = new Map<number, Set<number>>();
  const starts: { minute: number; day: number }[] = [];
  const games = new Map<string, GameStat>();
  let playedSec = 0, dawn = false, vigil = false, sunday = false, christmas = false, easter = false;
  // device
  const tools = new Set<Tool>();
  let devN = 0, focus = 0, maxControl = 0, controlTotal = 0, steady = false, longestSec = 0;
  const dev: number[] = [];   // indices into list

  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const d = new Date(r.start_time * 1000);
    const day = dayNumOf(d);
    dayOf[i] = day;
    daySet.add(day);
    const w = weekOf(day);
    let wk = weeks.get(w);
    if (!wk) weeks.set(w, (wk = new Set()));
    wk.add(day);
    const hour = d.getHours();
    starts.push({ minute: hour * 60 + d.getMinutes(), day });
    playedSec += Math.max(0, r.played_sec || 0);
    if (hour >= 4 && hour < 7) dawn = true;
    if (hour >= 22 || hour < 4) vigil = true;
    if (d.getDay() === 0) {
      sunday = true;
      const e = easterOf(d.getFullYear());
      if (d.getMonth() + 1 === e.month && d.getDate() === e.day) easter = true;
    }
    if (d.getMonth() === 11 && d.getDate() === 25) christmas = true;

    const g = r.kind === 'game' ? r.game : undefined;
    if (g && typeof g.id === 'string') {
      let s = games.get(g.id);
      if (!s) games.set(g.id, (s = { sessions: 0, best: null, unit: null, records: 0, lastAt: null }));
      if (Number.isFinite(g.score)) {
        if (s.best !== null && g.score > s.best) s.records++;
        if (s.best === null || g.score > s.best) { s.best = g.score; s.unit = g.unit ?? null; }
      }
      s.sessions++;
      s.lastAt = r.start_time;
    }

    if (r.source === 'device') {
      dev.push(i);
      devN++;
      tools.add(r.tool);
      if (r.kind === 'focus') focus++;
      const c = Math.max(0, r.control_sec || 0);
      maxControl = Math.max(maxControl, c);
      controlTotal += c;
      if (r.played_sec >= 300 && r.reliable_pct >= 95) steady = true;
      longestSec = Math.max(longestSec, r.played_sec || 0);
    }
  }

  const days = [...daySet].sort((a, b) => a - b);
  let bestWeek = 0, weekRun = 0;
  const fullWeeks = [...weeks].filter(([, s]) => s.size >= WEEK_DAYS).map(([w]) => w).sort((a, b) => a - b);
  for (const s of weeks.values()) bestWeek = Math.max(bestWeek, s.size);
  for (let i = 0, run = 0; i < fullWeeks.length; i++) {
    run = i > 0 && fullWeeks[i] === fullWeeks[i - 1] + 1 ? run + 1 : 1;
    weekRun = Math.max(weekRun, run);
  }

  return {
    sessions: list.length, playedSec, days: days.length,
    // the current streak too, so the view never shows less than the streak the summaries announce
    longestStreak: Math.max(longestStreak(days), list.length ? streakDays(list) : 0),
    bestWeek, weekRun, habit: habitDays(starts), games,
    device: {
      sessions: devN, tools, focus, maxControl, controlTotal, steady, longestSec,
      bestDay: bestDayScore(dev.map(i => list[i]), dev.map(i => dayOf[i])),
    },
    dawn, vigil, sunday, christmas, easter,
  };
}

/**
 * The best day score of any day with device sessions: `dayScore` of the device sessions up to that day's end, at
 * 21:00 of that day (a DST change never walks a day back onto itself from there).  Days are tried from the highest
 * possible score down — commitment ≤ 4 per minute (≤ 40) + 20 + 10, performance ≤ the day's best mean activity —
 * and the search stops when no day left can beat the best, so a long history costs a handful of `dayScore` calls.
 * `dev` is sorted by start; `days[i]` is the day of `dev[i]`.
 */
function bestDayScore(dev: readonly TrainingResult[], days: readonly number[]): number {
  if (!dev.length) return 0;
  const groups: { last: number; minutes: number; act: number }[] = [];
  for (let i = 0; i < dev.length; i++) {
    const r = dev[i];
    if (i === 0 || days[i] !== days[i - 1]) groups.push({ last: i, minutes: 0, act: 0 });
    const g = groups[groups.length - 1];
    g.last = i;
    g.minutes += Math.max(0, r.played_sec || 0) / 60;
    if (r.activity_avg_pct !== null && r.reliable_pct > 0) g.act = Math.max(g.act, r.activity_avg_pct);
  }
  const bound = (g: { minutes: number; act: number }) => Math.min(40, g.minutes * 4) + 30 + Math.max(0, Math.min(30, (g.act / 20) * 30));
  groups.sort((a, b) => bound(b) - bound(a));
  let best = 0;
  for (const g of groups) {
    if (best >= 100 || Math.ceil(bound(g)) <= best) break;
    const last = dev[g.last];
    const d = new Date(last.start_time * 1000);
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 21, 0, 0).getTime() / 1000;
    const endOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() / 1000;
    let from = g.last;
    while (from > 0 && dev[from - 1].start_time > endOfDay - SCORE_WINDOW_SEC) from--;
    best = Math.max(best, dayScore(dev.slice(from, g.last + 1), at).score);
  }
  return best;
}
