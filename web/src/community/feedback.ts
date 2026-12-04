/**
 * A message to the author (DESIGN.md §21): what the form checks, what is sent to the relay (relay/worker.ts), and the
 * outbox that keeps a message written without a connection until the connection is back.  The limits mirror the
 * relay's (test/community.test.ts checks they agree).
 */
import type { Lang } from '../i18n';
import { BUILD } from './config';

export const FORM_KINDS = ['idea', 'bug', 'question', 'thanks', 'other'] as const;
export type FormKind = (typeof FORM_KINDS)[number];
export type FeedbackKind = FormKind | 'discord';
export type FeedbackMode = 'feedback' | 'discord';

export const MAX = { message: 2000, name: 80, email: 254, payer: 120, discordUser: 40 } as const;
/** The relay drops a form sent sooner than this after it opened (a bot); the form waits out the rest itself. */
export const MIN_DWELL_MS = 2500;
export const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

export interface Draft {
  kind: FeedbackKind;
  message: string;
  name: string;
  email: string;
  payer: string;
  discordUser: string;
  withDetails: boolean;
}

export const emptyDraft = (kind: FeedbackKind = 'idea'): Draft => ({
  kind, message: '', name: '', email: '', payer: '', discordUser: '', withDetails: kind === 'bug',
});

export type Problem = 'message' | 'email' | 'payer' | 'emailNeeded';

/** What keeps the draft from being sent (field by field, in the form's order). */
export function problems(d: Draft): Problem[] {
  const out: Problem[] = [];
  const email = d.email.trim();
  if (d.kind === 'discord') {
    if (!d.payer.trim()) out.push('payer');
    if (!email) out.push('emailNeeded');
  } else if ([...d.message.trim()].length < 3) out.push('message');
  if (email && !EMAIL_RE.test(email)) out.push('email');
  return out;
}

export interface Payload {
  kind: FeedbackKind;
  message: string;
  name: string;
  email: string;
  payer: string;
  discordUser: string;
  lang: Lang;
  details: Record<string, string>;
  dwellMs: number;
  /** the hidden field (empty for people) */
  website: string;
}

const cap = (s: string, n: number) => [...s.trim()].slice(0, n).join('');

export function payload(d: Draft, details: Record<string, string> | null, dwellMs: number, l: Lang, website = ''): Payload {
  return {
    kind: d.kind,
    message: cap(d.message, MAX.message),
    name: cap(d.name, MAX.name),
    email: cap(d.email, MAX.email),
    payer: d.kind === 'discord' ? cap(d.payer, MAX.payer) : '',
    discordUser: d.kind === 'discord' ? cap(d.discordUser, MAX.discordUser) : '',
    lang: l,
    details: d.withDetails && details ? details : {},
    dwellMs: Math.round(dwellMs),
    website,
  };
}

export interface DetailsContext { view: string; tool: string | null; source: string | null; lang: Lang }

/** The technical details a sender may attach: what helps to find a bug, nothing that names them. */
export function techDetails(c: DetailsContext): Record<string, string> {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const standalone = typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
  return {
    build: BUILD,
    view: c.view,
    lang: c.lang,
    band: c.tool ?? '—',
    source: c.source ?? '—',
    screen: typeof innerWidth === 'number' ? `${innerWidth}×${innerHeight} @${typeof devicePixelRatio === 'number' ? devicePixelRatio : 1}x` : '—',
    installed: standalone ? 'yes' : 'no',
    bluetooth: nav && 'bluetooth' in nav ? 'yes' : 'no',
    browser: nav ? nav.userAgent.slice(0, 220) : '—',
  };
}

// ── sending ───────────────────────────────────────────────────────

