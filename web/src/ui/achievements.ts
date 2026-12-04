/**
 * Osiągnięcia (#osiagniecia, DESIGN.md §19): the level, the count, the next achievements within reach, then the
 * sections — games (each game's best, sessions and stars), consistency, training, discovery, the collection.
 * Also the small cards on Start and Sesje, the block on a session's summary and the toast for an unlock.
 *
 * STUB — filled in by the achievements builder (round 27).
 */
import type { AchievementCenter } from '../achievements';
import type { AchState, AchSummary, Achievement } from '../achievements/types';
import { h, toast } from './dom';

export interface AchievementActions {
  /** open the share dialog for an unlocked achievement */
  share: (a: Achievement) => void;
  /** open the share dialog for the app */
  shareApp: () => void;
}

export class AchievementsView {
  constructor(private readonly root: HTMLElement, private readonly center: AchievementCenter, private readonly actions: AchievementActions) {}

  /** Draw the view (the route opened it, or the state changed while it is open). */
  render(): void {
    const s = this.center.summary();
    this.root.replaceChildren(h('p', { class: 'muted' }, `${s.unlocked} / ${s.total}`));
    void this.actions;
  }
}

/** The small card on Start ("Dziś") and at the top of Sesje: the level, the count, the next one within reach. */
export function achievementsCard(s: AchSummary, where: 'start' | 'sesje'): HTMLElement {
  return h('a', { class: `card ach-card ach-card-${where}`, href: '#osiagniecia' }, `${s.unlocked} / ${s.total}`);
}

/** What a session unlocked, for its summary (null when nothing). */
export function unlockedBlock(list: readonly Achievement[], onShare: (a: Achievement) => void): HTMLElement | null {
  if (!list.length) return null;
  return h('div', { class: 'ach-unlocked' }, list.map(a => h('div', { class: 'milestone' }, a.title,
    h('button', { class: 'btn ghost', type: 'button', on: { click: () => onShare(a) } }, '↗'))));
}

/** An unlock outside a session: one toast. */
export function announce(list: readonly Achievement[]): void {
  if (list.length) toast(list.map(a => a.title).join(' · '));
}

export type { AchState };
