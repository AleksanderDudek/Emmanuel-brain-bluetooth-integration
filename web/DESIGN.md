# Emmanuel web app: design

This document describes how the web app (`web/`) is organised: what the user sees, how the
two headbands are managed, how the games get the live signal, the focus training modelled
on Mendi's own, the four languages and the brand. Decisions are recorded with the reason
behind them, so they can be revisited.

UI texts are quoted in Polish where the decision was made on them; Polish is the source
language, and each text's English, German and Swedish forms are in the catalogs (§10).

## 1. Goals

1. **One app for both tools.** The user picks *Mendi (fNIRS)* or *BrainAccess HALO (EEG)*,
   and the whole app follows that choice. Each tool also has a simulator.
2. **Training first, instruments second.** Most sessions are "put the band on, train, see how
   it went". The live signal views, recordings and pipeline parameters stay available, but
   they sit behind that main path instead of filling a sidebar.
3. **Games from the fNIRS view, on one connection.** The trainings and both HolyHolyHoly games
   start from inside the app and use the band that is already connected. They never ask to
   pair it again.
4. **A browser copy of Mendi's default training**, driven by the same fNIRS pipeline.
5. **Four languages, one meaning.** Polish (the source), English, German and Swedish, each
   written for its readers rather than word for word (§10).
6. **A name that says what it is for.** Emmanuel, "God with us": the app trains the stillness
   where prayer begins, and says so plainly, without promising experiences (§11).

## 2. Information architecture

```
┌ app bar ─────────────────────────────────────────────────────────────────┐
│ Emmanuel   Headband [ Mendi · fNIRS | HALO · EEG ]  ● Mendi · 82% · REC  │
├──────┬───────────────────────────────────────────────────────────────────┤
│ rail │  Home      — status, the next step, "Train" and "Play" rows, today│
│      │  Training  — focus training (Mendi-style), balance trainer,       │
│      │              exercise cards (print + two-screen games)            │
│      │  Games     — 8 training games + HolyHolyHoly; the signal they read│
│      │  Signal    — the live monitor of the chosen band (+ recording,    │
│      │              "play with this signal")                             │
│      │  Sessions  — training results and recordings                      │
│      │  Settings  — language, storage, pipeline parameters, about        │
│      │  (every tab ends with where to get the headbands)                 │
└──────┴───────────────────────────────────────────────────────────────────┘
          on phones the rail becomes a bottom tab bar
```

* **App bar**: the wordmark, a band switch (segmented control: *Mendi* over a small *fNIRS*,
  *HALO* over *EEG*) and a **device chip**: a status dot, the device name, battery and signal
  quality. Pressing the chip opens the **device sheet** (a `<dialog>`), the one place to
  connect, disconnect, pick the simulator, reset the baseline and get Bluetooth help. This
  replaces four sidebar cards.
* **Home** shows one primary action that depends on the state: *choose a band*, then *connect
  or use the simulator*, then *wait for the baseline*, then *start training*. Under it are two
  labelled rows, **Train** (focus training, balance, the signal) and **Play** (every game, a
  swipeable shelf on phones), and today's results.
* **Training** holds the exercises, and **Games** holds the games. They are separate
  destinations because "where are the games?" was the first question after the first redesign.
  Each card says which bands it works with ("Mendi · HALO"), and activities that need the other
  band are greyed out with the reason. Games opens with one line saying which signal the games
  will read (the band, the simulator, or none), with the action that changes it, then the **game
  of the day** (a wide card; every training game in turn, one a day, the same for everyone), then
  **Training games** (§9, either band) in four rows by kind of play — puzzles, runs, skill
  games, creative — with a "new" mark on a game the player has never played, then **HolyHolyHoly**
  (Mendi, playable without a band, in Polish). On a phone the training-game cards turn compact (the
  picture beside the words), so nineteen games stay a short list. Home's Play shelf leads with the game
  of the day.
* The Mendi **Signal** view starts with "play with this signal", which opens the games straight
  from the instrument view.
* **Games in every menu** (2026-11-13, `src/ui/game-strip.ts`): Training, Signal, Sessions and Settings
  each end with a sideways strip of game tiles chosen for that view (the game of the day and the
  visualisation games in Training, the recent ones first in Sessions — "Zagraj ponownie" — and so on),
  and a game's lobby ends with "Więcej gier" (its own section first). The Games tab has a sticky row of
  section chips. A wide screen (≥ 1 500 px) widens the app's column and adds grid columns instead of
  leaving a phone's column in the middle of a monitor. The arcade's DESIGN §14 has the details and the
  games' own big-screen layouts.
* **Signal** is the instrument view: the existing fNIRS monitor, or a new EEG monitor
  (metrics, traces, band powers, contact, combos). Recording controls live here, where the
  signal is.
* **Where to get a headband** (`src/ui/buy.ts`) ends every tab. While no real band streams it
  is a card: each band, what it measures and what it does here, the chosen one first. Once a
  band streams it shrinks to one quiet line. The links go to the makers' own shops
  (mendi.io, brainaccess.ai) in a new tab with `rel="noopener noreferrer"`. There are no prices
  (they change and differ by country), and a note says the app is not affiliated with the
  makers and earns nothing from the links.
* Deep links: `#start`, `#trening`, `#gry`, `#sygnal`, `#sesje`, `#ustawienia`, `#trening/focus`,
  `#trening/balance`, `#gra/holyholyholy`, `#gra/holyholyholy3d`, and the training games' lobbies
  `#gra/geoda`, `#gra/latarnik`, `#gra/motylarnia`, `#gra/arka`, `#gra/urodzaj`, `#gra/wzlot`,
  `#gra/glina`, `#gra/zrodla`. The slugs stay Polish in every language, so a
  shared link works for everyone. The old `#balance` and `#sessions` links are redirected.

**Why:** the old page put fourteen controls next to the charts and gave nobody a starting
point. Grouping by task (train / play / watch / review / configure) follows the platforms'
navigation guidelines: a handful of top-level destinations, on a rail for large screens and
a bottom bar for compact ones.

**Naming the bands.** People know their band by name, not by the technique, so the app names
the device everywhere: **Mendi** and **HALO** (**BrainAccess HALO** on first mention and where
it is bought or connected). The technique (fNIRS, EEG) is only a qualifier: the switch's small
subtitle, "Mendi (fNIRS)" in explanations, the instrument views. Cards and tags show bands,
never techniques, and no sentence names a band on one side and a technique on the other. (The
mixed form, "Z EEG gra działa bez opaski — opaskę Mendi czyta po przełączeniu na fNIRS", was a
reported bug; it now reads "Ta gra czyta tylko opaskę Mendi. Z HALO zagrasz bez opaski — albo
przełącz opaskę u góry na Mendi.") The bands are a *headband* / *opaska* / *Stirnband* /
*pannband*, never a "tool".

## 3. Tool management

* `settings.tool: 'fnirs' | 'eeg'`, stored in IndexedDB. On the first run the user chooses it
  on the Start screen.
* There is one engine per tool: `Engine` (fNIRS, existing) and `EegEngine` (new). Only the
  active tool's engine ticks. Switching tools stops the other engine's source, and
  disconnects its band after a confirmation if it is connected or recording.
* `Hub` (`src/hub.ts`) owns both engines and publishes one **`HubStatus`** per tick:
  tool, source, device summary, signal state (`ready`, `reliable`, `reason`, progress) and a
  tool-independent **focus reading**. The app bar, Start and the trainings read only this, so
  they never branch on the tool.

### EEG in the browser

The EEG path is ported from the Python server, the same way the fNIRS path was:

| Python | TypeScript | Checked by |
|---|---|---|
| `halo_ble.py` (bleak) | `src/ble/halo.ts` (Web Bluetooth) | fixture packets + fake GATT |
| `dsp.py` (DC removal, 50 Hz notch, Welch, blinks) | `src/core/eeg/dsp.ts` | `test/fixtures/eeg.json` (SciPy) |
| `features.py` (6 metrics, combos) | `src/core/eeg/features.ts` | same fixture, tick by tick |
| `simulator.py` | `src/core/eeg/simulator.ts` | behavioural tests |

**Band powers** (`band_powers` in dsp.py, `bandPowers` in dsp.ts): Welch's method over the whole
2 s buffer in 1 s Hann segments, so 1 Hz bins and three averaged segments at 50 % overlap. Each
band's PSD is integrated over the band, with a bin on a band edge split between the two bands by
overlap, and divided by the band's width: the values stay mean densities (µV²/Hz), the unit the
metrics' thresholds were set in, and do not depend on the bin width. (Until issue #1 it was the
last second in 128-sample segments: 1.95 Hz bins, two per band for delta, theta and alpha, and an
8–9 Hz alpha peak read largely as theta.)

