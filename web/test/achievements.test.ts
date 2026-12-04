import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AchievementCenter, backdate, evaluate, LEVEL_POINTS, levelFor, MAX_POINTS, nextWithinReach, starsOf, unlockedBetween,
} from '../src/achievements';
import { CATALOG, CATALOG_BY_ID } from '../src/achievements/catalog';
import { emptyEvents, EVENTS_KEY, SEEN_KEY, withEvent, type AppEvents } from '../src/achievements/events';
import { drawMedal, GLYPHS, medalSvg } from '../src/achievements/medal';
import { dayNum, easterSunday, habitDays, historyStats, longestStreak } from '../src/achievements/stats';
import { ACH_CATEGORIES, STAR_POINTS, TIER_POINTS, type AchContext } from '../src/achievements/types';
import { ARCADE, KINDS } from '../src/arcade/registry';
import { catalogProblems, type Msg } from '../src/i18n';
import { CATALOGS } from '../src/i18n/achievements';
import { streakDays, type TrainingResult } from '../src/training/score';
import { achievementsCard, AchievementsView, announce, ratioText, unlockedBlock } from '../src/ui/achievements';

const DAY = 86400;
/** local time, so the tests read the same in every time zone */
const at = (y: number, m: number, d: number, hh = 19, mm = 0): number => new Date(y, m - 1, d, hh, mm).getTime() / 1000;
let seq = 0;

function result(p: Partial<TrainingResult> = {}): TrainingResult {
  const start = p.start_time ?? at(2026, 11, 2);
  return {
    id: `r${++seq}`, kind: 'focus', tool: 'fnirs', source: 'simulator', device: 'Simulator',
    start_time: start, end_time: start + 600, planned_sec: 600, played_sec: 600, breathwork_sec: 0, completed: true, mood: null,
    scene: 'hills', points: 100, control_sec: 12, activity_avg_pct: 8, activity_max_pct: 25, reliable_pct: 90, series: [], ...p,
  };
}
const game = (id: string, score: number, p: Partial<TrainingResult> = {}): TrainingResult =>
  result({ kind: 'game', scene: id, game: { id, title: id, score, unit: 'pkt', best: null, stats: [] }, ...p });
/** One session a day at 19:00 for `n` days from (y, m, d). */
const daily = (n: number, y = 2026, m = 11, d = 2, p: Partial<TrainingResult> = {}): TrainingResult[] =>
  Array.from({ length: n }, (_, i) => result({ start_time: at(y, m, d + i), ...p }));
const ctx = (trainings: readonly TrainingResult[], events: AppEvents = emptyEvents()): AchContext =>
  ({ trainings, events, nowSec: at(2026, 12, 4, 12) });
const state = (c: AchContext, id: string) => evaluate(c).states.find(s => s.id === id)!;
const unlocked = (c: AchContext): string[] => evaluate(c).states.filter(s => s.unlocked).map(s => s.id);

