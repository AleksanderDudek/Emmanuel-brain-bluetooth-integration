#!/usr/bin/env node
/**
 * The promo films and pictures that "Poleć Emmanuel" shares (DESIGN.md §18), cut from the games' demo films (§20):
 *
 *   public/promo/emmanuel-story-<lang>.mp4   9:16, 1080×1920: a title card, six games, an end card (~20 s)
 *   public/promo/emmanuel-post-<lang>.mp4    4:5, 1080×1350: the same, each game on a blurred copy of itself
 *   public/promo/emmanuel-{story,post}-<lang>.jpg   the end card: shared when a film cannot be, and the films' posters
 *   public/promo/og.jpg                      1200×630 link preview, one for every language
 *
 * The cards are HTML in the app's own fonts and colours, rendered by Playwright against a running dev server (it
 * serves the fonts and public/demos); ffmpeg cuts the games' clips, lays the cards and the games' names over them and
 * joins everything with short cross-fades.  Languages: pl and en (German and Swedish players get the English one).
 *
 *   npx vite --port 5190 --strictPort &
 *   node scripts/render-promo.mjs --port 5190 [--lang pl,en] [--games poslaniec,latarnik,kintsugi,geoda,firmament,rzeki]
 */
import { mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright-core';

const execFileP = promisify(execFile);
const ffmpeg = args => execFileP('ffmpeg', ['-y', '-loglevel', 'error', ...args], { maxBuffer: 1 << 24 });
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const ROOT = resolve(import.meta.dirname, '..');
const port = arg('port', '5190');
const HOST = `http://localhost:${port}`;
const langs = arg('lang', 'pl,en').split(',');
const games = arg('games', 'poslaniec,latarnik,kintsugi,geoda,firmament,rzeki').split(',');
const OUT = join(ROOT, 'public/promo');
const DEMOS = join(ROOT, 'public/demos');
const TMP = join(tmpdir(), `emmanuel-promo-${process.pid}`);
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome']
  .filter(Boolean).find(p => existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME_PATH');

const CLIP_SEC = 2.6, FADE = 0.35, INTRO_SEC = 2.8, OUTRO_SEC = 3.6, FPS = 30;
/** where in a demo the clip starts: the game is under way and the gauge has moved */
const CLIP_FROM = 4.2;
const SIZE = { story: { w: 1080, h: 1920 }, post: { w: 1080, h: 1350 } };

/** Words on the cards: the app's own (DESIGN §11, index.html's lede and meta description). */
const WORDS = {
  pl: {
    tagline: 'Bóg z nami.', descriptor: 'Trenuj ciszę, w której zaczyna się modlitwa.',
    what: 'Trening skupienia i gry z opaską Mendi albo BrainAccess HALO',
    free: 'Za darmo · bez konta · działa offline', play: 'Twoje skupienie prowadzi grę',
  },
  en: {
    tagline: 'God with us.', descriptor: 'Train the stillness where prayer begins.',
    what: 'Focus training and games with a Mendi or BrainAccess HALO headband',
    free: 'Free · no sign-up · works offline', play: 'Your focus plays the game',
  },
};
const SITE = 'aleksanderdudek.github.io/Emmanuel-brain-bluetooth-integration';

/** The games' names in pl and en, read from the arcade catalog (`'<id>.title': '…'` in `const pl` and `const en`). */
async function titles() {
  const src = await readFile(join(ROOT, 'src/i18n/arcade.ts'), 'utf8');
  const enAt = src.indexOf('const en'), deAt = src.indexOf('const de');
  const read = part => Object.fromEntries([...part.matchAll(/'([a-z0-9]+)\.title': '([^']+)'/g)].map(m => [m[1], m[2]]));
  return { pl: read(src.slice(0, enAt)), en: read(src.slice(enAt, deAt)) };
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The app's colours (src/styles.css :root, the Mendi accent) and fonts (Fraunces opsz, Manrope). */
const CARD_CSS = `
  :root{--ink:#06070b;--tx:#efe8dc;--tx2:#aca597;--tx3:#757063;--acc:#ff7a59;--acc2:#ffb35c;--gold:#e0b664;--gold2:#f3d58f}
  *{box-sizing:border-box;margin:0}
  html,body{background:transparent}
  body{font-family:'Manrope Variable',system-ui,sans-serif;color:var(--tx)}
  .card{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
    background:radial-gradient(ellipse at 50% 42%,rgba(255,122,89,.20),rgba(255,122,89,0) 58%),
      radial-gradient(ellipse at 50% 78%,rgba(224,182,100,.15),rgba(0,0,0,0) 55%),var(--ink)}
  .mark{font-family:'Fraunces Variable',Georgia,serif;font-weight:600;letter-spacing:-.02em;font-variation-settings:"opsz" 144;line-height:1}
  .mark span{color:var(--acc)}
  .tag{font-family:'Fraunces Variable',Georgia,serif;font-style:italic;color:var(--gold2);font-variation-settings:"opsz" 72}
  .desc{font-family:'Fraunces Variable',Georgia,serif;color:var(--tx);line-height:1.22;font-variation-settings:"opsz" 72}
  .what{color:var(--tx2);font-weight:600;line-height:1.35}
  .site{color:var(--tx3);font-weight:600;letter-spacing:.01em}
  .pill{display:inline-block;border-radius:999px;font-weight:700;background:rgba(8,10,16,.8);border:2px solid rgba(224,182,100,.6);color:var(--tx);
    box-shadow:0 10px 40px rgba(0,0,0,.45)}
  .pill small{display:block;font-weight:700;color:var(--gold2);letter-spacing:.14em;text-transform:uppercase}
  .row{display:flex;gap:28px;justify-content:center}
  .row img{border-radius:26px;border:2px solid rgba(239,232,220,.18);object-fit:cover;box-shadow:0 18px 50px rgba(0,0,0,.5)}
  .icon{border-radius:22%}
`;
const doc = inner => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${HOST}/node_modules/@fontsource-variable/fraunces/opsz.css">
<link rel="stylesheet" href="${HOST}/node_modules/@fontsource-variable/fraunces/opsz-italic.css">
<link rel="stylesheet" href="${HOST}/node_modules/@fontsource-variable/manrope/index.css">
<style>${CARD_CSS}</style></head><body><div id="c">${inner}</div></body></html>`;

/** One card as a picture, from a page of its own (fonts and images loaded before the shot). */
async function shoot(page, inner, w, h, file, transparent = false) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(doc(inner), { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await Promise.all([
      document.fonts.load('600 40px "Fraunces Variable"'), document.fonts.load('italic 400 40px "Fraunces Variable"'),
      document.fonts.load('700 40px "Manrope Variable"'),
    ]);
    await document.fonts.ready;
    await Promise.all([...document.images].map(i => (i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))));
  });
  const jpg = file.endsWith('.jpg');
  await page.locator('#c').screenshot({ path: file, omitBackground: transparent, type: jpg ? 'jpeg' : 'png', ...(jpg ? { quality: 88 } : {}) });
}

const mark = px => `<div class="mark" style="font-size:${px}px">Emmanu<span>el</span></div>`;
const icon = px => `<img class="icon" src="${HOST}/favicon.svg" width="${px}" height="${px}" alt="">`;

function introHtml(l, w, h) {
  const k = w / 1080, W = WORDS[l], tall = h / w > 1.5;
  return `<div class="card" style="width:${w}px;height:${h}px;gap:${36 * k}px;padding:${90 * k}px">
    ${icon(Math.round((tall ? 220 : 170) * k))}
    ${mark(Math.round((tall ? 170 : 150) * k))}
    <div class="tag" style="font-size:${Math.round(64 * k)}px">${esc(W.tagline)}</div>
    <div class="desc" style="font-size:${Math.round(60 * k)}px;max-width:${880 * k}px;margin-top:${30 * k}px">${esc(W.descriptor)}</div>
  </div>`;
}

function outroHtml(l, w, h, posters) {
  const k = w / 1080, W = WORDS[l], tall = h / w > 1.5;
  const pw = Math.round((tall ? 290 : 190) * k);
  return `<div class="card" style="width:${w}px;height:${h}px;gap:${30 * k}px;padding:${70 * k}px">
    ${mark(Math.round(130 * k))}
    <div class="tag" style="font-size:${Math.round(52 * k)}px">${esc(W.tagline)}</div>
    <div class="row" style="margin:${22 * k}px 0">${posters.map(p => `<img src="${p}" width="${pw}" height="${Math.round(pw * 16 / 9)}" alt="">`).join('')}</div>
    <div class="what" style="font-size:${Math.round(40 * k)}px;max-width:${900 * k}px">${esc(W.what)}</div>
    <div class="what" style="font-size:${Math.round(38 * k)}px;color:var(--gold2)">${esc(W.free)}</div>
    <div class="site" style="font-size:${Math.round(29 * k)}px;margin-top:${16 * k}px">${SITE.split('/').map((part, i, a) => `<span style="white-space:nowrap">${esc(part)}${i < a.length - 1 ? '/' : ''}</span>`).join('<wbr>')}</div>
  </div>`;
}

/** The game's name over its clip: a pill in the lower third (the HUD is at the top, the signal dock at the bottom). */
function labelHtml(l, w, h, title) {
  const k = w / 1080;
  return `<div style="width:${w}px;height:${h}px;position:relative">
    <div class="pill" style="position:absolute;left:50%;transform:translateX(-50%);bottom:${Math.round(h * 0.2)}px;padding:${18 * k}px ${46 * k}px;font-size:${Math.round(52 * k)}px;white-space:nowrap">
      <small style="font-size:${Math.round(22 * k)}px;margin-bottom:${6 * k}px">${esc(WORDS[l].play)}</small>${esc(title)}</div>
  </div>`;
}

function ogHtml(posters) {
  return `<div class="card" style="width:1200px;height:630px;flex-direction:row;gap:56px;padding:60px">
    <div style="display:flex;flex-direction:column;align-items:flex-start;gap:16px;text-align:left;max-width:600px">
      <div style="display:flex;align-items:center;gap:22px">${icon(96)}${mark(108)}</div>
      <div class="tag" style="font-size:42px">Bóg z nami · God with us</div>
      <div class="what" style="font-size:28px;margin-top:8px">Neurofeedback · Mendi · BrainAccess HALO</div>
      <div class="what" style="font-size:24px;color:var(--gold2)">Polski · English · Deutsch · Svenska</div>
    </div>
    <div class="row" style="gap:18px">${posters.map(p => `<img src="${p}" width="150" height="267" alt="">`).join('')}</div>
  </div>`;
}

/** Every segment is normalised (size, 30 fps, yuv420p, near-lossless) so the cross-fades can join them. */
const SEG = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-an'];

async function stillSegment(png, sec, w, h, out) {
  await ffmpeg(['-loop', '1', '-framerate', String(FPS), '-t', String(sec), '-i', png, '-vf', `scale=${w}:${h},format=yuv420p`, ...SEG, out]);
}

async function clipSegment(format, demo, label, w, h, out) {
  // the demo is 540×960 (9:16): the story doubles it; the post sets it full height on a blurred, darkened copy
  const base = format === 'story'
    ? `[0:v]scale=${w}:${h}:flags=lanczos[b]`
    : `[0:v]split[a][c];[a]scale=${w}:-2,crop=${w}:${h},gblur=sigma=36,eq=brightness=-0.2[bg];[c]scale=-2:${h}:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:0[b]`;
  await ffmpeg(['-ss', String(CLIP_FROM), '-t', String(CLIP_SEC), '-i', demo, '-i', label, '-filter_complex',
    `${base};[b][1:v]overlay=0:0,fps=${FPS},format=yuv420p[v]`, '-map', '[v]', ...SEG, out]);
}

/** The segments joined with cross-fades, encoded small: H.264 main, fast start, no sound. */
async function montage(segs, durs, out) {
  let chain = '', last = '[0:v]', t = 0;
  for (let i = 1; i < segs.length; i++) {
    t += durs[i - 1] - FADE;
    const tag = i === segs.length - 1 ? '[v]' : `[x${i}]`;
    chain += `${i > 1 ? ';' : ''}${last}[${i}:v]xfade=transition=fade:duration=${FADE}:offset=${t.toFixed(3)}${tag}`;
    last = tag;
  }
  await ffmpeg([...segs.flatMap(s => ['-i', s]), '-filter_complex', chain, '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-profile:v', 'main', '-maxrate', '2500k', '-bufsize', '5000k',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
}

await rm(TMP, { recursive: true, force: true });
await mkdir(TMP, { recursive: true });
await mkdir(OUT, { recursive: true });
const names = await titles();
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ deviceScaleFactor: 1, bypassCSP: true });
const page = await ctx.newPage();
// the cards are written into a blank page of the dev server's own origin, so its fonts load as same-origin
await page.route(`${HOST}/__promo.html`, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>promo</title>' }));
await page.goto(`${HOST}/__promo.html`);
try {
  for (const l of langs) {
    for (const id of games) {
      if (!existsSync(join(DEMOS, l, `${id}.mp4`))) throw new Error(`missing demo ${l}/${id}: run scripts/record-demos.mjs first`);
    }
    const posters = games.slice(0, 3).map(id => `${HOST}/demos/${l}/${id}.jpg`);
    for (const format of ['story', 'post']) {
      const { w, h } = SIZE[format];
      const tag = `${l}-${format}`;
      const intro = join(TMP, `${tag}-intro.png`), outro = join(TMP, `${tag}-outro.png`);
      await shoot(page, introHtml(l, w, h), w, h, intro);
      await shoot(page, outroHtml(l, w, h, posters), w, h, outro);
      const segs = [join(TMP, `${tag}-0.mp4`)], durs = [INTRO_SEC];
      await stillSegment(intro, INTRO_SEC, w, h, segs[0]);
      for (const [i, id] of games.entries()) {
        const label = join(TMP, `${tag}-label-${id}.png`), seg = join(TMP, `${tag}-${i + 1}.mp4`);
        await shoot(page, labelHtml(l, w, h, (names[l][id] ?? id).replace(/­/g, '')), w, h, label, true);
        await clipSegment(format, join(DEMOS, l, `${id}.mp4`), label, w, h, seg);
        segs.push(seg);
        durs.push(CLIP_SEC);
      }
      segs.push(join(TMP, `${tag}-z.mp4`));
      durs.push(OUTRO_SEC);
      await stillSegment(outro, OUTRO_SEC, w, h, segs.at(-1));
      const film = join(OUT, `emmanuel-${format}-${l}.mp4`);
      await montage(segs, durs, film);
      // the still (the film's poster, and what is shared when a film cannot be): the end card
      await shoot(page, outroHtml(l, w, h, posters), w, h, join(OUT, `emmanuel-${format}-${l}.jpg`));
      console.log(`✓ ${film}`);
    }
  }
  await shoot(page, ogHtml(games.slice(0, 3).map(id => `${HOST}/demos/pl/${id}.jpg`)), 1200, 630, join(OUT, 'og.jpg'));
  console.log(`✓ ${join(OUT, 'og.jpg')}`);
} finally {
  await ctx.close();
  await browser.close();
  await rm(TMP, { recursive: true, force: true });
}
