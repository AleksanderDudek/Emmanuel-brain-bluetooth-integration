// @vitest-environment node
/**
 * The message relay (relay/worker.ts, DESIGN.md §21): who may post, what a message must be, what bots get, the rate
 * limit, and what reaches Discord and the e-mail.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  discordPayload, emailPayload, handle, LIMITS, originAllowed, parseMessage, type Env, type Fetcher, type Message,
} from '../relay/worker';

const APP = 'https://aleksanderdudek.github.io';
const HOOK = 'https://discord.com/api/webhooks/1/abc';
const ACCESS_HOOK = 'https://discord.com/api/webhooks/2/def';
const ENV: Env = { DISCORD_WEBHOOK_URL: HOOK, RESEND_API_KEY: 're_test', MAIL_TO: 'author@example.org' };

const good = (over: Record<string, unknown> = {}) => ({
  kind: 'idea', message: 'Więcej gier z oddechem', name: 'Ola', email: 'ola@example.org', payer: '', discordUser: '',
  lang: 'pl', details: {}, dwellMs: 8000, website: '', ...over,
});

const post = (body: unknown, headers: Record<string, string> = {}, path = '/feedback') => new Request(`https://relay.example${path}`, {
  method: 'POST',
  headers: { Origin: APP, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

/** A fetch that records what the relay sends and answers each host as told. */
function outbound(status: Partial<Record<'discord.com' | 'api.resend.com', number>> = {}) {
  const calls: { url: string; init: RequestInit; body: Record<string, unknown> }[] = [];
  const fetcher: Fetcher = async (url, init = {}) => {
    calls.push({ url, init, body: JSON.parse(String(init.body)) });
    const host = new URL(url).hostname as 'discord.com' | 'api.resend.com';
    return new Response('{}', { status: status[host] ?? 200 });
  };
  return { calls, fetcher };
}

const msg = (over: Partial<Message> = {}): Message => ({
  kind: 'idea', message: 'Hello', name: '', email: '', payer: '', discordUser: '', lang: 'pl', details: {}, ...over,
});

describe('relay: origins', () => {
  it('lets in the app and local ports, nothing else', () => {
    const list = 'https://aleksanderdudek.github.io,http://localhost:*,http://127.0.0.1:*';
    expect(originAllowed(APP, list)).toBe(true);
    expect(originAllowed('http://localhost:5173', list)).toBe(true);
    expect(originAllowed('http://127.0.0.1:4173', list)).toBe(true);
    expect(originAllowed('http://localhost', list)).toBe(false);
    expect(originAllowed('http://localhost:5173.evil.com', list)).toBe(false);
    expect(originAllowed('https://aleksanderdudek.github.io.evil.com', list)).toBe(false);
    expect(originAllowed('https://evil.example', list)).toBe(false);
    expect(originAllowed(null, list)).toBe(false);
    expect(originAllowed(APP, undefined)).toBe(true);   // the default is the app
  });

  it('answers a preflight with CORS headers, and refuses a foreign page', async () => {
    const pre = await handle(new Request('https://relay.example/feedback', { method: 'OPTIONS', headers: { Origin: APP } }), ENV);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe(APP);
    expect(pre.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    const foreign = await handle(post(good(), { Origin: 'https://evil.example' }), ENV, outbound().fetcher);
    expect(foreign.status).toBe(403);
    expect(foreign.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('says what it is at its root, for a check in the browser', async () => {
    const r = await handle(new Request('https://relay.example/'), ENV);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('POST /feedback');
  });
});

describe('relay: reading a message', () => {
  it('takes a good message and cleans it', () => {
    const p = parseMessage(good({ message: '  Linia 1\r\nLinia 2\u0007  ', name: 'Ola\nX' }));
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.bot).toBe(false);
    expect(p.value.message).toBe('Linia 1\nLinia 2');
    expect(p.value.name).toBe('Ola X');
  });

  it('refuses what is not a message', () => {
    expect(parseMessage(null)).toEqual({ ok: false, error: 'shape' });
    expect(parseMessage([1])).toEqual({ ok: false, error: 'shape' });
    expect(parseMessage(good({ kind: 'spam' }))).toEqual({ ok: false, error: 'kind' });
    expect(parseMessage(good({ message: ' a ' }))).toEqual({ ok: false, error: 'message' });
    expect(parseMessage(good({ email: 'ola@' }))).toEqual({ ok: false, error: 'email' });
    expect(parseMessage(good({ kind: 'discord', message: '', payer: '' }))).toEqual({ ok: false, error: 'payer' });
    expect(parseMessage(good({ kind: 'discord', message: '', payer: 'Ola K.', email: '' }))).toEqual({ ok: false, error: 'email' });
  });

  it('takes out characters that reverse the text', () => {
    const p = parseMessage(good({ name: 'Ola\u202Egnp.exe', message: 'abc\u2066def' }));
    expect(p.ok && p.value.name).toBe('Olagnp.exe');
    expect(p.ok && p.value.message).toBe('abcdef');
  });

  it('takes an invite request without a message', () => {
    const p = parseMessage(good({ kind: 'discord', message: '', payer: 'Ola K.', discordUser: 'ola_k' }));
    expect(p.ok && p.value.payer).toBe('Ola K.');
  });

  it('cuts every field to its limit and keeps at most 24 details', () => {
    const details = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, 'v'.repeat(500)]));
    const p = parseMessage(good({ message: 'ą'.repeat(5000), name: 'n'.repeat(500), details }));
    if (!p.ok) throw new Error('refused');
    expect([...p.value.message]).toHaveLength(LIMITS.message);
    expect(p.value.name).toHaveLength(LIMITS.name);
    expect(Object.keys(p.value.details)).toHaveLength(LIMITS.details);
    expect(Object.values(p.value.details)[0]).toHaveLength(LIMITS.detailValue);
  });

  it('marks a bot: the hidden field filled, or the form sent too soon', () => {
    const filled = parseMessage(good({ website: 'http://spam' }));
    const rushed = parseMessage(good({ dwellMs: 400 }));
    const missing = parseMessage(good({ dwellMs: undefined }));
    expect(filled.ok && filled.bot).toBe(true);
    expect(rushed.ok && rushed.bot).toBe(true);
    expect(missing.ok && missing.bot).toBe(true);
  });
});