function memoryDb(init: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(init));
  return {
    store,
    getSetting: async <T>(k: string) => store.get(k) as T | undefined,
    setSetting: async (k: string, v: unknown) => { store.set(k, JSON.parse(JSON.stringify(v))); },
  };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('the catalog', () => {
  it('gives every text in all four languages', () => {
    expect(catalogProblems(CATALOGS)).toEqual([]);
    for (const d of CATALOG) {
      expect(CATALOGS.pl, d.id).toHaveProperty(`${d.id}.title`);
      expect(CATALOGS.pl, d.id).toHaveProperty(`${d.id}.text`);
    }
    for (let n = 1; n <= LEVEL_POINTS.length; n++) expect(CATALOGS.pl).toHaveProperty(`level.${n}`);
    for (const c of ACH_CATEGORIES) {
      expect(CATALOGS.pl).toHaveProperty(`cat.${c}`);
      expect(CATALOGS.pl).toHaveProperty(`note.${c}`);
    }
  });

  it('has stable, unique ids, the old milestones, a glyph each, and five sections in order', () => {
    const ids = CATALOG.map(d => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(73);
    for (const id of ['first', 'streak3', 'streak7', 'streak30', 'sessions10', 'sessions50', 'hour1']) expect(ids).toContain(id);
    for (const d of CATALOG) expect(GLYPHS, d.id).toHaveProperty(d.glyph);
    expect([...new Set(CATALOG.map(d => d.category))].sort()).toEqual([...ACH_CATEGORIES].sort());
    expect(CATALOG.filter(d => d.secret).map(d => d.id)).toEqual(['dawn', 'vigil', 'lordsDay', 'christmas', 'easter']);
    // the collection can be completed: its highest step is within the other sections' count
    const others = CATALOG.filter(d => d.category !== 'collection').length;
    const top = Math.max(...CATALOG.filter(d => d.category === 'collection').map(d => d.progress({ collected: 0 } as never)[1]));
    expect(top).toBeLessThanOrEqual(others);
  });

  it('keeps the voice: no slogans, no exclamation marks in faith lines, Polish without a gendered past tense', () => {
    const texts = (m: Msg): string[] => (typeof m === 'string' ? [m] : Object.values(m).filter((x): x is string => typeof x === 'string'));
    const all = Object.values(CATALOGS).flatMap(c => Object.values(c as Record<string, Msg>).flatMap(texts)).join('\n');
    expect(all).not.toMatch(/Gott\s+mit\s+uns|\bhack|unlock|manifest|\benerg/i);
    const faith = ['christmas', 'easter', 'lordsDay', 'holy1'].flatMap(id => [`${id}.title`, `${id}.text`])
      .concat(LEVEL_POINTS.map((_, i) => `level.${i + 1}`), ['v.seed']);
    for (const l of Object.values(CATALOGS)) for (const k of faith) expect(texts((l as Record<string, Msg>)[k]).join(' '), k).not.toContain('!');
    const pl = Object.values(CATALOGS.pl).flatMap(texts).join('\n');
    expect(pl).not.toMatch(/\p{L}+(łeś|łaś|łbyś|łabyś)(?!\p{L})/u);   // zagrałeś / zagrałaś
    expect(CATALOGS.de['christmas.title']).toBe('Gott ist mit uns');
  });
});

describe('the history numbers', () => {
  it('keeps the longest streak ever, with the streak freeze of the app', () => {
    expect(longestStreak([])).toBe(0);
    expect(longestStreak([10])).toBe(1);
    expect(longestStreak([1, 2, 3, 5, 6])).toBe(5);         // one missed day forgiven
    expect(longestStreak([1, 3, 5])).toBe(2);               // a second gap within a week breaks it
    expect(longestStreak([1, 2, 3, 4, 5, 6, 7, 30, 31])).toBe(7);
    // the same answer as the app's streak counter for a streak that ends today
    const list = [...daily(5, 2026, 11, 24), ...daily(5, 2026, 11, 30)];   // 29 November missed, forgiven
    const now = at(2026, 12, 4, 21);
    expect(streakDays(list, now)).toBe(10);
    expect(longestStreak([...new Set(list.map(r => dayNum(r.start_time)))].sort((a, b) => a - b))).toBe(10);
    // nothing is taken away: a broken streak keeps its achievements
    const broken = [...daily(8, 2026, 10, 1), ...daily(2, 2026, 11, 20)];
    expect(historyStats(broken).longestStreak).toBe(8);
    expect(state(ctx(broken), 'streak7').unlocked).toBe(true);
  });

  it('finds Easter Sunday (Western, Gregorian)', () => {
    expect([2000, 2019, 2024, 2025, 2026, 2027, 2038].map(easterSunday)).toEqual([
      { month: 4, day: 23 }, { month: 4, day: 21 }, { month: 3, day: 31 }, { month: 4, day: 20 }, { month: 4, day: 5 },
      { month: 3, day: 28 }, { month: 4, day: 25 },
    ]);
  });

  it('counts a habit in days at the same hour, also across midnight', () => {
    expect(habitDays(Array.from({ length: 7 }, (_, i) => ({ minute: 19 * 60 + i * 15, day: i })))).toBe(7);
    expect(habitDays(Array.from({ length: 7 }, (_, i) => ({ minute: 19 * 60 + i, day: 0 })))).toBe(1);
    expect(habitDays([{ minute: 23 * 60 + 30, day: 1 }, { minute: 30, day: 3 }, { minute: 12 * 60, day: 4 }])).toBe(2);
    expect(habitDays([{ minute: 8 * 60, day: 1 }, { minute: 10 * 60, day: 2 }])).toBe(1);   // two hours apart: not one window
  });

  it('reads calendar weeks from Monday to Sunday', () => {
    // Mon 30 Nov … Sun 6 Dec 2026: five days; then three more weeks of three days
    const five = [30, 1, 2, 3, 6].map((d, i) => result({ start_time: at(2026, i === 0 ? 11 : 12, d) }));
    const s = historyStats(five);
    expect(s.bestWeek).toBe(5);
    const weeks = [...five, ...[7, 9, 11, 14, 16, 18, 21, 23, 25].map(d => result({ start_time: at(2026, 12, d) }))];
    expect(historyStats(weeks).weekRun).toBe(4);
    // a week across the month and the year boundary is one week (Mon 28 Dec 2026 … Sun 3 Jan 2027)
    const turn = [28, 30].map(d => result({ start_time: at(2026, 12, d) })).concat(result({ start_time: at(2027, 1, 3) }));
    expect(historyStats(turn).bestWeek).toBe(3);
  });
});

describe('evaluate', () => {
  it('starts at the seed, with the first steps within reach', () => {
    const s = evaluate(ctx([]));
    expect(s.unlocked).toBe(0);
    expect(s.total).toBe(CATALOG.length);
    expect(s.points).toBe(0);
    expect(s.level).toMatchObject({ n: 1, name: 'Ziarno', from: 0, to: LEVEL_POINTS[1] });
    expect(s.next.map(x => x.id)).toEqual(['first', 'sessions10', 'streak3']);
    expect(s.games).toHaveLength(ARCADE.length);
    expect(s.games.map(g => g.id)).toEqual(ARCADE.map(a => a.id));
    expect(s.games.every(g => g.sessions === 0 && g.best === null && g.stars === 0)).toBe(true);
  });

  it('counts sessions, minutes, days and streaks from every session', () => {
    const list = daily(10);
    const ids = unlocked(ctx(list));
    expect(ids).toEqual(expect.arrayContaining(['first', 'sessions10', 'streak3', 'streak7', 'days10', 'hour1', 'habit', 'week5', 'weeks4'].filter(x => x !== 'weeks4')));
    expect(state(ctx(list), 'hours5')).toMatchObject({ unlocked: false, have: 1.6, need: 5, measure: 'h' });
    expect(state(ctx(list), 'sessions50')).toMatchObject({ have: 10, need: 50 });
    expect(state(ctx(list.slice(0, 5)), 'hour1')).toMatchObject({ unlocked: false, have: 50, need: 60, measure: 'min' });
  });

  it('gives the Trening section only to what a real band measured', () => {
    const sim = [result({ control_sec: 400, played_sec: 3700, reliable_pct: 100 })];
    const t = (list: TrainingResult[]) => evaluate(ctx(list)).states.filter(s => s.category === 'training' && s.unlocked).map(s => s.id);
    expect(t(sim)).toEqual([]);
    const dev = [result({ source: 'device', device: 'Mendi', control_sec: 400, played_sec: 3700, reliable_pct: 98 })];
    expect(t(dev)).toEqual(['band', 'focusTraining', 'control60', 'control300', 'steady', 'long20', 'long30', 'long45', 'long60']);
    expect(t([...dev, game('geoda', 5, { source: 'device', tool: 'eeg', start_time: at(2026, 11, 3) })])).toContain('bothBands');
    expect(state(ctx(dev), 'controlHour')).toMatchObject({ have: 6, need: 60, measure: 'min' });
  });

  it('reads a day score from the device sessions of that day', () => {
    // a week of long, calm device sessions: commitment 70, performance 30 at a mean activity of 20 %
    const week = daily(7, 2026, 11, 2, { source: 'device', played_sec: 900, activity_avg_pct: 25, reliable_pct: 100 });
    const s = historyStats(week);
    expect(s.device.bestDay).toBe(100);
    expect(unlocked(ctx(week))).toEqual(expect.arrayContaining(['day85', 'day100']));
    // the same on the simulator counts nothing
    expect(historyStats(daily(7, 2026, 11, 2, { played_sec: 900, activity_avg_pct: 25 })).device.bestDay).toBe(0);
  });

  it('gives each game its best, records and stars, and counts them across games', () => {
    const scores = [10, 12, 11, 15, 20];
    const list = scores.map((n, i) => game('geoda', n, { start_time: at(2026, 11, 2 + i) }))
      .concat(game('latarnik', 3, { start_time: at(2026, 11, 10) }));
    const s = evaluate(ctx(list));
    const geoda = s.games.find(g => g.id === 'geoda')!;
    expect(geoda).toMatchObject({ sessions: 5, best: 20, records: 3, stars: 3, unit: 'pkt', lastAt: at(2026, 11, 6) });
    expect(s.games.find(g => g.id === 'latarnik')).toMatchObject({ sessions: 1, best: 3, records: 0, stars: 1 });
    expect(starsOf({ sessions: 4, records: 3 })).toBe(1);   // a star needs the one before it
    expect(starsOf({ sessions: 9, records: 2 })).toBe(2);
    expect(state(ctx(list), 'stars10')).toMatchObject({ have: 4, need: 10 });
    expect(state(ctx(list), 'records5')).toMatchObject({ have: 3, need: 5 });
    expect(state(ctx(list), 'explore3')).toMatchObject({ have: 2, need: 3 });
    expect(state(ctx(list), 'sections')).toMatchObject({ have: 2, need: KINDS.filter(k => ARCADE.some(a => a.kind === k)).length });
    expect(s.points).toBe(s.states.filter(x => x.unlocked).reduce((p, x) => p + TIER_POINTS[x.tier], 0) + 4 * STAR_POINTS);
  });

  it('hides the secret ones until a session at their moment', () => {
    const list = [
      result({ start_time: at(2026, 11, 3, 5, 30) }),     // dawn
      result({ start_time: at(2026, 11, 4, 23, 10) }),    // vigil
      result({ start_time: at(2026, 11, 8, 10) }),        // a Sunday
      result({ start_time: at(2026, 12, 25, 9) }),        // Christmas
      result({ start_time: at(2026, 4, 5, 8) }),          // Easter Sunday 2026
    ];
    expect(unlocked(ctx(list))).toEqual(expect.arrayContaining(['dawn', 'vigil', 'lordsDay', 'christmas', 'easter']));
    const plain = unlocked(ctx([result({ start_time: at(2026, 11, 3, 12) })]));
    for (const id of ['dawn', 'vigil', 'lordsDay', 'christmas', 'easter']) expect(plain).not.toContain(id);
    expect(evaluate(ctx([])).next.some(s => s.secret)).toBe(false);
  });

  it('reads the app events: demos, shares, Wiedza, offline, HolyHolyHoly', () => {
    let ev = emptyEvents();
    ev = withEvent(ev, 'demo', 'geoda');
    ev = withEvent(ev, 'share_score');
    ev = withEvent(ev, 'wiedza', 'top');
    ev = withEvent(ev, 'holy', 'holyholyholy');
    ev = withEvent(ev, 'holy', 'holyholyholy3d');
    ev = withEvent(ev, 'offline');
    const ids = unlocked(ctx([], ev));
    expect(ids).toEqual(expect.arrayContaining(['demo1', 'share1', 'shareScore', 'wiedza1', 'holy1', 'holy2', 'offline']));
    expect(ids).not.toContain('shareApp');
    expect(state(ctx([], ev), 'demo10')).toMatchObject({ have: 1, need: 10 });
    expect(state(ctx([], ev), 'share10')).toMatchObject({ have: 1, need: 10 });
  });

  it('counts the collection from the other sections', () => {
    const list = daily(10);
    const s = evaluate(ctx(list));
    const others = s.states.filter(x => x.category !== 'collection' && x.unlocked).length;
    expect(s.states.find(x => x.id === 'ach10')).toMatchObject({ have: Math.min(10, others), need: 10, unlocked: others >= 10 });
  });

  it('picks the next within reach by progress, then the lower tier, then the catalog order', () => {
    const s = evaluate(ctx(daily(2)));
    const next = nextWithinReach(s.states);
    expect(next).toHaveLength(3);
    for (let i = 1; i < next.length; i++) expect(next[i - 1].have / next[i - 1].need).toBeGreaterThanOrEqual(next[i].have / next[i].need);
    expect(next[0].id).toBe('streak3');   // 2 / 3
  });

  it('follows the points with ten levels, the last one open-ended', () => {
    expect(LEVEL_POINTS).toHaveLength(10);
    expect(levelFor(0)).toMatchObject({ n: 1, from: 0 });
    expect(levelFor(LEVEL_POINTS[4])).toMatchObject({ n: 5, name: 'Liście' });
    expect(levelFor(LEVEL_POINTS[9] + 999)).toMatchObject({ n: 10, name: 'Schronienie', to: null });
    expect(LEVEL_POINTS[9]).toBeLessThan(MAX_POINTS / 2);
  });

  it('paces the levels for a player training three times a week', () => {
    // Mon, Wed, Fri at about 19:00, ~12 min, a Mendi; mostly games, a new one now and then; a few films, Wiedza, a share
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const list: TrainingResult[] = [];
    let ev = emptyEvents();
    const played: string[] = [];
    const levelAt = new Map<number, number>();
    const start = new Date(2026, 0, 5);
    for (let day = 0; day < 366; day++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, 19, Math.floor(rnd() * 50));
      const sec = d.getTime() / 1000;
      if ([1, 3, 5].includes(d.getDay())) {
        const week = Math.floor(day / 7);
        const cap = Math.min(ARCADE.length, week < 4 ? 3 + 2 * week : 11 + Math.floor((week - 4) / 3));
        let id = '';
        if (rnd() > 0.25) {
          if (played.length < cap && (rnd() < 0.5 || played.length < 2)) {
            id = ARCADE[played.length].id;
            played.push(id);
            if (played.length <= 3) ev = withEvent(ev, 'demo', id, sec);
          } else id = played[Math.floor(rnd() ** 1.8 * played.length)];
        }
        const r = result({ start_time: sec, source: 'device', device: 'Mendi', played_sec: 600 + Math.floor(rnd() * 300),
          control_sec: 20 + rnd() * Math.min(200, 40 + day / 3), activity_avg_pct: 6 + rnd() * 8, reliable_pct: 90 + rnd() * 8 });
        list.push(id ? { ...r, kind: 'game', game: { id, title: id, score: Math.round(100 * (1 + list.length / 200) * (0.8 + rnd() * 0.4)), unit: 'pkt', best: null, stats: [] } } : r);
        if (day === 2 || day === 9) ev = withEvent(ev, 'wiedza', `w${day}`, sec);
        if (day % 30 === 20) ev = withEvent(ev, 'share_score', undefined, sec);   // now and then, after a good session
      }
      if ([6, 29, 182, 365].includes(day)) levelAt.set(day + 1, evaluate({ trainings: list, events: ev, nowSec: sec + 3600 }).level.n);
    }
    expect(levelAt.get(7)).toBe(3);
    expect(levelAt.get(30)).toBe(5);
    expect(levelAt.get(183)).toBe(8);
    expect(levelAt.get(366)!).toBeLessThan(10);
  });

  it('evaluates 2 000 sessions in well under 50 ms', () => {
    const list: TrainingResult[] = [];
    for (let i = 0; i < 2000; i++) {
      const g = ARCADE[i % ARCADE.length].id;
      list.push(game(g, 50 + (i % 37) * 3, {
        start_time: at(2021, 1, 1, 7 + (i % 14)) + Math.floor(i / 2) * DAY, source: i % 3 ? 'device' : 'simulator',
        tool: i % 5 ? 'fnirs' : 'eeg', played_sec: 300 + (i % 9) * 120, control_sec: (i % 50) * 2, activity_avg_pct: 4 + (i % 11), reliable_pct: 85 + (i % 15),
      }));
    }
    evaluate(ctx(list));   // warm the JIT
    const t0 = performance.now();
    const s = evaluate(ctx(list));
    const ms = performance.now() - t0;
    if (process.env.ACH_TIMING) console.log(`evaluate(2000): ${ms.toFixed(1)} ms`);
    expect(s.unlocked).toBeGreaterThan(40);
    expect(ms).toBeLessThan(50);
  });

  it('tells what a session unlocked', () => {
    const before = daily(9);
    const latest = result({ start_time: at(2026, 11, 11) });
    expect(unlockedBetween(ctx(before), ctx([latest, ...before])).map(a => a.id)).toEqual(['sessions10', 'days10']);
  });
});