export type SendResult = 'sent' | 'offline' | 'rate' | 'invalid' | 'failed';
export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export async function send(url: string, p: Payload, fetcher: Fetcher = (u, i) => fetch(u, i)): Promise<SendResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  let res: Response;
  try {
    res = await fetcher(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
  } catch {
    return 'offline';   // no answer at all: the network (or the relay's host) is out of reach
  }
  if (res.ok) return 'sent';
  if (res.status === 429) return 'rate';
  if (res.status === 400 || res.status === 413 || res.status === 415) return 'invalid';
  return 'failed';
}

// ── the outbox ────────────────────────────────────────────────────

const OUTBOX_KEY = 'emmanuel.outbox';
/** at most this many messages wait; each is tried this many times before it is let go */
const OUTBOX_MAX = 5;
const OUTBOX_TRIES = 6;

interface Queued { id: string; p: Payload; tries: number }

const newId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function readOutbox(): Queued[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is Queued => !!x && typeof x === 'object' && 'p' in x && typeof (x as Queued).tries === 'number'
      && typeof (x as Queued).id === 'string');
  } catch {
    return [];
  }
}

function writeOutbox(list: Queued[]): void {
  try {
    if (list.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify(list));
    else localStorage.removeItem(OUTBOX_KEY);
  } catch { /* a private window without storage: the message is lost with the page, as it would be anyway */ }
}

export const outboxSize = (): number => readOutbox().length;

/** Keep a message for later (the newest five). */
export function enqueue(p: Payload): void {
  writeOutbox([...readOutbox(), { id: newId(), p, tries: 0 }].slice(-OUTBOX_MAX));
}

let flushing: Promise<number> | null = null;

/** Send what waits, oldest first; stops at the first sign of no connection.  The number sent. */
export function flushOutbox(url: string, fetcher?: Fetcher): Promise<number> {
  if (flushing) return flushing;
  const run = (async () => {
    let sent = 0;
    /** what became of each message tried: gone (sent, refused, out of tries) or its new count of tries */
    const outcome = new Map<string, number | 'gone'>();
    const tried = (q: Queued) => outcome.set(q.id, q.tries + 1 < OUTBOX_TRIES ? q.tries + 1 : 'gone');
    try {
      for (const q of readOutbox()) {
        const r = url ? await send(url, q.p, fetcher) : 'offline';
        if (r === 'sent') {
          sent++;
          outcome.set(q.id, 'gone');
        } else if (r === 'offline') {
          // no answer while the device says it is online: the relay itself is out of reach (down, or refusing this
          // page), so the try counts, or a message would wait for ever
          if (typeof navigator !== 'undefined' && navigator.onLine !== false) tried(q);
          break;
        } else if (r === 'invalid') outcome.set(q.id, 'gone');
        else tried(q);
      }
    } finally {
      // the outbox as it is now: a message kept while this ran (the form, another tab) stays
      writeOutbox(readOutbox().flatMap(q => {
        const o = outcome.get(q.id);
        return o === 'gone' ? [] : o === undefined ? [q] : [{ ...q, tries: o }];
      }));
    }
    return sent;
  })();
  // cleared when done (an empty outbox finishes before this line, so not inside the run)
  flushing = run;
  const done = () => { if (flushing === run) flushing = null; };
  run.then(done, done);
  return run;
}

// ── the draft ─────────────────────────────────────────────────────

const draftKey = (mode: FeedbackMode) => `emmanuel.draft.${mode}`;

/** A draft kept for the page's session: a dialog closed by mistake loses nothing. */
export function loadDraft(mode: FeedbackMode): Draft | null {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(draftKey(mode)) ?? 'null');
    if (!v || typeof v !== 'object') return null;
    const d = { ...emptyDraft(mode === 'discord' ? 'discord' : 'idea'), ...(v as Partial<Draft>) };
    return typeof d.message === 'string' ? d : null;
  } catch {
    return null;
  }
}

export function saveDraft(mode: FeedbackMode, d: Draft | null): void {
  try {
    if (d) sessionStorage.setItem(draftKey(mode), JSON.stringify(d));
    else sessionStorage.removeItem(draftKey(mode));
  } catch { /* no storage: the draft lives as long as the dialog */ }
}
