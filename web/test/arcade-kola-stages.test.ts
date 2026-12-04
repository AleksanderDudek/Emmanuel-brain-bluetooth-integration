// @vitest-environment happy-dom
/**
 * Koła światła stage by stage (DESIGN.md §30, round 26): the founder's "konfigurowalna długość każdego etapu" — each of
 * the twelve wheels and the full field its own minutes (5 each by default, 1–10, a wheel may be skipped), the session
 * as long as they are.  The plan (every stage on the clock, its rounds by its length), the session (each stage begins on
 * its time, the field on its own, only focus brings a wheel true, abiding fills a stage the work left, nothing lost at
 * a stage's end), the work fitted to the player (a sim grid), skipped wheels, the narrator in a long session, the
 * progress, the module's own length and the lobby's card.
 */
import { describe, expect, it } from 'vitest';
import { BREATH_PRESETS, breathCycle } from '../src/arcade/kit/breath';
import { DEFAULT_TUNING, type FocusFrame, type FocusTuning } from '../src/arcade/kit/focus';
import { WHEELS, WHEEL_IDS } from '../src/arcade/kola/content';
import { CATALOGS, durWords, t } from '../src/arcade/kola/i18n';
import mod from '../src/arcade/kola/index';
import { freshProgress, migrate, setAllStages, setStage, setStageMode, stageLength, stepStage, type KolaProgress } from '../src/arcade/kola/meta';
import { forecast, progressPanel, stageName } from '../src/arcade/kola/panel';
import { FIELD_STAGE, RULES, STAGES, cleanStages, defaultStages, frameOf, planFor, stagesSec } from '../src/arcade/kola/rules';
import { KolaSim, type SimEvent } from '../src/arcade/kola/sim';
import { mulberry32 } from '../src/core/random';
import { LANGS } from '../src/i18n';

const STEP = 1 / 10;
const TUNING: FocusTuning = { ...DEFAULT_TUNING, adapt: 0.08 };
const CYC = breathCycle(BREATH_PRESETS.even);
const all = (m: number, field = m): number[] => [...Array.from({ length: FIELD_STAGE }, () => m), field];

const frame = (p: Partial<FocusFrame> = {}): FocusFrame =>
  ({ reliable: true, activity: 0, threshold: 2, level: 0.3, focused: false, hold: 0, calm: 0.5, ...p });
const HIGH = frame({ level: 0.9, activity: 6, focused: true, hold: 14, calm: 0.05 });
const LOW = frame({ level: 0.3, activity: 1, focused: false, calm: 0.6 });
const NONE = frame({ reliable: false, level: 0, activity: null, calm: 0 });

type FrameFn = (t: number, sim: KolaSim) => FocusFrame;

/** A returning player's save going stage by stage with `min`. */
function saved(min: number[], o: Partial<KolaProgress> = {}): KolaProgress {
  return { ...freshProgress(), sessions: 4, pace: 0.6, seen: ['c.tap', 'c.push', 'c.rest', 'c.petal'], ...o, stages: { on: true, min: [...min] } };
}

function makeSim(progress: KolaProgress, planned?: number, seed = 7, rhythm: { focus: number; rest: number; custom: boolean } | null = null): KolaSim {
  const sec = planned ?? stagesSec(progress.stages.min, breathCycle(progress.breath));
  const sim = new KolaSim({ progress, rng: mulberry32(seed), plannedSec: sec, eeg: false, tuning: TUNING, rhythm });
  sim.start();
  return sim;
}

interface Run { events: { t: number; e: SimEvent }[]; lines: { t: number; text: string }[] }
/** Play the whole session (and a second past its end); the events and the narrator's lines with their times. */
function play(sim: KolaSim, f: FocusFrame | FrameFn): Run {
  const out: Run = { events: [], lines: [] };
  let line: string | null = null;
  for (let t = STEP; t <= sim.T + 1; t += STEP) {
    sim.update(STEP, typeof f === 'function' ? f(t, sim) : f, t);
    for (const e of sim.take()) out.events.push({ t, e });
    const now = sim.talk.line?.text ?? null;
    if (now && now !== line) out.lines.push({ t, text: now });
    line = now;
  }
  return out;
}

