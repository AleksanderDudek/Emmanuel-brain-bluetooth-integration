/**
 * Writing to the author and the supporters' Discord in the app (src/community, DESIGN.md §21): the form's checks, what
 * is sent, the outbox, the dialog, the card in Ustawienia, the support window's lines and the #napisz links.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogProblems } from '../src/i18n';
import { CATALOGS } from '../src/i18n/community';
import { FeedbackDialog } from '../src/community/dialog';
import {
  EMAIL_RE, emptyDraft, enqueue, flushOutbox, loadDraft, MAX, MIN_DWELL_MS, outboxSize, payload, problems, saveDraft, send,
  techDetails, type Fetcher, type Payload,
} from '../src/community/feedback';
import { CommunityCard, supportLines, type CommunityHooks } from '../src/community/panel';
import { Router } from '../src/ui/router';
import { Support } from '../src/ui/support';
import { LIMITS, parseMessage } from '../relay/worker';

const answer = (status: number): Fetcher => async () => new Response('{}', { status });
const p = (message = 'Więcej gier'): Payload => payload({ ...emptyDraft('idea'), message }, null, 9000, 'pl');

/** Empty elements in the body: `[tag, id or null, hidden, data attribute or null]`. */
function mount(...els: [tag: string, id: string | null, hidden: boolean, data?: string][]): void {
  document.body.replaceChildren(...els.map(([tag, id, hidden, data]) => {
    const el = document.createElement(tag);
    if (id) el.id = id;
    if (tag === 'section') el.className = 'view';
    if (data) el.setAttribute(data, '');
    el.hidden = hidden;
    return el;
  }));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('community: texts', () => {
  it('gives every text in all four languages', () => {
    expect(catalogProblems(CATALOGS)).toEqual([]);
  });
});

describe('community: the form’s checks', () => {
  it('wants a few words, and a whole address if any', () => {
    expect(problems({ ...emptyDraft('idea'), message: ' ok ' })).toEqual(['message']);
    expect(problems({ ...emptyDraft('idea'), message: 'Dobra gra' })).toEqual([]);
    expect(problems({ ...emptyDraft('bug'), message: 'Staje', email: 'ola@' })).toEqual(['email']);
    expect(problems({ ...emptyDraft('bug'), message: 'Staje', email: ' ola@example.org ' })).toEqual([]);
  });

  it('wants the payment and an address for an invite, not a message', () => {
    expect(problems(emptyDraft('discord'))).toEqual(['payer', 'emailNeeded']);
    expect(problems({ ...emptyDraft('discord'), payer: 'Ola K.', email: 'ola@example.org' })).toEqual([]);
  });

  it('ticks the technical details by itself only for a bug', () => {
    expect(emptyDraft('bug').withDetails).toBe(true);
    expect(emptyDraft('idea').withDetails).toBe(false);
  });

  it('agrees with the relay on every limit and on what an address is', () => {
    for (const k of ['message', 'name', 'email', 'payer', 'discordUser'] as const) expect(MAX[k]).toBe(LIMITS[k]);
    expect(MIN_DWELL_MS).toBe(LIMITS.minDwellMs);
    for (const e of ['ola@example.org', 'a.b+c@sub.example.co', 'ola@', 'ola@example', '@example.org', 'o la@example.org', 'ola@ex"ample.org']) {
      const relay = parseMessage({ kind: 'idea', message: 'abc', email: e, dwellMs: 9000 });
      expect(relay.ok, e).toBe(EMAIL_RE.test(e));
    }
  });

  it('sends what the relay takes: trimmed, cut, details only when ticked', () => {
    const d = { ...emptyDraft('idea'), message: `  ${'ą'.repeat(2100)}  `, name: ' Ola ', payer: 'leftover' };
    const out = payload(d, { build: 'x' }, 3100.4, 'de', '');
    expect([...out.message]).toHaveLength(MAX.message);
    expect(out.name).toBe('Ola');
    expect(out.payer).toBe('');   // only an invite request carries the payment
    expect(out.details).toEqual({});
    expect(out.dwellMs).toBe(3100);
    expect(payload({ ...d, withDetails: true }, { build: 'x' }, 3000, 'pl').details).toEqual({ build: 'x' });
    const relay = parseMessage(out);
    expect(relay.ok && !relay.bot).toBe(true);
  });

  it('attaches details that help with a bug and name no one', () => {
    const d = techDetails({ view: 'gra/latarnik', tool: 'fnirs', source: 'simulator', lang: 'pl' });
    expect(Object.keys(d)).toEqual(['build', 'view', 'lang', 'band', 'source', 'screen', 'installed', 'bluetooth', 'browser']);
    expect(d.view).toBe('gra/latarnik');
    expect(d.band).toBe('fnirs');
    expect(d.browser.length).toBeLessThanOrEqual(220);
    expect(techDetails({ view: 'start', tool: null, source: null, lang: 'en' }).band).toBe('—');
  });
});

describe('community: sending', () => {
  it('reads the relay’s answer', async () => {
    expect(await send('https://r.example/feedback', p(), answer(200))).toBe('sent');
    expect(await send('https://r.example/feedback', p(), answer(429))).toBe('rate');
    expect(await send('https://r.example/feedback', p(), answer(400))).toBe('invalid');
    expect(await send('https://r.example/feedback', p(), answer(413))).toBe('invalid');
    expect(await send('https://r.example/feedback', p(), answer(502))).toBe('failed');
    expect(await send('https://r.example/feedback', p(), answer(503))).toBe('failed');
    expect(await send('https://r.example/feedback', p(), async () => { throw new TypeError('Failed to fetch'); })).toBe('offline');
  });

  it('posts JSON to the relay', async () => {
    const f = vi.fn<Fetcher>(async () => new Response('{}'));
    await send('https://r.example/feedback', p('Słowo'), f);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://r.example/feedback');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(init?.body)).message).toBe('Słowo');
  });

  it('does not try without a connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const f = vi.fn<Fetcher>();
    expect(await send('https://r.example/feedback', p(), f)).toBe('offline');
    expect(f).not.toHaveBeenCalled();
  });
});

