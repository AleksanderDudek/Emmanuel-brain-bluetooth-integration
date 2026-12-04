/** Emmanuel — Progressive Web App entry point (layout and flows: DESIGN.md). */
import './gate';
import './styles.css';
import { ArcadeLobby } from './arcade/lobby';
import { gameOfDay, KINDS } from './arcade/registry';
import { ArcadeRunner } from './arcade/runner';
import { CardsEntry } from './cards/entry';
import { Engine, type EngineFrame, type SavedEvent } from './engine';
import { EegEngine, type EegFrame } from './eeg-engine';
import { Hub, type HubStatus } from './hub';
import { applyTexts, lang } from './i18n';
import { hasPageText, pageText, t as tPage } from './i18n/page';
import { t } from './i18n/shell';
import { BAND_NAME } from './i18n/arcade';
import { loadSettings, saveSettings } from './settings';
import { SessionDB } from './storage/db';
import { FolderStore } from './storage/folder';
import { SessionLibrary } from './storage/library';
import { Recorder } from './storage/recorder';
import { TOOL_INFO, type Tool } from './tools';
import type { TrainingResult } from './training/score';
import { AchievementCenter } from './achievements';
import { drawMedal } from './achievements/medal';
import { t as tAch } from './i18n/achievements';
import type { Achievement } from './achievements/types';
import { ShareCenter } from './share';
import { ShareBanner } from './ui/share-banner';
import { ActivitiesView, EXERCISES, GAME_ACTIVITIES, TODAYS_GAME } from './ui/activities';
import { AchievementsView, achievementsCard, announce } from './ui/achievements';
import { AppBar } from './ui/appbar';
import { BalanceView } from './ui/balance';
import { BuyBox } from './ui/buy';
import { Support } from './ui/support';
import { DeviceSheet, simScenarioLabel, simStateLabel } from './ui/device-sheet';
import { $, h, run, toast } from './ui/dom';
import { EegMonitor } from './ui/eeg-monitor';
import { FocusRunner, FocusSetup } from './ui/focus';
import { GameStrip, type StripKind } from './ui/game-strip';
import { GameLayer } from './ui/games';
import { LanguagePicker } from './ui/language';
import { renderMonitor } from './ui/monitor';
import { setupPwa } from './ui/pwa';
import { OfflineCard, watchNetwork } from './ui/offline';
import { RecordingCard } from './ui/recording';
import { Router, type Route } from './ui/router';
import { SessionsView } from './ui/sessions';
import { SettingsView } from './ui/settings-view';
import { ConnectPanel, type ConnectActions } from './ui/connect';
import { StartView } from './ui/start';
import { ScreenAwake } from './ui/wakelock';
import { WiedzaView } from './ui/wiedza';
import { relayUrl, supportersDiscord } from './community/config';
import { FeedbackDialog } from './community/dialog';
import { flushOutbox } from './community/feedback';
import { CommunityCard, supportLines, type CommunityHooks } from './community/panel';
import { t as tCommunity } from './i18n/community';

/** index.html in this page's language: its static texts, `lang` and the title. */
function applyPageTexts(): void {
  document.documentElement.lang = lang;
  document.title = tPage('app.docTitle');
  applyTexts(document, pageText, hasPageText);
}

/** Lift the CSS guard that hides the app until its texts are in place (styles.css: `html:not([data-texts])`). */
const revealPage = (): void => { document.documentElement.dataset.texts = lang; };

