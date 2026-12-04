/**
 * The "Napisz do autora" dialog and the supporters' invite request (DESIGN.md §21).  One form, two modes:
 *
 * - **feedback**: what about (idea, bug, question, kind word, other), the message, a name and an e-mail if a reply is
 *   wanted, and the technical details, attached only when ticked (on by itself for a bug) and shown before sending;
 * - **discord**: the name or e-mail the support was paid with, an e-mail for the invite, a Discord username and a note.
 *
 * Sending: a draft survives a closed dialog (session storage); without a connection the message waits in the outbox
 * and goes when the connection is back; a hidden field and the time on the form keep bots out at the relay.
 */
import { lang } from '../i18n';
import { t, type CommunityKey } from '../i18n/community';
import { h, icon } from '../ui/dom';
import { relayUrl } from './config';
import {
  emptyDraft, enqueue, FORM_KINDS, loadDraft, MAX, MIN_DWELL_MS, payload, problems, saveDraft, send, techDetails,
  type Draft, type DetailsContext, type FeedbackMode, type Fetcher, type FormKind, type Problem,
} from './feedback';

export interface FeedbackHost {
  /** the page's state for the technical details */
  context: () => Omit<DetailsContext, 'lang'>;
  /** a message was kept for later, or sent: the cards that count the outbox redraw */
  changed?: () => void;
  fetcher?: Fetcher;
}