describe('community: the outbox', () => {
  it('keeps the newest five and sends them oldest first', async () => {
    for (let i = 1; i <= 7; i++) enqueue(p(`Wiadomość ${i}`));
    expect(outboxSize()).toBe(5);
    const seen: string[] = [];
    const n = await flushOutbox('https://r.example/feedback', async (_u, init) => {
      seen.push(JSON.parse(String(init?.body)).message);
      return new Response('{}');
    });
    expect(n).toBe(5);
    expect(seen).toEqual(['Wiadomość 3', 'Wiadomość 4', 'Wiadomość 5', 'Wiadomość 6', 'Wiadomość 7']);
    expect(outboxSize()).toBe(0);
    expect(localStorage.getItem('emmanuel.outbox')).toBeNull();
  });

  it('stops at no connection and keeps the rest untouched', async () => {
    enqueue(p('a1'));
    enqueue(p('a2'));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await flushOutbox('https://r.example/feedback', answer(200))).toBe(0);
    expect(outboxSize()).toBe(2);
    expect(JSON.parse(localStorage.getItem('emmanuel.outbox')!)[0].tries).toBe(0);
  });

  it('drops what the relay refuses, retries a failure, and lets go after six tries', async () => {
    enqueue(p('refused'));
    enqueue(p('failing'));
    let calls = 0;
    const f: Fetcher = async (_u, init) => {
      calls++;
      return new Response('{}', { status: JSON.parse(String(init?.body)).message === 'refused' ? 400 : 502 });
    };
    expect(await flushOutbox('https://r.example/feedback', f)).toBe(0);
    expect(outboxSize()).toBe(1);
    for (let i = 0; i < 5; i++) await flushOutbox('https://r.example/feedback', f);
    expect(outboxSize()).toBe(0);
    expect(calls).toBe(7);
  });

  it('counts the tries of a relay out of reach while the device is online', async () => {
    enqueue(p('x'));
    const down: Fetcher = async () => { throw new TypeError('Failed to fetch'); };
    for (let i = 0; i < 5; i++) await flushOutbox('https://r.example/feedback', down);
    expect(outboxSize()).toBe(1);
    await flushOutbox('https://r.example/feedback', down);
    expect(outboxSize()).toBe(0);
  });

  it('runs one flush at a time', async () => {
    enqueue(p('once'));
    let calls = 0;
    const f: Fetcher = async () => { calls++; return new Response('{}'); };
    const [a, b] = await Promise.all([flushOutbox('https://r.example/feedback', f), flushOutbox('https://r.example/feedback', f)]);
    expect(a).toBe(1);
    expect(b).toBe(1);   // the same run
    expect(calls).toBe(1);
  });

  it('survives a broken outbox', async () => {
    localStorage.setItem('emmanuel.outbox', '{not json');
    expect(outboxSize()).toBe(0);
    localStorage.setItem('emmanuel.outbox', JSON.stringify([{ nope: 1 }, { id: 'a', p: p('ok'), tries: 0 }]));
    expect(outboxSize()).toBe(1);
  });

  it('keeps a message written while a flush runs', async () => {
    enqueue(p('first'));
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const run = flushOutbox('https://r.example/feedback', async () => { await gate; return new Response('{}'); });
    enqueue(p('written meanwhile'));
    release();
    expect(await run).toBe(1);
    const left = JSON.parse(localStorage.getItem('emmanuel.outbox')!);
    expect(left.map((q: { p: Payload }) => q.p.message)).toEqual(['written meanwhile']);
  });

  it('flushes again after a flush that found nothing', async () => {
    expect(await flushOutbox('https://r.example/feedback', answer(200))).toBe(0);
    enqueue(p('later'));
    expect(await flushOutbox('https://r.example/feedback', answer(200))).toBe(1);
    expect(outboxSize()).toBe(0);
  });
});

