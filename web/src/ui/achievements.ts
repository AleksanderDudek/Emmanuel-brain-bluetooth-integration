/**
 * Osiągnięcia (#osiagniecia, DESIGN.md §19): the level, the count, the next achievements within reach, then the
 * sections — games (each game's best, sessions and stars), consistency, training, discovery, the collection.
 * Also the small cards on Start and Sesje, the block on a session's summary and the toast for an unlock.
 */
import type { AchievementCenter } from '../achievements';
import { glyphSvg, medalSvg } from '../achievements/medal';
import { ACH_CATEGORIES, type AchCategory, type AchState, type AchSummary, type Achievement, type GameRecord, type Level } from '../achievements/types';
import { arcadeEntry } from '../arcade/registry';
import { fmtDate, fmtNum } from '../i18n';
import { t, type AchKey } from '../i18n/achievements';
import { h, toast } from './dom';

export interface AchievementActions {
  /** open the share dialog for an unlocked achievement */
  share: (a: Achievement) => void;
  /** open the share dialog for the app */
  shareApp: () => void;
}

// ── pieces ────────────────────────────────────────────────────────

/** The units of the measured progress: the same symbols in every language. */
const UNIT: Readonly<Record<NonNullable<AchState['measure']>, string>> = { h: 'h', min: 'min', sec: 's' };

function amounts(s: Pick<AchState, 'have' | 'need' | 'measure'>): { have: string; need: string } {
  return { have: fmtNum(s.have, s.measure === 'h' && s.have % 1 ? 1 : 0), need: fmtNum(s.need) };
}

/** "4 / 7", "45 / 60 min", "2,5 / 5 h", "40 / 60 s". */
export function ratioText(s: Pick<AchState, 'have' | 'need' | 'measure'>): string {
  const text = t('v.ratio', amounts(s));
  return s.measure ? `${text}\u00a0${UNIT[s.measure]}` : text;
}

/** The same for a screen reader: "Postęp: 45 z 60 min". */
function progressText(s: Pick<AchState, 'have' | 'need' | 'measure'>): string {
  const text = t('v.progress', amounts(s));
  return s.measure ? `${text}\u00a0${UNIT[s.measure]}` : text;
}

const pct = (have: number, need: number): number => (need > 0 ? Math.max(0, Math.min(100, Math.round((100 * have) / need))) : 0);

/** A progress bar: a real progressbar, or a picture of one where the text beside it already says it (`label` null). */
function bar(s: AchState, label: string | null): HTMLElement {
  const fill = h('i');
  fill.style.width = `${pct(s.have, s.need)}%`;
  const attrs: Record<string, unknown> = label === null ? { class: 'ach-bar', 'aria-hidden': 'true' } : {
    class: 'ach-bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': s.need, 'aria-valuenow': s.have,
    'aria-valuetext': progressText(s),
  };
  return h('div', attrs, fill);
}

/** A level as a ring (the `.ring` of the day score): the number inside, the way to the next level around. */
function levelRing(l: Level, cls: string): HTMLElement {
  const ring = h('div', { class: `ring ach-ring ${cls}`, role: 'img', 'aria-label': t('v.levelAria', { n: l.n, name: l.name, points: l.points }) },
    h('b', null, String(l.n)));
  ring.style.setProperty('--p', String(l.to === null ? 100 : pct(l.points - l.from, l.to - l.from)));
  return ring;
}

const earnedText = (s: AchState): string =>
  s.at ? t('v.earned', { date: fmtDate(s.at * 1000, { day: 'numeric', month: 'long', year: 'numeric' }) }) : t('v.earlier');

/** One achievement: its medal, title and line, then the date and a share button, or the way to it. */
function tile(s: AchState, share: ((a: Achievement) => void) | null, row = false): HTMLLIElement {
  const hidden = !!s.secret && !s.unlocked;
  const title = hidden ? '???' : s.title;
  const body = h('div', { class: 'ach-body' },
    h('h3', { class: 'ach-title' }, title),
    h('p', { class: 'ach-text' }, hidden ? t('v.secret') : s.text),
    h('span', { class: 'sr-only' }, `${t(`tier.${s.tier}` as AchKey)}. ${s.unlocked ? earnedText(s) : t('v.locked')}.`));
  const li = h('li', { class: `ach-tile tier-${s.tier}${s.unlocked ? ' is-on' : ' is-off'}${hidden ? ' is-secret' : ''}${row ? ' is-row' : ''}`, 'data-ach': s.id },
    h('span', { class: 'ach-medal' }, medalSvg(s.tier, hidden ? 'secret' : s.glyph, !s.unlocked)), body);
  if (s.unlocked) {
    body.append(h('p', { class: 'ach-date', 'aria-hidden': 'true' }, earnedText(s)));
    if (share) {
      li.append(h('button', {
        class: 'icon-btn ach-share', type: 'button', title: t('v.share'), 'aria-label': t('v.shareAria', { title: s.title }),
        'data-focus': `share:${s.id}`, on: { click: () => share(s) },
      }, glyphSvg('share')));
    }
  } else if (!hidden) {
    body.append(h('div', { class: 'ach-progress' }, bar(s, s.title), h('span', { class: 'ach-ratio', 'aria-hidden': 'true' }, ratioText(s))));
  }
  return li;
}

