/**
 * Achievement medals (DESIGN.md §19): a disc in the tier's colour with a line glyph in the middle.  The glyphs are
 * SVG path data on a 24×24 box, drawn with a round 1.8 stroke, so the same strings serve the DOM (`medalSvg`) and a
 * canvas (`drawMedal`, through Path2D: the share card).  Locked medals are a muted outline, no colour.
 */
import type { AchTier } from './types';

/** Line glyphs, 24×24, stroked (no fill). */
export const GLYPHS = {
  seed: 'M12 21c-2.9 0-5-2.2-5-5.1C7 12.6 12 9.2 12 9.2s5 3.4 5 6.7c0 2.9-2.1 5.1-5 5.1z M12 9.2V5.6 M12 6.4c0-2 1.6-3.4 3.6-3.4 0 2-1.6 3.4-3.6 3.4z',
  tally: 'M6 5v14 M10 5v14 M14 5v14 M18 5v14 M3.5 16.5l17-9',
  flame: 'M12 3c1 3.6 5.5 5.4 5.5 10.4a5.5 5.5 0 0 1-11 0c0-2.4 1.3-4.1 2.5-5.4.3 1.8 1.2 2.8 2.3 3.2C10.8 8.7 11.1 5.6 12 3z',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z M4 10.5h16 M8 3.5v4 M16 3.5v4 M8 14h.01 M12 14h.01 M16 14h.01 M8 17h.01 M12 17h.01',
  hourglass: 'M7 3h10 M7 21h10 M8 3v2.5c0 2.6 4 4.4 4 6.5s-4 3.9-4 6.5V21 M16 3v2.5c0 2.6-4 4.4-4 6.5s4 3.9 4 6.5V21',
  week: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z M4 10.5h16 M8 3.5v4 M16 3.5v4 M9 15.5l2 2 4-4',
  rhythm: 'M4 20h16 M6.5 20v-4 M10.5 20v-7 M14.5 20v-10 M18.5 20V6',
  sprout: 'M4 20h16 M12 20v-7 M12 13c0-3 2.4-5.2 5.6-5.2 0 3-2.4 5.2-5.6 5.2z M12 15.5c0-2.5-2-4.4-4.6-4.4 0 2.5 2 4.4 4.6 4.4z',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z',
  grid: 'M4.5 4.5h6v6h-6z M13.5 4.5h6v6h-6z M4.5 13.5h6v6h-6z M13.5 13.5h6v6h-6z',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0z M8 6H5c0 2 1.3 3.6 3.2 4 M16 6h3c0 2-1.3 3.6-3.2 4 M12 13v3.5 M8 20h8 M9.5 16.5h5V20h-5z',
  heart: 'M12 19.5s-7-4.3-7-9.6A3.9 3.9 0 0 1 12 7.4a3.9 3.9 0 0 1 7 2.5c0 5.3-7 9.6-7 9.6z',
  star: 'M12 3.6l2.6 5.2 5.8.9-4.2 4.1 1 5.7-5.2-2.7-5.2 2.7 1-5.7-4.2-4.1 5.8-.9z',
  band: 'M4 15a8 8 0 0 1 16 0 M4 15v3 M20 15v3 M8.6 10.2h.01 M12 8.9h.01 M15.4 10.2h.01',
  bands: 'M2.5 16a6.5 6.5 0 0 1 13 0 M8.5 16a6.5 6.5 0 0 1 13 0 M2.5 16v2.5 M21.5 16v2.5',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z M12 12h.01',
  hold: 'M3.5 12h3 M17.5 12h3 M6.5 7.5v9 M17.5 7.5v9 M6.5 12h11',
  pulse: 'M3 12h4l2-4.5 3.2 9 2.3-4.5H21',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7.5V12l3 2',
  gauge: 'M4.2 16.5a8.5 8.5 0 1 1 15.6 0 M12 13.5l3.6-3.6 M12 13.5h.01',
  play: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M10 8.6v6.8l5.6-3.4z',
  share: 'M18 3.6a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z M6 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z M18 16a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z M8 10.9l8-4.3 M8 13.1l8 4.3',
  speech: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M8.5 10.5h7',
  book: 'M4 5.6c2.6-1 5.4-.9 8 .6 2.6-1.5 5.4-1.6 8-.6V19c-2.6-1-5.4-.9-8 .6-2.6-1.5-5.4-1.6-8-.6z M12 6.2v13.4',
  download: 'M12 4v11 M7.5 10.5 12 15l4.5-4.5 M5 19.5h14',
  phone: 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3z M11 18h2',
  cards: 'M6 7h9a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z M8.5 3.5H18a1 1 0 0 1 1 1V17',
  balance: 'M10.8 4.6a7.4 7.4 0 0 0 0 14.8z M13.2 4.6a7.4 7.4 0 0 1 0 14.8z',
  sparkle: 'M12 3c.8 4.6 4.4 8.2 9 9-4.6.8-8.2 4.4-9 9-.8-4.6-4.4-8.2-9-9 4.6-.8 8.2-4.4 9-9z',
  sunrise: 'M3 17.5h18 M7 17.5a5 5 0 0 1 10 0 M12 5v3 M5.4 9.4l2 2 M18.6 9.4l-2 2 M7 21h10',
  moon: 'M19 14.6A7.6 7.6 0 0 1 9.4 5a7.6 7.6 0 1 0 9.6 9.6z M17 4v3 M15.5 5.5h3',
  cross: 'M12 3.5v17 M7 8.5h10',
  nativity: 'M12 2.5v19 M5 9h14 M7.2 4.2l9.6 9.6 M16.8 4.2l-9.6 9.6',
  easter: 'M12 3.5v10 M8.5 7h7 M3 20.5h18 M5 20.5a7 7 0 0 1 14 0',
  medal: 'M7 3h3l2 5 2-5h3l-3 6.3 M12 9.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z M12 12.6v4.8',
  /** a hidden achievement's medal: no hint of the condition */
  secret: 'M9.3 9.2a2.8 2.8 0 1 1 4 2.5c-.9.4-1.3 1.1-1.3 2v.5 M12 17.3h.01',
} as const satisfies Record<string, string>;