describe('community: the draft', () => {
  it('is kept per form for the page’s session', () => {
    saveDraft('feedback', { ...emptyDraft('bug'), message: 'Pół zdania' });
    expect(loadDraft('feedback')?.message).toBe('Pół zdania');
    expect(loadDraft('discord')).toBeNull();
    saveDraft('feedback', null);
    expect(loadDraft('feedback')).toBeNull();
    sessionStorage.setItem('emmanuel.draft.discord', '"x"');
    expect(loadDraft('discord')).toBeNull();
  });
});

// ── the dialog ────────────────────────────────────────────────────

const ctx = () => ({ view: 'ustawienia', tool: 'fnirs' as string | null, source: 'simulator' as string | null });

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const submit = () => q<HTMLFormElement>('.fb-form').dispatchEvent(new Event('submit', { cancelable: true }));

describe('community: the dialog', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/?debug&relay=https://r.example/feedback');
  });
  afterEach(() => history.replaceState(null, '', '/'));

  it('shows what is wrong next to the field and sends nothing', async () => {
    const f = vi.fn<Fetcher>();
    const d = new FeedbackDialog({ context: ctx, fetcher: f });
    d.open('feedback');
    expect(d.isOpen).toBe(true);
    submit();
    await Promise.resolve();
    const err = q('.fb-field[data-field="message"] .fb-err');
    expect(err.hidden).toBe(false);
    expect(err.textContent).toMatch(/kilka słów/);
    expect(q('[name="message"]').getAttribute('aria-invalid')).toBe('true');
    expect(f).not.toHaveBeenCalled();
  });

  it('sends after the dwell, thanks the sender and forgets the draft', async () => {
    vi.useFakeTimers();
    const bodies: Record<string, unknown>[] = [];
    const changed = vi.fn();
    const d = new FeedbackDialog({ context: ctx, changed, fetcher: async (_u, init) => { bodies.push(JSON.parse(String(init?.body))); return new Response('{}'); } });
    d.open('feedback', 'bug');
    expect(q<HTMLInputElement>('[name="fbKind"][value="bug"]').checked).toBe(true);
    expect(q<HTMLInputElement>('[name="withDetails"]').checked).toBe(true);
    type(q('[name="message"]'), 'Latarnik staje po trzech minutach');
    type(q('[name="email"]'), 'ola@example.org');
    expect(loadDraft('feedback')?.message).toBe('Latarnik staje po trzech minutach');
    expect(q('.fb-count').textContent).toBe('33 / 2000');
    submit();
    await vi.advanceTimersByTimeAsync(MIN_DWELL_MS + 200);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ kind: 'bug', email: 'ola@example.org', website: '', lang: 'pl' });
    expect(bodies[0].dwellMs as number).toBeGreaterThanOrEqual(MIN_DWELL_MS);
    expect((bodies[0].details as Record<string, string>).view).toBe('ustawienia');
    expect(q('.fb-done').textContent).toContain('ola@example.org');
    expect(loadDraft('feedback')).toBeNull();
    expect(changed).toHaveBeenCalled();
  });

  it('keeps a message for later without a connection', async () => {
    vi.useFakeTimers();
    const d = new FeedbackDialog({ context: ctx, fetcher: async () => { throw new TypeError('Failed to fetch'); } });
    d.open('feedback', 'thanks');
    expect(q<HTMLInputElement>('[name="withDetails"]').checked).toBe(false);
    type(q('[name="message"]'), 'Dziękuję za Ogród');
    submit();
    await vi.advanceTimersByTimeAsync(MIN_DWELL_MS + 200);
    expect(outboxSize()).toBe(1);
    expect(q('.fb-done').textContent).toMatch(/Nie ma sieci/);
  });

  it('keeps the text when the relay says no', async () => {
    vi.useFakeTimers();
    const d = new FeedbackDialog({ context: ctx, fetcher: answer(429) });
    d.open('feedback');
    type(q('[name="message"]'), 'Jeszcze raz');
    submit();
    await vi.advanceTimersByTimeAsync(MIN_DWELL_MS + 200);
    const status = q('.fb-status');
    expect(status.hidden).toBe(false);
    expect(status.textContent).toMatch(/minutę/);
    expect(q<HTMLTextAreaElement>('[name="message"]').value).toBe('Jeszcze raz');
    expect(q<HTMLButtonElement>('.fb-send').disabled).toBe(false);
    expect(outboxSize()).toBe(0);
  });

  it('stays on the message going out when another link asks to open it', async () => {
    vi.useFakeTimers();
    const d = new FeedbackDialog({ context: ctx, fetcher: answer(200) });
    d.open('feedback');
    type(q('[name="message"]'), 'Pierwsza wiadomość');
    submit();
    d.close();
    d.open('discord');
    expect(d.isOpen).toBe(true);
    expect(q('#fbTitle').textContent).toBe('Napisz do autora');
    await vi.advanceTimersByTimeAsync(MIN_DWELL_MS + 200);
    expect(q('.fb-done')).not.toBeNull();
    expect(loadDraft('feedback')).toBeNull();
    d.open('discord');
    expect(q('#fbTitle').textContent).toBe('Zaproszenie na Discord');
  });

  it('respects the sender’s own choice about the details when the kind changes', () => {
    const d = new FeedbackDialog({ context: ctx, fetcher: answer(200) });
    d.open('feedback');
    const box = q<HTMLInputElement>('[name="withDetails"]');
    const pick = (k: string) => {
      const r = q<HTMLInputElement>(`[name="fbKind"][value="${k}"]`);
      r.checked = true;
      r.dispatchEvent(new Event('change'));
    };
    pick('bug');
    expect(box.checked).toBe(true);
    pick('idea');
    expect(box.checked).toBe(false);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    pick('question');
    expect(box.checked).toBe(true);
  });

  it('asks for an invite with the payment’s details', async () => {
    vi.useFakeTimers();
    const bodies: Record<string, unknown>[] = [];
    const d = new FeedbackDialog({ context: ctx, fetcher: async (_u, init) => { bodies.push(JSON.parse(String(init?.body))); return new Response('{}'); } });
    d.open('discord');
    expect(q('#fbTitle').textContent).toBe('Zaproszenie na Discord');
    expect(document.querySelector('.fb-kinds')).toBeNull();
    submit();
    await Promise.resolve();
    expect(q('.fb-field[data-field="payer"] .fb-err').hidden).toBe(false);
    expect(q('.fb-field[data-field="email"] .fb-err').hidden).toBe(false);
    type(q('[name="payer"]'), 'Ola K.');
    type(q('[name="email"]'), 'ola@example.org');
    type(q('[name="discordUser"]'), 'ola_k');
    submit();
    await vi.advanceTimersByTimeAsync(MIN_DWELL_MS + 200);
    expect(bodies[0]).toMatchObject({ kind: 'discord', payer: 'Ola K.', email: 'ola@example.org', discordUser: 'ola_k', details: {} });
    expect(q('.fb-done').textContent).toContain('ola@example.org');
  });

  it('hides the bot field from people', () => {
    new FeedbackDialog({ context: ctx }).open('feedback');
    expect(q('.fb-hp').getAttribute('aria-hidden')).toBe('true');
    const trap = q('[name="fb_x7"]');
    expect(trap.getAttribute('tabindex')).toBe('-1');
    expect(trap.getAttribute('autocomplete')).toBe('off');
  });
});