describe('relay: what reaches Discord and the e-mail', () => {
  it('builds an embed that can ping no one', () => {
    const d = discordPayload(msg({ message: '@everyone look', name: 'Ola', email: 'ola@example.org', details: { view: 'gra/`x`' } }), '2026-12-04T10:00:00.000Z');
    expect(d.allowed_mentions).toEqual({ parse: [] });
    const e = (d.embeds as Record<string, unknown>[])[0];
    expect(e.title).toBe('💡 Pomysł');
    expect(e.description).toBe('@everyone look');
    expect(e.timestamp).toBe('2026-12-04T10:00:00.000Z');
    const fields = e.fields as { name: string; value: string }[];
    expect(fields.map(f => f.name)).toEqual(['Od', 'E-mail', 'Język', 'Szczegóły']);
    // the details stay inside their code block: a backtick in them cannot close it
    const det = fields.find(f => f.name === 'Szczegóły')!.value;
    expect(det.startsWith('```\n') && det.endsWith('\n```')).toBe(true);
    expect(det.slice(3, -3)).not.toContain('`');
  });

  it('keeps an embed inside Discord’s limits', () => {
    const d = discordPayload(msg({
      message: 'x'.repeat(5000), name: 'n'.repeat(2000), email: 'e'.repeat(2000), lang: 'l'.repeat(2000), details: { a: 'b'.repeat(3000) },
    }), new Date(0).toISOString());
    const e = (d.embeds as Record<string, unknown>[])[0];
    expect([...(e.description as string)].length).toBeLessThanOrEqual(4096);
    for (const f of e.fields as { value: string }[]) expect([...f.value].length).toBeLessThanOrEqual(1024);
    // Discord counts the title, the description, every field's name and value and the footer: 6000 in all
    const fields = e.fields as { name: string; value: string }[];
    const total = [e.title as string, e.description as string, (e.footer as { text: string }).text, ...fields.flatMap(f => [f.name, f.value])]
      .reduce((n, s) => n + [...s].length, 0);
    expect(total).toBeLessThanOrEqual(6000);
  });

  it('shows an invite request with the payment to check', () => {
    const d = discordPayload(msg({ kind: 'discord', message: '', payer: 'Ola K.', email: 'ola@example.org', discordUser: 'ola_k' }), new Date(0).toISOString());
    const e = (d.embeds as Record<string, unknown>[])[0];
    expect(e.title).toContain('Discord');
    expect((e.fields as { name: string }[]).map(f => f.name)).toEqual(['E-mail', 'Wpłata (imię lub e-mail)', 'Nazwa na Discordzie', 'Język']);
  });

  it('writes a one-line subject and answers the sender', () => {
    const m = emailPayload(msg({ kind: 'bug', message: 'Gra\nstaje po 3 min', email: 'ola@example.org', details: { build: 'abc1234' } }), ENV);
    expect(m.subject).toBe('[Emmanuel] Błąd: Gra staje po 3 min');
    expect(m.reply_to).toBe('ola@example.org');
    expect(m.to).toEqual(['author@example.org']);
    expect(m.from).toBe('Emmanuel <onboarding@resend.dev>');
    expect(m.text).toContain('Gra\nstaje po 3 min');
    expect(m.text).toContain('  build: abc1234');
  });

  it('says when no reply is possible, and keeps a long subject short', () => {
    const m = emailPayload(msg({ message: 'słowo '.repeat(100) }), { ...ENV, MAIL_FROM: 'Emmanuel <hi@emmanuel.example>' });
    expect(m.reply_to).toBeUndefined();
    expect(m.text).toContain('nie podano');
    expect([...(m.subject as string)].length).toBeLessThanOrEqual(120);
    expect(m.from).toBe('Emmanuel <hi@emmanuel.example>');
  });
});

