/**
 * The achievements (DESIGN.md §19): what each one is, its tier and glyph, and how far along it is for a history.
 * Ids are stable (they are saved in `achievements:seen`); the texts are `<id>.title` / `<id>.text` in
 * src/i18n/achievements.ts.  Every achievement counts every saved session (device or simulator), like the streak and
 * the day score, except the Trening section, which counts only what a real band measured (`source === 'device'`).
 *
 * The order here breaks ties in "next within reach" (after the lower tier); the view groups by ACH_CATEGORIES.
 */
import { ARCADE, KINDS } from '../arcade/registry';
import type { AppEventKind, AppEvents } from './events';
import type { GlyphId } from './medal';
import type { HistoryStats } from './stats';
import type { AchCategory, AchTier, GameRecord } from './types';

/** How a progress is shown: a count ("4 / 7"), hours (one decimal: "2,5 / 5 h"), minutes or seconds. */
export type AchMeasure = 'count' | 'h' | 'min' | 'sec';

/** What the catalog reads: the history's numbers, the app's event log and each game's line. */
export interface AchFacts {
  stats: HistoryStats;
  events: AppEvents;
  games: readonly GameRecord[];
  /** achievements unlocked outside the Kolekcja section (filled in before that section is read) */
  collected: number;
}

export interface AchDef {
  id: string;
  category: AchCategory;
  tier: AchTier;
  glyph: GlyphId;
  secret?: true;
  measure?: AchMeasure;
  /** when a replay of the sessions cannot date it: the event kinds whose first time does (the earliest wins) */
  firstEvent?: readonly AppEventKind[];
  /** [have, need] — have may run past need; whole numbers, but tenths for hours */
  progress: (f: AchFacts) => readonly [number, number];
}

const SHARES: readonly AppEventKind[] = ['share_app', 'share_score', 'share_game', 'share_achievement'];
const count = (ev: AppEvents, k: AppEventKind): number => ev.counts[k] ?? 0;
const ids = (ev: AppEvents, k: AppEventKind): readonly string[] => ev.ids[k] ?? [];
const flag = (b: boolean): readonly [number, number] => [b ? 1 : 0, 1];
/** The two HolyHolyHoly games (src/ui/router.ts GameId). */
export const HOLY_GAMES = ['holyholyholy', 'holyholyholy3d'] as const;

/** The games' own sums, from their lines. */
export const playedGames = (g: readonly GameRecord[]): number => g.filter(x => x.sessions > 0).length;
export const totalStars = (g: readonly GameRecord[]): number => g.reduce((s, x) => s + x.stars, 0);
const totalRecords = (g: readonly GameRecord[]): number => g.reduce((s, x) => s + x.records, 0);
const mostSessions = (g: readonly GameRecord[]): number => g.reduce((m, x) => Math.max(m, x.sessions), 0);
/** The sections of the Games tab that hold games, and how many of them hold a game played. */
const kindsWithGames = (): number => KINDS.filter(k => ARCADE.some(a => a.kind === k)).length;
const kindsPlayed = (g: readonly GameRecord[]): number => {
  const played = new Set(g.filter(x => x.sessions > 0).map(x => x.id));
  return new Set(ARCADE.filter(a => played.has(a.id)).map(a => a.kind)).size;
};

type Def = Omit<AchDef, 'category'>;
const section = (category: AchCategory, defs: Def[]): AchDef[] => defs.map(d => ({ ...d, category }));

const sessions = (id: string, tier: AchTier, n: number): Def => ({ id, tier, glyph: 'tally', progress: f => [f.stats.sessions, n] });
const streak = (id: string, tier: AchTier, n: number): Def => ({ id, tier, glyph: 'flame', progress: f => [f.stats.longestStreak, n] });
const days = (id: string, tier: AchTier, n: number): Def => ({ id, tier, glyph: 'calendar', progress: f => [f.stats.days, n] });
const hours = (id: string, tier: AchTier, h: number): Def => h === 1
  ? { id, tier, glyph: 'hourglass', measure: 'min', progress: f => [Math.floor(f.stats.playedSec / 60), 60] }
  : { id, tier, glyph: 'hourglass', measure: 'h', progress: f => [Math.floor(f.stats.playedSec / 360) / 10, h] };
