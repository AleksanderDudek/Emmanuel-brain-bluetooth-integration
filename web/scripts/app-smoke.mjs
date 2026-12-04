#!/usr/bin/env node
/**
 * End-to-end smoke test of the BrainLink app (dist/) in headless Chrome, on the simulators:
 * the first run (choose fNIRS, use the simulator, wait for the baseline), a short focus
 * training from the mood check to its summary and the result on Start and in Sesje, the
 * balance trainer, the signal view, every arcade game from its lobby through a simulated session
 * to its summary, both HolyHolyHoly games inside the app receiving the app's frames,
 * then a switch to EEG and its signal view, and writing to the author through the real relay code (relay/worker.ts,
 * served here with Discord and the e-mail stubbed). Every view is checked at desktop and phone width
 * for horizontal overflow. Fails on any page error, console error or failed request.
 *
 *   npm run build && npm run app:smoke        (CHROME_PATH=… to choose the browser; BASE_PATH=/repo/
 *                                             when the build was made for a sub-path, as on GitHub Pages)
 *
 * Screenshots land in web/.smoke/ (git-ignored).
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, isAbsolute, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { markSelfTest } from './selftest.mjs';
// the relay itself (DESIGN §21), as Cloudflare runs it: Node strips its types (22.18+)
import { handle as relayHandle } from '../relay/worker.ts';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(WEB, 'dist');
const SHOTS = join(WEB, '.smoke');
// the build's base path (GitHub Pages: /<repo>/): the server answers under it, like the real host
const BASE = (process.env.BASE_PATH ?? '/').replace(/\/?$/, '/');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.map': 'application/json',
};

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const found = candidates.find(p => existsSync(p));
  if (!found) throw new Error('Chrome not found: set CHROME_PATH');
  return found;
}

/** What the relay sent on (to the stubbed Discord and e-mail), for the checks. */
const relayed = [];
const RELAY_PATH = `${BASE}__relay/feedback`;

/** The relay's route: the Worker's own handler, its outgoing calls recorded instead of made. */
async function relay(req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const request = new Request(`http://127.0.0.1${req.url}`, {
    method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
  });
  const env = {
    DISCORD_WEBHOOK_URL: 'https://discord.test/api/webhooks/1/smoke', RESEND_API_KEY: 're_smoke', MAIL_TO: 'author@example.org',
    ALLOWED_ORIGINS: 'http://127.0.0.1:*',
  };
  const answer = await relayHandle(request, env, async (url, init) => {
    relayed.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response('{}');
  });
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.end(await answer.text());
}