These stay on the server: the trained mental-state classifier (scikit-learn), guided
calibration, the combo editor and EEG recording. The EEG monitor says so in one line.
HALO reports no impedance over BLE, so contact is a labelled heuristic: the spread of the last
second is *flat* below 0.5 µV and *noisy* above 80 µV.

## 4. Games on the app's connection

Web Bluetooth connections belong to a document, and navigating to another page drops them.
A game opened in a background tab would also have its timers throttled. So games run **inside
the app**, in a full-screen `<iframe>` overlay, and the app forwards the band's raw frames to them.

```
Emmanuel (hub)                                  game iframe (/holyholyholy/?hub=1)
Engine.tick ──'frames'──► GameHost ──postMessage──► HubDevice (MendiDevice look-alike)
                                                     └► NeuroBridge → its own pipeline,
                                                        baseline, balance tracker (unchanged)
```

* The protocol is `brainlink-hub` v1 (the app's first name, kept like the other internal
  identifiers, §11), same-origin only (origin checked on both sides):
  `hello` (game) → `welcome` (hub: tool, source, device info) → `frames` (batches at 10 Hz)
  and `status` (connection or source changed).
* `HubDevice` gives the game what `MendiDevice` gives it (`isStreaming`, `drain()`, `info`,
  `'change'`). This means the 2D game and the GDevelop game's `mendi-focus.js` keep their
  tested logic, including their own 5-minute activation window.
* Simulator frames are forwarded too, so a game can be tried, or smoke-tested, without a band.
* The games still work as standalone PWAs with their own Bluetooth connection. `?hub=1`
  only switches the source.

**Why not BroadcastChannel to a second tab?** Hidden tabs get 1 Hz timers, and after five
minutes one wake-up a minute. The hub's 10 Hz loop would stall under the game.

## 5. Focus training ("Trening skupienia"), modelled on Mendi

The browser version follows Mendi's default training step by step (see §6 for the
reference). It uses its own art and no Mendi logo or name inside the game.

**Flow:** setup → mood check → breathwork (optional) → calibration → game → summary.

| Step | What happens |
|---|---|
| Setup | Length 3 / 5 / 10 / 15 / 20 / 25 / 30 min (default 5; up to 15 until 2026-11-22). Breathwork on or off (1 min). Scene: *Wzgórza* (rolling hills, the default), *Wydmy*, *Śnieżne szczyty*, *Kosmos*. Display: glow, dynamic zoom, in-game metrics. Sound: soundscape and point chime. All of it is remembered. |
| Mood | "Jak się dziś czujesz?": five faces, then up to five feeling words. Can be skipped. Saved with the result. |
| Breathwork | Cyclic sighing for 60 s: inhale, a short top-up inhale, a long exhale, with blooming circles and a countdown. |
| Calibration | "Szukam przepływu krwi i tlenu…" (fNIRS) or "Szukam fal mózgowych…" (EEG). First the engine's own baseline, then **20 s of reliable signal** set the session reference. Motion or poor contact extends it, with the reason shown. Advice: "soft, unfocused attention". |
| Game | Full screen, on a canvas (see below). |
| Summary | Score ring with a label, the four numbers, the session curve, the day streak and any new milestone. |

**The game screen** (a copy of the mechanics, drawn originally):

* The orb stays at a fixed x (42 % of the width) and moves only vertically. It rides the
  leading edge of a **filled area chart** of the activity: the last ~40 s to its left,
  and the current level continuing flat to its right. The fill is a vertical gradient fixed to
  the screen (violet low, magenta at the baseline, pink to salmon up high), so the higher the
  curve, the warmer its top.
* A thin line marks the **baseline (+0 %)**. The orb starts on it.
* Layered hill silhouettes and clouds scroll with parallax. The landscape changes with the scene.
* **Stars** drop onto the curve each time 10 points are earned, with a soft chime.
* HUD: session progress bar; 💧 **Tlen** (*Oxygen*, points), 🧠 **Aktywność** (*Activity*, %),
  ⏱ **Kontrola** (*Control*, s); an "Aktywność +x.x %" card bottom right. Tapping the screen
  hides or shows the HUD, and ✕ ends the session.
* Text cues fade in from time to time (the Polish source): "Celem treningu jest poprawa skupienia",
  "…sterując grą umysłem", "Skup się, ale zostań rozluźniony", and later "Twój mózg staje się
  silniejszy z każdą sesją", "Chwilowe spadki to część drogi", "Miłego treningu!".
* While the signal is unreliable (motion, contact, no data), a quiet banner says why,
  the orb dims and no points are earned. The clock keeps running.

**Signal and numbers.** Each tool gives one scalar per tick, and the training only sees
that scalar (`src/training/meter.ts`):

* fNIRS: prefrontal oxygenation `x = mean(ΔHbO − ΔHbR)` over both sides (µM), from the
  engine's per-sample output.
* EEG: `x = ln(frontal β / α)` from the band powers.
* `activity % = 100 · (x − ref) / scale`. Here `ref` is the calibration mean, and it follows slow
  drift with a 10-minute time constant. `scale` is 4 µM for fNIRS (a task response of 0.8 µM
  shows as +20 %) and `ln 2 / 0.3` for EEG (a doubling of β/α shows as +30 %). These are display
  scales, not physiology, and say so in the UI's info text.
* **Tlen (points):** while reliable and at least +1 %, `1 + 2·min(1, activity/10 %)` points per
  second, so at most 3 points per second, about what Mendi gives.