const longOne = (id: string, tier: AchTier, min: number): Def => ({
  id, tier, glyph: 'clock', measure: 'min', progress: f => [Math.floor(f.stats.device.longestSec / 60), min],
});
const event = (id: string, tier: AchTier, glyph: GlyphId, kind: AppEventKind): Def => ({
  id, tier, glyph, firstEvent: [kind], progress: f => [Math.min(1, count(f.events, kind)), 1],
});
const collection = (id: string, tier: AchTier, n: number): Def => ({ id, tier, glyph: 'medal', progress: f => [f.collected, n] });

export const CATALOG: readonly AchDef[] = [
  ...section('consistency', [
    { id: 'first', tier: 'bronze', glyph: 'seed', progress: f => [Math.min(1, f.stats.sessions), 1] },
    sessions('sessions10', 'bronze', 10),
    sessions('sessions50', 'silver', 50),
    sessions('sessions100', 'silver', 100),
    sessions('sessions250', 'gold', 250),
    sessions('sessions500', 'gold', 500),
    streak('streak3', 'bronze', 3),
    streak('streak7', 'silver', 7),
    streak('streak14', 'silver', 14),
    streak('streak30', 'gold', 30),
    streak('streak60', 'gold', 60),
    streak('streak100', 'gold', 100),
    days('days10', 'bronze', 10),
    days('days30', 'silver', 30),
    days('days100', 'gold', 100),
    days('days365', 'gold', 365),
    hours('hour1', 'bronze', 1),
    hours('hours5', 'silver', 5),
    hours('hours10', 'silver', 10),
    hours('hours25', 'gold', 25),
    hours('hours50', 'gold', 50),
    hours('hours100', 'gold', 100),
    { id: 'week5', tier: 'silver', glyph: 'week', progress: f => [f.stats.bestWeek, 5] },
    { id: 'weeks4', tier: 'gold', glyph: 'rhythm', progress: f => [f.stats.weekRun, 4] },
    { id: 'habit', tier: 'silver', glyph: 'sprout', progress: f => [f.stats.habit, 7] },
  ]),
  ...section('games', [
    { id: 'explore3', tier: 'bronze', glyph: 'compass', progress: f => [playedGames(f.games), 3] },
    { id: 'explore10', tier: 'silver', glyph: 'compass', progress: f => [playedGames(f.games), 10] },
    { id: 'explore25', tier: 'gold', glyph: 'compass', progress: f => [playedGames(f.games), 25] },
    { id: 'exploreAll', tier: 'gold', glyph: 'compass', progress: f => [playedGames(f.games), ARCADE.length] },
    { id: 'sections', tier: 'gold', glyph: 'grid', progress: f => [kindsPlayed(f.games), kindsWithGames()] },
    { id: 'records5', tier: 'bronze', glyph: 'trophy', progress: f => [totalRecords(f.games), 5] },
    { id: 'records25', tier: 'silver', glyph: 'trophy', progress: f => [totalRecords(f.games), 25] },
    { id: 'records100', tier: 'gold', glyph: 'trophy', progress: f => [totalRecords(f.games), 100] },
    { id: 'favourite', tier: 'silver', glyph: 'heart', progress: f => [mostSessions(f.games), 10] },
    { id: 'stars10', tier: 'bronze', glyph: 'star', progress: f => [totalStars(f.games), 10] },
    { id: 'stars50', tier: 'silver', glyph: 'star', progress: f => [totalStars(f.games), 50] },
    { id: 'stars150', tier: 'gold', glyph: 'star', progress: f => [totalStars(f.games), 150] },
  ]),
  ...section('training', [
    { id: 'band', tier: 'bronze', glyph: 'band', progress: f => [Math.min(1, f.stats.device.sessions), 1] },
    { id: 'bothBands', tier: 'gold', glyph: 'bands', progress: f => [(['fnirs', 'eeg'] as const).filter(x => f.stats.device.tools.has(x)).length, 2] },
    { id: 'focusTraining', tier: 'bronze', glyph: 'target', progress: f => [Math.min(1, f.stats.device.focus), 1] },
    { id: 'control60', tier: 'bronze', glyph: 'hold', measure: 'sec', progress: f => [Math.floor(f.stats.device.maxControl), 60] },
    { id: 'control300', tier: 'silver', glyph: 'hold', measure: 'sec', progress: f => [Math.floor(f.stats.device.maxControl), 300] },
    { id: 'controlHour', tier: 'gold', glyph: 'hold', measure: 'min', progress: f => [Math.floor(f.stats.device.controlTotal / 60), 60] },
    { id: 'steady', tier: 'silver', glyph: 'pulse', progress: f => flag(f.stats.device.steady) },
    longOne('long20', 'bronze', 20),
    longOne('long30', 'silver', 30),
    longOne('long45', 'gold', 45),
    longOne('long60', 'gold', 60),
    { id: 'day85', tier: 'silver', glyph: 'gauge', progress: f => [f.stats.device.bestDay, 85] },
    { id: 'day100', tier: 'gold', glyph: 'gauge', progress: f => [f.stats.device.bestDay, 100] },
  ]),
  ...section('explore', [
    event('demo1', 'bronze', 'play', 'demo'),
    { id: 'demo10', tier: 'silver', glyph: 'play', progress: f => [ids(f.events, 'demo').length, 10] },
    { id: 'share1', tier: 'bronze', glyph: 'share', firstEvent: SHARES, progress: f => [Math.min(1, SHARES.reduce((s, k) => s + count(f.events, k), 0)), 1] },
    { id: 'share10', tier: 'silver', glyph: 'share', progress: f => [SHARES.reduce((s, k) => s + count(f.events, k), 0), 10] },
    event('shareScore', 'bronze', 'share', 'share_score'),
    event('shareApp', 'silver', 'speech', 'share_app'),
    event('wiedza1', 'bronze', 'book', 'wiedza'),
    { id: 'wiedza5', tier: 'silver', glyph: 'book', progress: f => [ids(f.events, 'wiedza').length, 5] },
    event('offline', 'bronze', 'download', 'offline'),
    event('installed', 'bronze', 'phone', 'installed'),
    event('cards', 'bronze', 'cards', 'cards'),
    event('balance', 'bronze', 'balance', 'balance'),
    event('holy1', 'bronze', 'sparkle', 'holy'),
    { id: 'holy2', tier: 'silver', glyph: 'sparkle', progress: f => [HOLY_GAMES.filter(g => ids(f.events, 'holy').includes(g)).length, 2] },
    { id: 'dawn', tier: 'silver', glyph: 'sunrise', secret: true, progress: f => flag(f.stats.dawn) },
    { id: 'vigil', tier: 'silver', glyph: 'moon', secret: true, progress: f => flag(f.stats.vigil) },
    { id: 'lordsDay', tier: 'bronze', glyph: 'cross', secret: true, progress: f => flag(f.stats.sunday) },
    { id: 'christmas', tier: 'gold', glyph: 'nativity', secret: true, progress: f => flag(f.stats.christmas) },
    { id: 'easter', tier: 'gold', glyph: 'easter', secret: true, progress: f => flag(f.stats.easter) },
  ]),
  ...section('collection', [
    collection('ach10', 'bronze', 10),
    collection('ach25', 'silver', 25),
    collection('ach50', 'gold', 50),
    collection('ach60', 'gold', 60),
  ]),
];

export const CATALOG_BY_ID: ReadonlyMap<string, AchDef> = new Map(CATALOG.map(d => [d.id, d]));