function serve(root) {
  const server = createServer((req, res) => {
    if (req.url?.startsWith(RELAY_PATH)) {
      relay(req, res).catch(e => { console.error(e); res.writeHead(500).end(); });
      return;
    }
    let file;
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (!path.startsWith(BASE)) throw new Error('outside the base path');
      path = normalize(`/${path.slice(BASE.length)}`);
      file = join(root, path.endsWith('/') ? `${path}index.html` : path);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const inside = relative(root, file);
    if (inside.startsWith('..') || isAbsolute(inside) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const t0 = Date.now();
const step = name => console.log(`• ${name}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('No build found: run npm run build first.');
  process.exit(1);
}
await mkdir(SHOTS, { recursive: true });
const server = await serve(DIST);
const origin = `http://127.0.0.1:${server.address().port}`;
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2 };
const browser = await puppeteer.launch({
  executablePath: chromePath(),
  headless: true,
  // WebGL on SwiftShader (no GPU on CI), but 2D canvases on Skia's CPU rasteriser: through SwiftShader
  // the arcade games drew 4–12 fps (the runner's step cap then slowed their clocks to a third), on the CPU 45–55
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-accelerated-2d-canvas', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: DESKTOP,
  protocolTimeout: 300_000,
});
const errors = [];
let failed = false;
try {
  const ctx = await browser.createBrowserContext();   // a fresh profile: first run
  const page = await ctx.newPage();
  await markSelfTest(page);
  page.setDefaultTimeout(90_000);
  page.on('pageerror', e => errors.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', r => errors.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  page.on('dialog', d => void d.accept());   // confirm() when ending a session, switching tools

  const shot = (name, fullPage = false) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
  // #gra/holyholyholy* opens the game layer over Gry; #gra/<arcade id> is that game's lobby
  const viewOf = hash => (hash.startsWith('trening/') ? hash.split('/')[1]
    : hash.startsWith('gra/') ? (hash.startsWith('gra/holyholyholy') ? 'gry' : 'arcade') : hash);
  const go = async hash => {
    await page.evaluate(h => { location.hash = h; }, hash);
    await page.waitForFunction(v => !document.getElementById(`view-${v}`)?.hidden, {}, viewOf(hash));
    await sleep(650);   // the reveal animation
  };
  const text = sel => page.evaluate(s => document.querySelector(s)?.textContent ?? '', sel);
  const clickText = (sel, label) => page.evaluate((s, l) => [...document.querySelectorAll(s)].find(b => b.textContent.trim() === l).click(), sel, label);
  const overflow = async label => {
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth }));
    if (o.sw > o.w + 1) throw new Error(`${label}: page scrolls sideways (${o.sw} > ${o.w})`);
  };

  step('first run: Start asks for a band');
  // the smoke clicks Polish labels: pin the language (the other languages get their own pass below)
  // relay=: the form posts to this server's relay route; discord=1: the supporters' Discord is set up (DESIGN §21)
  await page.goto(`${origin}${BASE}?debug&trainingSec=40&lang=pl&relay=${encodeURIComponent(RELAY_PATH)}&discord=1`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#toolPick:not([hidden])');
  await shot('01-start-first-run');
  await overflow('start');
  // the support ribbon above the app bar and the window at the end of Start (src/ui/support.ts)
  {
    const sup = await page.evaluate(() => ({
      ribbon: document.getElementById('supportRibbon')?.getAttribute('href'),
      ribbonTop: document.getElementById('supportRibbon')?.getBoundingClientRect().top,
      tip: document.querySelector('#view-start [data-support]:not([hidden]) .support-tip')?.textContent ?? '',
      contacts: document.querySelectorAll('#view-start [data-support] [data-contact]').length,
    }));
    if (sup.ribbon !== 'https://buycoffee.to/uriel' || sup.ribbonTop !== 0 || !sup.tip || sup.contacts !== 3) {
      throw new Error(`support: ${JSON.stringify(sup)}`);
    }
  }

  step('choose fNIRS, use the simulator');
  await page.click('[data-pick="fnirs"]');
  await page.waitForFunction(() => document.body.dataset.tool === 'fnirs' && !document.getElementById('nextStep').hidden);
  await clickText('#nextActions button', 'Użyj symulatora');
  await page.waitForFunction(() => /linia bazowa|sygnał/.test(document.getElementById('chipMeta').textContent));
  await shot('02-start-baseline');
  await page.waitForFunction(() => document.getElementById('chipMeta').textContent.includes('sygnał dobry'), { timeout: 40_000 });
  await shot('03-start-ready', true);

  step('share: the app bar button opens "Poleć Emmanuel" (DESIGN §18)');
  {
    if (!(await page.evaluate(() => { const b = document.getElementById('btnShare'); return !!b && b.getBoundingClientRect().width > 0; }))) {
      throw new Error('the app bar has no share button');
    }
    await page.click('#btnShare');
    // the promo film's poster first, then the film itself (prepared before the tap)
    await page.waitForSelector('dialog.share-dialog[open] .share-preview :is(video, img)', { timeout: 30_000 });
    const d = await page.evaluate(() => ({
      targets: [...document.querySelectorAll('dialog.share-dialog[open] .share-target')].map(a => a.dataset.target),
      caption: document.getElementById('shareCaption')?.value ?? '',
      formats: document.querySelectorAll('dialog.share-dialog[open] .share-formats [data-format]').length,
    }));
    if (!d.targets.includes('whatsapp') || !d.targets.includes('copy') || d.formats !== 2
      || !d.caption.includes('https://aleksanderdudek.github.io/Emmanuel-brain-bluetooth-integration/') || !d.caption.includes('#Emmanuel')) {
      throw new Error(`share dialog: ${JSON.stringify(d)}`);
    }
    await page.waitForFunction(() => document.querySelector('dialog.share-dialog .share-go')?.getAttribute('aria-busy') === 'false', { timeout: 30_000 });
    await shot('03b-share-app');
    await overflow('share dialog');
    await page.click('dialog.share-dialog .share-close');
    await page.waitForFunction(() => !document.querySelector('dialog.share-dialog')?.open);
  }
  const startGames = await page.evaluate(() => document.querySelectorAll('#gameTiles .tile').length);
  const arcadeIds = await page.evaluate(() => [...document.querySelectorAll('#gameTiles .tile')].map(t => t.getAttribute('href').replace('#gra/', ''))
    .filter(id => !id.startsWith('holyholyholy')));
  if (startGames !== 2 + arcadeIds.length || arcadeIds.length < 3) throw new Error(`Start should offer every game, found ${startGames} (${arcadeIds})`);
  // ARCADE_ONLY=zastepy,aniol plays just those (a quick local check); the full run plays every game
  const only = process.env.ARCADE_ONLY?.split(',').filter(Boolean);
  if (only) arcadeIds.splice(0, arcadeIds.length, ...arcadeIds.filter(id => only.includes(id)));

  step('Trening hub');
  await go('trening');
  await shot('04-trening', true);
  await overflow('trening');

  step('focus training: setup');
  await go('trening/focus');
  await page.waitForFunction(() => !document.getElementById('btnFocusStart').disabled);
  await shot('05-focus-setup');
  await overflow('focus setup');

  step('focus training: mood, breath, calibration');
  await page.click('#btnFocusStart');
  await page.waitForSelector('.immersive .faces');
  await page.click('.face:nth-child(4)');
  await page.click('.words .btn:nth-child(3)');
  await shot('06-mood');
  await clickText('.immersive .btn', 'Dalej');
  await page.waitForSelector('.immersive .breath');
  await sleep(2500);
  await shot('07-breath');
  await sleep(22_500);   // longer than the 20 s calibration window: the signal must not be used before the calibration screen
  if (!(await page.$('.immersive .breath')) || await page.$('.immersive .game')) throw new Error('the training left the breathing screen by itself');
  await clickText('.immersive .btn', 'Pomiń');
  await page.waitForSelector('.immersive .calib-brain');
  await sleep(4000);
  await shot('08-calibration');

  step('focus training: the game (simulated focus)');
  await page.waitForSelector('.immersive .game canvas', { timeout: 40_000 });
  await page.click('.sim-focus');
  await sleep(16_000);   // the haemodynamic response takes seconds to rise
  const hud = await page.evaluate(() => [...document.querySelectorAll('.hud-nums b')].map(b => b.textContent));
  console.log(`  HUD: tlen ${hud[0]}, aktywność ${hud[1]}, kontrola ${hud[2]}`);
  if (!(Number(hud[0]) > 0)) throw new Error(`no points earned while the simulator "focused" (HUD ${hud})`);
  await shot('09-game');
  await page.setViewport({ width: 844, height: 390 });   // (isMobile/hasTouch would reload the page)
  await sleep(1200);
  await shot('10-game-phone-landscape');
  await page.setViewport(DESKTOP);

  step('focus training: summary');
  await page.waitForSelector('.immersive .summary', { timeout: 60_000 });
  await sleep(800);
  await shot('11-summary');
  console.log(`  summary: ${await text('.summary h2')} · ${await text('.summary .ring b')}/100`);
  await clickText('.summary .btn', 'Gotowe');
  await page.waitForFunction(() => !document.getElementById('today').hidden && !document.getElementById('view-start').hidden);
  await sleep(700);
  await shot('12-start-today', true);
  // the "recommend Emmanuel" banner comes after the first saved session (DESIGN §18)
  if (!(await page.evaluate(() => !document.getElementById('shareBanner')?.hidden))) throw new Error('Start shows no share banner after the first session');

  step('Sesje lists the result');
  await go('sesje');
  await page.waitForSelector('#trainingList .session.training');
  await shot('13-sesje');

  step('achievements: the cards on Start and Sesje, the view (DESIGN §19)');
  {
    // the first saved session unlocks "first"; Start and Sesje carry the card that leads to the view
    await page.waitForSelector('#achSesje .ach-card');
    if (!(await page.$('#achStart .ach-card'))) throw new Error('Start has no achievements card');
    await page.click('#achSesje .ach-card');
    await page.waitForFunction(() => !document.getElementById('view-osiagniecia')?.hidden);
    await page.waitForSelector('#achRoot .ach-head');
    const a = await page.evaluate(() => ({
      first: document.querySelector('#achRoot .ach-tile[data-ach="first"]')?.classList.contains('is-on') ?? false,
      tiles: document.querySelectorAll('#achRoot .ach-tile').length,
      next: document.querySelectorAll('#achRoot .ach-next .ach-tile').length,
      level: document.querySelector('#achRoot .ach-level')?.textContent ?? '',
    }));
    console.log(`  ${a.level} · ${a.tiles} achievements, ${a.next} within reach`);
    if (!a.first || a.tiles < 40 || !a.next || !/Poziom \d/.test(a.level)) throw new Error(`achievements view: ${JSON.stringify(a)}`);
    await sleep(500);
    await shot('13b-osiagniecia', true);
    await overflow('osiagniecia');
  }

  step('balance trainer and signal view');
  await go('trening/balance');
  await shot('14-balance');
  await go('sygnal');
  await sleep(1200);
  await shot('15-sygnal-fnirs');
  await overflow('sygnal');

  step('device sheet');
  await page.click('#devChip');
  await page.waitForSelector('#deviceSheet[open]');
  await sleep(400);
  await shot('16-device-sheet');
  await page.click('#sheetClose');

  step('Gry');
  await go('gry');
  await page.waitForFunction(() => document.getElementById('gamesStatus').textContent.includes('symulatora'));
  await shot('16b-gry', true);

  // the arcade games: lobby → calibration (the first one) → play on the simulator → summary → Sesje
  for (const [i, id] of arcadeIds.entries()) {
    step(`arcade game ${id}: lobby`);
    await go(`gra/${id}`);
    await page.waitForFunction(() => !document.getElementById('btnArcadePlay').disabled, { timeout: 30_000 });
    await sleep(900);
    await shot(`30-${id}-lobby`);
    await overflow(`lobby ${id}`);
    if (i === 0) {
      // the game's demo film (DESIGN §20): the lobby's button opens a sheet that plays it
      await page.waitForSelector('#arcadeHeroActions .demo-btn', { timeout: 15_000 });
      await page.click('#arcadeHeroActions .demo-btn');
      await page.waitForFunction(() => (document.querySelector('dialog.demo-sheet[open] video')?.readyState ?? 0) >= 2, { timeout: 20_000 });
      await sleep(1500);
      await shot(`30b-${id}-demo`);
      await page.click('dialog.demo-sheet .demo-head button');
      await page.waitForFunction(() => !document.querySelector('dialog.demo-sheet')?.open);
    }
    step(`arcade game ${id}: calibration and play`);
    await page.click('#btnArcadePlay');
    await page.waitForSelector('#arcadeLayer:not([hidden]) .arcade canvas');
    if (i === 0) {
      await page.waitForSelector('#arcadeLayer .arcade-card .calib-bar');
      await sleep(3000);
      await shot(`31-${id}-calibration`);
    }
    await page.waitForFunction(() => globalThis.brainlink.arcade.debug?.stage === 'play', { timeout: 60_000 });
    await page.click('#arcadeLayer .sim-focus');
    // generic input: a tap in the middle and Space now and then; the games make progress with it
    const box = await page.evaluate(() => { const r = document.querySelector('#arcadeLayer canvas').getBoundingClientRect(); return { x: r.width / 2, y: r.height * 0.6 }; });
    let tapped = 0;
    const scored = () => page.evaluate(() => (globalThis.brainlink.arcade.debug?.outcome?.score ?? 0) > 0);
    // 22 s of play, and up to 14 s more (inside the 40 s session) while nothing has scored: a slow CI machine runs under
    // 20 fps, where the runner's 0.05 s step cap slows the games' clocks
    const start = Date.now();
    // frames painted while the taps go on: under 20 fps the runner's step cap slows the game's clock
    await page.evaluate(() => { const c = globalThis.__smokeFrames = { n: 0, on: true }; const f = () => { c.n++; if (c.on) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    while (Date.now() - start < 22_000 || (Date.now() - start < 36_000 && !(await scored()))) {
      await page.mouse.click(box.x, box.y);
      if (tapped++ % 3 === 0) await page.keyboard.press('Space');
      await sleep(650);
    }
    const mid = await page.evaluate(() => globalThis.brainlink.arcade.debug);
    const frames = await page.evaluate(() => { globalThis.__smokeFrames.on = false; return globalThis.__smokeFrames.n; });
    const waited = ((Date.now() - start) / 1000).toFixed(0);
    const fps = (frames / ((Date.now() - start) / 1000)).toFixed(0);
    console.log(`  ${id}: t ${mid.t.toFixed(0)} s, focus ${mid.level.toFixed(2)}, score ${mid.outcome?.score} ${mid.outcome?.unit} (${waited} s of taps, ${fps} fps)`);
    await shot(`32-${id}-play`);
    if (!(mid.outcome && mid.outcome.score > 0)) throw new Error(`${id}: no score after ${waited} s of simulated focus and taps`);
    await page.setViewport({ width: 390, height: 844 });
    await sleep(900);
    await shot(`33-${id}-play-phone`);
    await page.setViewport(DESKTOP);
    step(`arcade game ${id}: summary`);
    await page.waitForSelector('#arcadeLayer .arcade-summary', { timeout: 90_000 });
    await sleep(800);
    await shot(`34-${id}-summary`);
    console.log(`  summary: ${await text('#arcadeLayer .arcade-big')} · ${await text('#arcadeLayer .summary h2')}`);
    await clickText('#arcadeLayer .btn', 'Gotowe');
    await page.waitForFunction(() => document.getElementById('arcadeLayer').hidden);
    await sleep(500);
    await shot(`35-${id}-lobby-after`, true);
  }
  await go('sesje');
  const gameRows = await page.evaluate(() => [...document.querySelectorAll('#trainingList .session .name')].filter(n => n.textContent.startsWith('Gra ·')).length);
  if (gameRows !== arcadeIds.length) throw new Error(`Sesje should list ${arcadeIds.length} game sessions, found ${gameRows}`);
  await shot('36-sesje-games');

  if (existsSync(join(DIST, 'holyholyholy', 'index.html'))) {
    step("HolyHolyHoly from the Start tile, inside the app, on the app's simulator");
    await go('start');
    await page.click('#gameTiles .tile[href="#gra/holyholyholy"]');
    await page.waitForSelector('#gameLayer:not([hidden]) iframe');
    await page.waitForFunction(() => !document.getElementById('gameLink').textContent.includes('wczytuje'), { timeout: 30_000 });
    const sent0 = await page.evaluate(() => globalThis.brainlink.hub.games.sent);
    await sleep(4000);
    const sent1 = await page.evaluate(() => globalThis.brainlink.hub.games.sent);
    console.log(`  ${await text('#gameLink')} · frames lent ${sent0} → ${sent1}`);
    if (!(sent1 > sent0)) throw new Error('the embedded game took no frames from the app');
    await shot('17-game-holyholyholy');
    await page.click('#gameClose');
    await page.waitForFunction(() => document.getElementById('gameLayer').hidden);
  } else console.log('  (dist/holyholyholy not built: skipped the game)');

  if (existsSync(join(DIST, 'holyholyholy3d', 'index.html'))) {
    step("HolyHolyHoly 3D (GDevelop) inside the app");
    await go('gra/holyholyholy3d');
    await page.waitForFunction(() => globalThis.brainlink.hub.games.connected, { timeout: 120_000 });
    const sent0 = await page.evaluate(() => globalThis.brainlink.hub.games.sent);
    await sleep(5000);
    const sent1 = await page.evaluate(() => globalThis.brainlink.hub.games.sent);
    console.log(`  ${await text('#gameLink')} · frames lent ${sent0} → ${sent1}`);
    if (!(sent1 > sent0)) throw new Error('the GDevelop game took no frames from the app');
    await shot('17b-game-holyholyholy3d');
    await page.click('#gameClose');
    await page.waitForFunction(() => document.getElementById('gameLayer').hidden);
  }

  step('switch to EEG, simulator, signal view');
  await page.click('.toolswitch [data-tool="eeg"]');
  await page.waitForFunction(() => document.body.dataset.tool === 'eeg');
  // the hub switches its tool a moment after the page does: open the sheet only then (a click on the simulator during
  // the switch could leave its card hidden — the run failed so now and then after a game that keeps the CPU busy)
  await page.waitForFunction(() => globalThis.brainlink?.hub?.status?.tool === 'eeg', { timeout: 20_000 });
  await page.click('#devChip');
  await page.waitForSelector('#deviceSheet[open]');
  await page.click('#sourcePick [data-src="simulator"]');
  try {
    await page.waitForSelector('#simCard:not([hidden]) [data-sim="focus"]', { timeout: 8_000 });
  } catch {
    console.log('  the simulator card did not show at once — picking the simulator again');
    await page.click('#sourcePick [data-src="simulator"]');
    await page.waitForSelector('#simCard:not([hidden]) [data-sim="focus"]');
  }
  await page.click('#simStates [data-sim="focus"]');
  await page.click('#sheetClose');
  await go('sygnal');
  await page.waitForFunction(() => document.getElementById('chipMeta').textContent.includes('sygnał'), { timeout: 20_000 });
  await sleep(2500);
  await shot('18-sygnal-eeg', true);
  console.log(`  EEG simulator "focus": skupienie ${await text('#eegStats .stat .v span')}%`);
  await go('start');
  await shot('19-start-eeg');

  step('phone width: every view');
  await page.setViewport(PHONE);
  for (const v of ['start', 'trening', 'trening/focus', 'gry', ...arcadeIds.map(id => `gra/${id}`), 'sygnal', 'sesje', 'osiagniecia', 'ustawienia']) {
    await go(v);
    await overflow(`phone ${v}`);
    await shot(`20-phone-${v.replace('/', '-')}`, true);
  }
  await page.setViewport(DESKTOP);
  await go('ustawienia');
  await shot('21-ustawienia');

  step('writing to the author: the form, the relay, Discord and the e-mail (DESIGN §21)');
  {
    if (!(await page.evaluate(() => !document.getElementById('communityCard')?.hidden))) throw new Error('Ustawienia has no Kontakt i społeczność card');
    const lines = await page.evaluate(() => ({
      write: document.querySelectorAll('#view-ustawienia [data-support] .contact-write').length,
      discord: document.querySelectorAll('#view-ustawienia [data-support] .support-discord').length,
    }));
    if (lines.write !== 1 || lines.discord !== 1) throw new Error(`support window lines: ${JSON.stringify(lines)}`);
    await page.click('#communityCard [data-community="write"]');
    await page.waitForSelector('dialog.fb-dialog[open] #fb-message');
    await page.click('dialog.fb-dialog .fb-kind input[value="bug"] + span');
    if (!(await page.$eval('dialog.fb-dialog [name="withDetails"]', b => b.checked))) throw new Error('a bug report does not tick the technical details');
    await page.type('#fb-message', 'Smoke: Latarnik staje po trzech minutach.');
    await page.type('#fb-email', 'ola@example.org');
    await page.click('dialog.fb-dialog .fb-peek summary');
    await shot('22-napisz');
    await overflow('napisz dialog');
    const before = relayed.length;
    await page.click('dialog.fb-dialog .fb-send');
    await page.waitForSelector('dialog.fb-dialog[open] .fb-done', { timeout: 20_000 });
    const sent = relayed.slice(before);
    const hook = sent.find(c => c.url.startsWith('https://discord.test/'));
    const mail = sent.find(c => c.url === 'https://api.resend.com/emails');
    if (!hook || !mail || hook.body.allowed_mentions?.parse?.length !== 0 || mail.body.reply_to !== 'ola@example.org'
      || !String(mail.body.subject).startsWith('[Emmanuel] Błąd: Smoke') || hook.body.embeds[0].fields.every(f => f.name !== 'Szczegóły')) {
      throw new Error(`the relay sent: ${JSON.stringify(sent)}`);
    }
    console.log(`  relayed: ${sent.map(c => new URL(c.url).hostname).join(' + ')}`);
    await shot('23-napisz-sent');
    await page.click('dialog.fb-dialog .fb-done .btn');
    await page.waitForFunction(() => !document.querySelector('dialog.fb-dialog')?.open);

    // a link from Discord or an e-mail: #napisz/discord opens the invite request over the current view
    await page.evaluate(() => { location.hash = 'napisz/discord'; });
    await page.waitForSelector('dialog.fb-dialog[open] #fb-payer');
    if (await page.evaluate(() => location.hash) !== '#ustawienia') throw new Error('#napisz/discord did not give back the view’s address');
    await page.type('#fb-payer', 'Ola K.');
    await page.type('#fb-email', 'ola@example.org');
    await page.type('#fb-discordUser', 'ola_k');
    await page.setViewport(PHONE);
    await sleep(400);
    await shot('24-napisz-discord-phone');
    await overflow('phone invite request');
    const mid = relayed.length;
    await page.click('dialog.fb-dialog .fb-send');
    await page.waitForSelector('dialog.fb-dialog[open] .fb-done', { timeout: 20_000 });
    const req = relayed.slice(mid).find(c => c.url.startsWith('https://discord.test/'));
    const field = name => req?.body.embeds[0].fields.find(f => f.name === name)?.value;
    if (field('Wpłata (imię lub e-mail)') !== 'Ola K.' || field('Nazwa na Discordzie') !== 'ola_k') throw new Error(`invite request: ${JSON.stringify(req)}`);
    await page.click('dialog.fb-dialog .fb-done .btn');
    await page.setViewport(DESKTOP);
  }
} catch (e) {
  failed = true;
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
} finally {
  await browser.close();
  server.close();
}
// a film let go of when its sheet or the share dialog closes is aborted on purpose
const real = errors.filter(e => !/favicon/.test(e) && !/request failed: .*\/(demos|promo)\/.*ERR_ABORTED/.test(e));
if (real.length) {
  failed = true;
  console.error('✗ errors in the page:');
  for (const e of real) console.error(`  ${e}`);
}
if (failed) process.exit(1);
console.log(`✓ app smoke passed — screenshots in ${relative(process.cwd(), SHOTS) || SHOTS}`);