async function main(): Promise<void> {
  applyPageTexts();
  const db = await SessionDB.open('brainlink', () => {
    document.body.prepend(Object.assign(document.createElement('p'), { className: 'banner', textContent: t('main.upgrade') }));
  });
  const settings = await loadSettings(db);
  const save = () => saveSettings(db, settings);
  const folder = new FolderStore(db);
  const library = new SessionLibrary(db, folder);
  const recorder = new Recorder(db);
  const recovered = await library.recoverInterrupted();
  if (recovered) toast(t('main.recovered', { n: recovered }));

  const engine = new Engine(recorder, library, settings);
  const eeg = new EegEngine();
  const hub = new Hub(engine, eeg, settings, save);
  const sheet = new DeviceSheet(hub);
  const appbar = new AppBar(hub, () => sheet.open());
  const balance = new BalanceView(engine, () => void save());
  const eegMonitor = new EegMonitor();
  const recording = new RecordingCard(engine, folder, settings, save);
  const settingsView = new SettingsView(engine, folder, settings, save, db);
  const offline = new OfflineCard();
  watchNetwork();
  const activities = new ActivitiesView('activities', EXERCISES());
  // the Games tab: the game of the day (a new one at midnight), the arcade games by kind, HolyHolyHoly
  const kindCards = KINDS.map(k => new ActivitiesView(`games-${k}`, GAME_ACTIVITIES().filter(a => a.arcade?.kind === k)));
  const holyCards = new ActivitiesView('gamesHoly', GAME_ACTIVITIES().filter(a => !a.arcade));
  const todayCard = () => new ActivitiesView('gameOfDay', [TODAYS_GAME()], { feature: true, kicker: t('tag.today') });
  let today = { id: gameOfDay().id, view: todayCard() };
  let played = new Set<string>();
  const gameViews = () => [today.view, ...kindCards, holyCards];
  // games in every menu (DESIGN §14.4): a strip of game tiles in each view that is not about games
  const strips: Record<string, { strip: GameStrip; slot: string }> = {
    trening: { strip: new GameStrip('training'), slot: 'stripTraining' },
    sygnal: { strip: new GameStrip('signal'), slot: 'stripSignal' },
    sesje: { strip: new GameStrip('again'), slot: 'stripAgain' },
    ustawienia: { strip: new GameStrip('settings'), slot: 'stripSettings' },
    arcade: { strip: new GameStrip('more' satisfies StripKind), slot: 'stripMore' },
  };
  for (const { strip, slot } of Object.values(strips)) $(slot).append(strip.el);
  /** The games played, most recent first (the strips' "play again"). */
  let recent: string[] = [];
  const renderStrip = () => {
    const r = router.current, s = strips[r.view];
    // only the view in sight: a hidden strip would draw its cards at zero size and keep them blank
    if (s) s.strip.render(hub.tool, { today: gameOfDay().id, recent, current: r.view === 'arcade' ? r.arcade ?? null : null });
  };
  // the Games tab's section menu: a chip per section that has games, jumping to its heading
  const sections = [...KINDS.filter(k => GAME_ACTIVITIES().some(a => a.arcade?.kind === k)).map(k => ({ id: `gk-${k}`, label: tPage(`gry.kind.${k}`) })),
    { id: 'gk-holy', label: 'HolyHolyHoly' }];
  $('gamesNav').replaceChildren(...sections.map(x => h('button', { class: 'chip', type: 'button', on: {
    click: () => document.getElementById(x.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  } }, x.label)));
  const buy = new BuyBox();
  // writing to the author and the supporters' Discord (DESIGN §21): only what the build has set up shows
  const relay = relayUrl();
  const feedback = new FeedbackDialog({
    context: () => ({ view: router.current.hash, tool: hub.tool, source: hub.status.source }),
    changed: () => community.render(),
  });
  const communityHooks: CommunityHooks = {
    write: relay ? () => feedback.open('feedback') : null,
    discord: supportersDiscord() ? { request: relay ? () => feedback.open('discord') : null } : null,
  };
  const community = new CommunityCard($('communityCard'), communityHooks);
  const support = new Support(() => share.app('support'), () => supportLines(communityHooks));
  const awake = new ScreenAwake();
  // Wiedza: the article and its sources load the first time the tab opens
  const wiedza = new WiedzaView($('wiedzaRoot'), hash => router.go(hash));
  // a part of Wiedza opened or scrolled to: counted once per page (the log keeps the distinct parts)
  const partsRead = new Set<string>();
  const noteRead = (part: string) => {
    if (partsRead.has(part)) return;
    partsRead.add(part);
    void noteEvent('wiedza', part);
  };
  wiedza.onRead = noteRead;

  let trainings: TrainingResult[] = await db.listTrainings().catch(() => []);
  // achievements (DESIGN §19): computed from the sessions and the app's event log
  const achievements = new AchievementCenter(db, () => trainings);
  const renderAchCards = () => {
    const s = achievements.summary();
    $('achStart').replaceChildren(achievementsCard(s, 'start'));
    $('achSesje').replaceChildren(achievementsCard(s, 'sesje'));
    if (router.current.view === 'osiagniecia') achView.render();
  };
  /** An achievement's share card: its medal, title, line and the player's level. */
  const achShare = (a: Achievement) => {
    const s = achievements.summary();
    share.achievement({
      id: a.id, title: a.title, text: a.text, level: tAch('v.level', { n: s.level.n, name: s.level.name }), tool: hub.tool,
      at: s.states.find(x => x.id === a.id)?.at ?? null,
      medal: (ctx, cx, cy, r) => drawMedal(ctx, cx, cy, r, a.tier, a.glyph),
    });
  };
  /** An app event (a share, a demo, an article…): its achievements announced as they unlock. */
  const noteEvent: AchievementCenter['note'] = async (kind, id) => {
    const list = await achievements.note(kind, id).catch(e => { console.error(e); return []; });
    announce(list);
    return list;
  };
  offline.onSaved = id => void noteEvent('offline', id);
  const setTrainings = (list: TrainingResult[]) => {
    trainings = list;
    start.setTrainings(list);
    played = new Set(list.flatMap(r => (r.kind === 'game' && r.game ? [r.game.id] : [])));
    recent = [...played];   // the list is newest first, and a Set keeps the first time it saw each id
    renderStrip();
    for (const v of gameViews()) v.setPlayed(played);
    if (router.current.view === 'sesje') sessions.renderTrainings(list);
    renderAchCards();
    renderBanner();
  };
  const sessions = new SessionsView(library, folder, () => (recorder.recording ? recorder.meta?.session_id ?? null : null), db, setTrainings);
  const pickTool = (tool: Tool) => void appbar.switchTo(tool);
  const useSimulator = run(async () => { await hub.useSimulator(); });
  // connecting from wherever the player is (DESIGN §14): Start, the device sheet and a panel in every setup and lobby
  const connectActions: ConnectActions = {
    pickTool, connect: sheet.connect, openSheet: () => sheet.open(),
    simulator: run(async () => { await hub.useSimulator(); toast(t('common.simOn')); }),
  };
  const start = new StartView(connectActions, () => settings.training.scene);
  const panels = [...document.querySelectorAll<HTMLElement>('[data-connect]')].map(el => new ConnectPanel(el, connectActions, 'panel', undefined, el.dataset.connect === 'brief'));
  const sheetNext = new ConnectPanel($('sheetNext'), connectActions, 'sheet', () => sheet.close());
  sheet.onOpen = () => sheetNext.render(hub.status);
  const games = new GameLayer(hub, () => router.go('gry'), () => sheet.open());
  // sharing (DESIGN §18): the app bar, Start's banner, the support windows, the summaries, the lobbies, the achievements
  const retireBanner = () => {
    if (!settings.share.banner) return;
    settings.share.banner = false;
    void save();
    renderBanner();
  };
  const share = new ShareCenter({ note: (kind, id) => void noteEvent(kind, id), retireBanner, tool: () => hub.tool });
  const banner = new ShareBanner($('shareBanner'), { open: () => share.app('banner'), dismiss: retireBanner });
  const renderBanner = () => banner.render(settings.share.banner && trainings.length > 0);
  $('btnShare').addEventListener('click', () => share.app('bar'));
  const shareAchievement = (a: Achievement) => achShare(a);
  const afterSession = (before: readonly TrainingResult[], r: TrainingResult) => achievements.afterSession(before, r);
  const runner = new FocusRunner({
    afterSession, shareScore: s => share.score(s), shareAchievement,
    hub, db, settings,
    mark: label => { if (engine.recorder.recording) engine.mark(label); },
    onSaved: r => setTrainings([r, ...trainings]),
    onExit: next => {
      if (next === 'done') router.go('start');
      else if (next === 'again') router.go('trening/focus');
    },
  });
  const focusSetup = new FocusSetup(settings, save, () => runner.start());
  const arcade = new ArcadeRunner({
    afterSession, shareScore: s => share.score(s), shareAchievement,
    hub, db, settings,
    mark: label => { if (engine.recorder.recording) engine.mark(label); },
    onSaved: r => setTrainings([r, ...trainings]),
    onExit: () => lobby.resume(),
    history: () => trainings,
    openSheet: () => sheet.open(),
    save,
  });
  const lobby = new ArcadeLobby({
    db, settings, save,
    onPlay: (entry, mod, progress) => {
      lobby.suspend();
      arcade.start(entry, mod, progress);
    },
    shareGame: (entry, mod, progress) => void share.game({
      id: entry.id, title: entry.title, tagline: entry.tagline, bands: entry.tools.map(x => BAND_NAME[x]).join(' · '),
      fill: entry.fill, tool: hub.tool, hero: mod ? (ctx, w, hh) => mod.preview(ctx, w, hh, 6, progress ?? undefined) : undefined,
    }),
    noteDemo: id => void noteEvent('demo', id),
  });
  // the exercise cards (src/cards): printable cards and two-screen games, loaded the first time #karty opens
  const cards = new CardsEntry({
    hub, db, openSheet: () => sheet.open(), connect: connectActions,
    onTraining: r => {
      // a card game's session: saved like the others, its achievements announced with a toast
      const before = trainings;
      setTrainings([r, ...trainings]);
      void achievements.afterSession(before, r).then(announce, e => console.error(e));
    },
    mark: label => { if (engine.recorder.recording) engine.mark(label); },
    record: {
      start: async (name, sec) => {
        if (engine.recorder.recording || hub.tool !== 'fnirs') return false;
        await engine.startRecording(name, sec);
        return true;
      },
      stop: () => engine.stopRecording(),
    },
  });

  // ── the language: choosing one reloads the app, so it asks first when that would cut something off ──
  let leaving = false;
  const bandInUse = () => { const d = hub.active?.device; return !!d && (d.isConnected || d.info.reconnecting); };
  new LanguagePicker({
    state: () => ({ band: bandInUse(), recording: recorder.recording, session: runner.active || arcade.active || cards.busy || games.current !== null }),
    release: async () => {
      leaving = true;   // the reload is confirmed: no second question from beforeunload
      if (recorder.recording) await engine.stopRecording();
      if (bandInUse()) await hub.disconnect();
    },
  });

  // ── views ─────────────────────────────────────────────────────────
  const onRoute = (r: Route, prev: Route | null) => {
    support.render();   // the thought for today moves on at midnight
    // the app's own moments that achievements count (DESIGN §19): a view entered, not every re-render of it
    const entered = (v: Route['view']) => r.view === v && prev?.view !== v;
    if (r.view === 'wiedza' && (prev?.view !== 'wiedza' || prev.wiedza !== r.wiedza)) noteRead(r.wiedza ?? 'top');
    if (entered('karty')) void noteEvent('cards');
    if (entered('balance')) void noteEvent('balance');
    if (r.game && prev?.game !== r.game) void noteEvent('holy', r.game);
    document.body.dataset.view = r.view;   // CSS: no support ribbon over the balance exercise
    balance.setActive(r.view === 'balance');
    if (r.view === 'start') start.shown(); else start.hidden();
    if (r.view === 'focus') focusSetup.shown();
    if (r.view === 'karty') cards.show(r.cards); else cards.hide();
    if (r.view === 'trening') activities.shown();
    if (r.view === 'gry') {
      if (gameOfDay().id !== today.id) {
        today = { id: gameOfDay().id, view: todayCard() };
        today.view.setPlayed(played);
      }
      for (const v of gameViews()) v.shown();
    }
    if (r.view === 'arcade' && r.arcade) {
      void lobby.show(r.arcade).catch(e => toast(t('main.gameFailed', { error: e instanceof Error ? e.message : String(e) }), true));
    } else lobby.hide();
    if (r.view === 'sesje') {
      void sessions.refresh();
      sessions.renderTrainings(trainings);
    }
    if (r.view === 'ustawienia') {
      void settingsView.renderStorage();
      void offline.refresh();
      community.render();
    }
    if (r.view === 'wiedza') wiedza.show(r.wiedza);
    if (r.view === 'osiagniecia') achView.render();
    renderStrip();
    if (r.game) games.open(r.game); else games.close();
    needsSig = '';
    renderStatus(hub.status);
  };
  const router = new Router(onRoute);
  const achView = new AchievementsView($('achRoot'), achievements, { share: shareAchievement, shareApp: () => share.app('achievements') });
  achievements.onChange(renderAchCards);

  /** The notices in views that need a band or a live source ("To ćwiczenie czyta tylko opaskę Mendi."). */
  let needsSig = '';
  const renderNeeds = (s: HubStatus) => {
    const sig = `${router.current.view}|${s.tool}|${s.source}`;
    if (sig === needsSig) return;
    needsSig = sig;
    for (const el of document.querySelectorAll<HTMLElement>('.needs-tool')) {
      const need = el.dataset.needs;
      const btn = (label: string, fn: () => void) => h('button', { class: 'btn', type: 'button', on: { click: fn } }, label);
      let kids: (HTMLElement | string)[] = [];
      // a view that reads Mendi only (the balance) says so; choosing and connecting a band is the connect panel's
      if (need === 'fnirs' && s.tool && s.tool !== 'fnirs') {
        kids = [t('needs.mendiOnly'), btn(t('common.switchToMendi'), () => pickTool('fnirs'))];
      }
      el.replaceChildren(...kids);
    }
  };

  /** What the device sheet shows about the chosen band's simulator. */
  const simInfo = () => {
    if (hub.tool === 'eeg') {
      const a = eeg.simulator.autoProgress;
      return { state: eeg.simulator.state, auto: a ? { scenario: a.scenario, text: t('sheet.simStep', {
        scenario: simScenarioLabel(a.scenario), state: simStateLabel(a.current_state), step: a.step_idx + 1, total: a.total_steps,
      }) } : null };
    }
    const a = engine.simulator.autoProgress;
    return { state: engine.simulator.state, auto: a ? {
      scenario: a.scenario, text: `${simScenarioLabel(a.scenario)}: ${simStateLabel(a.state)} (${Math.round(a.elapsed_sec)}/${a.total_sec} s)`,
    } : null };
  };

  /** Gry: one line on which signal the games will read, with the action that changes it. */
  let gamesSig = '';
  const renderGamesStatus = (s: HubStatus) => {
    const live = s.source === 'simulator' || (s.source === 'device' && s.device.streaming);
    const sig = `${s.tool}|${s.source}|${live}|${s.device.name}`;
    if (sig === gamesSig) return;
    gamesSig = sig;
    const btn = (label: string, fn: () => void, primary = false) => h('button', { class: `btn${primary ? ' primary' : ''}`, type: 'button', on: { click: fn } }, label);
    let dot = 'live', text: string, actions: HTMLElement[] = [];
    if (live && s.tool === 'fnirs') {
      text = s.source === 'simulator' ? t('gry.liveSim') : t('gry.liveBand', { name: s.device.name ?? TOOL_INFO.fnirs.device });
    } else if (live && s.tool === 'eeg') {
      text = s.source === 'simulator' ? t('gry.haloSim') : t('gry.haloBand', { name: s.device.name ?? TOOL_INFO.eeg.device });
      actions = [btn(t('common.switchToMendi'), () => pickTool('fnirs'))];
    } else if (!s.tool) {
      dot = 'wait';
      text = t('gry.noTool');
      actions = [btn(t('gry.pickMendi'), () => pickTool('fnirs'), true), btn(t('gry.pickHalo'), () => pickTool('eeg'))];
    } else {
      dot = 'wait';
      text = t('gry.notConnected', { band: TOOL_INFO[s.tool].device });
      actions = [btn(t('gry.connect', { band: TOOL_INFO[s.tool].band }), sheet.connect, true), btn(t('common.useSim'), useSimulator)];
    }
    $('gamesStatus').replaceChildren(h('i', { class: `dot ${dot}` }), h('span', null, text), h('div', { class: 'row' }, actions));
  };

  let lastTool: Tool | null | undefined;
  const renderStatus = (s: HubStatus) => {
    appbar.render(s);
    sheet.render(s, s.source === 'simulator' ? simInfo() : null);
    games.render(s);
    buy.render(s);
    renderNeeds(s);
    for (const p of panels) p.render(s);
    if (sheet.isOpen) sheetNext.render(s);
    const v = router.current.view;
    if (v === 'start') start.render(s);
    if (v === 'focus') focusSetup.render(s);
    if (v === 'arcade') lobby.render(s);
    if (v === 'karty') cards.renderStatus(s);
    if (strips[v]) renderStrip();   // a band's change rewrites the tiles' notes
    if (v === 'trening') activities.render(s, settings.training.scene);
    if (v === 'gry') {
      for (const v of gameViews()) v.render(s, settings.training.scene);
      renderGamesStatus(s);
    }
    if (s.tool !== lastTool) {
      lastTool = s.tool;
      $('monitorFnirs').hidden = s.tool !== 'fnirs';
      $('monitorEeg').hidden = s.tool !== 'eeg';
      $('sygnalLede').textContent = s.tool === 'eeg' ? t('sig.ledeEeg') : s.tool === 'fnirs' ? t('sig.ledeFnirs') : tPage('sig.lede');
    }
    awake.set(!!s.recording?.recording || (s.source === 'device' && s.device.streaming) || runner.active || arcade.active || cards.active || games.current !== null);
  };

  // ── per tick ──────────────────────────────────────────────────────
  hub.addEventListener('status', e => renderStatus((e as CustomEvent<HubStatus>).detail));
  engine.addEventListener('frame', e => {
    const f = (e as CustomEvent<EngineFrame>).detail;
    balance.update(f);
    recording.render(f);
    if (hub.tool !== 'fnirs') return;
    if (router.current.view === 'sygnal') renderMonitor(f);
    $('rateText').textContent = f.measured_rate ? `${f.measured_rate} Hz` : '';
    sheet.renderDetails(f.device);
  });
  eeg.addEventListener('frame', e => {
    const f = (e as CustomEvent<EegFrame>).detail;
    if (hub.tool !== 'eeg') return;
    if (router.current.view === 'sygnal') eegMonitor.render(f);
    $('rateText').textContent = f.source === 'off' ? '' : '250 Hz';
    sheet.renderDetails(f.device);
  });
  for (const src of [engine, eeg]) src.addEventListener('error', e => toast((e as CustomEvent<string>).detail, true));
  engine.addEventListener('saved', e => {
    const r = (e as CustomEvent<SavedEvent>).detail;
    if (r.error) toast(t('rec.savedErr', { error: r.error }), true);
    else toast(r.movedToFolder ? t('rec.savedFolder') : t('rec.savedBrowser'));
    void sessions.refresh();
    void settingsView.renderStorage();
  });

  setTrainings(trainings);
  void achievements.ready().then(renderAchCards);
  // the installed app (a home-screen icon) counts once per start
  if (matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) void noteEvent('installed');
  // #napisz and #napisz/discord: the form over the current view (a link from Discord or an e-mail)
  router.overlay = raw => {
    if (raw === 'napisz' && communityHooks.write) communityHooks.write();
    else if (raw === 'napisz/discord' && communityHooks.discord?.request) communityHooks.discord.request();
    else return false;
    return true;
  };
  community.render();
  router.start();
  // messages written without a connection go when it is back (and at start, if it already is)
  const flushMessages = () => {
    if (!relay) return;
    void flushOutbox(relay).then(n => {
      if (!n) return;
      toast(tCommunity('fb.flushed', { n }));
      community.render();
    }, e => console.error(e));
  };
  window.addEventListener('online', flushMessages);
  flushMessages();
  revealPage();   // the current view has rendered in this language
  hub.start();
  // ?debug: the live objects in the console (and for scripts/app-smoke.mjs)
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
    Object.assign(globalThis, { brainlink: { hub, engine, eeg, settings, db, router, arcade, lobby } });
  }

  // ── safety nets for recordings ────────────────────────────────────
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void recorder.checkpoint();   // mobile may kill hidden tabs
  });
  window.addEventListener('beforeunload', e => {
    if (!leaving && (recorder.recording || runner.active || arcade.active || cards.busy)) e.preventDefault();
  });

  await Promise.all([sheet.bt.init(), settingsView.renderStorage()]);
  setupPwa(() => recorder.recording);
}

main().catch(e => {
  console.error(e);
  revealPage();
  const msg = e instanceof Error ? e.message : String(e);
  document.body.prepend(Object.assign(document.createElement('p'), { className: 'banner', textContent: t('main.failed', { error: msg }) }));
});