/** A player model: focused stretches and lapses of random length in the pushes (as arcade-kola.test.ts). */
function model(kind: 'strong' | 'threshold' | 'weak', seed: number): FrameFn {
  const rng = mulberry32(seed);
  const onMean = { strong: 30, threshold: 8, weak: 5 }[kind], offMean = { strong: 2, threshold: 4, weak: 7 }[kind];
  const lvl = { strong: 0.85, threshold: 0.6, weak: 0.55 }[kind];
  let on = false, left = 0, hold = 0;
  return (_t, sim) => {
    if (!sim.pushBlock) { on = false; hold = 0; left = 0; return LOW; }
    left -= STEP;
    if (left <= 0) { on = !on; left = -Math.log(1 - rng() * 0.999) * (on ? onMean : offMean); }
    hold = on ? hold + STEP : 0;
    return frame({ focused: on, level: on ? lvl : 0.35, hold, calm: 0.2 });
  };
}

/** The share of the planned work done: every stage's rounds, every step. */
function workShare(sim: KolaSim): number {
  let n = 0, done = 0;
  for (const g of sim.plan.groups) {
    const r = sim.run(g.wheels[0]).r[g.round - 1];
    n += r.p.length;
    done += r.done ? r.p.length : r.p.reduce((s, x) => s + x, 0);
  }
  return done / n;
}

// ── the plan ────────────────────────────────────────────────────────