function stars(n: number): HTMLElement {
  return h('span', { class: 'ach-stars', role: 'img', 'aria-label': t('v.starsAria', { n }) },
    [1, 2, 3].map(i => h('span', { class: i <= n ? 'on' : 'off', 'aria-hidden': 'true' }, '★')));
}

/** A game's line: its picture, title, best, sessions and stars; a game not played yet offers "Zagraj". */
function gameRow(g: GameRecord): HTMLLIElement {
  const art = h('span', { class: `ach-gart ${arcadeEntry(g.id)?.art ?? ''}`, 'aria-hidden': 'true' });
  if (!g.sessions) {
    return h('li', { class: 'ach-grow is-new' }, art, h('span', { class: 'ach-gname' }, g.title),
      h('a', { class: 'btn ghost ach-play', href: `#gra/${g.id}`, 'aria-label': t('v.playAria', { title: g.title }) }, t('v.play')));
  }
  return h('li', { class: 'ach-grow' }, art,
    h('a', { class: 'ach-gname', href: `#gra/${g.id}` }, g.title),
    h('span', { class: 'ach-gbest' }, h('span', { class: 'ach-glabel' }, t('v.col.best')), ' ',
      g.best === null ? t('v.noBest') : [h('b', null, fmtNum(g.best)), ` ${g.unit}`]),
    h('span', { class: 'ach-gses' }, t('v.sessionsN', { n: g.sessions })),
    stars(g.stars));
}

function gamesList(games: readonly GameRecord[], open: boolean): HTMLElement {
  const played = games.filter(g => g.sessions > 0);
  const rest = games.filter(g => !g.sessions);
  const head = h('div', { class: 'ach-ghead', 'aria-hidden': 'true' },
    h('span'), h('span', null, t('v.col.game')), h('span', null, t('v.col.best')), h('span', null, t('v.col.sessions')), h('span', null, t('v.col.stars')));
  const more = rest.length
    ? h('details', { class: 'ach-more', open: open || !played.length ? '' : null },
      h('summary', { class: 'ach-more-sum' }, t('v.notPlayed', { n: rest.length })),
      h('ul', { class: 'ach-glist' }, rest.map(gameRow)))
    : null;
  return h('div', { class: 'card ach-games' }, played.length ? [head, h('ul', { class: 'ach-glist' }, played.map(gameRow))] : null, more);
}

function section(cat: AchCategory, s: AchSummary, share: (a: Achievement) => void, gamesOpen: boolean): HTMLElement {
  const list = s.states.filter(x => x.category === cat);
  const done = list.filter(x => x.unlocked).length;
  return h('section', { class: 'ach-sec', id: `ach-sec-${cat}`, 'aria-labelledby': `ach-h-${cat}` },
    h('div', { class: 'ach-sec-head' },
      h('h2', { class: 'ach-h', id: `ach-h-${cat}` }, t(`cat.${cat}` as AchKey)),
      h('span', { class: 'ach-sec-n' }, t('v.ratio', { have: done, need: list.length }))),
    h('p', { class: 'ach-note' }, t(`note.${cat}` as AchKey)),
    cat === 'games' ? gamesList(s.games, gamesOpen) : null,
    h('ul', { class: 'ach-grid' }, list.map(x => tile(x, share))));
}

// ── the view ──────────────────────────────────────────────────────

