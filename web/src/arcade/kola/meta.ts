/**
 * What Koła światła remembers between sessions (DESIGN.md §28), and the pure rules of its meta:
 *
 *   records   the most petals lit in one session, petals in all, wheels brought true in all, full fields reached
 *             (every wheel true), sessions
 *   the pace  focus-seconds a sighted second, learnt session by session (0: not yet known) — the work of the next
 *             session is fitted to it (rules.ts `needPer`)
 *   choices   the posture (standing, as the chart shows; or seated on a low stool) and the rests' breath
 *   stages    (round 26, §30) a session by stages: on or off, and each stage's minutes — the twelve wheels in the
 *             way's order (0: skipped) and the full field last; on, the session's length is theirs (`ownLength`)
 *
 * Anything broken becomes a fresh progress keeping only a session count; every field of a wrong type is repaired,
 * never trusted.  No DOM, no randomness.
 */
import { BREATH_PRESETS, cleanBreath, type BreathPattern } from '../kit/breath';
import { FIELD_STAGE, RULES, STAGES, cleanStages, defaultStages, stageMin, stagesSec } from './rules';

export type Posture = 'stand' | 'sit';

/** A session by stages (§30): on or off, and the minutes of each stage (`STAGES`: the twelve wheels, then the field). */
export interface StageSet { on: boolean; min: number[] }
export const POSTURES: readonly Posture[] = ['stand', 'sit'];

export interface KolaProgress {
  ver: 1;
  sessions: number;
  /** the most petals in one session */
  best: number;
  /** all time: petals lit, wheels brought true (round 1), full fields (all twelve true) */
  petals: number;
  wheels: number;
  fields: number;
  /** focus-seconds a sighted second (0: not yet known) */
  pace: number;
  posture: Posture;
  breath: BreathPattern;
  /** first-time explanations given */
  seen: string[];
  /** the last session's length (s): the lobby's guess before the length buttons are read */
  lastLen: number;
  /** a session by stages (§30) */
  stages: StageSet;
}

/** The rests' breath: in 5, out 5 — six breaths a minute, even (the series' choice). */
export const BREATH_DEF: BreathPattern = BREATH_PRESETS.even;

export function freshProgress(): KolaProgress {
  return { ver: 1, sessions: 0, best: 0, petals: 0, wheels: 0, fields: 0, pace: 0, posture: 'stand', breath: { ...BREATH_DEF }, seen: [], lastLen: 0, stages: { on: false, min: defaultStages() } };
}

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const int = (v: unknown, d = 0): number => Math.max(0, Math.floor(num(v, d)));

/** Bring a loaded save to version 1, in place (idempotent): every field repaired; a broken save keeps its session count. */
export function migrate(p: KolaProgress): KolaProgress {
  const raw = p as unknown as Record<string, unknown>;
  if (raw.ver !== 1) {
    const sessions = int(raw.sessions);
    for (const k of Object.keys(raw)) delete raw[k];
    Object.assign(p, freshProgress(), { sessions });
    return p;
  }
  p.sessions = int(raw.sessions);
  p.best = int(raw.best);
  p.petals = int(raw.petals);
  p.wheels = int(raw.wheels);
  p.fields = int(raw.fields);
  const pace = num(raw.pace);
  p.pace = pace > 0 ? Math.max(RULES.paceMin, Math.min(RULES.paceMax, pace)) : 0;
  p.posture = raw.posture === 'sit' ? 'sit' : 'stand';
  p.breath = raw.breath === undefined ? { ...BREATH_DEF } : cleanBreath(raw.breath);
  p.seen = Array.isArray(raw.seen) ? [...new Set(raw.seen.filter((s): s is string => typeof s === 'string'))].slice(0, 40) : [];
  p.lastLen = int(raw.lastLen);
  const st = raw.stages as Partial<StageSet> | undefined;
  p.stages = { on: st?.on === true, min: cleanStages(st?.min) };
  return p;
}

/** The best so far (null: never played). */
export const bestOf = (p: KolaProgress): number | null => (p.sessions > 0 ? p.best : null);

export function setBreath(p: KolaProgress, b: BreathPattern): boolean {
  p.breath = cleanBreath(b);
  return true;
}

export function setPosture(p: KolaProgress, v: Posture): boolean {
  if (!POSTURES.includes(v) || p.posture === v) return false;
  p.posture = v;
  return true;
}

// ── a session by stages (§30) ──────────────────────────────────────

export function setStageMode(p: KolaProgress, on: boolean): boolean {
  if (p.stages.on === on) return false;
  p.stages.on = on;
  return true;
}

/** One stage's minutes (`i`: a wheel's index in the way, or `FIELD_STAGE`); the last wheel kept cannot be skipped. */
export function setStage(p: KolaProgress, i: number, m: number): boolean {
  if (!(i >= 0 && i < STAGES)) return false;
  const v = stageMin(m, i === FIELD_STAGE);
  if (v === p.stages.min[i]) return false;
  if (v === 0 && p.stages.min.slice(0, FIELD_STAGE).filter((x, k) => k !== i && x > 0).length === 0) return false;
  p.stages.min[i] = v;
  return true;
}

/** Every stage (the wheels and the field) this many minutes: the quick settings. */
export function setAllStages(p: KolaProgress, m: number): boolean {
  const next = p.stages.min.map((_, i) => stageMin(m, i === FIELD_STAGE));
  if (next.every((v, i) => v === p.stages.min[i])) return false;
  p.stages.min = next;
  return true;
}

/** The next value of a stage's stepper: a wheel goes down to 0 (skipped), the field to the least. */
export function stepStage(v: number, dir: -1 | 1, field: boolean): number {
  const S = RULES.stage;
  if (dir < 0) return v <= S.min ? (field ? S.min : 0) : v - 1;
  return v <= 0 ? S.min : Math.min(S.max, v + 1);
}

/** The session's own length when it goes by stages (s), else null: the lobby shows it and the runner plays it. */
export function stageLength(p: KolaProgress, cyc: number): number | null {
  return p.stages.on ? stagesSec(p.stages.min, cyc) : null;
}
