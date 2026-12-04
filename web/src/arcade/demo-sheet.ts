/**
 * A game's demo film before playing it (DESIGN.md §20): the lobby's "Zobacz, jak się gra" opens a sheet with the film
 * (muted, looping, `playsinline`), one honest line on what it shows (the headband's simulator), what the band drives in
 * this game in focus and in calm, "Graj" and "Udostępnij grę".
 */
import { lang } from '../i18n';
import { t } from '../i18n/share';
import { h, icon } from '../ui/dom';
import type { Demo } from '../share/demos';
import type { ArcadeEntry } from './registry';

export interface DemoActions {
  /** start the game (the lobby's "Graj"), or null when it cannot start yet */
  play: (() => void) | null;
  share: () => void;
}

export class DemoSheet {
  private dlg: HTMLDialogElement | null = null;

  open(entry: ArcadeEntry, demo: Demo, actions: DemoActions): void {
    this.dlg ??= this.make();
    const dlg = this.dlg;
    const title = entry.title.replace(/­/g, '');
    const video = h('video', {
      class: 'demo-video', src: demo.video, poster: demo.poster, muted: '', loop: '', autoplay: '', playsinline: '', controls: '',
      preload: 'auto', 'aria-label': t('demo.title', { title }),
    });
    video.muted = true;
    const close = () => dlg.close();
    dlg.replaceChildren(h('div', { class: 'demo-box' },
      h('div', { class: 'demo-frame' }, video),
      h('div', { class: 'demo-side' },
        h('header', { class: 'demo-head' },
          h('h2', { id: 'demoTitle' }, t('demo.title', { title })),
          h('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': t('demo.close'), on: { click: close } }, icon('close'))),
        h('p', { class: 'muted' }, t('demo.sim')),
        h('ul', { class: 'tips demo-brain' },
          h('li', null, t('demo.focus', { text: entry.brain.focus })),
          h('li', null, t('demo.rest', { text: entry.brain.rest }))),
        demo.lang !== lang ? h('p', { class: 'muted demo-lang' }, t('demo.langNote')) : null,
        h('div', { class: 'row demo-actions' },
          actions.play ? h('button', { class: 'btn primary big', type: 'button', on: { click: () => { close(); actions.play!(); } } }, icon('play'), t('demo.play')) : null,
          h('button', { class: 'btn big', type: 'button', on: { click: () => { close(); actions.share(); } } }, icon('share'), t('demo.share'))))));
    dlg.setAttribute('aria-labelledby', 'demoTitle');
    if (!dlg.open) dlg.showModal();
    void video.play().catch(() => { /* autoplay refused: the controls are there */ });
  }

  private make(): HTMLDialogElement {
    const dlg = h('dialog', { class: 'demo-sheet' });
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    // a closed sheet stops the film and lets go of it
    dlg.addEventListener('close', () => {
      const v = dlg.querySelector('video');
      if (v) {
        v.pause();
        v.removeAttribute('src');
        v.load();
      }
    });
    document.body.append(dlg);
    return dlg;
  }
}
