/**
 * The games' demo films (DESIGN.md §20): `public/demos/<lang>/<id>.{mp4,jpg}`, recorded by scripts/record-demos.mjs, and
 * `public/demos/index.json` saying which exist.  Polish players see the Polish film, everyone else the English one;
 * a missing language falls back to the other.  The index is fetched once, the first time a lobby asks; offline it
 * fails and the lobby simply shows no film.
 */
import { lang, type Lang } from '../i18n';

export interface DemoEntry { sec: number; bytes: number }
export type DemoIndex = Partial<Record<string, Record<string, DemoEntry>>>;

export interface Demo {
  id: string;
  /** the film's language (may differ from the page's) */
  lang: string;
  video: string;
  poster: string;
  sec: number;
}

const base = (): string => (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';

/** The film languages to try for a page language, in order. */
export const demoLangs = (l: Lang): string[] => (l === 'pl' ? ['pl', 'en'] : ['en', 'pl']);

/** A game's film for this page's language, from an index (pure). */
export function pickDemo(index: DemoIndex, id: string, l: Lang = lang, root = base()): Demo | null {
  for (const dl of demoLangs(l)) {
    const e = index[dl]?.[id];
    if (e) return { id, lang: dl, video: `${root}demos/${dl}/${id}.mp4`, poster: `${root}demos/${dl}/${id}.jpg`, sec: e.sec };
  }
  return null;
}

let loading: Promise<DemoIndex> | null = null;

/** The index (once per page; a failure is retried on the next call, e.g. back online). */
export function loadDemos(): Promise<DemoIndex> {
  loading ??= fetch(`${base()}demos/index.json`, { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() as Promise<DemoIndex> : {}))
    .catch(() => {
      loading = null;
      return {};
    });
  return loading;
}

/** Test seam. */
export function resetDemos(): void { loading = null; }
