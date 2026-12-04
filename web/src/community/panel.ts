/**
 * Where writing to the author and the supporters' Discord show (DESIGN.md §21):
 *
 * - the "Kontakt i społeczność" card in Ustawienia: the message button, the supporters' Discord (support and join,
 *   or ask for a lost invite) and how many messages wait for the connection;
 * - two lines in every support window: "Napisz wiadomość" beside the author's profiles, and the Discord under the
 *   coffee (the coffee is the way in, so the line sits where the coffee is).
 *
 * Each part shows only when it can work: no relay, no message button; no Discord set up, no Discord line.
 */
import { lang } from '../i18n';
import { t } from '../i18n/community';
import { fill, h, icon } from '../ui/dom';
import { supportSite, supportUrl } from '../ui/support';
import { outboxSize } from './feedback';

export interface CommunityHooks {
  /** opens the message form; null without a relay */
  write: (() => void) | null;
  /** the supporters' Discord; `request` (null without a relay) opens the invite request */
  discord: { request: (() => void) | null } | null;
}

export const NO_COMMUNITY: CommunityHooks = { write: null, discord: null };

const external = { target: '_blank', rel: 'noopener noreferrer' };

/** The supporters' Discord: what it is, how the invite comes, and the request for a lost one. */
function discordBlock(d: NonNullable<CommunityHooks['discord']>, withJoin: boolean): HTMLElement {
  const site = supportSite(lang);
  return h('div', { class: 'community-discord' },
    h('h3', null, icon('chat'), h('span', null, t('dc.title'))),
    h('p', null, t('dc.line')),
    h('p', { class: 'muted' }, t('dc.how', { site })),
    withJoin ? h('a', { class: 'btn primary', href: supportUrl(lang), ...external }, icon('coffee'), h('span', null, t('dc.join'))) : null,
    d.request ? h('p', { class: 'community-lost' }, h('span', null, t('dc.lost')),
      h('button', { class: 'btn ghost', type: 'button', 'data-community': 'request', on: { click: d.request } }, t('dc.request'))) : null);
}

/** The card in Ustawienia; hidden when there is nothing to offer. */
export class CommunityCard {
  constructor(private readonly root: HTMLElement, private readonly hooks: CommunityHooks) {}

  render(): void {
    const { write, discord } = this.hooks;
    this.root.hidden = !write && !discord;
    if (this.root.hidden) return;
    const waiting = outboxSize();
    fill(this.root,
      h('div', { class: 'card-head' }, t('cm.title')),
      write ? h('div', { class: 'community-write' },
        h('p', null, t('cm.writeLine')),
        h('button', { class: 'btn primary', type: 'button', 'data-community': 'write', on: { click: write } }, icon('mail'), h('span', null, t('cm.write'))),
        waiting ? h('p', { class: 'muted community-queue', role: 'status' }, t('cm.queue', { n: waiting })) : null) : null,
      discord ? discordBlock(discord, true) : null);
  }
}

/** The support window's lines: [beside the author's profiles, under the coffee]. */
export function supportLines(hooks: CommunityHooks): { contact: HTMLElement | null; discord: HTMLElement | null } {
  return {
    // no data-contact: those mark the three profiles (the smoke test counts them)
    contact: hooks.write ? h('button', { class: 'btn contact-write', type: 'button', on: { click: hooks.write } }, icon('mail'), h('span', null, t('cm.write'))) : null,
    discord: hooks.discord ? h('div', { class: 'support-discord' },
      h('p', null, icon('chat'), h('span', null, `${t('dc.line')} ${t('dc.how', { site: supportSite(lang) })}`)),
      hooks.discord.request ? h('p', { class: 'support-discord-lost' }, h('span', null, t('dc.lost')),
        h('button', { class: 'btn ghost', type: 'button', on: { click: hooks.discord.request } }, t('dc.request'))) : null) : null,
  };
}
