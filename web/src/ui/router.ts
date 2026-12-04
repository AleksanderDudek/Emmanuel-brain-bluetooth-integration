/**
 * Hash routes of the app (DESIGN.md §2): seven destinations in the rail, the
 * exercises under Trening and the games under Gry — the arcade games' lobbies
 * (#gra/<id>) and the embedded HolyHolyHoly games, and the exercise cards (#karty,
 * #karty/07, #karty/gra/palce; src/cards), the Wiedza articles (#wiedza, #wiedza/<section>; src/ui/wiedza.ts) and the
 * achievements (#osiagniecia, under Sesje; src/ui/achievements.ts).
 * A few links open a dialog over the current view instead of a view (`overlay`): #napisz and #napisz/discord
 * (writing to the author, DESIGN.md §21), so a link from Discord or an e-mail can open the form.
 * Old links (#balance, #sessions, #monitor) still land where they used to.
 */
import { ARCADE } from '../arcade/registry';

export type ViewId = 'start' | 'trening' | 'focus' | 'balance' | 'karty' | 'gry' | 'arcade' | 'sygnal' | 'sesje' | 'osiagniecia' | 'wiedza' | 'ustawienia';
export type NavId = 'start' | 'trening' | 'gry' | 'sygnal' | 'sesje' | 'wiedza' | 'ustawienia';
export type GameId = 'holyholyholy' | 'holyholyholy3d';

export interface Route {
  view: ViewId;
  nav: NavId;
  /** an embedded game (the full-screen layer over Gry) */
  game: GameId | null;
  /** an arcade game whose lobby is shown */
  arcade: string | null;
  /** the exercise cards' page under #karty (null: their home; "07": a card; "gra/palce": a game's lobby) */
  cards: string | null;
  /** the part of a Wiedza article under #wiedza (null: its top; "emotion": a section; "zrodla": the references) */
  wiedza: string | null;
  hash: string;
}

const LEGACY: Record<string, string> = { balance: 'trening/balance', sessions: 'sesje', monitor: 'sygnal', '': 'start' };
const GAMES: readonly GameId[] = ['holyholyholy', 'holyholyholy3d'];

export function parseRoute(hash: string): Route {
  let h = hash.replace(/^#/, '');
  h = LEGACY[h] ?? h;
  const [head, sub] = h.split('/');
  const none = { game: null, arcade: null, cards: null, wiedza: null };
  if (head === 'trening' && sub === 'focus') return { view: 'focus', nav: 'trening', ...none, hash: h };
  if (head === 'trening' && sub === 'balance') return { view: 'balance', nav: 'trening', ...none, hash: h };
  if (head === 'karty') return { view: 'karty', nav: 'trening', ...none, cards: h.slice('karty/'.length) || null, hash: h };
  // the achievements (DESIGN §19) sit under Sesje in the menu: seven destinations are the most a phone's bar holds
  if (head === 'osiagniecia') return { view: 'osiagniecia', nav: 'sesje', ...none, hash: 'osiagniecia' };
  if (head === 'wiedza') return { view: 'wiedza', nav: 'wiedza', ...none, wiedza: sub || null, hash: sub ? `wiedza/${sub}` : 'wiedza' };
  if (head === 'gra' && GAMES.includes(sub as GameId)) return { view: 'gry', nav: 'gry', ...none, game: sub as GameId, hash: h };
  if (head === 'gra' && ARCADE.some(a => a.id === sub)) return { view: 'arcade', nav: 'gry', ...none, arcade: sub, hash: h };
  if (head === 'start' || head === 'trening' || head === 'gry' || head === 'sygnal' || head === 'sesje' || head === 'ustawienia') {
    return { view: head, nav: head, ...none, hash: head };
  }
  return { view: 'start', nav: 'start', ...none, hash: 'start' };
}

/** Shows one view at a time; calls `onRoute` after every change (also for the first one). */
export class Router {
  current: Route = parseRoute('');
  /**
   * A link that opens a dialog over the current view (true: opened).  The address goes back to the view's own, so
   * reloading the page does not open the dialog again; a first load with such a link shows Start under it.
   */
  overlay: ((raw: string) => boolean) | null = null;

  constructor(private readonly onRoute: (r: Route, prev: Route | null) => void) {
    window.addEventListener('hashchange', () => this.apply());
  }

  start(): void { this.apply(true); }

  go(hash: string): void {
    if (location.hash === `#${hash}`) this.apply();
    else location.hash = hash;
  }

  private apply(first = false): void {
    if (this.overlay?.(location.hash.replace(/^#/, ''))) {
      history.replaceState(null, '', `#${this.current.hash}`);
      if (!first) return;
    }
    const prev = first ? null : this.current;
    const r = parseRoute(location.hash);
    if (`#${r.hash}` !== location.hash) history.replaceState(null, '', `#${r.hash}`);
    this.current = r;
    for (const el of document.querySelectorAll<HTMLElement>('.view')) {
      const on = el.id === `view-${r.view}`;
      if (on && el.hidden) {
        el.hidden = false;
        el.classList.remove('enter');
        void el.offsetWidth;   // restart the reveal animation
        el.classList.add('enter');
      } else if (!on) el.hidden = true;
    }
    for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-nav]')) {
      if (a.dataset.nav === r.nav) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    if (prev && prev.view !== r.view) {
      window.scrollTo({ top: 0 });
      document.getElementById('main')?.focus({ preventScroll: true });
    }
    this.onRoute(r, prev);
  }
}
