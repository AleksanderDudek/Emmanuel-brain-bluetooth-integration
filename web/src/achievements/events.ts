/**
 * The app's own moments that achievements read besides the saved sessions (DESIGN.md §19): a share, a demo film watched,
 * a Wiedza article opened, an offline pack downloaded, the installed app, the exercise cards, HolyHolyHoly, the balance
 * trainer.  One small object in IndexedDB's settings store (`achievements:events`): how many times, the first time, and
 * the distinct ids where they matter (which games' films were watched).  Nothing leaves the device.
 */
import type { SessionDB } from '../storage/db';

export type AppEventKind =
  | 'share_app' | 'share_score' | 'share_game' | 'share_achievement'
  | 'demo' | 'wiedza' | 'offline' | 'installed' | 'cards' | 'holy' | 'balance';

export const APP_EVENTS: readonly AppEventKind[] = [
  'share_app', 'share_score', 'share_game', 'share_achievement', 'demo', 'wiedza', 'offline', 'installed', 'cards', 'holy', 'balance',
];

export interface AppEvents {
  /** how many times each happened */
  counts: Partial<Record<AppEventKind, number>>;
  /** the first time (epoch s) */
  first: Partial<Record<AppEventKind, number>>;
  /** distinct ids per kind, where an event names one (a demo's game id); at most 500 each */
  ids: Partial<Record<AppEventKind, string[]>>;
}

export const EVENTS_KEY = 'achievements:events';
/** When each achievement was first seen unlocked (epoch s), by id. */
export const SEEN_KEY = 'achievements:seen';

type Settings = Pick<SessionDB, 'getSetting' | 'setSetting'>;

export const emptyEvents = (): AppEvents => ({ counts: {}, first: {}, ids: {} });

const isKind = (k: unknown): k is AppEventKind => typeof k === 'string' && (APP_EVENTS as readonly string[]).includes(k);

/** A saved log read defensively: unknown kinds and malformed values are dropped. */
export function cleanEvents(v: unknown): AppEvents {
  const out = emptyEvents();
  if (!v || typeof v !== 'object') return out;
  const o = v as Record<string, unknown>;
  for (const part of ['counts', 'first'] as const) {
    const src = o[part];
    if (!src || typeof src !== 'object') continue;
    for (const [k, n] of Object.entries(src)) if (isKind(k) && typeof n === 'number' && Number.isFinite(n) && n >= 0) out[part][k] = n;
  }
  const ids = o.ids;
  if (ids && typeof ids === 'object') {
    for (const [k, list] of Object.entries(ids)) {
      if (isKind(k) && Array.isArray(list)) out.ids[k] = [...new Set(list.filter((x): x is string => typeof x === 'string'))].slice(0, 500);
    }
  }
  return out;
}

/** The log with one more event (pure). */
export function withEvent(ev: AppEvents, kind: AppEventKind, id?: string, nowSec = Date.now() / 1000): AppEvents {
  const next: AppEvents = { counts: { ...ev.counts }, first: { ...ev.first }, ids: { ...ev.ids } };
  next.counts[kind] = (next.counts[kind] ?? 0) + 1;
  next.first[kind] ??= Math.round(nowSec);
  if (id) {
    const list = next.ids[kind] ?? [];
    if (!list.includes(id) && list.length < 500) next.ids[kind] = [...list, id];
  }
  return next;
}

export async function loadEvents(db: Settings): Promise<AppEvents> {
  try {
    return cleanEvents(await db.getSetting<unknown>(EVENTS_KEY));
  } catch {
    return emptyEvents();   // a private window without IndexedDB
  }
}

/**
 * The app's event log in memory, written through to IndexedDB.  `note` returns the log after the event, so the caller
 * can see whether it unlocked an achievement (src/achievements/index.ts `AchievementCenter`).
 */
export class EventLog {
  private ev: AppEvents = emptyEvents();
  private loaded: Promise<void>;

  constructor(private readonly db: Settings) {
    this.loaded = loadEvents(db).then(ev => { this.ev = ev; });
  }

  get value(): AppEvents { return this.ev; }

  ready(): Promise<void> { return this.loaded; }

  async note(kind: AppEventKind, id?: string): Promise<AppEvents> {
    await this.loaded;
    this.ev = withEvent(this.ev, kind, id);
    try {
      await this.db.setSetting(EVENTS_KEY, this.ev);
    } catch (e) {
      console.error(e);
    }
    return this.ev;
  }
}