* **Kontrola:** the longest hold at ≥ +1 %, with dips shorter than 1.5 s forgiven ("steadiness,
  not peak").
* **Aktywność** in the summary is the mean activity over the reliable part of the game.
* **Wynik dnia** (*Day score*, 0–100), like the Mendi Score, is *Commitment* plus *Performance*:
  * Commitment, up to 70: minutes today ×4 (up to 40), plus the days trained in the last 7
    ×(20/7) (up to 20), plus the day streak ×2 (up to 10).
  * Performance, up to 30: today's mean activity, with +20 % or more earning the full 30.

  Labels: *Dobry początek* < 30 ≤ *Budujesz rozpęd* < 50 ≤ *Solidna rutyna* < 70 ≤
  *Świetna forma* < 85 ≤ *Mistrzowska rutyna*.
* Milestones: a first session, streaks of 3, 7 and 30 days, the 10th and 50th session, and the
  first 60 minutes.
* **The streak forgives one missed day in any seven** (a "streak freeze", as in Duolingo, whose
  data show freezes keep people coming back): the missed day keeps the streak alive but does
  not count as a day, already on the morning after it (before the day's first session). Mendi recommends about three sessions a week, so a strict daily chain
  punished exactly the people doing it right.
* Results are kept in IndexedDB (`trainings` store, DB v2). They show on Home and in Sessions.
  If a recording is running, the training adds markers (`training:start`, `:calibrated`, `:end`).

**Sound:** a generated soundscape (a soft detuned pad with a slow filter sweep) and a bell
chime on every star, both from Web Audio, with no files. Both are on by default at a low
volume and have their own switches.

## 6. Mendi's default training (reference)

Sources: Mendi's help centre (articles 23357979765660, 23386367375772, 23379422651420,
23404574861340, 23380793513756, 23360788842012), the App Store and Google Play listings,
review videos from 2023 to 2026, and neurofounders.co (2026).

* **Rolling Hills skin:** a white ball over layered flat hill silhouettes and small clouds,
  with a magenta→purple filled band below it and a thin horizontal line. The ball keeps its
  x and rides the leading edge of a scrolling area chart. Stars stay on the curve where points
  were earned. The colours of the fill warm (pink, salmon) higher up.
* **Instruction:** "Relax and focus on gently moving it upward." When you focus the ball rises
  (or glows or spins). When focus drifts it falls. The lag is about 5 s (haemodynamics).
* **HUD:** a session progress bar, *Oxygenation* (points), *Neural Activity* (%) and
  *Control* (s). An "Neural Activity +x.x %" card. Tap to hide. About 3 points per second while
  the signal is elevated.
* **Definitions:** Neural Activity is how active the PFC is. Oxygenation is the changes in
  oxygen-rich blood flow. Control is how steadily you keep the focus, meaning consistency
  rather than peak strength.
* **Session:** 3 / 5 / 10 / 15 / 20 / 25 / 30 min (the app's one list, `SESSION_MINUTES` in settings.ts). Before it come a mood check (5 faces, then feeling words),
  optional cyclic-sighing breathwork, and "Calibrating – Searching for blood flow and oxygen".
  After it comes the Mendi Score (Commitment up to 70 + Performance up to 30) with a label
  ("Building momentum", "Solid routine"), then Neural Activity %, Control s, Oxygenation p,
  Session min and an activity overview graph. There is a day streak and milestones.
* **Skins:** Rolling Hills, Space Quest, Flower Power, Desert Dunes, Snowy Mountains.
  **Display options:** glow, spin, dynamic zoom, vignette, in-game metrics, distractions.
* **Audio:** an ambient soundscape plus a star chime when points are earned.

## 7. Visual language

* **Concept: a night instrument.** The background is deep ink with a faint grain and a soft
  glow in the colour of the active tool. Text is warm off-white. Accents are reserved for
  meaning.
* **Tool colours** are used everywhere the tool shows (switch, chip, charts, training):
  fNIRS = *oxy coral* `#ff7a59` (HbO is red), EEG = *wave blue* `#7aa2ff`.
  Status: good `#3ddc97`, warning `#ffb020`, bad `#ff5a6a`.
* **Type:** *Fraunces* (soft optical-size serif) for headings and big numbers in the
  training, *Manrope* for the interface, *JetBrains Mono* for data. All three are bundled
  (`@fontsource-variable/*`), with no third-party requests, so the strict CSP and offline
  use still hold.
* **Motion:** one staggered reveal when a view opens, a breathing dot while the baseline
  is collected, and nothing else that moves without a reason. Everything respects
  `prefers-reduced-motion`.
* **The brand mark** (§11): the wordmark lights *El* in the accent, and the icon's synapse holds
  the one gold star. Gold stays in the mark; the interface keeps its tool and status colours.
* Accessibility: the existing patterns are kept (ARIA tabs → a navigation landmark with
  `aria-current`, live regions for status, visible focus rings, ≥ 44 px targets on touch).

## 8. Testing

* Unit: the EEG parity fixtures, focus meter, training scoring, hub protocol (`HubDevice` ↔
  `GameHost`), tool switching.
* End to end: `npm run app:smoke` runs headless Chrome through the app with the simulator. It
  chooses a tool, does a short focus training to its summary, opens the balance trainer, plays
  every training game from its lobby through a 40 s session to its summary (taps, Space and
  the simulator's focus switch) and checks Sessions lists them, launches the 2D game in the
  overlay and checks that frames arrive, switches to EEG and checks the monitor, and checks
  every view at phone and desktop width for overflow. It runs in Polish (`?lang=pl`).
* The exercise cards (`src/cards/DESIGN.md` §8): `npm run cards:smoke` plays a split-screen
  game with the band, a game with the pad in a second window, the day's workout and the paper
  session's start, and, with `RELAY_URL` set, a game with the pad over the desktop server's relay.
* While working on one game: `node scripts/arcade-shot.mjs --port <dev server> --game <id>
  [--lang de]` plays it from a running `vite` dev server and saves screenshots of the lobby, the
  calibration intro, play at three sizes and the summary.
* Languages (§10): every catalog has a test (`catalogProblems`), and the unit tests run in Polish
  (`test/setup.ts` pins it). `node scripts/i18n-shot.mjs --port <server>` visits every tab and
  lobby in all four languages at desktop and phone width, saves screenshots, and reports a page
  that scrolls sideways, cut-off text, Polish left on a non-Polish page and missing keys.

## 9. Training games

(*Gry treningowe*: Geoda, Latarnik, Motylarnia, Arka, Urodzaj, Wzlot, Glina, Źródła, Posłaniec,
Zacheusz, Pasterz, Anioł Stróż, Zastępy, Firmament, Dolina, Chleby i ryby, Jerzy i smok, Dawid, Dziewiątka,
Nehemiasz, Kocia straż; English *Geode, Lighthouse Keeper, Butterfly
House, The Ark, Harvest, Updraft, Clay, Wellsprings, The Messenger, Zacchaeus, The Shepherd, Guardian
Angel, The Hosts, Firmament, The Valley, Loaves and Fish, George and the Dragon, David, The Nine, Nehemiah,
Cat Watch*; German *Geode, Leuchtturmwärter, Schmetterlingshaus, Die Arche, Ernte,
Aufwind, Töpferton, Quellen, Der Bote, Zachäus, Der Hirte, Schutzengel, Heerscharen, Firmament, Das Tal, Brote und Fische, Georg und der Drache,
David, Die Neun, Nehemia, Katzenwache*;
Swedish *Geod, Fyrvaktaren, Fjärilshuset, Arken, Skörd, Uppvind, Lera, Källorna, Budbäraren,
Sackeus, Herden, Skyddsängeln, Härskarorna, Himlavalvet, Dalen, Bröd och fiskar, Göran och draken, David, De nio, Nehemja, Kattvakten*.)

Twenty-one games whose every session is a neurofeedback session, each rooted in the Christian faith with
gaming first. The research behind them, how they were chosen, how the faith shapes them and the
rules they share are in [`src/arcade/DESIGN.md`](src/arcade/DESIGN.md); each game's rules are in its
own module. Since version 2 (2026-11-07, §10 there) the runner draws one standard HUD in all of them,
so the band reads the same everywhere: the Mendi panel (the block, the gauge of what the band drives
with its threshold, what to do in the head, the verdict), the score corner, coach marks, and "how to
play" on the calibration card and behind the ? button (`src/arcade/mendi.ts`). Fourteen games were
rebuilt on their models' mechanics and three expanded. Version 3 (2026-11-11, §11 there) added four
games after XP Hero, Hero Wars: Alliance, Lordrush and Idle Cat Gunner, grew Dolina, Chleby and Jerzy
i smok towards the newest versions of their models, and gave the Games tab a fifth section, Strategy
(Zastępy and three of the new games).

* **Where:** cards in Games (first section) and on Home's Play shelf. A card opens the game's
  **lobby** (`#gra/<id>`): an animated picture of the player's own world (their village, cabinet
  or glasshouse), "How your headband plays" in three lines, the player's progress (records,
  album, the daily challenge), the passage of Scripture the game takes root in (an epigraph under the
  picture), the session length (3 / 5 / 10 / 15 / 20 / 25 / 30 min since 2026-11-22; arcade DESIGN §17), sound and vibration, and the readiness of the
  signal with one button, "Play". They work with both bands (Mendi and HALO)
  and need a signal: the band or its simulator.
* **A session** (`src/arcade/runner.ts`) is full screen: the calibration is the game's own intro
  scene with a card at the bottom (reference progress, a rotating tip that teaches the controls
  or suggests a mental strategy), then 3-2-1, then play. The top strip holds the session time and
  the pause button; pause (also Escape, or a hidden tab) offers "Resume", "End and save"
  (after 30 s), "Discard", and the band's sheet, so a dropped band can be reconnected mid-session.
  Bad signal shows the same banner as the focus training, and the game freezes the brain's part
  at neutral. Time up waits for the current move (at most 30 s). A calibration under 5 minutes
  old on the same signal is reused, so "Play again" on the summary starts at once. The layer is
  modal (the app underneath is inert; the device sheet still opens above it), the session clock
  starts at "Start!", and a hidden tab, the back button or Escape during the countdown pause the
  game as soon as play begins, with every held key and pointer released for the game. An
  abandoned session leaves the game's progress as it was; a game that fails mid-play keeps the
  training (after 30 s) but not its half-changed progress.
* **The summary** leads with the game's own number (carats, boats, millimetres of wingspan, pairs,
  points, metres, centimetres, jars), its record and highlights, a closing passage of Scripture
  chosen by what happened in the session, then the training numbers (Activity, Control, Oxygen, time) with the
  session curve, then the day score and the streak.
* **Saved** as a training result with `kind: 'game'` and a `game` block (id, title, score, unit,
  best, stats), so Sessions, Home's "Last session", the day score, the streak and the milestones
  all include them. Each game's progress (album, records, unlocks, the daily challenge) is a JSON
  object in IndexedDB's settings store under `arcade:<id>`.
* **The signal for games** (`src/arcade/kit/focus.ts`): the training's activity % against an
  adaptive threshold (~60 % of the reliable time above it, never below +1 %; `adapt` 0.08 for
  block games), smoothed over ~2 s with hysteresis and a 3 s grace against Mayer waves. Push and
  rest blocks are judged once, at their end, fairly for both sides (`RoundJudge.from(tuning)`),
  and the session's contrast (push minus rest) is reported. A player's first three sessions get
  a lower floor and judges that lean further toward them on both sides (moving the threshold
  instead would make focus blocks easier only by making rest blocks harder).
* **Code:** `src/arcade/kit/` (focus, session, audio, juice, progress, the game contract), the
  runner and lobby, `registry.ts` (what the app shows without loading a game; each game is its
  own lazily loaded chunk), and one folder per game.

## 10. Languages

