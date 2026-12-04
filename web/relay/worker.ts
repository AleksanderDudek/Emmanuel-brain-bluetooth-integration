/**
 * Emmanuel's message relay (DESIGN.md §21): a Cloudflare Worker between the app's "Napisz do autora" form and the
 * author.  The app is a static site, so it holds no secrets; the Discord webhook and the e-mail key live here, as the
 * Worker's secrets, and a message goes to both: an embed in the author's private Discord channel and an e-mail
 * (Resend) whose "Reply" answers the sender when they left an address.
 *
 * What it guards: the origin (only the app's pages, for browsers), the size and shape of a message, a hidden field and
 * a minimum time on the form (bots are dropped without a word), and a per-address rate limit (the Workers rate-limit
 * binding).  Discord never pings anyone from a message (`allowed_mentions: { parse: [] }`), and nothing is stored:
 * the relay forwards and forgets.
 *
 * Plain, erasable TypeScript (no enums, no parameter properties): Node runs it as it is for the app's smoke test.
 * Setup and deployment: relay/README.md.
 */

/** The Workers rate-limit binding (wrangler.toml `[[ratelimits]]`). */
export interface RateLimit { limit(options: { key: string }): Promise<{ success: boolean }> }

export interface Env {
  /** secret: the webhook of the author's private feedback channel */
  DISCORD_WEBHOOK_URL?: string;
  /** secret, optional: requests for a supporters' Discord invite go to their own channel (else the one above) */
  DISCORD_ACCESS_WEBHOOK_URL?: string;
  /** secret: a Resend API key with sending access */
  RESEND_API_KEY?: string;
  /** secret: the author's address (without a verified domain Resend delivers only to the account's own address) */
  MAIL_TO?: string;
  /** var: the sender, default "Emmanuel <onboarding@resend.dev>" */
  MAIL_FROM?: string;
  /** var: comma-separated origins allowed to post; an entry ending in ":*" allows any port */
  ALLOWED_ORIGINS?: string;
  /** five messages a minute from one address */
  LIMITER?: RateLimit;
  /** all addresses together, against a flood that would use up the e-mail's daily quota */
  LIMITER_ALL?: RateLimit;
}

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export const KINDS = ['idea', 'bug', 'question', 'thanks', 'other', 'discord'] as const;
export type Kind = (typeof KINDS)[number];

export const LIMITS = {
  body: 16_384, message: 2000, name: 80, email: 254, payer: 120, discordUser: 40,
  details: 24, detailKey: 40, detailValue: 300, minDwellMs: 2500,
} as const;

export interface Message {
  kind: Kind;
  message: string;
  name: string;
  email: string;
  /** a Discord invite request: the name or e-mail the support was paid with */
  payer: string;
  /** a Discord invite request: the sender's Discord username, if they gave it */
  discordUser: string;
  lang: string;
  /** technical details the sender chose to attach (shown to them before sending) */
  details: Record<string, string>;
}

const DEFAULT_ORIGINS = 'https://aleksanderdudek.github.io';
const DEFAULT_FROM = 'Emmanuel <onboarding@resend.dev>';
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

/** The author reads Polish: the labels of the Discord embed and the e-mail. */
export const KIND_LABEL: Readonly<Record<Kind, string>> = {
  idea: 'Pomysł', bug: 'Błąd', question: 'Pytanie', thanks: 'Dobre słowo', other: 'Wiadomość', discord: 'Prośba o zaproszenie na Discord',
};
const KIND_MARK: Readonly<Record<Kind, string>> = { idea: '💡', bug: '🐞', question: '❓', thanks: '🙏', other: '✉️', discord: '🎟️' };
const KIND_COLOR: Readonly<Record<Kind, number>> = {
  idea: 0xe0b664, bug: 0xff5a6a, question: 0x7aa2ff, thanks: 0x3ddc97, other: 0xaca597, discord: 0x5865f2,
};

// ── reading a message ─────────────────────────────────────────────

/** Characters that reorder the text around them: they could make a name or a subject read as something else. */
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

/** Control and direction characters out (newlines kept where `multiline`), trimmed, cut to `max` code points. */
export function clean(v: unknown, max: number, multiline = false): string {
  if (typeof v !== 'string') return '';
  const plain = v.replace(BIDI, '');
  const flat = multiline ? plain.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '') : plain.replace(/\p{Cc}/gu, ' ');
  return [...flat.trim()].slice(0, max).join('').trim();
}

export type Parsed = { ok: true; value: Message; bot: boolean } | { ok: false; error: string };

