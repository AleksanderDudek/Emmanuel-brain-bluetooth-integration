/**
 * Start's "recommend Emmanuel" banner (DESIGN.md §18): a still of the promo film, one line on why sharing helps the one
 * who shares (company in the practice, a free app that grows), one button and ×.  It shows only after a first saved
 * session — a recommendation of an app not yet used is noise — and × or any completed share retires it for good.
 */
import { t } from '../i18n/share';
import { promoMedia } from '../share';
import { h, icon } from './dom';

export class ShareBanner {
  private shown = false;

  constructor(private readonly root: HTMLElement, private readonly actions: { open: () => void; dismiss: () => void }) {}

  render(show: boolean): void {
    if (show === this.shown) return;
    this.shown = show;
    if (!show) {
      this.root.hidden = true;
      this.root.replaceChildren();
      return;
    }
    const poster = promoMedia('story').poster!;
    const img = h('img', { class: 'share-banner-img', src: poster, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.remove(), { once: true });
    this.root.replaceChildren(
      img,
      h('div', { class: 'share-banner-body' },
        h('h2', { class: 'share-banner-title' }, t('share.banner.title')),
        h('p', { class: 'muted' }, t('share.banner.text')),
        h('button', { class: 'btn primary', type: 'button', on: { click: this.actions.open } }, icon('share'), t('share.banner.cta'))),
      h('button', { class: 'btn ghost icon-btn share-banner-x', type: 'button', 'aria-label': t('share.banner.close'), on: { click: this.actions.dismiss } }, icon('close')));
    this.root.hidden = false;
  }
}
