/**
 * The pictures a share carries, drawn on the device (DESIGN.md §18): a session's score card, a game's card and an
 * achievement's card, each as a post (4:5, 1080×1350) or a story (9:16, 1080×1920).  The night-instrument look of the
 * app: deep ink, the game's own world at the top (its lobby picture), warm off-white type, the band's accent in the
 * wordmark's "el", gold only for a record and a medal.  Fonts are the app's own (bundled), loaded before drawing.
 */
import { lang } from '../i18n';
import { t } from '../i18n/share';
import type { Tool } from '../tools';
import { SITE_URL, type ShareFormat } from './caption';

export const CARD_SIZE: Readonly<Record<ShareFormat, { w: number; h: number }>> = {
  post: { w: 1080, h: 1350 },
  story: { w: 1080, h: 1920 },
};

const INK = '#0a0b0d', INK2 = '#10131b', TX = '#efe8dc', TX2 = '#aca597', TX3 = '#757063', GOLD = '#e0b664', GOLD2 = '#f3d58f';
const ACCENT: Readonly<Record<Tool, string>> = { fnirs: '#ff7a59', eeg: '#7aa2ff' };
const HEAD = '"Fraunces Variable", "Fraunces", Georgia, serif';
const UI = '"Manrope Variable", "Manrope", system-ui, sans-serif';
const PAD = 72;

/** Draws a game's world into (0,0)–(w,h) of `ctx` (its lobby picture, `ArcadeModule.preview`). */
export type HeroPainter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

export interface ScoreCard {
  title: string;
  /** the formatted headline number and its unit */
  score: string;
  unit: string;
  record: boolean;
  simulated: boolean;
  /** up to three [label, value] */
  stats: [string, string][];
  /** activity % per second (the session's curve) */
  series: readonly (number | null)[];
  fill: readonly [string, string, string, string];
  streak: number;
  /** achievements this session unlocked */
  unlocked: number;
  date: string;
  tool: Tool;
  hero?: HeroPainter;
}

export interface GameCard {
  title: string;
  tagline: string;
  /** "Mendi · HALO" */
  bands: string;
  fill: readonly [string, string, string, string];
  tool: Tool | null;
  hero?: HeroPainter;
}

export interface AchievementCard {
  title: string;
  text: string;
  /** "Poziom 4 · Korzeń" */
  level: string;
  date: string;
  tool: Tool | null;
  medal: (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) => void;
}

async function fontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`500 120px ${HEAD}`), document.fonts.load(`italic 400 40px ${HEAD}`),
      document.fonts.load(`600 40px ${UI}`), document.fonts.load(`400 30px ${UI}`),
    ]);
  } catch {
    // the system fonts then: a card still comes out
  }
}

function canvasFor(format: ShareFormat): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; w: number; h: number } {
  const { w, h } = CARD_SIZE[format];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2d unavailable');
  return { c, ctx, w, h };
}

const toBlob = (c: HTMLCanvasElement): Promise<Blob> => new Promise((ok, fail) => {
  c.toBlob(b => (b ? ok(b) : fail(new Error('toBlob failed'))), 'image/jpeg', 0.92);
});

/** Lines of `text` that fit `max` px in the current font (at most `lines`; the last one ellipsised). */
export function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, lines = 2): string[] {
  const words = text.replace(/­/g, '').split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= max || !line) line = next;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  if (out.length <= lines) return out;
  const kept = out.slice(0, lines);
  let last = kept[lines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > max) last = last.slice(0, -1);
  kept[lines - 1] = `${last.trimEnd()}…`;
  return kept;
}

/** The largest font size ≤ `size` at which `text` fits `max` px. */
function fitSize(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, size: number, max: number, min = 24): number {
  let px = size;
  ctx.font = font(px);
  while (px > min && ctx.measureText(text).width > max) {
    px -= 4;
    ctx.font = font(px);
  }
  return px;
}