Polish, English, German and Swedish. Polish is the source of every text. The other three are
written for their readers rather than word for word: one glossary across the app (*Activity*,
*Control*, *Oxygen*, *Day score*; a *headband*, never a *tool*), "du" in German and Swedish,
each language's quotation marks (pl „…”, de „…“, sv ”…”), and no slogans or "concentrate
harder" (texts suggest strategies).

* **Which language** is settled once, when `src/i18n` is first imported, so any module may
  translate while it loads: a page's pinned language (`<meta name="i18n-lang">`), then `?lang=`,
  then the saved choice (`localStorage` key `brainlink.lang`), then the browser's preferred
  languages (Norwegian and Danish readers get Swedish), else English. **Settings → Language**
  saves a choice and reloads the app. A reload is simpler and safer than re-rendering a running
  training or game, and the choice is rare.
* **Catalogs** sit next to the code that shows them: `src/i18n/page.ts` (the static page),
  `shell.ts` (Home, Training, Games, the device sheet, Bluetooth help, Settings, where to buy),
  `training.ts`, `signal.ts`, `arcade.ts` (the runner and the lobbies), and
  `src/arcade/<game>/i18n.ts` for each game. `pl` is the source; `en`, `de` and `sv` are typed
  `Catalog<Key>`, so the compiler rejects a missing text. `translator()` turns a catalog into
  `t(key, params)`: `{name}` placeholders are filled from `params`, and a text with plural forms
  is chosen by `params.n` with `Intl.PluralRules` (Polish needs *one*, *few* and *many*).
* **Sentences, not pieces.** One key per sentence with placeholders. Translated fragments are
  never glued together, because word order differs.
* **Numbers and dates** go through `fmtNum`, `fmtSigned` (with a real minus sign) and `fmtDate`
  in the page's locale: 1,5 in Polish, German and Swedish, 1.5 in English. Instrument readouts
  (µM, Hz, SCI) keep fixed decimals.
* **Static HTML** carries the Polish texts with `data-i18n="key"` and
  `data-i18n-attr="aria-label:key"`. `main()` swaps in the page's language and then sets
  `data-texts` on `<html>`; until then the app is hidden (`html:not([data-texts]) .app`, shown
  anyway after 2 s), so no Polish flashes.
* **Fitting.** German and Swedish run 20–35 % longer than English. Long titles carry soft
  hyphens, labels wrap, and canvas texts are measured and shrunk. On a 390 px phone nothing may
  overflow, which `scripts/i18n-shot.mjs` checks (§8).
* **Saved data keeps ids, not words** (scenes, moods, games, milestones), so a session saved in
  one language reads in another. The stat labels stored with a game result are the exception:
  they stay in the language they were saved in.
* **In Polish only:** the two HolyHolyHoly games, whose text is a Polish story with Polish Bible
  verses. Each pins `<meta name="i18n-lang" content="pl">` (the 3D game's library inserts it
  before anything else loads), so the shared modules they use speak Polish, and their cards say
  "In Polish" in the other languages.

## 11. Brand: Emmanuel

**Emmanuel** is Hebrew *ʿImmanu-El*, "God with us" (Isaiah 7:14, Matthew 1:23). The project's
aim is to help a person come closer to God the Creator through the quiet, steady attention that
meditation and contemplative prayer cultivate, trained with live feedback from the band. The
message keeps the order the name gives: God is already with us, and the practice only helps us
notice. So the app says plainly that it trains attention and calm. It never claims to produce
faith or spiritual experiences, to "hack" or "unlock" anything, or to alter consciousness on
demand, and it says that it is not a medical device.

| | Polish | English | German | Swedish |
|---|---|---|---|---|
| Tagline | „Bóg z nami.” | "God with us." | „Gott ist mit uns.“ | ”Gud är med oss.” |
| Descriptor | Trenuj ciszę, w której zaczyna się modlitwa. | Train the stillness where prayer begins. | Übe die Stille, in der Gebet beginnt. | Träna stillheten där bönen börjar. |
| Psalm 46 | „Uspokójcie się, a wiedzcie, żem Ja Bóg.” (Ps 46,11, Biblia Gdańska) | "Be still, and know that I am God." (Psalm 46:10, KJV) | „Seid stille und erkennet, daß ich Gott bin.“ (Psalm 46,11, Luther 1912) | ”Bliven stilla och besinnen att jag är Gud.” (Psaltaren 46:11, Bibel 1917) |

The German tagline is never „Gott mit uns“: that was the motto on Prussian and Wehrmacht belt
buckles. „Gott ist mit uns“ keeps the meaning without the echo. Swedish keeps the full sentence,
*Gud är med oss*, for the same reason („Gott mit uns“ was also the Swedish army's field word at
Breitenfeld in 1631). The Bible verses are quoted from public-domain translations only, checked
against their texts; modern translations are under copyright.

**Where the message shows:**

* the app bar's wordmark `Emmanu<span>el</span>`, whose accent lights *El*, Hebrew for God;
* the document title ("Emmanuel · God with us" in each language) and the web manifest's name
  and description;
* Home on the first run: the title is the wordmark with the tagline ("Emmanuel. *God with
  us.*"), and the intro opens with the descriptor;
* **Settings → About Emmanuel**: what the name means, what the app does and does not do,
  Psalm 46 ("Be still…") in the reader's language, then privacy and the medical disclaimer;
* the icon (`public/favicon.svg`, from which the PWA icons are generated): a neuron whose
  synapse holds a small gold star, the place where attention meets the light;
* the desktop server's dashboards (`dashboard/`), which use the same wordmark.

**Voice:** quiet, warm, reverent without being churchy, honest; light in the games. Short
sentences, second person, no exclamation marks in the faith texts. Avoided words: "neurohacking",
"hack", "unlock", "altered states", "energy", "guaranteed", "cure", "therapy". Positioning,
audience, objections and voice are kept in `.agents/product-marketing.md` at the repository root.

**Internal names keep the first name**, BrainLink, so nothing a user has breaks: the IndexedDB
database `brainlink`, the `brainlink-hub` protocol, the `globalThis.brainlink` debug object, the
`brainlink.lang` storage key, CSS classes, file names, and the Python package `brainlink/`.
Saved sessions, installed apps and scripts keep working.

## 12. Supporting the author, and reaching the author

Emmanuel is free, with no ads and no tracking. It asks for support the way the author's other
app, Teleo, does (owner request, 2026-11-08), in `src/ui/support.ts` with its texts in
`src/i18n/support.ts`:

* **The ribbon**: one gilded line, "Emmanuel is free · buy the author a coffee", above the app
  bar. It sticks with the app bar (both sit in `.topbar`; the safe-area inset moved from the app
  bar to the ribbon) and is never dismissed. It is on every screen of the app; focus training,
  the exercise cards and every game run in full-screen layers above it, and the hemisphere
  balance (which runs inside its page) hides it (`body[data-view="balance"]`), so it never
  shows while someone trains or plays. It takes 10 % of the screen's height (`--ribbon-h: 10svh`,
  the small viewport, so it does not jump when a phone's address bar hides; owner requests
  2026-11-08 for 15 %, then 2026-11-11 for 10 %), with text and icons scaled to it (14–20 px). Below 460 px it says only the
  ask ("Buy the author a coffee"), so it never ends in an ellipsis.
* **The window at the end of every tab** (Start, Training, Games, Signal, Sessions, Settings),
  after where to buy a band: a thought for today first, so the block is worth reading on its own
  (ten short practice thoughts, the same all day, the next one tomorrow; they keep the brand's
  rule and never promise faith or experiences), then "Help keep Emmanuel going" with one gold
  coffee button, then **Write to the author**: Instagram, LinkedIn and Facebook as three
  labelled 44 px links. Desktop puts the thought and the ask side by side; a phone stacks them.
* **The jar follows the interface language**: Polish → `buycoffee.to/uriel` (a Polish service),
  English, German and Swedish → `buymeacoffee.com/atd_uriel`. The note under the button and the
  link's label name the site the reader is about to open.
* Every link opens in a new tab with `noopener noreferrer`. Nothing is loaded from those sites
  until a link is tapped (no widgets, no embedded buttons), so "nothing is sent out" in About
  stays true and the Content-Security-Policy is unchanged.
* Not in the HolyHolyHoly games (separate pages, Polish only) and not inside a game's lobby
  frame. The support link is never shown as a reward, a gate or a pop-up.