// ── where it shows ────────────────────────────────────────────────

describe('community: the card and the support window', () => {
  const hooks = (write: boolean, discord: boolean, request = write): CommunityHooks => ({
    write: write ? vi.fn() : null,
    discord: discord ? { request: request ? vi.fn() : null } : null,
  });

  it('hides the card when nothing is set up', () => {
    const root = document.createElement('div');
    new CommunityCard(root, hooks(false, false)).render();
    expect(root.hidden).toBe(true);
    expect(root.childElementCount).toBe(0);
  });

  it('offers the message, the Discord and the waiting messages', () => {
    const root = document.createElement('div');
    const hk = hooks(true, true);
    enqueue(p());
    new CommunityCard(root, hk).render();
    expect(root.hidden).toBe(false);
    root.querySelector<HTMLButtonElement>('[data-community="write"]')!.click();
    expect(hk.write).toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('[data-community="request"]')!.click();
    expect(hk.discord!.request).toHaveBeenCalled();
    expect(root.querySelector('.community-queue')?.textContent).toBe('1 wiadomość czeka na sieć.');
    expect(root.querySelector<HTMLAnchorElement>('.community-discord a')!.href).toBe('https://buycoffee.to/uriel');
  });

  it('shows the Discord without the request when there is no relay', () => {
    const root = document.createElement('div');
    new CommunityCard(root, hooks(false, true, false)).render();
    expect(root.hidden).toBe(false);
    expect(root.querySelector('[data-community="write"]')).toBeNull();
    expect(root.querySelector('[data-community="request"]')).toBeNull();
    expect(root.querySelector('.community-discord')).not.toBeNull();
  });

  it('adds its lines to every support window, never as one of the three profiles', () => {
    mount(['aside', null, true, 'data-support'], ['aside', null, true, 'data-support']);
    const hk = hooks(true, true);
    new Support(null, () => supportLines(hk)).render('2026-12-04');
    expect(document.querySelectorAll('.contact-write')).toHaveLength(2);
    expect(document.querySelectorAll('.support-discord')).toHaveLength(2);
    expect(document.querySelectorAll('[data-support]')[0].querySelectorAll('[data-contact]')).toHaveLength(3);
    document.querySelector<HTMLButtonElement>('.contact-write')!.click();
    expect(hk.write).toHaveBeenCalled();
  });

  it('adds nothing when nothing is set up', () => {
    mount(['aside', null, true, 'data-support']);
    new Support(null, () => supportLines(hooks(false, false))).render('2026-12-04');
    expect(document.querySelector('.contact-write')).toBeNull();
    expect(document.querySelector('.support-discord')).toBeNull();
  });
});

