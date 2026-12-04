/**
 * What a share says (DESIGN.md §18): the link to the public app, the captions with their hashtags fitted to the limit,
 * and the web intents of the link row.  Pure, so the rules with teeth (length, tags, links) are tested without a DOM.
 */
import type { Lang } from '../i18n';
import type { Tool } from '../tools';

/**
 * The public app.  Deliberately not `location`: a share from a dev server or a preview should send friends to the real
 * one.  The hash names a lobby (`#gra/<id>`) or the focus training; no `utm_` parameters, nothing that tracks (§12).
 */
export const SITE_URL = 'https://aleksanderdudek.github.io/Emmanuel-brain-bluetooth-integration/';

export const siteLink = (hash?: string): string => (hash ? `${SITE_URL}#${hash.replace(/^#/, '')}` : SITE_URL);

/** The words before the link, at most (code points; the link itself counts as LINK_CHARS, as X counts it). */
export const SHARE_TEXT_LIMIT = 130;
export const LINK_CHARS = 23;

export const charCount = (text: string): number => [...text].length;

export type ShareKind = 'app' | 'score' | 'game' | 'achievement';
export type ShareFormat = 'post' | 'story';
export const SHARE_FORMATS: readonly ShareFormat[] = ['post', 'story'];

/** What a caption is made of; `{url}` and `{tags}` are filled by `fitCaption`. */
export interface CaptionParts {
  kind: ShareKind;
  format: ShareFormat;
  lang: Lang;
  /** the band the player uses (its tag), or null for the app's own recommendation */
  tool: Tool | null;
  /** score: "Latarnik: 12 statków"; game and achievement: the title */
  what?: string;
  /** score: the session beat the game's best */
  record?: boolean;
  /** score: played on the simulator (said honestly) */
  simulated?: boolean;
}

const FOCUS_TAG: Readonly<Record<Lang, string>> = { pl: '#skupienie', en: '#focus', de: '#Konzentration', sv: '#fokus' };
const BAND_TAG: Readonly<Record<Tool, string>> = { fnirs: '#Mendi', eeg: '#BrainAccess' };

/** The tags, the brand first so it is the last to be dropped. */
export function hashtags(lang: Lang, tool: Tool | null): string[] {
  return ['#Emmanuel', tool ? BAND_TAG[tool] : '#Mendi', '#neurofeedback', FOCUS_TAG[lang]];
}

type Template = (p: { what: string; record: string; sim: string }) => string;

const RECORD: Readonly<Record<Lang, string>> = { pl: ' — nowy rekord', en: ' — a new best', de: ' – neuer Rekord', sv: ' – nytt rekord' };
const SIM: Readonly<Record<Lang, string>> = { pl: ' (na symulatorze)', en: ' (on the simulator)', de: ' (im Simulator)', sv: ' (i simulatorn)' };

/**
 * The words before `{url} {tags}`: benefit first, plain and quiet (no exclamation marks, no promises — §11), the arrow
 * pointing at the link.
 */
const TEMPLATES: Readonly<Record<Lang, Readonly<Record<ShareKind, Readonly<Record<ShareFormat, Template>>>>>> = {
  pl: {
    app: {
      post: () => 'Kilka minut ciszy dziennie: trening skupienia i gry z opaską Mendi albo HALO, za darmo →',
      story: () => 'Trenuj ciszę, w której zaczyna się modlitwa →',
    },
    score: {
      post: p => `${p.what}${p.record}${p.sim}. Ćwiczę skupienie w Emmanuelu →`,
      story: p => `${p.what}${p.record}${p.sim} →`,
    },
    game: {
      post: p => `„${p.what}” — gra, którą prowadzi Twoje skupienie, z opaską Mendi albo HALO. Za darmo →`,
      story: p => `Zagraj w „${p.what}” →`,
    },
    achievement: {
      post: p => `Osiągnięcie „${p.what}” w Emmanuelu — kilka minut ciszy każdego dnia →`,
      story: p => `„${p.what}” →`,
    },
  },
  en: {
    app: {
      post: () => 'A few quiet minutes a day: focus training and games with a Mendi or HALO headband, free →',
      story: () => 'Train the stillness where prayer begins →',
    },
    score: {
      post: p => `${p.what}${p.record}${p.sim}. Practising focus with Emmanuel →`,
      story: p => `${p.what}${p.record}${p.sim} →`,
    },
    game: {
      post: p => `“${p.what}” — a game your focus plays, with a Mendi or HALO headband. Free →`,
      story: p => `Play “${p.what}” →`,
    },
    achievement: {
      post: p => `Achievement “${p.what}” in Emmanuel — a few quiet minutes every day →`,
      story: p => `“${p.what}” →`,
    },
  },
  de: {
    app: {
      post: () => 'Ein paar stille Minuten am Tag: Fokustraining und Spiele mit Mendi oder HALO, kostenlos →',
      story: () => 'Übe die Stille, in der Gebet beginnt →',
    },
    score: {
      post: p => `${p.what}${p.record}${p.sim}. Ich übe Konzentration mit Emmanuel →`,
      story: p => `${p.what}${p.record}${p.sim} →`,
    },
    game: {
      post: p => `„${p.what}“ – ein Spiel, das deine Konzentration steuert, mit Mendi oder HALO. Kostenlos →`,
      story: p => `Spiel „${p.what}“ →`,
    },
    achievement: {
      post: p => `Erfolg „${p.what}“ in Emmanuel – jeden Tag ein paar stille Minuten →`,
      story: p => `„${p.what}“ →`,
    },
  },
  sv: {
    app: {
      post: () => 'Några stilla minuter om dagen: fokusträning och spel med Mendi eller HALO, gratis →',
      story: () => 'Träna stillheten där bönen börjar →',
    },
    score: {
      post: p => `${p.what}${p.record}${p.sim}. Jag tränar fokus med Emmanuel →`,
      story: p => `${p.what}${p.record}${p.sim} →`,
    },
    game: {
      post: p => `”${p.what}” – ett spel som styrs av ditt fokus, med Mendi eller HALO. Gratis →`,
      story: p => `Spela ”${p.what}” →`,
    },
    achievement: {
      post: p => `Prestationen ”${p.what}” i Emmanuel – några stilla minuter varje dag →`,
      story: p => `”${p.what}” →`,
    },
  },
};