const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class AchievementsView {
  constructor(private readonly root: HTMLElement, private readonly center: AchievementCenter, private readonly actions: AchievementActions) {}

  /** Draw the view (the route opened it, or the state changed while it is open). */
  render(): void {
    const s = this.center.summary();
    // a redraw while open keeps what the player had open and focused
    const gamesOpen = this.root.querySelector<HTMLDetailsElement>('.ach-more')?.open ?? false;
    const focused = (document.activeElement as HTMLElement | null)?.closest?.('#achRoot [data-focus]')?.getAttribute('data-focus') ?? null;
    const l = s.level;
    const head = h('section', { class: 'card ach-head', 'aria-label': t('v.level', { n: l.n, name: l.name }) },
      levelRing(l, 'ach-ring-big'),
      h('div', { class: 'ach-head-text' },
        h('p', { class: 'ach-level' }, t('v.level', { n: l.n, name: l.name })),
        h('p', { class: 'ach-points' }, h('b', null, t('v.points', { n: l.points })), ' · ',
          l.to === null ? t('v.top') : t('v.toNext', { n: l.to - l.points, next: l.n + 1 })),
        h('p', { class: 'ach-count' }, t('v.count', { have: s.unlocked, n: s.total })),
        h('p', { class: 'ach-seed' }, t('v.seed'))));
    const within = h('section', { class: 'ach-within', 'aria-labelledby': 'ach-h-next' },
      h('h2', { class: 'ach-h', id: 'ach-h-next' }, t('v.within')),
      s.next.length ? h('ul', { class: 'ach-grid ach-next' }, s.next.map(x => tile(x, null, true))) : h('p', { class: 'ach-note' }, t('v.withinNone')));
    const nav = h('nav', { class: 'games-nav ach-nav', 'aria-label': t('v.nav') }, ACH_CATEGORIES.map(c => {
      const list = s.states.filter(x => x.category === c);
      return h('button', {
        class: 'chip', type: 'button', 'data-focus': `nav:${c}`,
        on: { click: () => this.root.querySelector(`#ach-sec-${c}`)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }) },
      }, t(`cat.${c}` as AchKey), h('span', { class: 'ach-chip-n' }, `${list.filter(x => x.unlocked).length}/${list.length}`));
    }));
    const recommend = h('section', { class: 'card ach-recommend' },
      h('p', null, t('v.shareAppText')),
      h('button', { class: 'btn ach-recommend-btn', type: 'button', 'data-focus': 'shareApp', on: { click: () => this.actions.shareApp() } },
        glyphSvg('share'), t('v.shareApp')));
    this.root.replaceChildren(head, within, nav, ...ACH_CATEGORIES.map(c => section(c, s, this.actions.share, gamesOpen)), recommend);
    if (focused) this.root.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }
}

/** The small card on Start ("Dziś") and at the top of Sesje: the level, the count, the next one within reach. */
export function achievementsCard(s: AchSummary, where: 'start' | 'sesje'): HTMLElement {
  const next = s.next[0];
  const l = s.level;
  return h('a', { class: `card ach-card ach-card-${where}`, href: '#osiagniecia' },
    levelRing(l, 'ach-ring-small'),
    h('span', { class: 'ach-card-text' },
      h('span', { class: 'ach-card-eyebrow' }, t('v.card'), h('span', { class: 'ach-card-count' }, t('v.ratio', { have: s.unlocked, need: s.total }))),
      h('span', { class: 'ach-card-level' }, t('v.level', { n: l.n, name: l.name })),
      next ? h('span', { class: 'ach-card-next' },
        h('span', { class: 'ach-card-next-line' }, h('span', { class: 'ach-card-next-title' }, t('v.cardNext', { title: next.title })),
          h('span', { class: 'ach-ratio' }, ratioText(next))),
        bar(next, null)) : null),
    h('span', { class: 'ach-card-go', 'aria-hidden': 'true' }, '→'));
}

let blockId = 0;

/** What a session unlocked, for its summary (null when nothing). */
export function unlockedBlock(list: readonly Achievement[], onShare: (a: Achievement) => void): HTMLElement | null {
  if (!list.length) return null;
  const id = `ach-new-${++blockId}`;
  return h('section', { class: 'ach-unlocked', 'aria-labelledby': id },
    h('h3', { class: 'ach-unlocked-h', id }, list.length > 1 ? t('v.newMany') : t('v.new')),
    h('ul', { class: 'ach-new-list' }, list.map((a, i) => {
      const li = h('li', { class: `ach-new tier-${a.tier}` },
        h('span', { class: 'ach-medal' }, medalSvg(a.tier, a.glyph)),
        h('div', { class: 'ach-body' },
          h('p', { class: 'ach-title' }, a.title),
          h('p', { class: 'ach-text' }, a.text),
          h('span', { class: 'sr-only' }, `${t(`tier.${a.tier}` as AchKey)}.`)),
        h('button', { class: 'btn ach-new-share', type: 'button', 'aria-label': t('v.shareAria', { title: a.title }), on: { click: () => onShare(a) } },
          glyphSvg('share'), t('v.share')));
      li.style.setProperty('--i', String(i));
      return li;
    })));
}

/** An unlock outside a session: one toast. */
export function announce(list: readonly Achievement[]): void {
  if (!list.length) return;
  toast(list.length === 1 ? t('v.toast', { title: list[0].title }) : t('v.toastMany', { titles: list.map(a => a.title).join(' · ') }));
}

export type { AchState };