/** "#rrggbb" with an alpha. */
export function withAlpha(hex: string, a: number): string {
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return `rgba(255,255,255,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Ink with a soft glow in the game's colour. */
function background(ctx: CanvasRenderingContext2D, w: number, h: number, glow: string): void {
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.5, h * 0.55, 40, w * 0.5, h * 0.55, h * 0.75);
  g.addColorStop(0, withAlpha(glow, 0.2));
  g.addColorStop(1, withAlpha(glow, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/**
 * The game's world across the top, drawn at half size (a lobby picture's scale) and doubled, fading into the ink; a
 * gradient of the game's colours when there is no painter or it fails.
 */
function hero(ctx: CanvasRenderingContext2D, w: number, hh: number, fill: readonly string[], paint?: HeroPainter): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, hh);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, hh);
  g.addColorStop(0, fill[0]); g.addColorStop(0.45, fill[1]); g.addColorStop(0.8, fill[2]); g.addColorStop(1, fill[3]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, hh);
  if (paint) {
    try {
      ctx.save();
      ctx.scale(2, 2);
      paint(ctx, w / 2, hh / 2);
      ctx.restore();
    } catch (e) {
      console.error(e);
    }
  }
  ctx.restore();
  // into the ink, and a shade under the wordmark
  const fade = ctx.createLinearGradient(0, hh * 0.45, 0, hh);
  fade.addColorStop(0, 'rgba(10,11,13,0)');
  fade.addColorStop(1, INK);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, w, hh + 1);
  const top = ctx.createLinearGradient(0, 0, 0, 180);
  top.addColorStop(0, 'rgba(10,11,13,.55)');
  top.addColorStop(1, 'rgba(10,11,13,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, 180);
}

/** The wordmark "Emmanuel" with "el" lit in the band's accent. */
function wordmark(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, accent: string): void {
  ctx.font = `600 ${px}px ${HEAD}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = TX;
  ctx.fillText('Emmanu', x, y);
  ctx.fillStyle = accent;
  ctx.fillText('el', x + ctx.measureText('Emmanu').width, y);
}

/** The top bar over the picture: the wordmark, and the date (or a label) on the right. */
function topBar(ctx: CanvasRenderingContext2D, w: number, accent: string, right: string): void {
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = 18;
  wordmark(ctx, PAD, PAD + 30, 52, accent);
  ctx.font = `600 28px ${UI}`;
  ctx.fillStyle = TX;
  ctx.textAlign = 'right';
  ctx.fillText(right, w - PAD, PAD + 22);
  ctx.textAlign = 'left';
  ctx.shadowBlur = 0;
}

/** The tagline and the address at the bottom. */
function footer(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const y = h - PAD;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(239,232,220,.14)';
  ctx.fillRect(PAD, y - 104, w - PAD * 2, 2);
  ctx.font = `italic 400 36px ${HEAD}`;
  ctx.fillStyle = TX2;
  ctx.fillText(wrap(ctx, t('card.tagline'), w - PAD * 2, 1)[0], PAD, y - 50);
  ctx.font = `500 24px ${UI}`;
  ctx.fillStyle = TX3;
  ctx.fillText(SITE_URL.replace(/^https:\/\//, '').replace(/\/$/, ''), PAD, y);
}

/** A pill (the record, the simulator, the bands): returns its width. */
function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg: string, px = 28): number {
  ctx.font = `700 ${px}px ${UI}`;
  const tw = ctx.measureText(text).width;
  const hgt = px * 1.7, wd = tw + px * 1.4;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y - hgt / 2, wd, hgt, hgt / 2);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + px * 0.7, y + 1);
  ctx.textBaseline = 'alphabetic';
  return wd;
}

/** A five-point star (the record) centred at (cx, cy). */
function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** The flame of the streak, the app sprite's path (24×24 box scaled to `s`). */
function flame(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 24, s / 24);
  ctx.fillStyle = color;
  ctx.fill(new Path2D('M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z'));
  ctx.restore();
}