/** A caption's length as a reader and X count it: the link as LINK_CHARS. */
export const captionLength = (lead: string, tags: readonly string[]): number =>
  charCount(lead) + 1 + LINK_CHARS + (tags.length ? 1 + charCount(tags.join(' ')) : 0);

export interface Caption {
  /** the words before the link */
  lead: string;
  /** the tags kept */
  tags: string[];
  /** the whole caption: lead, link, tags */
  text: string;
  /** the link it carries */
  url: string;
}

/**
 * The caption for a share: the lead, the link and as many tags as fit SHARE_TEXT_LIMIT (dropped from the end, the
 * brand last).  A lead that alone is too long (a very long title) keeps no tags but is never cut: the title is the
 * point of the share.
 */
export function fitCaption(parts: CaptionParts, url: string, limit = SHARE_TEXT_LIMIT): Caption {
  const tpl = TEMPLATES[parts.lang][parts.kind][parts.format];
  const make = (what: string, record: boolean): string => tpl({
    what, record: record ? RECORD[parts.lang] : '', sim: parts.simulated ? SIM[parts.lang] : '',
  }).trim();
  // a lead too long even without tags gives up the record mark, then shortens the title (the simulator mark stays:
  // it is the honest part)
  let what = parts.what ?? '';
  let record = !!parts.record;
  let lead = make(what, record);
  if (record && captionLength(lead, []) > limit) lead = make(what, (record = false));
  while (captionLength(lead, []) > limit && charCount(what) > 8) {
    what = `${[...what.replace(/…$/, '')].slice(0, -2).join('').trimEnd()}…`;
    lead = make(what, record);
  }
  const all = hashtags(parts.lang, parts.tool);
  let tags: string[] = [];
  for (let n = all.length; n >= 0; n--) {
    if (captionLength(lead, all.slice(0, n)) <= limit) {
      tags = all.slice(0, n);
      break;
    }
  }
  return { lead, tags, text: [lead, url, tags.join(' ')].filter(Boolean).join(' '), url };
}

export type ShareTarget = 'whatsapp' | 'messenger' | 'telegram' | 'facebook' | 'x' | 'linkedin' | 'email';
export const SHARE_TARGETS: readonly ShareTarget[] = ['whatsapp', 'messenger', 'telegram', 'facebook', 'x', 'linkedin', 'email'];
/** Targets that only open an installed app (no web page behind them): offered on touch screens only. */
export const APP_ONLY_TARGETS: readonly ShareTarget[] = ['messenger'];

/**
 * The web intents of the link row.  `text` already holds the link; Facebook and LinkedIn take only the URL and build
 * the preview from the page's og: tags; Messenger's own scheme opens the app on a phone.
 */
export function shareTargetUrl(target: ShareTarget, c: Pick<Caption, 'text' | 'url' | 'lead'>, subject: string): string {
  const enc = encodeURIComponent;
  switch (target) {
    case 'whatsapp': return `https://wa.me/?text=${enc(c.text)}`;
    case 'messenger': return `fb-messenger://share/?link=${enc(c.url)}`;
    case 'telegram': return `https://t.me/share/url?url=${enc(c.url)}&text=${enc(c.text.replace(c.url, '').replace(/\s{2,}/g, ' ').trim())}`;
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${enc(c.url)}`;
    case 'x': return `https://x.com/intent/post?text=${enc(c.text)}`;
    case 'linkedin': return `https://www.linkedin.com/sharing/share-offsite/?url=${enc(c.url)}`;
    case 'email': return `mailto:?subject=${enc(subject)}&body=${enc(c.text)}`;
  }
}