describe('the achievement centre', () => {
  it('dates what was earned before it existed, silently, from the session that earned it', async () => {
    const list = daily(10);
    const first = withEvent(emptyEvents(), 'demo', 'geoda', at(2026, 10, 1));
    const db = memoryDb({ [EVENTS_KEY]: first });
    const center = new AchievementCenter(db, () => list);
    const heard = vi.fn();
    center.onChange(heard);
    await center.ready();
    expect(heard).not.toHaveBeenCalled();
    const seen = db.store.get(SEEN_KEY) as Record<string, number>;
    expect(seen.first).toBe(list[0].start_time);
    expect(seen.streak3).toBe(list[2].start_time);
    expect(seen.sessions10).toBe(list[9].start_time);
    expect(seen.demo1).toBe(at(2026, 10, 1));
    const s = center.summary();
    expect(s.states.filter(x => x.unlocked).every(x => typeof x.at === 'number')).toBe(true);
  });

  it('backdates with a bisection over the history', () => {
    const list = daily(30).reverse();   // in any order
    const out = backdate(list, emptyEvents(), ['first', 'days10', 'days30', 'streak14'], at(2026, 12, 4));
    expect(out).toEqual({ first: at(2026, 11, 2), days10: at(2026, 11, 11), days30: at(2026, 12, 1), streak14: at(2026, 11, 15) });
  });

  it('stamps and announces a session\'s and an action\'s new achievements once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 4, 20));
    let list = daily(9);
    const db = memoryDb();
    const center = new AchievementCenter(db, () => list);
    await center.ready();
    const heard = vi.fn();
    center.onChange(heard);
    const latest = result({ start_time: at(2026, 11, 11) });
    const got = await center.afterSession(list, latest);
    expect(got.map(a => a.id)).toEqual(['sessions10', 'days10']);
    expect(heard).toHaveBeenCalled();
    expect((db.store.get(SEEN_KEY) as Record<string, number>).sessions10).toBe(Math.round(Date.now() / 1000));
    list = [latest, ...list];
    expect((await center.note('demo', 'geoda')).map(a => a.id)).toEqual(['demo1', 'ach10']);   // the tenth one, too
    expect(await center.note('demo', 'geoda')).toEqual([]);
    expect((db.store.get(EVENTS_KEY) as AppEvents).counts.demo).toBe(2);
    // a session removed and played again is not celebrated twice
    expect(await center.afterSession(list.slice(1), list[0])).toEqual([]);
  });
});

