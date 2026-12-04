import { describe, expect, it } from 'vitest';
import { LANGS, catalogProblems, type Msg } from '../src/i18n';
import { CATALOGS as ARCADE_TEXTS } from '../src/i18n/arcade';
import { CATALOGS as SHARE_TEXTS } from '../src/i18n/share';
import { ARCADE } from '../src/arcade/registry';
import {
  LINK_CHARS, SHARE_FORMATS, SHARE_TARGETS, SHARE_TEXT_LIMIT, SITE_URL, captionLength, charCount, fitCaption, hashtags,
  shareTargetUrl, siteLink, type ShareKind,
} from '../src/share/caption';
import { demoLangs, pickDemo, type DemoIndex } from '../src/share/demos';
import { cleanEvents, withEvent, type AppEvents } from '../src/achievements/events';

const KINDS: readonly ShareKind[] = ['app', 'score', 'game', 'achievement'];
const title = (l: (typeof LANGS)[number], id: string): string => {
  const m: Msg | undefined = (ARCADE_TEXTS[l] as Record<string, Msg>)[`${id}.title`];
  return (typeof m === 'string' ? m : id).replace(/­/g, '');
};

describe('share captions (DESIGN §18)', () => {
  it('has every text in all four languages, with the Polish placeholders and plural forms', () => {
    expect(catalogProblems(SHARE_TEXTS)).toEqual([]);
  });

  it('keeps every caption within the limit, the link counted as a short link, dropping tags from the end', () => {
    for (const l of LANGS) {
      for (const kind of KINDS) {
        for (const format of SHARE_FORMATS) {
          for (const tool of ['fnirs', 'eeg', null] as const) {
            // the longest "what" each kind can carry: every game's title with a long score, a record, the simulator
            const whats = kind === 'app' ? [undefined]
              : ARCADE.map(a => (kind === 'score' ? `${title(l, a.id)}: 12 345 ${l === 'pl' ? 'pkt tlenu' : 'points'}` : title(l, a.id)));
            for (const what of whats) {
              const c = fitCaption({ kind, format, lang: l, tool, what, record: true, simulated: true }, siteLink('gra/x'));
              const at = `${l}/${kind}/${format}/${what}`;
              expect(captionLength(c.lead, c.tags), at).toBeLessThanOrEqual(SHARE_TEXT_LIMIT);
              expect(c.lead.length, at).toBeGreaterThan(0);
              // the tags that stay are a prefix: the brand is the last to go
              expect(hashtags(l, tool).slice(0, c.tags.length)).toEqual(c.tags);
              expect(c.text.startsWith(c.lead)).toBe(true);
              expect(c.text).toContain(c.url);
            }
          }
        }
      }
    }
  });

  it('gives the app recommendation at least the brand tag in every language', () => {
    for (const l of LANGS) {
      for (const format of SHARE_FORMATS) {
        const c = fitCaption({ kind: 'app', format, lang: l, tool: null }, SITE_URL);
        expect(c.tags[0]).toBe('#Emmanuel');
      }
    }
  });

  it('counts the link as LINK_CHARS and the text by code points', () => {
    expect(captionLength('ab', [])).toBe(2 + 1 + LINK_CHARS);
    expect(captionLength('ab', ['#x', '#y'])).toBe(2 + 1 + LINK_CHARS + 1 + 5);
    expect(charCount('🙏ł')).toBe(2);
  });

  it('drops every tag rather than overflow when the lead is long', () => {
    const c = fitCaption({ kind: 'game', format: 'post', lang: 'pl', tool: 'fnirs', what: 'x'.repeat(90) }, SITE_URL);
    expect(c.tags).toEqual([]);
  });

  it('shortens a lead that cannot fit: the record mark goes first, then the title, never the simulator mark', () => {
    const c = fitCaption({ kind: 'score', format: 'post', lang: 'pl', tool: 'fnirs', what: `${'Długi tytuł '.repeat(12)}: 5 pkt`, record: true, simulated: true }, SITE_URL);
    expect(captionLength(c.lead, c.tags)).toBeLessThanOrEqual(SHARE_TEXT_LIMIT);
    expect(c.lead).toContain('(na symulatorze)');
    expect(c.lead).not.toContain('nowy rekord');
    expect(c.lead).toContain('…');
  });

  it('links the site without tracking parameters, a hash only when given', () => {
    expect(siteLink()).toBe(SITE_URL);
    expect(siteLink('#gra/latarnik')).toBe(`${SITE_URL}#gra/latarnik`);
    expect(SITE_URL).not.toMatch(/utm_|\?/);
  });

  it('builds every target link with the caption encoded, the link alone where the target reads only a link', () => {
    const c = fitCaption({ kind: 'score', format: 'post', lang: 'pl', tool: 'fnirs', what: 'Latarnik: 12 statków' }, siteLink('gra/latarnik'));
    for (const target of SHARE_TARGETS) {
      const u = shareTargetUrl(target, c, 'Emmanuel');
      expect(u, target).not.toMatch(/\s/);
      const decoded = decodeURIComponent(u);
      expect(decoded, target).toContain(c.url);
      if (['whatsapp', 'x', 'email'].includes(target)) expect(decoded, target).toContain(c.lead);
    }
    expect(shareTargetUrl('telegram', c, '')).toMatch(/^https:\/\/t\.me\/share\/url\?url=/);
    // Telegram puts the link above the text itself: the text does not repeat it
    const tg = new URL(shareTargetUrl('telegram', c, '')).searchParams.get('text')!;
    expect(tg).not.toContain(c.url);
    expect(shareTargetUrl('email', c, 'Temat')).toMatch(/^mailto:\?subject=Temat&body=/);
    expect(shareTargetUrl('messenger', c, '')).toMatch(/^fb-messenger:\/\/share\/\?link=/);
  });
});