/** A posted JSON body as a message, or why it is not one.  `bot`: the hidden field was filled or the form was rushed. */
export function parseMessage(body: unknown): Parsed {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'shape' };
  const o = body as Record<string, unknown>;
  const kind = o.kind;
  if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) return { ok: false, error: 'kind' };
  const k = kind as Kind;
  const message = clean(o.message, LIMITS.message, true);
  const email = clean(o.email, LIMITS.email);
  const payer = clean(o.payer, LIMITS.payer);
  if (k === 'discord') {
    if (!payer) return { ok: false, error: 'payer' };
    if (!email) return { ok: false, error: 'email' };
  } else if ([...message].length < 3) return { ok: false, error: 'message' };
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: 'email' };
  const details: Record<string, string> = {};
  if (o.details && typeof o.details === 'object' && !Array.isArray(o.details)) {
    for (const [key, val] of Object.entries(o.details as Record<string, unknown>).slice(0, LIMITS.details)) {
      const kk = clean(key, LIMITS.detailKey), vv = clean(typeof val === 'number' || typeof val === 'boolean' ? String(val) : val, LIMITS.detailValue);
      if (kk && vv) details[kk] = vv;
    }
  }
  const dwell = typeof o.dwellMs === 'number' ? o.dwellMs : 0;
  const bot = clean(o.website, 200) !== '' || dwell < LIMITS.minDwellMs;
  return {
    ok: true, bot,
    value: {
      kind: k, message, email, payer, details,
      name: clean(o.name, LIMITS.name),
      discordUser: clean(o.discordUser, LIMITS.discordUser),
      lang: clean(o.lang, 8) || '?',
    },
  };
}

// ── what goes out ─────────────────────────────────────────────────

const cut = (s: string, max: number): string => ([...s].length > max ? `${[...s].slice(0, max - 1).join('')}…` : s);
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** Discord's limit for one embed's text, all of it, with a margin */
const EMBED_TOTAL = 5900;

/** The Discord webhook's body: one embed, no mentions possible. */
export function discordPayload(m: Message, nowIso: string): Record<string, unknown> {
  const fields: { name: string; value: string; inline?: boolean }[] = [];
  const add = (name: string, value: string, inline = true) => { if (value) fields.push({ name, value: cut(value, 1024), inline }); };
  add('Od', m.name);
  add('E-mail', m.email);
  if (m.kind === 'discord') {
    add('Wpłata (imię lub e-mail)', m.payer);
    add('Nazwa na Discordzie', m.discordUser);
  }
  add('Język', m.lang);
  const lines = Object.entries(m.details).map(([k, v]) => `${k}: ${v}`).join('\n');
  // a code block keeps the details literal; a backtick run in them cannot close it early
  if (lines) add('Szczegóły', `\`\`\`\n${cut(lines.replace(/`/g, 'ˋ'), 1000)}\n\`\`\``, false);
  const title = `${KIND_MARK[m.kind]} ${KIND_LABEL[m.kind]}`;
  const footer = 'Emmanuel · formularz w aplikacji';
  // Discord refuses an embed over 6000 characters in all: the message gets what the rest leaves (4096 at most)
  const len = (s: string) => [...s].length;
  const rest = len(title) + len(footer) + fields.reduce((n, f) => n + len(f.name) + len(f.value), 0);
  return {
    username: 'Emmanuel',
    allowed_mentions: { parse: [] },
    embeds: [{
      title,
      description: cut(m.message || '—', Math.max(100, Math.min(4096, EMBED_TOTAL - rest))),
      color: KIND_COLOR[m.kind],
      fields,
      footer: { text: footer },
      timestamp: nowIso,
    }],
  };
}

/** The e-mail (Resend's REST body): plain text, the sender as Reply-To when they gave an address. */
export function emailPayload(m: Message, env: Env): Record<string, unknown> {
  const subject = cut(oneLine(`[Emmanuel] ${KIND_LABEL[m.kind]}${m.message ? `: ${m.message}` : m.payer ? `: ${m.payer}` : ''}`), 120);
  const fieldLines = [
    m.name ? `Od: ${m.name}` : null,
    m.email ? `E-mail: ${m.email}` : 'E-mail: (nie podano, odpowiedź niemożliwa)',
    m.kind === 'discord' ? `Wpłata (imię lub e-mail): ${m.payer}` : null,
    m.kind === 'discord' && m.discordUser ? `Nazwa na Discordzie: ${m.discordUser}` : null,
    `Język: ${m.lang}`,
  ].filter((l): l is string => l !== null);
  const detailLines = Object.entries(m.details).map(([k, v]) => `  ${k}: ${v}`);
  const lines = [KIND_LABEL[m.kind], '', m.message || '—', '', ...fieldLines, ...(detailLines.length ? ['', 'Szczegóły:', ...detailLines] : [])];
  const out: Record<string, unknown> = {
    from: env.MAIL_FROM || DEFAULT_FROM,
    to: [env.MAIL_TO],
    subject,
    text: lines.join('\n'),
  };
  if (m.email) out.reply_to = m.email;
  return out;
}