export type GlyphId = keyof typeof GLYPHS;

export const isGlyph = (g: string): g is GlyphId => Object.prototype.hasOwnProperty.call(GLYPHS, g);

/** The tiers' colours: bronze, silver and the brand's one warm gold. `ink` is the glyph on the disc. */
export const TIER_COLOURS: Readonly<Record<AchTier, { fill: string; rim: string; light: string; ink: string }>> = {
  bronze: { fill: '#c98a4e', rim: '#8d5a2b', light: '#e9b887', ink: '#3b2312' },
  silver: { fill: '#cfd6e0', rim: '#8e98a7', light: '#f2f5f9', ink: '#26303c' },
  gold: { fill: '#f2c35c', rim: '#b5852a', light: '#ffe6a6', ink: '#3d2a06' },
};
/** A medal not yet earned: a desaturated outline. */
export const LOCKED_COLOURS = { rim: '#5f5b53', ink: '#77726a', fill: 'rgba(236,228,214,.035)' } as const;

/** The medal's geometry on a 48×48 box: the disc, its inner ring, the sheen, the glyph's 24×24 box at (12, 12). */
const BOX = 48, R = 21, RING = 17;
const SHEEN = 'M9.5 17.5a15.5 15.5 0 0 1 8-8';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag: string, attrs: Record<string, string | number>): SVGElement => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};

/** A medal for the page: an `<svg>` (aria-hidden; the tile names it). */
export function medalSvg(tier: AchTier, glyph: string, locked = false): SVGSVGElement {
  const svg = el('svg', { viewBox: `0 0 ${BOX} ${BOX}`, class: `ach-medal-svg ${locked ? 'locked' : tier}`, 'aria-hidden': 'true', focusable: 'false' }) as SVGSVGElement;
  const c = TIER_COLOURS[tier];
  const d = GLYPHS[isGlyph(glyph) ? glyph : 'star'];
  if (locked) {
    svg.append(
      el('circle', { cx: 24, cy: 24, r: R, fill: LOCKED_COLOURS.fill, stroke: LOCKED_COLOURS.rim, 'stroke-width': 1.5, 'stroke-dasharray': '3 3.2' }),
      el('path', { d, transform: 'translate(12 12)', fill: 'none', stroke: LOCKED_COLOURS.ink, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    );
    return svg;
  }
  svg.append(
    el('circle', { cx: 24, cy: 24, r: R, fill: c.fill, stroke: c.rim, 'stroke-width': 2 }),
    el('circle', { cx: 24, cy: 24, r: RING, fill: 'none', stroke: c.light, 'stroke-width': 1, opacity: 0.55 }),
    el('path', { d: SHEEN, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.4 }),
    el('path', { d, transform: 'translate(12 12)', fill: 'none', stroke: c.ink, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  );
  return svg;
}

/** A small glyph alone (a button's icon), in the text's colour. */
export function glyphSvg(glyph: GlyphId, cls = 'ach-glyph'): SVGSVGElement {
  const svg = el('svg', { viewBox: '0 0 24 24', class: cls, 'aria-hidden': 'true', focusable: 'false' }) as SVGSVGElement;
  svg.append(el('path', { d: GLYPHS[glyph], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}

/**
 * The same medal on a canvas (the share card): centred on (cx, cy), `r` the outer radius of the disc in canvas
 * pixels.  Leaves the context's state as it found it.
 */
export function drawMedal(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, tier: AchTier, glyph: string, locked = false): void {
  const s = r / (R + 1);
  const c = TIER_COLOURS[tier];
  const d = GLYPHS[isGlyph(glyph) ? glyph : 'star'];
  ctx.save();
  ctx.translate(cx - 24 * s, cy - 24 * s);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const disc = () => { ctx.beginPath(); ctx.arc(24, 24, R, 0, Math.PI * 2); };
  if (locked) {
    disc();
    ctx.fillStyle = LOCKED_COLOURS.fill;
    ctx.fill();
    ctx.setLineDash([3, 3.2]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = LOCKED_COLOURS.rim;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    disc();
    ctx.fillStyle = c.fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = c.rim;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(24, 24, RING, 0, Math.PI * 2);
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    ctx.strokeStyle = c.light;
    ctx.stroke();
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke(new Path2D(SHEEN));
    ctx.globalAlpha = 1;
  }
  ctx.translate(12, 12);
  ctx.lineWidth = locked ? 1.6 : 1.8;
  ctx.strokeStyle = locked ? LOCKED_COLOURS.ink : c.ink;
  ctx.stroke(new Path2D(d));
  ctx.restore();
}
