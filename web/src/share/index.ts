/**
 * Sharing (DESIGN.md §18): builds the dialog's request for each thing worth sharing — the app (its promo film), a
 * game (its demo film and card), a session's score (its card) and an achievement (its medal card) — and tells the
 * rest of the app when a share went out (achievements count it; Start's banner retires).
 */
import { fmtDate, lang } from '../i18n';
import { t } from '../i18n/share';
import type { Tool } from '../tools';
import type { AppEventKind } from '../achievements/events';
import { renderAchievementCard, renderGameCard, renderScoreCard, type AchievementCard, type HeroPainter, type ScoreCard } from './card';
import type { ShareFormat, ShareKind } from './caption';
import { loadDemos, pickDemo } from './demos';
import { ShareDialog, type FormatMedia, type ShareRequest } from './dialog';

export { SITE_URL } from './caption';

const base = (): string => import.meta.env.BASE_URL || '/';
/** The promo films and their stills (scripts/render-promo.mjs): Polish, and English for everyone else. */
const promoLang = (): 'pl' | 'en' => (lang === 'pl' ? 'pl' : 'en');
export const promoMedia = (format: ShareFormat): FormatMedia => {
  const f = `${base()}promo/emmanuel-${format}-${promoLang()}`;
  return { video: `${f}.mp4`, image: `${f}.jpg`, poster: `${f}.jpg` };
};

/** Where a "recommend Emmanuel" was opened from (for the event log's ids: which entry points are used). */
export type AppShareFrom = 'bar' | 'banner' | 'support' | 'achievements' | 'summary';

export interface ScoreShare extends Omit<ScoreCard, 'date'> {
  /** the result's id (the page's cache) and its game id or "focus" */
  resultId: string;
  gameId: string;
  /** the lobby or the focus training */
  hash: string;
}

export interface GameShare {
  id: string;
  title: string;
  tagline: string;
  bands: string;
  fill: readonly [string, string, string, string];
  tool: Tool | null;
  hero?: HeroPainter;
}

export interface AchievementShare extends Omit<AchievementCard, 'date'> {
  id: string;
  /** when it was earned (epoch s), null: today */
  at: number | null;
}

export interface ShareDeps {
  /** an app event for the achievements (a share went out) */
  note: (kind: AppEventKind, id?: string) => void;
  /** a share went out: Start's banner has done its job */
  retireBanner: () => void;
  /** the band in use (its hashtag), null when none is chosen */
  tool: () => Tool | null;
}

const KIND_EVENT: Readonly<Record<ShareKind, AppEventKind>> = {
  app: 'share_app', score: 'share_score', game: 'share_game', achievement: 'share_achievement',
};

const today = (sec?: number | null): string => fmtDate(sec ? sec * 1000 : Date.now(), { day: 'numeric', month: 'long', year: 'numeric' });

export class ShareCenter {
  private dialog: ShareDialog | null = null;

  constructor(private readonly d: ShareDeps) {}

  private open(req: ShareRequest): void {
    this.dialog ??= new ShareDialog();
    this.dialog.open(req);
  }

  private done(kind: ShareKind, id: string): () => void {
    let once = false;
    return () => {
      // one share per opening counts once, however many targets were tried
      if (once) return;
      once = true;
      this.d.note(KIND_EVENT[kind], id);
      this.d.retireBanner();
    };
  }

  /** "Poleć Emmanuel": the promo film as a post or a story. */
  app(from: AppShareFrom): void {
    this.open({
      kind: 'app', key: 'app', title: t('share.app.title'), lead: t('share.app.lead'),
      caption: { tool: this.d.tool() },
      formats: { post: promoMedia('post'), story: promoMedia('story') },
      fileBase: 'emmanuel', onShared: this.done('app', from),
    });
  }

  /** A game from its lobby or its demo: the demo film as a story, the game's card as a post. */
  async game(g: GameShare): Promise<void> {
    const demo = pickDemo(await loadDemos(), g.id);
    const card = (format: ShareFormat) => () => renderGameCard({ title: g.title, tagline: g.tagline, bands: g.bands, fill: g.fill, tool: g.tool, hero: g.hero }, format);
    const story: FormatMedia = demo ? { video: demo.video, image: demo.poster, poster: demo.poster } : { image: card('story') };
    this.open({
      kind: 'game', key: `game:${g.id}`, title: t('share.game.title'), lead: t('share.game.lead', { title: g.title.replace(/­/g, '') }),
      caption: { tool: g.tool ?? this.d.tool(), what: g.title.replace(/­/g, '') }, hash: `gra/${g.id}`,
      formats: { story, post: { image: card('post') } },
      fileBase: `emmanuel-${g.id}`, onShared: this.done('game', g.id),
    });
  }

  /** A session's score: its card as a post or a story. */
  score(s: ScoreShare): void {
    const date = today();
    const card = (format: ShareFormat) => () => renderScoreCard({ ...s, date }, format);
    this.open({
      kind: 'score', key: `score:${s.resultId}`, title: t('share.score.title'), lead: t('share.score.lead'),
      caption: { tool: s.tool, what: `${s.title}: ${s.score} ${s.unit}`.trim(), record: s.record, simulated: s.simulated },
      hash: s.hash,
      formats: { post: { image: card('post') }, story: { image: card('story') } },
      fileBase: `emmanuel-${s.gameId}-${s.resultId.replace(/[^a-z0-9]+/gi, '-').slice(-13)}`, onShared: this.done('score', s.gameId),
    });
  }

  /** An achievement: its medal card. */
  achievement(a: AchievementShare): void {
    const date = today(a.at);
    const card = (format: ShareFormat) => () => renderAchievementCard({ ...a, date }, format);
    this.open({
      kind: 'achievement', key: `ach:${a.id}`, title: t('share.ach.title'), lead: t('share.ach.lead', { title: a.title }),
      caption: { tool: a.tool ?? this.d.tool(), what: a.title },
      formats: { post: { image: card('post') }, story: { image: card('story') } },
      fileBase: `emmanuel-${a.id}`, onShared: this.done('achievement', a.id),
    });
  }
}