describe('community: #napisz links', () => {
  afterEach(() => history.replaceState(null, '', '/'));

  it('open the form over the current view and give back its address', () => {
    mount(['section', 'view-start', false], ['section', 'view-ustawienia', true]);
    history.replaceState(null, '', '#ustawienia');
    const routes: string[] = [];
    const router = new Router(r => routes.push(r.hash));
    const opened: string[] = [];
    router.overlay = raw => (raw.startsWith('napisz') ? (opened.push(raw), true) : false);
    router.start();
    expect(router.current.hash).toBe('ustawienia');
    history.replaceState(null, '', '#napisz/discord');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(opened).toEqual(['napisz/discord']);
    expect(location.hash).toBe('#ustawienia');
    expect(router.current.hash).toBe('ustawienia');
    expect(routes).toEqual(['ustawienia']);
  });

  it('show Start under the form on a first load', () => {
    mount(['section', 'view-start', true]);
    history.replaceState(null, '', '#napisz');
    const router = new Router(() => {});
    let opened = 0;
    router.overlay = raw => (raw === 'napisz' ? (opened++, true) : false);
    router.start();
    expect(opened).toBe(1);
    expect(location.hash).toBe('#start');
    expect(router.current.view).toBe('start');
    expect(document.getElementById('view-start')!.hidden).toBe(false);
  });
});
