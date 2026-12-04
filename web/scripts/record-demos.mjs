#!/usr/bin/env node
/**
 * The games' demo films (DESIGN.md §20): Playwright opens the app on a phone-sized screen, picks Mendi on its simulator,
 * starts each arcade game from its lobby and plays it — the simulator's focus switched on and off so the band visibly
 * drives the game, and taps on the game's own targets (or the middle of the screen) — while it records the page.
 * ffmpeg then cuts the countdown's end and the first seconds of play out of the recording and encodes a small MP4
 * (H.264, no sound, fast start) and a poster frame for each game and language:
 *
 *   public/demos/<lang>/<id>.mp4   ~14 s, 540×960
 *   public/demos/<lang>/<id>.jpg   the poster (a frame from the middle of the clip)
 *   public/demos/index.json        what exists: { "<lang>": { "<id>": { sec, bytes } } }
 *
 *   npx vite --port 5190 --strictPort &       (or a built app: npx vite preview --port 5190)
 *   node scripts/record-demos.mjs --port 5190 [--games geoda,arka|all] [--lang pl,en] [--jobs 3] [--play 13]
 *
 * Needs Google Chrome (CHROME_PATH) and ffmpeg on the PATH; Playwright's own video encoder comes with
 * `npx playwright-core install ffmpeg`.
 */
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright-core';