describe('relay: a request', () => {
  it('sends a message to Discord and the e-mail', async () => {
    const out = outbound();
    const r = await handle(post(good()), ENV, out.fetcher);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, delivered: ['discord', 'email'] });
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(APP);
    expect(out.calls.map(c => c.url)).toEqual([`${HOOK}?wait=true`, 'https://api.resend.com/emails']);
    expect((out.calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer re_test');
    expect(out.calls[0].body.allowed_mentions).toEqual({ parse: [] });
  });

  it('sends an invite request to its own channel when there is one', async () => {
    const out = outbound();
    await handle(post(good({ kind: 'discord', message: '', payer: 'Ola K.' })), { ...ENV, DISCORD_ACCESS_WEBHOOK_URL: ACCESS_HOOK }, out.fetcher);
    expect(out.calls[0].url).toBe(`${ACCESS_HOOK}?wait=true`);
    const plain = outbound();
    await handle(post(good()), { ...ENV, DISCORD_ACCESS_WEBHOOK_URL: ACCESS_HOOK }, plain.fetcher);
    expect(plain.calls[0].url).toBe(`${HOOK}?wait=true`);
  });

  it('tells a bot it worked and sends nothing', async () => {
    const out = outbound();
    const r = await handle(post(good({ website: 'x' })), ENV, out.fetcher);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, delivered: [] });
    expect(out.calls).toHaveLength(0);
  });

  it('refuses a wrong route, type, size or body', async () => {
    const f = outbound().fetcher;
    expect((await handle(post(good(), {}, '/other'), ENV, f)).status).toBe(404);
    expect((await handle(post(good(), { 'Content-Type': 'text/plain' }), ENV, f)).status).toBe(415);
    expect((await handle(post('x'.repeat(LIMITS.body + 1)), ENV, f)).status).toBe(413);
    expect((await handle(post('{nope'), ENV, f)).status).toBe(400);
    // a body that never says its length is cut off as it streams in
    const big = new TextEncoder().encode(`{"message":"${'x'.repeat(LIMITS.body)}"}`);
    const stream = new ReadableStream<Uint8Array>({
      start(c) { for (let i = 0; i < big.length; i += 1024) c.enqueue(big.slice(i, i + 1024)); c.close(); },
    });
    const chunked = new Request('https://relay.example/feedback', {
      method: 'POST', headers: { Origin: APP, 'Content-Type': 'application/json' }, body: stream, duplex: 'half',
    } as RequestInit);
    expect((await handle(chunked, ENV, f)).status).toBe(413);
    const bad = await handle(post(good({ message: '' })), ENV, f);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ ok: false, error: 'message' });
  });

  it('limits each address', async () => {
    const limit = vi.fn(async ({ key }: { key: string }) => ({ success: key !== 'feedback:203.0.113.7' }));
    const out = outbound();
    const r = await handle(post(good()), { ...ENV, LIMITER: { limit } }, out.fetcher);
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe('60');
    expect(out.calls).toHaveLength(0);
    const other = await handle(post(good(), { 'CF-Connecting-IP': '198.51.100.1' }), { ...ENV, LIMITER: { limit } }, out.fetcher);
    expect(other.status).toBe(200);
  });

  it('limits everyone together too', async () => {
    const all = vi.fn(async ({ key }: { key: string }) => ({ success: key !== 'feedback:all' }));
    const one = vi.fn(async () => ({ success: true }));
    const out = outbound();
    const r = await handle(post(good()), { ...ENV, LIMITER: { limit: one }, LIMITER_ALL: { limit: all } }, out.fetcher);
    expect(r.status).toBe(429);
    expect(one).toHaveBeenCalledWith({ key: 'feedback:203.0.113.7' });
    expect(out.calls).toHaveLength(0);
  });

  it('counts a half delivery as sent, and says when nothing went', async () => {
    const half = await handle(post(good()), ENV, outbound({ 'discord.com': 500 }).fetcher);
    expect(half.status).toBe(200);
    expect(await half.json()).toEqual({ ok: true, delivered: ['email'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const none = await handle(post(good()), ENV, outbound({ 'discord.com': 500, 'api.resend.com': 422 }).fetcher);
    expect(none.status).toBe(502);
    const unset = await handle(post(good()), {}, outbound().fetcher);
    expect(unset.status).toBe(503);
    expect(await unset.json()).toEqual({ ok: false, error: 'unconfigured' });
    vi.restoreAllMocks();
  });

  it('sends the e-mail only with both a key and an address', async () => {
    const out = outbound();
    const r = await handle(post(good()), { DISCORD_WEBHOOK_URL: HOOK, RESEND_API_KEY: 're_test' }, out.fetcher);
    expect(await r.json()).toEqual({ ok: true, delivered: ['discord'] });
    expect(out.calls).toHaveLength(1);
  });
});