/** The session's curve: activity per second as the game's coloured area over a dashed zero line. */
export function curve(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, series: readonly (number | null)[], fill: readonly string[]): void {
  const vals = series.map(v => v ?? 0);
  ctx.save();
  ctx.fillStyle = INK2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, hh, 24);
  ctx.fill();
  ctx.clip();
  if (vals.length >= 2) {
    const hi = Math.max(10, ...vals), lo = Math.min(-5, ...vals);
    const yy = (v: number) => y + 14 + (hh - 28) * (1 - (v - lo) / (hi - lo));
    const g = ctx.createLinearGradient(0, y, 0, y + hh);
    g.addColorStop(0, fill[0]); g.addColorStop(0.35, fill[1]); g.addColorStop(0.7, fill[2]); g.addColorStop(1, fill[3]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y + hh);
    vals.forEach((v, i) => ctx.lineTo(x + (w * i) / (vals.length - 1), yy(v)));
    ctx.lineTo(x + w, y + hh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(x, yy(0));
    ctx.lineTo(x + w, yy(0));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** A session's score: the picture a "share score" carries. */
export async function renderScoreCard(d: ScoreCard, format: ShareFormat): Promise<Blob> {
  await fontsReady();
  const { c, ctx, w, h } = canvasFor(format);
  const story = format === 'story';
  const accent = ACCENT[d.tool];
  background(ctx, w, h, d.fill[1]);
  const heroH = story ? 760 : 470;
  hero(ctx, w, heroH, d.fill, d.hero);
  topBar(ctx, w, accent, d.date);
  let y = heroH - (story ? 20 : 40);
  // the title, then the number
  ctx.textAlign = 'left';
  ctx.fillStyle = TX2;
  ctx.font = `600 34px ${UI}`;
  for (const line of wrap(ctx, d.title.toLocaleUpperCase(lang), w - PAD * 2, 2)) {
    ctx.fillText(line, PAD, y);
    y += 44;
  }
  ctx.font = `500 56px ${UI}`;
  const unitW = ctx.measureText(d.unit).width;
  const px = fitSize(ctx, d.score, s => `500 ${s}px ${HEAD}`, story ? 230 : 200, w - PAD * 2 - unitW - 24, 80);
  y += px * 0.86;
  ctx.fillStyle = TX;
  ctx.font = `500 ${px}px ${HEAD}`;
  ctx.fillText(d.score, PAD, y);
  const bw = ctx.measureText(d.score).width;
  ctx.font = `500 56px ${UI}`;
  ctx.fillStyle = TX2;
  ctx.fillText(d.unit, PAD + bw + 24, y);
  y += 64;
  // the record, and the simulator said honestly
  let x0 = PAD;
  if (d.record) {
    star(ctx, x0 + 22, y, 22, GOLD2);
    x0 += 54;
    x0 += pill(ctx, x0, y, t('card.record'), withAlpha(GOLD, 0.2), GOLD2) + 16;
  }
  if (d.simulated) pill(ctx, x0, y, t('card.sim'), 'rgba(239,232,220,.1)', TX2, 24);
  y += d.record || d.simulated ? 70 : 16;
  // the training's numbers
  const stats = d.stats.slice(0, 3);
  if (stats.length) {
    const colW = (w - PAD * 2) / stats.length;
    stats.forEach(([k, v], i) => {
      const x = PAD + colW * i;
      ctx.font = `600 24px ${UI}`;
      ctx.fillStyle = TX3;
      ctx.fillText(wrap(ctx, k.toLocaleUpperCase(lang), colW - 16, 1)[0], x, y + 10);
      ctx.font = `500 ${fitSize(ctx, v, s => `500 ${s}px ${HEAD}`, 54, colW - 16, 28)}px ${HEAD}`;
      ctx.fillStyle = TX;
      ctx.fillText(v, x, y + 72);
    });
    y += 108;
  }
  // the curve: what the band read, second by second
  const curveH = story ? 300 : 170;
  ctx.font = `600 24px ${UI}`;
  ctx.fillStyle = TX3;
  ctx.fillText(t('card.signal').toLocaleUpperCase(lang), PAD, y + 8);
  y += 26;
  curve(ctx, PAD, y, w - PAD * 2, curveH, d.series, d.fill);
  y += curveH + (story ? 80 : 56);
  // the streak and what the session unlocked
  const parts: string[] = [];
  if (d.streak > 0) parts.push(t('card.streak', { n: d.streak }));
  if (d.unlocked > 0) parts.push(t('card.unlocked', { n: d.unlocked }));
  if (parts.length && y < h - PAD - 130) {
    if (d.streak > 0) flame(ctx, PAD, y - 34, 40, accent);
    ctx.font = `600 32px ${UI}`;
    ctx.fillStyle = TX;
    ctx.fillText(parts.join(' · '), PAD + (d.streak > 0 ? 52 : 0), y);
  }
  footer(ctx, w, h);
  return toBlob(c);
}

/** A game: its world, its name and line, the bands it reads. */
export async function renderGameCard(d: GameCard, format: ShareFormat): Promise<Blob> {
  await fontsReady();
  const { c, ctx, w, h } = canvasFor(format);
  const accent = ACCENT[d.tool ?? 'fnirs'];
  background(ctx, w, h, d.fill[1]);
  const heroH = format === 'story' ? 1080 : 760;
  hero(ctx, w, heroH, d.fill, d.hero);
  topBar(ctx, w, accent, t('card.game'));
  let y = heroH - 30;
  const title = d.title.replace(/­/g, '');
  const px = fitSize(ctx, title, s => `500 ${s}px ${HEAD}`, 110, w - PAD * 2, 56);
  ctx.font = `500 ${px}px ${HEAD}`;
  ctx.fillStyle = TX;
  for (const line of wrap(ctx, title, w - PAD * 2, 2)) {
    ctx.fillText(line, PAD, y);
    y += px * 1.05;
  }
  y += 12;
  ctx.font = `400 40px ${UI}`;
  ctx.fillStyle = TX2;
  for (const line of wrap(ctx, d.tagline, w - PAD * 2, 3)) {
    ctx.fillText(line, PAD, y);
    y += 54;
  }
  y += 30;
  pill(ctx, PAD, y, d.bands, withAlpha(accent, 0.18), TX, 28);
  footer(ctx, w, h);
  return toBlob(c);
}

/** An achievement: its medal, title and line, the level. */
export async function renderAchievementCard(d: AchievementCard, format: ShareFormat): Promise<Blob> {
  await fontsReady();
  const { c, ctx, w, h } = canvasFor(format);
  const accent = ACCENT[d.tool ?? 'fnirs'];
  background(ctx, w, h, GOLD);
  topBar(ctx, w, accent, d.date);
  const story = format === 'story';
  const cy = story ? 640 : 470, r = story ? 230 : 190;
  const glow = ctx.createRadialGradient(w / 2, cy, r * 0.4, w / 2, cy, r * 2.2);
  glow.addColorStop(0, withAlpha(GOLD, 0.28));
  glow.addColorStop(1, withAlpha(GOLD, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, cy - r * 2.2, w, r * 4.4);
  d.medal(ctx, w / 2, cy, r);
  let y = cy + r + (story ? 150 : 110);
  ctx.textAlign = 'center';
  ctx.font = `600 32px ${UI}`;
  ctx.fillStyle = GOLD2;
  ctx.fillText(t('card.achievement').toLocaleUpperCase(lang), w / 2, y);
  y += 96;
  ctx.fillStyle = TX;
  const px = fitSize(ctx, d.title, s => `500 ${s}px ${HEAD}`, 92, w - PAD * 2, 48);
  ctx.font = `500 ${px}px ${HEAD}`;
  for (const line of wrap(ctx, d.title, w - PAD * 2, 2)) {
    ctx.fillText(line, w / 2, y);
    y += px * 1.08;
  }
  ctx.font = `400 38px ${UI}`;
  ctx.fillStyle = TX2;
  for (const line of wrap(ctx, d.text, w - PAD * 2.5, 3)) {
    ctx.fillText(line, w / 2, y);
    y += 52;
  }
  y += 36;
  ctx.font = `600 32px ${UI}`;
  ctx.fillStyle = TX3;
  ctx.fillText(d.level, w / 2, y);
  ctx.textAlign = 'left';
  footer(ctx, w, h);
  return toBlob(c);
}