Checks: `test/support.test.ts` (texts in four languages, the jar per language, the windows'
places in `index.html`, the rendered links), the app smoke (ribbon at the top, the window on
Start) and `scripts/i18n-shot.mjs` (every coffee link points at the language's jar).

## 13. When the signal breaks: back in seconds, not a new calibration (2026-11-17)

The founder: *"I often get the message that the band lost contact. Why does recalibrating take so long? Can you
improve it with a well-thought-out mechanism?"*

**Why it took so long.** Every time the band came back by itself after a Bluetooth drop, the engine treated it as a
new signal: a new epoch, a fresh 10 s optical baseline (I0) in the pipeline, then the trainings and the games threw
their reference away and took **20 s of reliable signal** again — at least half a minute of sitting still, longer
with any movement. Worse, the frame-rate check that corrects Mendi's sample rate measured 5 s windows by the wall
clock: a stall split across two windows read as 24 and then 37 Hz, and each reading over 10 % off **reset the
baseline again** (a single hiccup could cost two recalibrations). And the reconnect loop tried five times over 30 s,
waiting on a GATT connect that could hang, then gave up.

**The mechanism ("Szybki powrót").**

| Layer | What changed |
|---|---|
| Bluetooth (`src/ble/retry.ts`, mendi.ts, halo.ts) | Reconnect attempts after 0.5, 1, 2, 3, 5, 8, 10, 15, 20, 30 s (~95 s in all, quick first); one attempt is abandoned after 12 s (a pending connect is aborted), so a hung connect never stalls the loop; an abandoned attempt can never claim the link later. |
| Rate check (`FNIRSPipeline.trackRate/adaptRate`, the same in brainlink/fnirs.py) | The rate is measured only over **unbroken** 5 s windows (a pause over 1 s starts the window again), and the pipeline switches rate only when **two windows in a row agree** (within 5 %). A stall and the burst after it no longer reset anything. |
| Engine (`Engine.onDeviceChange`, `EegEngine`) | A band that comes back by itself within 5 min of its last frame is a **warm resume**: the same epoch; Mendi's pipeline takes a **quick 2 s baseline from still frames only** (`FNIRSPipeline.resume`; motion while the band is being settled does not count) and fresh filters; HALO gets fresh buffers. After a longer break, or a band chosen anew, the signal starts afresh as before. |
| Meter (`ActivityMeter`, src/training/meter.ts) | **A break is bridged, not recalibrated.** After ≥ 1.5 s without a usable signal that could have moved the baseline (motion, contact, a reconnect, a new optical baseline), the returned signal settles for 2.5 s (fNIRS; 1.5 s EEG) and the reference is re-anchored so the activity **continues where it was** — the median of the 4 s to 1 s before the break (the last second may already hold the artifact that caused it), fading toward the reference with the gap (τ 20 s; 12 s EEG). This is the baseline-shift correction of fNIRS motion-artifact methods (a shift between the segments is removed by matching their levels). A pause of the data alone (`no_data`: a Bluetooth stall, the band did not move) is no shift and is not re-anchored. |
| Contact (`FNIRSPipeline.contactLost`, hub) | A band lifted off the forehead is caught **at once**: the last second's infrared light under 100 and under 30 % of its own 10 s mean. The 10 s quality label said it up to ten seconds later — seconds that used to count as brain activity. A dim but steady band is not flagged here. |
| Words | While the meter re-anchors: "Sygnał wrócił — dopasowuję poziom, bez nowej kalibracji" (training and games). A real new calibration (a band chosen anew, the user's "new baseline", a changed setting, a rate change) still says "Nowa linia bazowa — kalibruję ponownie". |

**Why it broke, after the session.** "The band often loses contact" has three different causes with three
different cures, and the player cannot tell them apart in the moment. Each session now counts its breaks by the
cause that started them (`src/training/breaks.ts`: a stretch of unusable signal of ≥ 1.5 s, counted once — the
quick baseline and the settle after a reconnect belong to the reconnect): **movement**, **contact** (off the skin),
**Bluetooth** (reconnecting, no data). The counts are saved with the result (`TrainingResult.breaks`) and the
summary of the focus training and of every game says them with the tip for the most frequent one: "Przerwy w
sygnale: ruch ×3, Bluetooth ×1. Najczęściej ruch: siedź z oparciem i nie kiwaj głową — mówienie też porusza
opaską." (a real band only; the simulator never breaks).

**In numbers** (the tests in test/pipeline, training, engine, ble): a Bluetooth reconnect costs the time the link is
down + ~2 s of quick baseline + 2.5 s of settle, instead of + ~31 s; a motion or contact break costs its own length +
2.5 s, and the activity no longer jumps by the baseline shift; a stall costs only its own length.

What stays: the first calibration of a session (20 s), the carried calibration between sessions (§9), the adaptive
threshold, and the rule that nothing is ever lost or punished while the signal is unreliable.

## 14. Connect from where you are (2026-11-22)

The founder: *"I want more touchpoints to connect headband. I sometimes end up having to move through different views
to go back to HOME. It should be easier."* Until now the guided way to a session — choose a band, connect it or use
the simulator, wait for the baseline — lived on Start alone; a game lobby or the focus setup said "Połącz Mendi albo
włącz symulator" with "the band button is in the top right corner", and a sheet that opened with no band chosen had
its sources disabled and pointed at the switch "at the top".

* **One next step, computed once** (`src/ui/connect.ts`: `connectStep`, `nextStep`). Start, the device sheet and a
  small panel use the same logic and the same words: no band → **Mendi / BrainAccess HALO**; no signal → **Połącz
  opaskę** (or **Użyj opaski** when it is connected but the source is off) and **Użyj symulatora**; reconnecting →
  the reconnect line and "Ustawienia opaski"; the baseline → its bar; a weak or paused signal → the fitting line and
  "Ustawienia opaski".
* **A connect panel where a session starts** (`[data-connect]` in index.html, `ConnectPanel`): every game lobby
  (under Gotowość), the focus-training setup (without the fitting line its tips already give), the Trening tab, the
  balance view and the signal view (it replaces their old "needs a band" line; the balance keeps "Mendi only"), and the
  card games' lobby while "use the band" is on. A panel hides when the band is ready — the screen's own Play/Start is
  the next step — and a setup's readiness line steps back while the panel shows (`:has()`).
* **The device sheet is the whole setup, over any view.** Its top is the same next step, with the band choice when
  none is chosen (then the sheet shows only that choice) and **Gotowe** to close it when the signal is ready. The app
  bar's band button opens it from everywhere; while the band is not ready the button itself asks — **Wybierz opaskę**
  or **Połącz opaskę** · Mendi — with a slow glow (none with reduced motion).
* **Nobody is sent to Start.** No step links there; choosing, connecting and the simulator keep the player in the view
  they are in (test/connect.test.ts; checked in Chrome on a phone and a desktop: a game lobby, the sheet from Sesje,
  Trening, the focus setup, the signal view, a card game's lobby — the hash never changes).

## 15. Wiedza: what the research says about the brain you train (2026-11-23)

The founder: *"Dodać zakładkę na temat wpływu kory przedczołowej na różne aspekty psychiki, emocji, kognitywnych
aspektów etc. Na bazie badań pubmed (najlepiej metaanaliz, przeglądów, systematycznych przeglądów)."* The app trains
the prefrontal cortex — the very place under the forehead that Mendi lights and HALO listens to — but never said what
that part of the brain does. Wiedza is a seventh rail tab (en Knowledge, de Wissen, sv Kunskap; a book icon with a
small light over its spine, `#i-know`) that holds articles from the research; the first one is **Kora przedczołowa**.

* **Research before words.** Every source was found and then fetched on PubMed (2026-11): authors, year, title,
  journal and the kind of paper checked against the record, each finding taken from the abstract, numbers quoted only
  as the abstract gives them (Lim & Dinges g = −0.776 for lapses of simple attention; Snyder effect sizes 0.32–0.97…).
  49 sources: 24 meta-analyses, 3 systematic reviews, 18 reviews and 4 single studies — the studies only where no
  review gives the point (Liston 2009: a month of stress weakens prefrontal attention control and it comes back;
  Hare 2009: self-control and the vmPFC/dlPFC; Gogtay 2004: the prefrontal cortex matures last; Schjoedt 2009: personal
  prayer engages the social-cognition network). The notes behind each one — PMID, DOI, sample sizes, the findings used
  and their limits, and what was fetched and left out (and why) — are the round's research file
  (`research-15-pfc.md`).
* **Data, not prose in components.** `src/content/wiedza/refs.ts` is the source list, the same in every language
  (key, authors, year, title, journal, type `meta | sysrev | review | study`, PMID, DOI). One article file per language
  (`pfc-pl.ts` first, then `-en`, `-de`, `-sv`; types in `types.ts`) with the same shape: a kicker, title and lede; a
  **"what your band sees"** box (Mendi · fNIRS: near-infrared light, HbO/HbR in the frontal pole and dorsolateral PFC;
  HALO · EEG: rhythms from Fp1/Fp2; with the honest points — skin and body signals can pass for brain, frontal alpha
  asymmetry cannot diagnose depression); **fifteen sections** (`what, executive, attention, emotion, stress, anxiety,
  depression, decisions, social, sleep, exercise, prayer, life, neurofeedback, practice`), each with a one-line *in
  short*, 2–4 short paragraphs, 3–6 *what the research says* points that cite source keys, an evidence word (strong /
  moderate / early) where it helps, one *what it means for you* line and sometimes a way into the app (the focus
  training, the signal, a game: Z głowy do serca, Drzewo nad wodą, Brzemiona, Światło w dłoniach); **the limits of
  this knowledge** (associations not causes; networks, no "PFC = willpower"; group averages, no diagnosis from a
  scanner or a headband; signals from outside the brain, modest neurofeedback evidence; not medical advice); and the
  month the literature was last reviewed. Anxiety, depression, sleep, exercise, decisions and the life course link to
  nothing in the app on purpose: where health is at stake the line points to a doctor, not a game.
* **Honest by construction.** Depression is described with facts only (the dlPFC is where rTMS is usually aimed;
  treatment is a doctor's decision; Emmanuel neither diagnoses nor treats); neurofeedback is "early" — people can learn
  to change their prefrontal signal, but well-blinded trials often do not confirm clinical effects and trained skills
  transfer narrowly; prayer research "shows what happens in the brain while you pray — it does not say who is
  listening".
* **The view** (`src/ui/wiedza.ts`). The article and its sources load with `import()` the first time the tab opens, so
  the first load of the app is unchanged. A hero (the title, the lede, "49 sources · 24 meta-analyses · literature last
  reviewed: November 2026" and a quiet drawing of a head with the band over the forehead and the cortex behind it lit
  in the band's colour), then the contents beside the text on a desk (sticky, the section in view marked) and as a
  row of chips on a phone, then the band box, the sections as cards, the limits and the sources. Citation numbers
  follow the order in which sources first appear; pressing one scrolls to the source (it flashes, gets the focus and
  offers *↩ back to the text*) without changing the hash — a bare `#fragment` would be read by the router as an unknown
  route. Each source shows its kind as a badge (Metaanaliza, Przegląd systematyczny, Przegląd, Badanie), opens on
  PubMed and at its DOI in a new tab (`rel=noopener`). Polish one-letter words are tied to the next word with a
  no-break space so none is left at the end of a line.
* **Routes.** `#wiedza` is the article's top; `#wiedza/<part>` scrolls to a section or to `band`, `limits`, `refs`
  (the contents' links are those routes, so a section can be shared and the back button works).
* **Seven tabs on a phone.** The bottom bar keeps its rules: at 360 px every label fits in all four languages (the
  longest, "Einstellungen", 63 px of text in a 67 px tab; the bar takes 346–349 px of 360), checked headlessly.
* **Tests** (`test/wiedza.test.ts`): every cited key exists and every source is cited; each source has a numeric
  PMID, a DOI and a known type, and syntheses outnumber single studies; the four languages have the same section ids,
  no empty strings and cite the same sources in the same places as the Polish text; numbers use the language's decimal
  mark; links lead to real views and games; the rendered article has a number for every citation, a PubMed link for
  every source and no inline style; `#wiedza` and `#wiedza/<part>` parse and the old routes still do.
* **Next articles** go in the same folder with their own refs keys; the tab can grow a list of articles when there is
  more than one.

## 16. Everything offline (2026-11-23)

The founder: *"Zrobić tak, żeby te gry przeglądarkowe działały w trybie offline też (PWA?)."* The app has been a PWA
since the first web round (vite-plugin-pwa, `registerType: 'prompt'`), and its service worker precaches the whole app:
every view, the focus training, the exercises, every arcade game (each its own chunk, loaded on first use), the fonts,
the Scripture and the knowledge articles. What never worked offline were the parts kept out of the precache for their
size: the two **HolyHolyHoly** games (separate apps in an iframe; the 3D one is ~22 MB of models and textures) and the
exercise cards' **4K images** (~10 MB).

* **The embedded games are cached** by the app's service worker (vite.config.ts `runtimeCaching`, cache
  `emmanuel-games`): network first, so a new version arrives as soon as it is deployed; offline, or on a network slower
  than 4 s, the copy kept the last time they were played or downloaded. The iframe opens `holyholyholy3d/?hub=1`: the
  search is ignored, so the kept `holyholyholy3d/` answers it. (The 2D game registers its own service worker once
  opened; until then the app's covers it.)
* **No chunk falls out of the precache for its size** (`maximumFileSizeToCacheInBytes` 5 MB; the default 2 MB would
  silently drop a big game chunk and that game alone would not open offline).
* **Packs to download** (`scripts/offline-files.mjs`, the build's last step): `dist/offline-files.json` lists the 3D
  game, the 2D game and the cards — every file with its size (no source maps), each game with its directory URL too.
* **Ustawienia → Praca offline** (`src/ui/offline.ts`, texts `src/i18n/offline.ts`): whether the app is ready offline
  ("gotowe" once the service worker controls the page), each pack with its size and state (pobrane ✓ / pobrane 40 %),
  **Pobierz** one or **Pobierz wszystko**, **Usuń**, and the space used on the device. A download asks the browser to
  keep the site's storage (`navigator.storage.persist()`), six files at a time, into the caches the service worker
  reads (`emmanuel-games`, `cards-full`, `cards-thumb`). The manifest itself is kept, so the card works offline too.
* **Offline, said plainly**: a toast when the network goes ("Jesteś offline. Aplikacja i gry działają dalej, opaska
  też.") and comes back; an embedded game that is not on the device shows a note with a way to Ustawienia instead of
  the browser's error page (`src/ui/games.ts`).
* **The proof** — `npm run offline:smoke` (scripts/offline-smoke.mjs): loads the build online, lets the service worker
  take over, picks Mendi on the simulator, downloads every pack, then **closes the server** (and sets the page offline)
  and reloads: Start, Trening, Gry, Sygnał, Sesje, every arcade game's lobby (35 chunks), one game played, the
  knowledge article, the cards with their images, both HolyHolyHoly games inside the app (the 3D scene renders), and
  the 3D game removed again shows its note. Run on 5c1e88a: pass.

Bluetooth needs no network, so a band works offline as well; the sessions are stored in the browser (or a chosen
folder) as before.

## 17. The guard — bots, crawlers and agents (2026-11-26)

The founder: *"protect the app from bots, robots, agents scanning website."* The app is a static site on GitHub Pages
under a project path, so what a page can do is all there is — no server to turn a client away, no response headers,
and a `robots.txt` in this project would sit at `/Emmanuel-brain-bluetooth-integration/robots.txt`, where no crawler
looks (it must be at the host's root).

* **Asked not to be mined** — every HTML entry (`index.html`, `pad.html`, `game/index.html`) carries
  `<meta name="robots" content="noai, noimageai">`, `<meta name="CCBot" content="nofollow">` and the W3C TDM
  reservation `<meta name="tdm-reservation" content="1">` (the EU's machine-readable opt-out from text and data
  mining). Crawlers that honour them stay away from training on the app; search engines may still index it, so people
  find a free app.
* **Automated browsers are turned away** — `src/guard.ts`, imported first by every entry through `src/gate.ts`: a
  browser driven by automation (`navigator.webdriver` — WebDriver, Puppeteer, Playwright, browser agents), a client
  whose user agent names an AI crawler or agent, a scraper, an SEO crawler, an HTTP library or a headless browser, or a
  page framing the app from another site, gets a short notice in its language instead of the app — no content, no
  service worker, no Bluetooth (the gate throws, so nothing after it in the module graph runs). Search engines
  (Googlebot, Bingbot, DuckDuckBot, Applebot, Yandex, Baidu, Qwant, Seznam, Ecosia) pass unless driven by automation;
  Apple's and Google's AI-training tokens do not. Our own frames (the games' iframes) are the same origin and pass.
* **Our checks** drive headless Chrome: `scripts/selftest.mjs` marks every page they open (`globalThis.__emmanuelSelfTest`
  before any script of the page runs); `test/guard.test.ts` checks the verdicts on ordinary browsers (in-app ones too),
  bots and agents, the notice, that the gate is the first import of each entry, the meta tags, and that every page the
  scripts open is marked.
* **Honestly a deterrent, not a lock**: a determined scraper can fetch the files, and an agent can hide the WebDriver
  flag. The repository is public, so the source maps reveal nothing that is not already public. There are no secrets in
  the bundle (the app has no back end).
* **What would make it a lock** (the founder's decision — it touches accounts and DNS): a custom domain behind an edge
  (e.g. Cloudflare's free plan: "Block AI bots", Bot Fight Mode, rate limits, a real `robots.txt` and real headers such
  as `X-Frame-Options`); or, on github.io, a `robots.txt` in the user site's repository (`aleksanderdudek.github.io`),
  which governs every page on the host — that repository also serves the founder's other pages and `ads.txt`, so it was
  not changed here. A ready text for it:

  ```
  # AI training and scraping crawlers: no (search engines below stay welcome)
  User-agent: GPTBot
  User-agent: ChatGPT-User
  User-agent: OAI-SearchBot
  User-agent: ClaudeBot
  User-agent: Claude-Web
  User-agent: anthropic-ai
  User-agent: CCBot
  User-agent: PerplexityBot
  User-agent: Bytespider
  User-agent: Amazonbot
  User-agent: Applebot-Extended
  User-agent: Google-Extended
  User-agent: meta-externalagent
  User-agent: FacebookBot
  User-agent: cohere-ai
  User-agent: Diffbot
  User-agent: ImagesiftBot
  User-agent: Omgili
  User-agent: Timpibot
  User-agent: AI2Bot
  Disallow: /

  User-agent: *
  Allow: /
  ```

## 18. Sharing: a session's score, a game, the app itself (round 27, 2026-12-04)

The founder: *"add share score after successful session (all the popular handlers for sharing) … I would want users to
share the games. Make it similar to how we did it here: idznamiasto.pl (banner, options to share image / video showing
off the platform/games)."* Designed while the founder was away ("pick recommended"); the model is idznamiasto's share
design (`your-events/docs/superpowers/specs/2026-11-03-share-design.md`), carried over to a static, private app.

**Three things to share, one dialog** (`src/share/dialog.ts`, texts `src/i18n/share.ts`):

| What | Where it starts | The picture | The link |
| --- | --- | --- | --- |
| **A session's score** ("Udostępnij wynik") | the summary of every arcade game and of the focus training | a score card drawn on the device: the game's own world (its lobby picture), the number and unit, the record, the session's curve, the streak, the brand — 4:5 for a post, 9:16 for a story | the game's lobby (`#gra/<id>`) or the focus training |
| **A game** ("Udostępnij grę") | the lobby (beside "Graj") and its demo film | the game's demo film (§20, 9:16), its poster when the film cannot be had | the game's lobby |
| **Emmanuel** ("Poleć Emmanuel") | the app bar's share button, filled in the band's colour with its word on every screen (on a phone it opens the bar's second row, beside the device chip; the lobby's "Udostępnij grę" is filled the same way, the summaries' "Udostępnij wynik" tinted), a banner on Start, the support window at the end of every tab, the achievements view | the promo film — a montage of the games' demos between a title and an end card (`scripts/render-promo.mjs`) — 4:5 and 9:16, with still images | the app |
| **An achievement** | the achievement's tile and the summary that unlocked it | a medal card drawn on the device | the app |

**The dialog, quickest first** (idznamiasto round 3): a row of round icons for the link — *Więcej* (the system's share
sheet, where there is one), WhatsApp, Messenger (on a phone; the app's own URL scheme), Telegram, Facebook, X, LinkedIn,
e-mail, *Kopiuj* — then the picture with its format switch (post 4:5 · story 9:16), the caption, and one gradient button
that shares the picture with the caption through the system sheet. Downloads (the image, the film) are small text
buttons under it. Checked at 360×640: the main button is on screen without scrolling.

* **The system sheet is the main road** — on a phone that is where Instagram, TikTok, Messenger, WhatsApp, Signal and
  SMS are, and the web has no other way to hand a picture or a film to them. `navigator.share({ files, text, title })`
  only after `navigator.canShare({ files })` says yes.
* **The file is ready before the tap.** Safari opens the sheet only while the tap's user activation is fresh: the score
  card is drawn and the film is fetched when the dialog opens (the button reads "Przygotowuję film… 45 %" until then),
  never on the tap.
* **The fallback chain**: film → still image when the film stalls (10 s without bytes), fails or `canShare` refuses it →
  the caption as text. Data Saver: the image at once. A browser that cannot share files (most desktops) never downloads
  the film: it gets the link row, *Pobierz* and *Kopiuj opis*.
* **The caption goes to the clipboard with a file share**, and a toast says so: Instagram and TikTok drop text that
  arrives with a file.
* **Captions** (`src/share/caption.ts`): benefit first, the link, hashtags; the words before the link at most 130
  characters (code points, the link counted as 23 like X's short links), tags dropped from the end when a long game
  title would pass it; a lead that cannot fit even without tags first gives up "nowy rekord", then shortens the
  title with "…" — the simulator mark is never dropped (a unit test checks every game × kind × format × language). The tags: `#Emmanuel`, the band (`#Mendi` / `#BrainAccess`), `#neurofeedback` and the
  language's word for focus (`#skupienie`, `#focus`, `#Konzentration`, `#fokus`). A score caption never exaggerates:
  the number, the unit, "nowy rekord" when it was one, and what the app is for.
* **The link is always the public app** (`SITE_URL`, `https://aleksanderdudek.github.io/Emmanuel-brain-bluetooth-integration/`),
  also from a dev server, with the hash of the lobby. No `utm_` parameters and no analytics events: Emmanuel promises
  "no ads, no tracking" (§12), so the share counts nobody.
* **Honest scores**: a session played on the simulator is shared with a "symulator" mark on the card, never as a
  band's reading. A score is offered for sharing when the session was saved and lasted at least a minute; the button
  is gilded (and the dialog offers itself first) when the session set a record or unlocked an achievement.
* **Link previews**: index.html gets `og:title`, `og:description`, `og:image` (absolute, 1200×630,
  `public/promo/og.jpg`), `og:url`, `twitter:card = summary_large_image`. They are read from the static HTML by
  crawlers that run no script, so the guard (§17) does not stand in their way; `og:image` is a neutral picture (the
  wordmark and "Mendi · HALO"), since one static page serves all four languages.
* **The banner on Start** comes only after a first saved session — asking someone to recommend an app they have not
  used yet is noise. × hides it for good (`settings.share.banner = false`); any completed share hides it too.
* **CSP**: `media-src 'self' blob:` for the film previews; images were already `blob:`-friendly.

## 19. Achievements: scores, consistency, the collection, the app (round 27)

The founder: *"add achievements section on different vectors: individual scores in apps, consistency, overall
achievement count; provide interesting gamification for using the app itself."*

* **Where**: `#osiagniecia` (under the Sesje tab in the menu — seven destinations are the most a phone's bar holds),
  a card at the top of Sesje, a card in Start's "Dziś" row (the level, the count, the next achievement within reach),
  the summary of every session (what this session unlocked, each with "Udostępnij"), and a toast when an action outside
  a session unlocks one.
* **Computed, not stored**: every achievement is a pure function of the saved sessions (`TrainingResult[]`) plus a
  small log of app events (`achievements:events` in the settings store: counts, first times and distinct ids of
  shares, demos watched, Wiedza read, offline packs, the installed app, the exercise cards, HolyHolyHoly, the balance
  trainer). So an existing player gets everything already earned the first time the view opens, and nothing can drift
  out of step with the history. `achievements:seen` keeps when each was first seen unlocked (the date on its tile);
  achievements earned before this version are stamped silently, without a celebration.
* **The vectors**: *Gry* — per game a personal best (its own number and unit), sessions played and three stars
  (played · five sessions · three records beaten), and across games the explorer tiers and "every section";
  *Wytrwałość* — streak (with the existing streak freeze), days trained, sessions, minutes, a full week, the same hour
  (a habit grows in the same soil); *Trening* — what a real band measured (control seconds, a steady session, both
  bands, the long sessions, a day score of 85 and 100), never the simulator; *Odkrywanie* — using the app itself
  (a demo, a share, an article, offline, installed, the cards, HolyHolyHoly, the balance trainer, morning and evening
  practice); *Kolekcja* — the count of achievements itself. A few are hidden until earned ("???"), for surprise.
* **Level**: every achievement gives points by tier (bronze 10, silver 25, gold 50; a game star 5); the level and its
  name follow the points through ten stages of the mustard seed's growth (Mt 13,31–32): Ziarno, Kiełek, Korzeń,
  Łodyga, Liście, Krzew, Drzewo, Korona, Gałęzie, Schronienie (thresholds 0 → 1400 points). The names speak of
  growth, never of spiritual rank, and nothing is ever taken away: a broken streak keeps its achievements.
* **Next within reach**: the view opens with the three locked achievements closest to done, with their progress —
  the nearest goal is the strongest pull, and it is always one that a session today can move.
* **Tone** (`.agents/product-marketing.md`): quiet and warm; no exclamation marks in faith copy, no guilt about a
  missed day, no loot, nothing to buy.

### The catalog (`src/achievements/catalog.ts`)

73 achievements: 23 bronze, 25 silver, 25 gold (2105 points), plus 3 stars × 52 games × 5 (780) = **2885** in all.

| Section | Count | Achievements |
|---|---|---|
| Wytrwałość | 25 | first session; 10/50/100/250/500 sessions; streak 3/7/14/30/60/100; 10/30/100/365 days; 1/5/10/25/50/100 hours played; 5 days in one week; 4 such weeks in a row; a habit (7 days at the same hour, ±1 h) |
| Gry | 12 | 3/10/25/all games played; every section of Gry; 5/25/100 records beaten; one game 10 times; 10/50/150 stars |
| Trening | 13 | a real band only: the first band session; both bands (fNIRS and EEG); a focus training; 60 s and 5 min of control in one session; an hour of control in all; a steady session (≥ 5 min, ≥ 95 % reliable); 20/30/45/60 min in one session; a day score of 85 and 100 |
| Odkrywanie | 19 | a demo film, 10 demo films; a share, 10 shares, a shared score, the app shared; Wiedza opened, 5 of its parts read (opened from the contents or scrolled into the reading band); an offline pack downloaded whole; installed; the exercise cards; the balance trainer; HolyHolyHoly, both; hidden: dawn (4–7), vigil (22–4), Sunday, Christmas Day, Easter Sunday |
| Kolekcja | 4 | 10/25/50/60 achievements |

* **Levels**: points at 0 · 15 · 50 · 120 · 200 · 290 · 400 · 520 · 850 · 1400. A seeded simulation of three sessions a
  week with a band reaches level 3 in the first week, 5 in a month, 8 in half a year, 9 in a year, 10 in about two and a
  half years (`test/achievements.test.ts`, "pacing").
* **Decisions**: the top collection tier is 60, not 75 — only 69 achievements lie outside the collection; the habit
  counts distinct days inside a two-hour window of the day; the day score is the existing `dayScore` at 21:00 of each
  day over band sessions; hours show in tenths ("2,4 / 5 h"); a record is a score above the previous best from a game's
  second session on; a game's unit is its best session's unit unless it is another language's generic unit; the
  silent first pass dates each earned achievement by the session (or event) that earned it.

## 20. Demo films: see a game before playing it (round 27)

The founder: *"I would want some playwright video demo for each application so user can see it before starting gaming."*

* **Recorded by Playwright** (`scripts/record-demos.mjs`, `playwright-core` + the system Chrome): a phone screen held
  upright (540×960 CSS px), Mendi on its simulator, each game started from its lobby and played — the focus switched on,
  off in the middle and on again, so the film shows the band driving the game, and taps on the game's own targets. The
  simulator's button is hidden. ffmpeg cuts the last second of the countdown and ~13 s of play into an H.264 MP4
  (CRF 32, ≤ 700 kbit/s, no sound, fast start) and a poster JPEG: `public/demos/<lang>/<id>.{mp4,jpg}` and
  `public/demos/index.json`. Polish and English films; German and Swedish show the English one.
* **In the lobby**: the hero picture gets "▶ Zobacz, jak się gra · 0:14"; it opens a sheet with the film (muted,
  looping, `playsinline`), one line on what the film shows (the simulator, what the band drives in this game), "Graj"
  and "Udostępnij grę".
* **Offline**: the films are not precached (52 games × 2 languages would double the install; Workbox's precache takes
  only js/css/html/svg/png/ico/woff2); `index.json` is fetched with `no-cache`. Offline the fetch fails and the
  button does not appear.
* **Re-recording** after a game changes: `node scripts/record-demos.mjs --port <server> --games <id>` (the index keeps
  the others). All 104 films together weigh ~41 MB (64–570 kB each), shipped with the site, fetched only when watched.
* **The promo films** (`scripts/render-promo.mjs`, after the demos): a title card (icon, wordmark, "Bóg z nami.",
  the descriptor), six games of 2.6 s each with the game's name on a pill ("Twoje skupienie prowadzi grę") and an end
  card (three posters, what it is, "Za darmo · bez konta · działa offline", the address), joined with 0.35 s
  cross-fades, ~19.6 s. Story 1080×1920 (the demo doubled), post 1080×1350 (the demo full height on a blurred copy of
  itself), ~1.3–1.6 MB each; the end card is the still and the poster; `og.jpg` is the bilingual link preview. The
  cards are HTML in the app's fonts, rendered by Playwright from a dev server's origin (same-origin fonts).

## 21. Writing to the author and the supporters' Discord (round 28, 2026-12-04)

The founder: *"I want a feedback channel that will send messages to email and also forward a discord channel I point
(a webhook). I want people to be able to join my discord group regarding the game (for paid supporters)."*

* **A relay, not a webhook in the page.** The app is a static site: a Discord webhook URL in its code lets anyone post
  to, edit or delete in that channel, and an e-mail API key would be just as public. So a Cloudflare Worker
  (`relay/worker.ts`, free plan) holds both as secrets and does the forwarding: an embed in the author's private
  Discord channel and an e-mail through Resend whose Reply goes to the sender (when they left an address). Both are sent
  side by side; one of the two arriving counts as sent. Setup, step by step for the founder: `relay/README.md`.
* **Dormant until set up.** The build reads the relay's address from the repository's Actions variable `RELAY_URL`
  (and `DISCORD_SUPPORTERS=1` for the Discord). Without them the app shows no form and no Discord line: never a
  button that cannot deliver. With `RELAY_URL` the build adds its origin to the CSP's `connect-src` (https only, or
  the build fails). In debug mode `relay=` and `discord=1` override both (the smoke test).
* **The form** ("Napisz do autora", `src/community/dialog.ts`): what about (Pomysł, Błąd, Pytanie, Dobre słowo, Inne,
  each with its own placeholder), the message (2000 characters, a counter), a name and an e-mail, both optional, the
  e-mail "only to answer this message". Technical details (build, view, language, band, source, screen, installed,
  Web Bluetooth, browser) go only when ticked; a bug ticks them by itself unless the sender chose otherwise; "Zobacz,
  co zostanie wysłane" shows them before sending. Errors stand by their field; the text is never lost: a draft
  survives a closed dialog for the page's session, and a failure keeps the form filled.
* **Offline**: a message written without a connection waits in an outbox (localStorage, the newest five) and goes when
  the connection is back or the app starts again; the card in Ustawienia says how many wait. A message the relay
  refuses is dropped; a failure, or a relay out of reach while the device is online, is tried six times at most. A
  flush writes back over the outbox as it is then (each message has an id), so one kept meanwhile is not lost. While
  a message goes out the dialog stays on it, whichever link asks to open the form.
* **Bots**: an off-screen field people never see (filled: dropped), a minimum of 2.5 s on the form (the form waits
  out the rest by itself, so a quick person is never refused; the field's name means nothing to autofill), the page's
  origin, a 16 kB body read as it streams, five messages a minute per address and twenty from everyone (the Workers
  rate-limit binding, which keeps a flood from eating Resend's 100 e-mails a day). A bot is told "sent" and nothing
  goes. Direction-reversing characters are taken out of every field; Discord never pings anyone from a message
  (`allowed_mentions: { parse: [] }`); nothing is stored on the way. These stop casual spam; Turnstile is the next
  step if a determined attack ever comes (README).
* **The supporters' Discord: the payment is the gate.** The invite is never in the app. It sits in the thank-you
  message buycoffee.to and Buy Me a Coffee show after a payment, so every supporter gets it at once, with no accounts,
  no OAuth and no server holding a list of payers. The app explains it ("Zaproszenie przychodzi w podziękowaniu po
  wpłacie") with "Wesprzyj i dołącz" to the coffee jar, and "Wsparcie już było, a zaproszenia brak?" opens the same
  form as an invite request (the name or e-mail paid with, an e-mail for the invite, a Discord name), which the author
  checks against the payments and answers with the invite. A leaked link is revoked and replaced in both thank-yous.
  Set up 2026-12-07: the server "Emmanuel – wspierający". The jars are shared with Teleo (and the author's other
  apps), so the thank-you names no app and carries Teleo's invite beside Emmanuel's (relay/README.md §5).
* **Where it shows**: the "Kontakt i społeczność" card in Ustawienia (the message, the Discord, the waiting messages);
  in every support window "Napisz wiadomość" beside the author's profiles and the Discord line under the coffee
  (where the way in is). `#napisz` and `#napisz/discord` open the form over the current view (a link in Discord's
  welcome text or in an e-mail); the address returns to the view's own, so a reload does not open it again.
* **Checked**: `test/relay.test.ts` (origins, CORS, validation, bots, the rate limit, Discord's limits, the e-mail,
  partial delivery), `test/community.test.ts` (the checks agree with the relay's, the outbox, the dialog, the card,
  the support lines, the links) and app:smoke, which posts through the real Worker code (Node runs its TypeScript)
  with Discord and Resend stubbed.