// ── the Worker ────────────────────────────────────────────────────

/** Is this page allowed to post (exact origins; "http://localhost:*" allows every port)? */
export function originAllowed(origin: string | null, list: string | undefined): boolean {
  if (!origin) return false;
  return (list || DEFAULT_ORIGINS).split(',').map(s => s.trim()).filter(Boolean).some(entry => {
    if (entry.endsWith(':*')) return origin.startsWith(entry.slice(0, -1)) && /^\d+$/.test(origin.slice(entry.length - 1));
    return origin === entry;
  });
}

const cors = (origin: string): Record<string, string> => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});

const json = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });

/** The body as text, or null past the limit: read as it streams in, so a body without a length is cut off too. */
async function readBody(req: Request): Promise<string | null> {
  const declared = Number(req.headers.get('Content-Length') ?? 0);
  if (declared > LIMITS.body) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMITS.body) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return new TextDecoder().decode(all);
}

async function postJson(fetcher: Fetcher, url: string, body: unknown, headers: Record<string, string> = {}): Promise<void> {
  const res = await fetcher(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} ${res.status}`);
}

/** One request: CORS, checks, the rate limit, then Discord and e-mail side by side. */
export async function handle(req: Request, env: Env, fetcher: Fetcher = fetch, now: () => Date = () => new Date()): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('Origin');
  if (req.method === 'GET' && url.pathname === '/') return new Response('Emmanuel relay: POST /feedback\n', { headers: { 'Content-Type': 'text/plain' } });
  if (!originAllowed(origin, env.ALLOWED_ORIGINS)) return json(403, { ok: false, error: 'origin' });
  const h = cors(origin!);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST' || !/\/feedback\/?$/.test(url.pathname)) return json(404, { ok: false, error: 'route' }, h);
  if (!(req.headers.get('Content-Type') ?? '').includes('application/json')) return json(415, { ok: false, error: 'type' }, h);

  const text = await readBody(req);
  if (text === null) return json(413, { ok: false, error: 'size' }, h);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { ok: false, error: 'json' }, h);
  }
  const p = parseMessage(body);
  if (!p.ok) return json(400, { ok: false, error: p.error }, h);
  // a bot is told it worked and nothing is sent
  if (p.bot) return json(200, { ok: true, delivered: [] }, h);

  const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown';
  for (const [limiter, key] of [[env.LIMITER, `feedback:${ip}`], [env.LIMITER_ALL, 'feedback:all']] as const) {
    if (limiter && !(await limiter.limit({ key })).success) return json(429, { ok: false, error: 'rate' }, { ...h, 'Retry-After': '60' });
  }

  const m = p.value;
  const jobs: { channel: 'discord' | 'email'; run: () => Promise<void> }[] = [];
  const hook = (m.kind === 'discord' && env.DISCORD_ACCESS_WEBHOOK_URL) || env.DISCORD_WEBHOOK_URL;
  if (hook) {
    const target = `${hook}${hook.includes('?') ? '&' : '?'}wait=true`;
    jobs.push({ channel: 'discord', run: () => postJson(fetcher, target, discordPayload(m, now().toISOString())) });
  }
  if (env.RESEND_API_KEY && env.MAIL_TO) {
    jobs.push({
      channel: 'email',
      run: () => postJson(fetcher, 'https://api.resend.com/emails', emailPayload(m, env), { Authorization: `Bearer ${env.RESEND_API_KEY}` }),
    });
  }
  if (!jobs.length) return json(503, { ok: false, error: 'unconfigured' }, h);
  const results = await Promise.allSettled(jobs.map(j => j.run()));
  const delivered = jobs.filter((_, i) => results[i].status === 'fulfilled').map(j => j.channel);
  for (const [i, r] of results.entries()) if (r.status === 'rejected') console.error(`relay: ${jobs[i].channel} failed`, r.reason);
  if (!delivered.length) return json(502, { ok: false, error: 'delivery' }, h);
  return json(200, { ok: true, delivered }, h);
}

export default {
  fetch: (req: Request, env: Env): Promise<Response> => handle(req, env),
};