describe('demo films (DESIGN §20)', () => {
  const index: DemoIndex = { pl: { geoda: { sec: 14, bytes: 1 }, latarnik: { sec: 14, bytes: 1 } }, en: { geoda: { sec: 13, bytes: 1 } } };

  it('shows Polish players the Polish film and everyone else the English one', () => {
    expect(demoLangs('pl')).toEqual(['pl', 'en']);
    for (const l of ['en', 'de', 'sv'] as const) expect(demoLangs(l)).toEqual(['en', 'pl']);
    expect(pickDemo(index, 'geoda', 'pl', '/b/')).toEqual({ id: 'geoda', lang: 'pl', video: '/b/demos/pl/geoda.mp4', poster: '/b/demos/pl/geoda.jpg', sec: 14 });
    expect(pickDemo(index, 'geoda', 'de', '/')?.lang).toBe('en');
  });

  it('falls back to the other language, and to nothing', () => {
    expect(pickDemo(index, 'latarnik', 'sv', '/')?.lang).toBe('pl');
    expect(pickDemo(index, 'nope', 'pl', '/')).toBeNull();
    expect(pickDemo({}, 'geoda', 'pl', '/')).toBeNull();
  });
});

describe('the app event log', () => {
  it('counts, stamps the first time and keeps distinct ids', () => {
    let ev: AppEvents = cleanEvents(null);
    ev = withEvent(ev, 'share_game', 'geoda', 100);
    ev = withEvent(ev, 'share_game', 'geoda', 200);
    ev = withEvent(ev, 'share_game', 'latarnik', 300);
    expect(ev.counts.share_game).toBe(3);
    expect(ev.first.share_game).toBe(100);
    expect(ev.ids.share_game).toEqual(['geoda', 'latarnik']);
  });

  it('cleans what storage gives back: junk dropped, unknown kinds ignored', () => {
    const ev = cleanEvents({ counts: { demo: 2, nope: 5, wiedza: -1, cards: 'x' }, first: { demo: 10 }, ids: { demo: ['a', 3, 'a'] } });
    expect(ev.counts.demo).toBe(2);
    expect((ev.counts as Record<string, number>).nope).toBeUndefined();
    expect(ev.counts.wiedza ?? 0).toBe(0);
    expect(ev.counts.cards ?? 0).toBe(0);
    expect(cleanEvents('junk').counts).toEqual({});
  });
});