describe('Koła światła by stages — the plan', () => {
  it('lasts the arrival, every stage, the field and the close — 5 minutes each by default, about 66 minutes', () => {
    const mins = defaultStages();
    expect(mins).toEqual(Array(STAGES).fill(5));
    const p = planFor({ plannedSec: 0, cyc: CYC, eeg: false, stages: mins });
    const fr = frameOf(13 * 300 + 60, CYC);
    expect(p.T).toBeCloseTo(fr.arrive + 13 * 300 + fr.close, 6);
    expect(p.T).toBeCloseTo(stagesSec(mins, CYC), 6);
    expect(p.T / 60).toBeGreaterThan(65);
    expect(p.T / 60).toBeLessThan(67.5);
    expect(p.stages!.map(s => s.wheel)).toEqual([...WHEEL_IDS]);
    p.stages!.forEach((s, i) => {
      expect(s.t1 - s.t0, s.wheel).toBeCloseTo(300, 6);
      expect(s.t0).toBeCloseTo(i ? p.stages![i - 1].t1 : p.arriveEnd, 6);
    });
    expect(p.fieldStart).toBeCloseTo(p.stages![11].t1, 6);
    expect(p.closeStart - p.fieldStart).toBeCloseTo(300, 6);
    expect(p.test).toBe(false);
  });

  it('gives a stage its rounds by its length, its rests at most 40 % of it, its groups its own wheel', () => {
    for (const cyc of [10, 16, 19]) {
      for (let m = RULES.stage.min; m <= RULES.stage.max; m++) {
        const p = planFor({ plannedSec: 0, cyc, eeg: false, stages: all(m) });
        const L = m * 60;
        const want = L >= RULES.stageR3 ? 3 : L >= RULES.stageR2 ? 2 : 1;
        for (const st of p.stages!) {
          const gs = p.groups.slice(st.g0, st.g1);
          expect(gs.map(g => g.round), `${m} min ${cyc}`).toEqual([1, 2, 3].slice(0, want));
          expect(gs.every(g => g.wheels.length === 1 && g.wheels[0] === st.wheel && g.stage !== undefined)).toBe(true);
          const fixed = gs.reduce((s, g) => s + p.lead + g.breaths * cyc, 0);
          expect(gs.reduce((s, g) => s + g.breaths * cyc, 0), `${m} min ${cyc}`).toBeLessThanOrEqual(RULES.stageRestShare * L + 1e-6);
          expect(fixed + gs.reduce((s, g) => s + g.sighted, 0)).toBeCloseTo(L, 6);
          expect(gs.every(g => (g.steps ?? 0) >= 1 && g.breaths >= 1)).toBe(true);
        }
      }
    }
  });

  it('leaves a skipped wheel out and keeps the way\'s order; the length follows the minutes', () => {
    const mins = Array(STAGES).fill(0);
    mins[WHEEL_IDS.indexOf('heartF')] = 10;
    mins[WHEEL_IDS.indexOf('heartB')] = 10;
    mins[FIELD_STAGE] = 3;
    const p = planFor({ plannedSec: 0, cyc: CYC, eeg: false, stages: mins });
    expect(p.stages!.map(s => s.wheel)).toEqual(['heartF', 'heartB']);
    expect(p.closeStart - p.fieldStart).toBeCloseTo(180, 6);
    expect(stagesSec(mins, CYC)).toBeLessThan(stagesSec(defaultStages(), CYC));
  });

  it('repairs broken minutes: in range, a wheel kept at least, the field never skipped', () => {
    expect(cleanStages(null)).toEqual(defaultStages());
    expect(cleanStages([1, 2])).toEqual(defaultStages());
    expect(cleanStages(Array(STAGES).fill(0))).toEqual(defaultStages());
    const odd = cleanStages([99, -3, 2.6, 'x', 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(odd.slice(0, 4)).toEqual([RULES.stage.max, 0, 3, RULES.stage.def]);
    expect(odd[FIELD_STAGE]).toBe(RULES.stage.min);
  });

  it('keeps the player\'s dials: abiding as long as "Koło", the rests at most "Modlitwa"', () => {
    const p = planFor({ plannedSec: 0, cyc: CYC, eeg: false, stages: all(5), focus: 45, rest: 1, custom: true });
    expect(p.abide).toBe(45);
    expect(p.groups.every(g => g.breaths === 1)).toBe(true);
    expect(planFor({ plannedSec: 0, cyc: CYC, eeg: false, stages: all(5) }).abide).toBe(RULES.abide);
  });
});

// ── the session ─────────────────────────────────────────────────────

describe('Koła światła by stages — the session', () => {
  it('begins every stage on its time and the field on its own, whoever plays (a bell for each stage)', () => {
    const rows: string[] = [];
    for (const m of [1, 2, 3, 5, 10]) {
      for (const [who, f] of [['strong', model('strong', 3)], ['threshold', model('threshold', 4)], ['weak', model('weak', 5)], ['none', NONE]] as [string, FrameFn | FocusFrame][]) {
        const sim = makeSim(saved(all(m)));
        const run = play(sim, f);
        const P = sim.plan;
        const stages = run.events.filter(x => x.e.type === 'stage');
        expect(stages.map(x => (x.e as { wheel: string }).wheel), `${m} ${who}`).toEqual([...WHEEL_IDS]);
        stages.forEach((x, i) => {
          const d = x.t - P.stages![i].t0;
          if (d < -3.1 || d > CYC / 2 + 0.2) rows.push(`${m} min ${who}: stage ${i + 1} at ${x.t.toFixed(1)} (planned ${P.stages![i].t0})`);
        });
        const field = run.events.find(x => x.e.type === 'block' && x.e.what === 'field');
        // (a stage's last seconds shorter than 3 s get no block of their own: the next begins up to 3 s early)
        if (!field || field.t - P.fieldStart < -3.1 || field.t - P.fieldStart > 0.2) rows.push(`${m} min ${who}: field at ${field?.t} (planned ${P.fieldStart})`);
        expect(sim.canStop()).toBe(true);
        expect(sim.T).toBeCloseTo(stagesSec(all(m), CYC), 6);
      }
    }
    expect(rows).toEqual([]);
  }, 120_000);

  it('brings nothing true without focus — no band, unfocused, or in the rests; abiding counts only focus', () => {
    for (const f of [NONE, LOW, frame({ focused: true, reliable: false, level: 0.9 })]) {
      const sim = makeSim(saved(all(2)));
      play(sim, f);
      expect(sim.trueCount).toBe(0);
      expect(sim.score).toBe(0);
      expect(sim.abideSec).toBe(0);
    }
    // focus only in the rests: nothing either
    const sim = makeSim(saved(all(2)));
    play(sim, (_t, s) => (s.restBlock ? HIGH : LOW));
    expect(sim.trueCount).toBe(0);
  });

  it('a focused player turns every wheel true in every round and abides with each to its stage\'s end', () => {
    for (const m of [3, 5, 10]) {
      const sim = makeSim(saved(all(m)));
      const run = play(sim, (_t, s) => (s.pushBlock ? HIGH : LOW));
      expect(sim.trueCount, `${m} min`).toBe(12);
      expect(sim.wheels.every(w => w.r.every(r => !r.planned || r.done)), `${m} min`).toBe(true);
      expect(sim.wheels.every(w => w.r.filter(r => r.planned).length === (m * 60 >= RULES.stageR3 ? 3 : 2)), `${m} min`).toBe(true);
      expect(sim.allTrue).toBe(true);
      expect(run.events.filter(x => x.e.type === 'block' && x.e.what === 'abide').length).toBeGreaterThanOrEqual(12);
      expect(sim.abideSec).toBeGreaterThan(60);
      expect(run.events.some(x => x.e.type === 'whole')).toBe(true);
      const r = sim.result();
      expect(r.stats.map(s => s[0])).toEqual([t('stat.wheels'), t('stat.abide'), t('stat.contrast')]);
      expect(r.stats[0][1]).toBe(t('stat.of', { n: 12, of: 12 }));
      expect(r.highlights[0]).toBe(t('hl.field'));
    }
  }, 60_000);

  it('never loses what a wheel has when its stage ends unfinished (a weak player in 1-minute stages)', () => {
    const sim = makeSim(saved(all(1)), undefined, 11);
    const f = model('weak', 9);
    let before = new Map<string, number>();
    let left = 0;
    for (let t = STEP; t <= sim.T + 1; t += STEP) {
      sim.update(STEP, f(t, sim), t);
      for (const e of sim.take()) if (e.type === 'stage' && e.i > 0) left++;
      for (const w of sim.wheels) {
        const now = w.r.reduce((s, r) => s + (r.done ? r.p.length : r.p.reduce((a, b) => a + b, 0)), 0);
        expect(now).toBeGreaterThanOrEqual((before.get(w.id) ?? 0) - 1e-9);
        before.set(w.id, now);
      }
    }
    expect(left).toBe(11);
    before = new Map();
  });

  it('fits the work to the player: a threshold player ≥ 90 % of every stage\'s rounds from the second session, a strong one all', () => {
    const rows: string[] = [];
    for (const kind of ['threshold', 'strong'] as const) {
      for (const m of [1, 2, 3, 5, 10]) {
        let p: KolaProgress = { ...freshProgress(), stages: { on: true, min: all(m) } };
        for (let s = 1; s <= 3; s++) {
          const sim = makeSim(p, undefined, s * 31 + m);
          play(sim, model(kind, s * 7 + m));
          const share = workShare(sim);
          sim.finish();
          p = sim.p;
          if (kind === 'strong' || s >= 2) if (share < (kind === 'strong' ? 0.999 : 0.9)) rows.push(`${kind} ${m} min s${s}: ${Math.round(share * 100)} %`);
        }
      }
    }
    expect(rows).toEqual([]);
  }, 300_000);

  it('a skipped wheel rests untouched; the field shines whole from the wheels kept, the record of full fields waits for twelve', () => {
    const mins = Array(STAGES).fill(0);
    mins[WHEEL_IDS.indexOf('heartF')] = 4;
    mins[WHEEL_IDS.indexOf('heartB')] = 4;
    mins[FIELD_STAGE] = 2;
    const sim = makeSim(saved(mins));
    const run = play(sim, (_t, s) => (s.pushBlock ? HIGH : LOW));
    expect(sim.inPlay).toBe(2);
    expect(sim.trueCount).toBe(2);
    for (const w of sim.wheels) {
      if (w.centre === 'heart') continue;
      expect(sim.skipped(w.id)).toBe(true);
      expect(w.r.every(r => !r.planned && r.p.every(x => x === 0))).toBe(true);
    }
    expect(sim.allTrue).toBe(true);
    expect(sim.whole).toBeCloseTo(1, 3);
    expect(run.events.some(x => x.e.type === 'whole')).toBe(true);
    expect(sim.centreTrue('heart')).toBe(1);
    expect(sim.centreTrue('root')).toBe(0);
    const r = sim.result();
    expect(r.stats[0][1]).toBe(t('stat.of', { n: 2, of: 2 }));
    expect(r.highlights[0]).toBe(t('hl.chosen', { n: 2 }));
    const fields = sim.p.fields;
    sim.finish();
    expect(sim.p.fields).toBe(fields);
  });

  it('keeps a long session quiet: no narrator line back within ten minutes; abiding\'s rest shows no prayer', () => {
    const sim = makeSim(saved(defaultStages()), undefined, 5);
    const run = play(sim, model('strong', 2));
    const last = new Map<string, number>();
    const back: string[] = [];
    for (const l of run.lines) {
      const was = last.get(l.text);
      if (was !== undefined && l.t - was < RULES.lineSec) back.push(`${l.text} after ${Math.round(l.t - was)} s`);
      last.set(l.text, l.t);
    }
    expect(back).toEqual([]);
    expect(run.lines.length).toBeGreaterThan(12);
    // abiding: the band asks focus, its rest asks rest and shows the breath only
    const s2 = makeSim(saved(all(5)));
    let sawAbide = false, sawRest = false;
    for (let tt = STEP; tt <= s2.T + 1; tt += STEP) {
      s2.update(STEP, s2.pushBlock ? HIGH : LOW, tt);
      s2.take();
      if (s2.block.what === 'abide') {
        sawAbide = true;
        expect(s2.tip).toBe(t('task.abide'));
        expect(s2.stepNow).toBeNull();
        expect(s2.groupK).toBe(0);
      }
      if (s2.block.what === 'rest' && s2.block.abide) {
        sawRest = true;
        expect(s2.restShows).toBe('none');
        expect(s2.tip).toBe(t('task.abideRest'));
      }
    }
    expect(sawAbide && sawRest).toBe(true);
  }, 120_000);

  it('plays the design when the session is not the stages\' own length — a 40 s test still scores at half focus', () => {
    const p = saved(defaultStages());
    const test = makeSim(p, 40);
    expect(test.byStages).toBe(false);
    expect(test.plan.test).toBe(true);
    play(test, (_t, s) => (s.pushBlock ? frame({ level: 0.6, focused: true, hold: 6 }) : LOW));
    expect(test.score).toBeGreaterThan(0);
    const other = makeSim(p, 600);
    expect(other.byStages).toBe(false);
    expect(makeSim({ ...p, stages: { on: false, min: defaultStages() } }, 600).byStages).toBe(false);
  });
});

// ── the progress, the module, the card ──────────────────────────────

describe('Koła światła by stages — the progress, the lobby', () => {
  it('starts off with five minutes a stage; an old save gains it; broken settings are repaired', () => {
    const f = freshProgress();
    expect(f.stages).toEqual({ on: false, min: defaultStages() });
    const old = { ...freshProgress() } as unknown as Record<string, unknown>;
    delete old.stages;
    expect(migrate(old as unknown as KolaProgress).stages).toEqual({ on: false, min: defaultStages() });
    const bad = migrate({ ...freshProgress(), stages: { on: 'yes', min: [1, 2] } } as unknown as KolaProgress);
    expect(bad.stages).toEqual({ on: false, min: defaultStages() });
  });

  it('steps a stage 0 (skip) · 1 … 10, the field 1 … 10, and never skips the last wheel kept', () => {
    expect(stepStage(1, -1, false)).toBe(0);
    expect(stepStage(0, 1, false)).toBe(1);
    expect(stepStage(1, -1, true)).toBe(1);
    expect(stepStage(10, 1, false)).toBe(10);
    expect(stepStage(5, 1, false)).toBe(6);
    const p = freshProgress();
    expect(setStageMode(p, true)).toBe(true);
    expect(setStageMode(p, true)).toBe(false);
    for (let i = 1; i < FIELD_STAGE; i++) expect(setStage(p, i, 0)).toBe(true);
    expect(setStage(p, 0, 0)).toBe(false);
    expect(p.stages.min[0]).toBe(5);
    expect(setStage(p, FIELD_STAGE, 0)).toBe(true);
    expect(p.stages.min[FIELD_STAGE]).toBe(RULES.stage.min);
    expect(setAllStages(p, 3)).toBe(true);
    expect(p.stages.min).toEqual(Array(STAGES).fill(3));
    expect(setAllStages(p, 3)).toBe(false);
  });

  it('tells the lobby\'s rhythm the fewest breaths a stage keeps (a short stage\'s rests are at most 40 % of it)', () => {
    const p = saved(all(1));
    const spec = mod.rhythm!(p);
    const sec = stagesSec(p.stages.min, CYC);
    expect(spec.restIn!({ focus: 20, rest: 5 }, sec)).toBe(1);
    expect(mod.rhythm!(saved(all(5))).restIn!({ focus: 20, rest: 3 }, stagesSec(all(5), CYC))).toBe(3);
  });

  it('gives the session its own length only stage by stage, in words for the lobby', () => {
    const p = freshProgress();
    expect(stageLength(p, CYC)).toBeNull();
    expect(mod.ownLength!(p)).toBeNull();
    p.stages.on = true;
    const own = mod.ownLength!(p)!;
    expect(own.sec).toBeCloseTo(stagesSec(defaultStages(), CYC), 6);
    expect(own.note).toBe(t('lobby.ownLen', { dur: durWords(own.sec) }));
    expect(durWords(own.sec)).toBe(t('dur.hm', { h: 1, m: 6 }));
    expect(durWords(45 * 60)).toBe(t('dur.m', { m: 45 }));
    expect(durWords(120 * 60)).toBe(t('dur.h', { h: 2 }));
    expect(forecast(p, 600)).toContain(durWords(own.sec));
  });

  it('shows the length choice in the card; stage by stage, a row a stage with − and +, the quick settings and the total', () => {
    const p = freshProgress();
    let saves = 0;
    let el = progressPanel(p, () => { saves++; });
    document.body.replaceChildren(el);
    const radios = () => [...el.querySelectorAll<HTMLButtonElement>('[data-k^="len-"]')];
    expect(radios().map(b => b.textContent)).toEqual([t('len.session'), t('len.stages')]);
    expect(el.querySelectorAll('.kola-stage').length).toBe(0);
    radios()[1].click();
    el = document.body.firstElementChild as HTMLElement;
    expect(saves).toBe(1);
    expect(p.stages.on).toBe(true);
    const rows = [...el.querySelectorAll('.kola-stage')];
    expect(rows.length).toBe(STAGES);
    expect(rows.map(r => r.getAttribute('aria-label'))).toEqual(Array.from({ length: STAGES }, (_, i) => stageName(i)));
    expect(rows[0].querySelector('output')!.textContent).toBe(t('stage.val', { n: 5 }));
    expect(el.querySelectorAll('.kola-presets .btn').length).toBe(RULES.stagePresets.length);
    expect(el.querySelector('.kola-total')!.textContent).toBe(t('panel.total', { dur: durWords(stagesSec(defaultStages(), CYC)) }));
    // + on the base: six minutes, saved, the keyboard stays on the same button
    el.querySelector<HTMLButtonElement>('[data-k="st-0-p"]')!.click();
    el = document.body.firstElementChild as HTMLElement;
    expect(p.stages.min[0]).toBe(6);
    expect(document.activeElement?.getAttribute('data-k')).toBe('st-0-p');
    // every stage three minutes
    el.querySelector<HTMLButtonElement>('[data-k="all-3"]')!.click();
    expect(p.stages.min).toEqual(Array(STAGES).fill(3));
    expect(saves).toBe(3);
    // the field's row is last and is never skipped
    expect(stageName(FIELD_STAGE)).toBe(t('stage.field'));
    expect(WHEELS.length + 1).toBe(STAGES);
  });

  it('has every new text in four languages', () => {
    const keys = Object.keys(CATALOGS.pl).filter(k => /^(panel\.(len|lenNote|stagesNote|presets|fcStages|total)|len\.|stage\.|dur\.|title\.(stage|stageR|abide)|left\.|sub\.stage|task\.abide|say\.(stay|inner|rays)|stat\.(abide|min)|hl\.(chosen|partOf)|lobby\.ownLen|wheelsN)/.test(k));
    expect(keys.length).toBeGreaterThan(35);
    for (const l of LANGS) for (const k of keys) expect((CATALOGS[l] as Record<string, unknown>)[k], `${l} ${k}`).toBeTruthy();
  });
});