describe('the medals', () => {
  it('draws every glyph on the page and on a canvas', () => {
    const svg = medalSvg('gold', 'flame');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelectorAll('circle')).toHaveLength(2);
    expect(medalSvg('bronze', 'flame', true).querySelectorAll('circle')).toHaveLength(1);
    if (typeof (globalThis as { Path2D?: unknown }).Path2D === 'undefined') {
      (globalThis as { Path2D?: unknown }).Path2D = class { constructor(readonly d: string) {} };
    }
    const calls: string[] = [];
    const ctx2d = new Proxy({}, {
      get: (_, k: string) => (k in { lineWidth: 1 } ? 1 : (...a: unknown[]) => { calls.push(`${k}(${a.length})`); }),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    for (const g of Object.keys(GLYPHS)) for (const locked of [false, true]) drawMedal(ctx2d, 100, 100, 40, 'silver', g, locked);
    expect(calls.filter(c => c.startsWith('save')).length).toBe(calls.filter(c => c.startsWith('restore')).length);
  });
});

describe('the view', () => {
  const center = (list: TrainingResult[], events = emptyEvents()) => {
    const db = memoryDb({ [EVENTS_KEY]: events });
    return new AchievementCenter(db, () => list);
  };
  const history = (): TrainingResult[] => [
    ...daily(8),
    game('geoda', 10, { start_time: at(2026, 11, 12) }), game('geoda', 14, { start_time: at(2026, 11, 13) }),
    game('latarnik', 4, { start_time: at(2026, 11, 14, 5, 30), source: 'device' }),
  ];

  it('shows the level, what is within reach, the sections and the games, played first', async () => {
    const root = document.createElement('div');
    root.id = 'achRoot';
    document.body.append(root);
    const c = center(history());
    await c.ready();
    const share = vi.fn(), shareApp = vi.fn();
    new AchievementsView(root, c, { share, shareApp }).render();

    expect(root.querySelector('.ach-level')!.textContent).toMatch(/^Poziom \d+ · /);
    expect(root.querySelector('.ach-count')!.textContent).toMatch(/^\d+ z\s73 osiągnięć$/);
    // headings in order: the sections' h2, the tiles' h3
    const heads = [...root.querySelectorAll('h2,h3')].map(x => x.tagName);
    expect(heads[0]).toBe('H2');
    expect(root.querySelectorAll('.ach-within .ach-tile')).toHaveLength(3);
    expect([...root.querySelectorAll('.ach-sec h2')].map(x => x.textContent)).toEqual(['Gry', 'Wytrwałość', 'Trening', 'Odkrywanie', 'Kolekcja']);
    expect(root.querySelectorAll('.ach-nav .chip')).toHaveLength(5);
    expect(root.querySelectorAll('.ach-sec .ach-grid > li')).toHaveLength(73);
    // locked tiles have a progress bar a screen reader can read
    const bar = root.querySelector('.ach-sec [role="progressbar"]')!;
    expect(bar.getAttribute('aria-valuemax')).toBeTruthy();
    expect(bar.getAttribute('aria-valuetext')).toMatch(/^Postęp: /);
    // a secret one earned shows itself; one not earned shows nothing of its condition
    expect(root.querySelector('[data-ach="dawn"] .ach-title')!.textContent).toBe('Przed świtem');
    const hidden = root.querySelector('[data-ach="christmas"]')!;
    expect(hidden.querySelector('.ach-title')!.textContent).toBe('???');
    expect(hidden.textContent).toContain('Ukryte osiągnięcie');
    expect(hidden.textContent).not.toContain('grudnia');
    // the games: the played ones, then the rest behind "Jeszcze nie grane"
    const lines = [...root.querySelectorAll('.ach-games > .ach-glist > li')];
    expect(lines.map(li => li.querySelector('.ach-gname')!.getAttribute('href'))).toEqual(['#gra/geoda', '#gra/latarnik']);
    expect(lines[0].querySelector('.ach-stars')!.getAttribute('aria-label')).toBe('1 z\u00a03 gwiazdek');
    expect(lines[0].querySelector('.ach-gbest')!.textContent).toContain('14');
    const more = root.querySelector('.ach-more')!;
    expect(more.querySelector('summary')!.textContent).toBe(`Jeszcze nie grane (${ARCADE.length - 2})`);
    expect(more.querySelectorAll('a.ach-play')).toHaveLength(ARCADE.length - 2);
    // sharing an achievement and the app
    root.querySelector<HTMLButtonElement>('[data-ach="first"] .ach-share')!.click();
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ id: 'first' }));
    root.querySelector<HTMLButtonElement>('.ach-recommend-btn')!.click();
    expect(shareApp).toHaveBeenCalled();
    // a redraw keeps the games' list open
    (more as HTMLDetailsElement).open = true;
    new AchievementsView(root, c, { share, shareApp }).render();
    expect(root.querySelector<HTMLDetailsElement>('.ach-more')!.open).toBe(true);
  });

  it('makes the small card, the summary block and the toast', async () => {
    const c = center(history());
    await c.ready();
    const card = achievementsCard(c.summary(), 'start');
    expect(card.getAttribute('href')).toBe('#osiagniecia');
    expect(card.textContent).toMatch(/Poziom \d+ · /);
    expect(card.querySelector('.ach-card-next')).not.toBeNull();
    expect(unlockedBlock([], () => undefined)).toBeNull();
    const a = CATALOG_BY_ID.get('first')!;
    const list = c.summary().states.filter(s => s.id === a.id || s.id === 'streak3');
    const onShare = vi.fn();
    const block = unlockedBlock(list, onShare)!;
    expect(block.querySelector('h3')!.textContent).toBe('Nowe osiągnięcia');
    block.querySelector<HTMLButtonElement>('.ach-new-share')!.click();
    expect(onShare).toHaveBeenCalledWith(expect.objectContaining({ id: 'first' }));
    expect(unlockedBlock(list.slice(0, 1), onShare)!.querySelector('h3')!.textContent).toBe('Nowe osiągnięcie');
    const toastEl = document.createElement('div');
    toastEl.id = 'toast';
    document.body.append(toastEl);
    announce(list.slice(0, 1));
    expect(toastEl.textContent).toBe('Nowe osiągnięcie: Pierwszy krok');
    announce(list);
    expect(toastEl.textContent).toBe('Nowe osiągnięcia: Pierwszy krok · Trzy dni z\u00a0rzędu');
  });

  it('writes progress with its unit', () => {
    expect(ratioText({ have: 4, need: 7 })).toBe('4 / 7');
    expect(ratioText({ have: 45, need: 60, measure: 'min' })).toBe('45 / 60 min');
    expect(ratioText({ have: 2.5, need: 5, measure: 'h' })).toBe('2,5 / 5 h');
  });
});