const execFileP = promisify(execFile);
const ffmpeg = args => execFileP('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const ROOT = resolve(import.meta.dirname, '..');
const port = arg('port', '5190');
const base = arg('base', '/');
const langs = arg('lang', 'pl,en').split(',');
const jobs = Math.max(1, Number(arg('jobs', '3')) || 3);
const playSec = Math.max(6, Number(arg('play', '13')) || 13);
const out = resolve(ROOT, arg('out', 'public/demos'));
const keepRaw = process.argv.includes('--keep-raw');
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).find(p => existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME_PATH');

/** The ids in the registry's order (read from the source, so the script needs no build). */
async function allGames() {
  const src = await readFile(join(ROOT, 'src/arcade/registry.ts'), 'utf8');
  return [...src.matchAll(/^\s{4}id: '([a-z0-9]+)', kind:/gm)].map(m => m[1]);
}
const wanted = arg('games', 'all');
const games = wanted === 'all' ? await allGames() : wanted.split(',');

/**
 * A phone held upright, 540×960 CSS px at 1×: Playwright records CSS pixels (a higher device pixel ratio only puts the
 * same picture in a corner of a bigger frame), so the screen is as big as the film.
 */
const VIEW = { width: 540, height: 960 };
const FILM = VIEW;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now();
const log = m => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s] ${m}`);

/** Only what a player sees: the simulator's own button is hidden (the script still presses it). */
const FILM_CSS = '.sim-focus{visibility:hidden!important}';

async function record(browser, id, lang) {
  const raw = join(tmpdir(), `emmanuel-demo-${id}-${lang}-${process.pid}`);
  await rm(raw, { recursive: true, force: true });
  const context = await browser.newContext({
    viewport: VIEW, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: lang,
    // the build's CSP has no 'unsafe-inline' for styles: the film's one rule is injected past it
    bypassCSP: true,
    recordVideo: { dir: raw, size: VIEW, fps: 30 },
  });
  // our own check, not a bot (src/guard.ts, scripts/selftest.mjs)
  await context.addInitScript(() => { globalThis.__emmanuelSelfTest = true; });
  const page = await context.newPage();
  const born = Date.now();
  const at = () => (Date.now() - born) / 1000;
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(60_000);
  const marks = {};
  try {
    // a session longer than the film: the clip ends in play, never on the summary
    await page.goto(`http://localhost:${port}${base}?debug&trainingSec=120&lang=${lang}`, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: FILM_CSS });
    await page.click('[data-pick="fnirs"]');
    await page.waitForFunction(() => !document.getElementById('nextStep').hidden);
    await page.evaluate(() => globalThis.brainlink.hub.useSimulator());
    await page.waitForFunction(() => globalThis.brainlink.hub.status.signal.reliable, null, { timeout: 60_000 });
    await page.evaluate(gid => { location.hash = `gra/${gid}`; }, id);
    await page.waitForFunction(() => !document.getElementById('btnArcadePlay').disabled, null, { timeout: 40_000 });
    await sleep(600);
    await page.evaluate(() => document.getElementById('btnArcadePlay').click());
    await page.waitForSelector('#arcadeLayer:not([hidden]) .arcade canvas');
    await page.waitForFunction(() => ['countdown', 'play'].includes(globalThis.brainlink.arcade.debug?.stage), null, { timeout: 90_000 });
    marks.countdown = at();
    await page.waitForFunction(() => globalThis.brainlink.arcade.debug?.stage === 'play', null, { timeout: 20_000 });
    marks.play = at();
    const press = () => page.evaluate(() => document.querySelector('#arcadeLayer .sim-focus')?.click());
    // focus on at once (the game answers within a few seconds), off for a stretch in the middle, on again
    await press();
    let focus = true, n = 0;
    const end = Date.now() + playSec * 1000 + 1500;
    while (Date.now() < end) {
      const left = (end - Date.now()) / 1000;
      if (focus && left < playSec * 0.55 && left > playSec * 0.3) { await press(); focus = false; }
      else if (!focus && left <= playSec * 0.3) { await press(); focus = true; }
      // a tap where the game asks for one (its own targets), else in the middle of the play area
      const tap = await page.evaluate(k => {
        const d = globalThis.brainlink.arcade.debug;
        const c = document.querySelector('#arcadeLayer canvas')?.getBoundingClientRect();
        if (!d || !c) return null;
        const ts = d.targets ?? [];
        if (ts.length) { const tt = ts[k % ts.length]; return { x: c.left + tt.x + tt.w / 2, y: c.top + tt.y + tt.h / 2 }; }
        return { x: c.left + c.width / 2, y: c.top + c.height * 0.6 };
      }, n);
      if (tap) await page.touchscreen.tap(tap.x, tap.y);
      n++;
      await sleep(700);
    }
    marks.end = at();
    marks.score = await page.evaluate(() => globalThis.brainlink.arcade.debug?.outcome?.score ?? null);
  } finally {
    await context.close();
  }
  const video = await page.video()?.path();
  if (!video || !existsSync(video)) throw new Error(`${id}/${lang}: no recording`);
  if (errors.length) log(`  ${id}/${lang}: page errors: ${errors.slice(0, 3).join(' | ')}`);
  // the last second of the countdown, then play
  const from = Math.max(marks.countdown, marks.play - 1.2);
  const len = Math.min(marks.end - from, playSec + 1.2);
  const dir = join(out, lang);
  await mkdir(dir, { recursive: true });
  const mp4 = join(dir, `${id}.mp4`), jpg = join(dir, `${id}.jpg`);
  const scale = `scale=${FILM.width}:${FILM.height}:flags=lanczos`;
  await ffmpeg(['-ss', from.toFixed(2), '-i', video, '-t', len.toFixed(2),
    '-vf', `${scale},fps=30,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '32', '-profile:v', 'main',
    '-maxrate', '700k', '-bufsize', '1400k', '-movflags', '+faststart', '-an', mp4]);
  await ffmpeg(['-ss', (from + Math.min(len - 0.5, 1.2 + playSec * 0.4)).toFixed(2), '-i', video,
    '-frames:v', '1', '-vf', scale, '-q:v', '5', jpg]);
  if (!keepRaw) await rm(raw, { recursive: true, force: true });
  const bytes = (await stat(mp4)).size;
  log(`✓ ${id}/${lang}: ${len.toFixed(1)} s, ${(bytes / 1024).toFixed(0)} kB, score ${marks.score}${keepRaw ? ` (raw ${video})` : ''}`);
  return { sec: Math.round(len * 10) / 10, bytes };
}

const browser = await chromium.launch({
  executablePath: chrome, headless: true,
  // 2D canvases on the CPU at 60 fps, as in app-smoke (WebGL still on SwiftShader)
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-accelerated-2d-canvas', '--mute-audio'],
});
await mkdir(out, { recursive: true });
const indexPath = join(out, 'index.json');
const index = existsSync(indexPath) ? JSON.parse(await readFile(indexPath, 'utf8')) : {};
const queue = langs.flatMap(lang => games.map(id => ({ id, lang })));
const failed = [];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const r = await record(browser, job.id, job.lang);
        (index[job.lang] ??= {})[job.id] = r;
        break;
      } catch (e) {
        log(`✗ ${job.id}/${job.lang} (attempt ${attempt}): ${e instanceof Error ? e.message.split('\n')[0] : e}`);
        if (attempt === 2) failed.push(`${job.id}/${job.lang}`);
      }
    }
  }
}));
await browser.close();
// sorted, so a re-recorded game changes one line of the index
const sorted = Object.fromEntries(Object.keys(index).sort().map(l => [l, Object.fromEntries(Object.keys(index[l]).sort().map(id => [id, index[l][id]]))]));
await writeFile(indexPath, `${JSON.stringify(sorted, null, 1)}\n`);
const total = Object.values(sorted).flatMap(Object.values).reduce((s, r) => s + r.bytes, 0);
log(`${failed.length ? `✗ failed: ${failed.join(', ')}` : '✓ all recorded'} · ${(total / 1048576).toFixed(1)} MB in ${indexPath}`);
process.exit(failed.length ? 1 : 0);