const PROBLEM_TEXT: Readonly<Record<Problem, CommunityKey>> = {
  message: 'fb.err.message', email: 'fb.err.email', payer: 'fb.err.payer', emailNeeded: 'fb.err.emailNeeded',
};
const PROBLEM_FIELD: Readonly<Record<Problem, string>> = { message: 'message', email: 'email', payer: 'payer', emailNeeded: 'email' };

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class FeedbackDialog {
  private dlg: HTMLDialogElement | null = null;
  private mode: FeedbackMode = 'feedback';
  private draft: Draft = emptyDraft();
  private openedAt = 0;
  private busy = false;
  /** the sender changed the details box themselves: a change of kind no longer ticks it */
  private detailsTouched = false;

  constructor(private readonly host: FeedbackHost) {}

  get isOpen(): boolean { return !!this.dlg?.open; }

  open(mode: FeedbackMode = 'feedback', kind?: FormKind): void {
    this.dlg ??= this.make();
    // a message on its way: the dialog shows it going, whichever link asked to open it
    if (this.busy) {
      if (!this.dlg.open) this.dlg.showModal();
      return;
    }
    this.mode = mode;
    this.draft = loadDraft(mode) ?? emptyDraft(mode === 'discord' ? 'discord' : kind ?? 'idea');
    if (mode === 'feedback' && kind && kind !== this.draft.kind) this.setKind(kind, false);
    this.detailsTouched = false;
    this.openedAt = performance.now();
    this.renderForm();
    if (!this.dlg.open) this.dlg.showModal();
    this.dlg.querySelector<HTMLElement>(mode === 'discord' ? '[name="payer"]' : '[name="message"]')?.focus();
  }

  close(): void { this.dlg?.close(); }

  private make(): HTMLDialogElement {
    const dlg = h('dialog', { class: 'fb-dialog', 'aria-labelledby': 'fbTitle' });
    // a tap on the backdrop closes; a text selection dragged out of the form and let go there does not
    let downOnBackdrop = false;
    dlg.addEventListener('pointerdown', e => { downOnBackdrop = e.target === dlg; });
    dlg.addEventListener('click', e => {
      if (e.target === dlg && downOnBackdrop) dlg.close();
      downOnBackdrop = false;
    });
    document.body.append(dlg);
    return dlg;
  }

  private setKind(kind: FormKind, render = true): void {
    this.draft.kind = kind;
    if (!this.detailsTouched) this.draft.withDetails = kind === 'bug';
    if (render) {
      const box = this.dlg?.querySelector<HTMLInputElement>('[name="withDetails"]');
      if (box) box.checked = this.draft.withDetails;
      const ta = this.dlg?.querySelector<HTMLTextAreaElement>('[name="message"]');
      if (ta) ta.placeholder = t(`fb.ph.${kind}` as CommunityKey);
    }
    saveDraft(this.mode, this.draft);
  }

  private details(): Record<string, string> {
    return techDetails({ ...this.host.context(), lang });
  }

  // ── the form ──────────────────────────────────────────────────────

  private renderForm(): void {
    const dlg = this.dlg!;
    const d = this.draft;
    const discord = this.mode === 'discord';
    const field = (name: keyof Draft, label: string, input: HTMLInputElement | HTMLTextAreaElement, hint?: string, optional = false) => {
      const id = `fb-${name}`;
      input.id = id;
      input.name = name;
      input.addEventListener('input', () => {
        (d[name] as string) = input.value;
        input.removeAttribute('aria-invalid');
        saveDraft(this.mode, d);
        if (name === 'message') this.renderCount();
      });
      const hintId = hint ? `${id}-hint` : null;
      if (hintId) input.setAttribute('aria-describedby', `${hintId} ${id}-err`);
      else input.setAttribute('aria-describedby', `${id}-err`);
      return h('div', { class: 'fb-field', 'data-field': name },
        h('label', { for: id }, label, optional ? h('span', { class: 'fb-opt' }, ` · ${t('fb.optional')}`) : null),
        input,
        hint ? h('p', { class: 'fb-hint', id: hintId }, hint) : null,
        h('p', { class: 'fb-err', id: `${id}-err`, hidden: '' }));
    };
    const text = (name: 'name' | 'email' | 'payer' | 'discordUser', max: number, type = 'text', autocomplete = 'off') =>
      h('input', { type, maxlength: String(max), value: d[name], autocomplete, spellcheck: 'false' }) as HTMLInputElement;
    const message = h('textarea', {
      rows: discord ? '3' : '6', maxlength: String(MAX.message),
      placeholder: discord ? '' : t(`fb.ph.${d.kind as FormKind}` as CommunityKey),
    }) as HTMLTextAreaElement;
    message.value = d.message;

    const kinds = discord ? null : h('fieldset', { class: 'fb-kinds' },
      h('legend', null, t('fb.kind')),
      FORM_KINDS.map(k => {
        const input = h('input', { type: 'radio', name: 'fbKind', value: k }) as HTMLInputElement;
        input.checked = d.kind === k;
        input.addEventListener('change', () => { if (input.checked) this.setKind(k); });
        return h('label', { class: 'fb-kind' }, input, h('span', null, t(`fb.kind.${k}` as CommunityKey)));
      }));

    const detailsBox = h('input', { type: 'checkbox', name: 'withDetails' }) as HTMLInputElement;
    detailsBox.checked = d.withDetails;
    detailsBox.addEventListener('change', () => {
      this.detailsTouched = true;
      d.withDetails = detailsBox.checked;
      saveDraft(this.mode, d);
    });
    const preview = h('pre', { class: 'fb-preview' });
    const peek = h('details', { class: 'fb-peek' }, h('summary', null, t('fb.detailsHint')), preview);
    // the details as they are when the sender looks (the view and the band may change while the dialog is closed)
    peek.addEventListener('toggle', () => {
      if (peek.open) preview.textContent = Object.entries(this.details()).map(([k, v]) => `${k}: ${v}`).join('\n');
    });

    const form = h('form', { class: 'fb-form', novalidate: '' },
      kinds,
      discord ? field('payer', t('dc.payer'), text('payer', MAX.payer)) : null,
      discord ? field('email', t('dc.email'), text('email', MAX.email, 'email', 'email')) : null,
      discord ? field('discordUser', t('dc.user'), text('discordUser', MAX.discordUser), undefined, true) : null,
      field('message', discord ? t('dc.note') : t('fb.message'), message, undefined, discord),
      discord ? null : h('p', { class: 'fb-count' }),
      discord ? null : h('div', { class: 'fb-row' },
        field('name', t('fb.name'), text('name', MAX.name, 'text', 'given-name'), undefined, true),
        field('email', t('fb.email'), text('email', MAX.email, 'email', 'email'), t('fb.emailHint'), true)),
      discord ? null : h('div', { class: 'fb-details' },
        h('label', { class: 'fb-check' }, detailsBox, h('span', null, t('fb.details'))), peek),
      // a field people never see: a bot that fills every field gives itself away (the relay drops it quietly).
      // Its name means nothing to a browser's autofill, which would otherwise fill a "website" for a person.
      h('div', { class: 'fb-hp', 'aria-hidden': 'true' },
        h('label', null, t('fb.hp'), h('input', { type: 'text', name: 'fb_x7', tabindex: '-1', autocomplete: 'off', 'data-1p-ignore': '', 'data-lpignore': 'true' }))),
      h('p', { class: 'fb-privacy' }, t('fb.privacy')),
      h('p', { class: 'fb-status', role: 'alert', hidden: '' }),
      h('div', { class: 'fb-actions' },
        h('button', { class: 'btn primary big fb-send', type: 'submit' }, icon('mail'), h('span', null, discord ? t('dc.send') : t('fb.send')))));
    form.addEventListener('submit', e => {
      e.preventDefault();
      void this.submit(form);
    });

    dlg.replaceChildren(h('div', { class: 'fb-box' },
      h('header', { class: 'fb-head' },
        h('h2', { id: 'fbTitle' }, discord ? t('dc.reqTitle') : t('fb.title')),
        h('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': t('fb.close'), on: { click: () => this.close() } }, icon('close'))),
      h('p', { class: 'muted fb-lead' }, discord ? t('dc.reqLead') : t('fb.lead')),
      form));
    this.renderCount();
  }

  private renderCount(): void {
    const el = this.dlg?.querySelector<HTMLElement>('.fb-count');
    if (el) el.textContent = t('fb.count', { n: [...this.draft.message].length, max: MAX.message });
  }

  private status(text: string | null): void {
    const el = this.dlg?.querySelector<HTMLElement>('.fb-status');
    if (!el) return;
    el.textContent = text ?? '';
    el.hidden = !text;
  }

  private showProblems(list: Problem[]): void {
    for (const el of this.dlg!.querySelectorAll<HTMLElement>('.fb-err')) { el.hidden = true; el.textContent = ''; }
    for (const p of list) {
      const box = this.dlg!.querySelector<HTMLElement>(`.fb-field[data-field="${PROBLEM_FIELD[p]}"]`);
      const err = box?.querySelector<HTMLElement>('.fb-err');
      if (err) { err.textContent = t(PROBLEM_TEXT[p]); err.hidden = false; }
      box?.querySelector('input, textarea')?.setAttribute('aria-invalid', 'true');
    }
    if (list.length) this.dlg!.querySelector<HTMLElement>(`.fb-field[data-field="${PROBLEM_FIELD[list[0]]}"] :is(input, textarea)`)?.focus();
  }

  private async submit(form: HTMLFormElement): Promise<void> {
    if (this.busy) return;
    // this form's own mode and draft: the dialog cannot switch while the message goes (open() waits), but a
    // late answer must still clear what was sent
    const mode = this.mode, draft = this.draft;
    const list = problems(draft);
    this.showProblems(list);
    if (list.length) return;
    const website = form.querySelector<HTMLInputElement>('[name="fb_x7"]')?.value ?? '';
    const btn = form.querySelector<HTMLButtonElement>('.fb-send')!;
    const label = btn.querySelector('span')!;
    const before = label.textContent;
    this.busy = true;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    label.textContent = t('fb.sending');
    this.status(null);
    try {
      // a quick sender waits out the moment that tells people from bots
      const wait = MIN_DWELL_MS + 150 - (performance.now() - this.openedAt);
      if (wait > 0) await sleep(wait);
      const p = payload(draft, this.details(), performance.now() - this.openedAt, lang, website);
      const url = relayUrl();
      const r = url ? await send(url, p, this.host.fetcher) : 'offline';
      if (r === 'sent' || r === 'offline') {
        if (r === 'offline') enqueue(p);
        const email = draft.email.trim();
        saveDraft(mode, null);
        this.draft = emptyDraft(mode === 'discord' ? 'discord' : 'idea');
        this.renderDone(r === 'offline', email);
        this.host.changed?.();
        return;
      }
      this.status(t(r === 'rate' ? 'fb.rate' : 'fb.failed'));
    } finally {
      this.busy = false;
      if (btn.isConnected) {
        btn.disabled = false;
        btn.setAttribute('aria-busy', 'false');
        label.textContent = before;
      }
    }
  }

  private renderDone(queued: boolean, email: string): void {
    const discord = this.mode === 'discord';
    const lines = queued ? [t('fb.queued')]
      : discord ? [t('dc.sent', { email })]
      : [t('fb.sent.text'), email ? t('fb.sent.reply', { email }) : ''];
    const close = h('button', { class: 'btn primary big', type: 'button', on: { click: () => this.close() } }, t('fb.close'));
    this.dlg!.replaceChildren(h('div', { class: 'fb-box fb-done', role: 'status' },
      h('div', { class: 'fb-done-mark', 'aria-hidden': 'true' }, icon(queued ? 'mail' : 'star')),
      h('h2', { id: 'fbTitle' }, t('fb.sent.title')),
      lines.filter(Boolean).map(l => h('p', null, l)),
      h('div', { class: 'fb-actions' }, close)));
    close.focus();
  }
}
