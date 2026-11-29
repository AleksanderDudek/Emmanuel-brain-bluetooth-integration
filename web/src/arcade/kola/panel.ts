/**
 * Koła światła's "Postępy" card in the lobby (DESIGN.md §28), from the app's shared classes (styles.css):
 *
 *   the numbers    the most petals in a session, sessions, petals in all, full fields reached
 *   the way        how it goes (one wheel after another, only focus brings each true, a prayer after each, the work
 *                  fitted to the session and the player's pace) and this session's forecast for the lobby's length —
 *                  "Na 10 min: każde koło osobno, 1 runda, 4 kroki na koło, modlitwa 2 oddechy." (the plan the
 *                  session follows, rules.ts)
 *   the length     (round 26, §30) by the session's length (the lobby's minutes, as before) or stage by stage: each of
 *                  the twelve wheels and the full field its own minutes (0 skips a wheel), quick settings "every stage
 *                  2 · 3 · 5 · 8 · 10 min", the total — the lobby then shows that total in place of its length buttons
 *   the posture    standing (as the chart) or seated on a low stool
 *   the breath     the rests' breath as presets (5 · 5 by default)
 *
 * By the session's length, the length is the lobby's (#arcadeLen): the card reads the chosen minutes and redraws its
 * forecast when another is chosen.  Built with h().
 */
import { fmtNum } from '../../i18n';
import { SESSION_MINUTES, plannedSeconds } from '../../settings';
import { h } from '../../ui/dom';
import { BREATH_PRESETS, breathCycle, sameBreath } from '../kit/breath';
import { HUE, WHEELS } from './content';
import { durWords, t, type Key } from './i18n';
import { POSTURES, bestOf, setAllStages, setBreath, setPosture, setStage, setStageMode, stepStage, type KolaProgress } from './meta';
import { FIELD_STAGE, RULES, STAGES, planFor, stagesSec } from './rules';

function stat(k: string, v: string): HTMLElement {
  return h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
}

function button(text: string, onClick: () => void, cls = 'btn', extra: Record<string, unknown> = {}): HTMLButtonElement {
  const b = h('button', { class: cls, type: 'button', ...extra }, text);
  b.addEventListener('click', e => {
    e.preventDefault();
    onClick();
  });
  b.style.minHeight = '44px';
  b.style.minWidth = '44px';
  return b;
}

/** The session length the lobby has chosen (s): the checked minutes, else the last session's, else 5 minutes. */
export function sessionSec(p: KolaProgress): number {
  const box = typeof document !== 'undefined' ? document.getElementById('arcadeLen') : null;
  const i = box ? [...box.querySelectorAll('button')].findIndex(b => b.getAttribute('aria-checked') === 'true') : -1;
  const m = i >= 0 ? SESSION_MINUTES[i] : undefined;
  if (m) return plannedSeconds(m);
  return p.lastLen > 0 ? p.lastLen : 300;
}

/** A stage's name: "4 · Serce · z przodu", or the full field. */
export function stageName(i: number): string {
  if (i === FIELD_STAGE) return t('stage.field');
  const w = WHEELS[i];
  return `${w.num} · ${t(`name.${w.centre}` as Key)} · ${t(`side.${w.side}` as Key)}`;
}

/** A session by stages in words: the wheels kept, the field's minutes, the whole length. */
export function stageForecast(p: KolaProgress): string {
  const kept = p.stages.min.slice(0, FIELD_STAGE).filter(m => m > 0).length;
  const sec = stagesSec(p.stages.min, breathCycle(p.breath));
  return t('panel.fcStages', { wheels: t('wheelsN', { n: kept }), field: t('stage.val', { n: p.stages.min[FIELD_STAGE] }), dur: durWords(sec) });
}

/** This session's forecast in words for a session of `sec` s (the design's rhythm, the player's breath). */
export function forecast(p: KolaProgress, sec: number): string {
  if (p.stages.on) return stageForecast(p);
  const plan = planFor({ plannedSec: sec, cyc: breathCycle(p.breath), eeg: false });
  const r1 = plan.rounds[0];
  const min = fmtNum(sec / 60, sec % 60 ? 1 : 0);
  return t('panel.fc', {
    min, how: t(`grp.${r1.grouping}` as Key), rounds: t('rounds', { n: plan.rounds.length }), steps: t('steps', { n: r1.steps }),
    rest: t('breaths', { n: Math.max(1, plan.breaths) }),
  });
}

/** The card whose forecast follows the lobby's session length (the latest one built). */
let refresh: (() => void) | null = null;
let hooked = false;
function hookLength(): void {
  if (hooked || typeof document === 'undefined') return;
  const box = document.getElementById('arcadeLen');
  if (!box) return;
  hooked = true;
  box.addEventListener('click', () => refresh?.());
}

/** The control the keyboard was on before the card redrew (its `data-k`): the same one after it. */
let lastKey = '';

/** The length: by the session's length or stage by stage, and — stage by stage — every stage's minutes. */
function lengthPart(p: KolaProgress, changed: () => void): HTMLElement[] {
  const out: HTMLElement[] = [];
  out.push(h('div', { class: 'arcade-sub' }, t('panel.len')));
  out.push(h('p', { class: 'muted' }, t('panel.lenNote')));
  out.push(h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('panel.len') },
    ([false, true] as const).map(on => {
      const is = p.stages.on === on;
      const key = `len-${on ? 'stages' : 'session'}`;
      return button(t(on ? 'len.stages' : 'len.session'), () => { lastKey = key; if (setStageMode(p, on)) changed(); }, is ? 'btn on' : 'btn',
        { role: 'radio', 'aria-checked': String(is), 'data-k': key });
    })));
  if (!p.stages.on) return out;
  out.push(h('p', { class: 'muted' }, t('panel.stagesNote')));
  // the quick settings: every stage this long (the one now in force is marked)
  const all = (m: number): boolean => p.stages.min.every(v => v === m);
  out.push(h('div', { class: 'kola-presets', role: 'group', 'aria-label': t('panel.presets') },
    h('span', { class: 'kola-presets-k' }, t('panel.presets')),
    RULES.stagePresets.map(m => {
      const key = `all-${m}`;
      return button(t('stage.val', { n: m }), () => { lastKey = key; if (setAllStages(p, m)) changed(); }, all(m) ? 'btn on' : 'btn',
        { 'aria-pressed': String(all(m)), 'aria-label': t('stage.preset', { n: m }), 'data-k': key });
    })));
  const kept = p.stages.min.slice(0, FIELD_STAGE).filter(m => m > 0).length;
  const rows = h('div', { class: 'kola-stages' });
  for (let i = 0; i < STAGES; i++) {
    const field = i === FIELD_STAGE, v = p.stages.min[i], name = stageName(i);
    const dot = h('i', { class: 'kola-dot', 'aria-hidden': 'true' });
    dot.style.color = field ? '#fff1cf' : HUE[WHEELS[i].centre].hue;
    const step = (dir: -1 | 1): HTMLButtonElement => {
      const next = stepStage(v, dir, field);
      // the last wheel kept cannot be skipped: one wheel at least
      const stuck = next === v || (next === 0 && kept <= 1);
      const key = `st-${i}-${dir < 0 ? 'm' : 'p'}`;
      return button(dir < 0 ? '−' : '+', () => { lastKey = key; if (setStage(p, i, next)) changed(); }, 'btn rh-step',
        { 'data-k': key, disabled: stuck, 'aria-label': t(dir < 0 ? 'stage.minus' : 'stage.plus', { name }) });
    };
    // the place on one line, its side (z przodu, z tyłu, ku ziemi, ku niebu) smaller under it
    const w = field ? null : WHEELS[i];
    const label = w
      ? h('span', { class: 'kola-stage-text' }, h('b', null, `${w.num} · ${t(`name.${w.centre}` as Key)}`), h('small', null, t(`side.${w.side}` as Key)))
      : h('span', { class: 'kola-stage-text' }, h('b', null, name));
    rows.appendChild(h('div', { class: v > 0 ? 'kola-stage' : 'kola-stage off', role: 'group', 'aria-label': name },
      h('span', { class: 'kola-stage-name' }, dot, label),
      step(-1),
      h('output', { class: 'rh-val mono' }, v > 0 ? t('stage.val', { n: v }) : t('stage.skip')),
      step(1)));
  }
  out.push(rows);
  out.push(h('p', { class: 'kola-total', 'aria-live': 'polite' }, t('panel.total', { dur: durWords(stagesSec(p.stages.min, breathCycle(p.breath))) })));
  return out;
}

export function progressPanel(p: KolaProgress, save: () => void): HTMLElement {
  const root = h('div', { class: 'arcade-panel' });
  const fc = h('p', { class: 'muted', 'aria-live': 'polite' });
  const fill = (): void => { fc.textContent = forecast(p, sessionSec(p)); };
  const render = (): void => {
    while (root.firstChild) root.removeChild(root.firstChild);
    const best = bestOf(p);
    root.appendChild(h('div', { class: 'arcade-stats' },
      stat(t('panel.best'), best === null ? '—' : fmtNum(best)),
      stat(t('panel.sessions'), fmtNum(p.sessions)),
      stat(t('panel.petals'), fmtNum(p.petals)),
      stat(t('panel.fields'), fmtNum(p.fields))));
    root.appendChild(h('p', { class: 'muted' }, t('panel.rules')));
    root.appendChild(fc);
    fill();
    const changed = (): void => {
      save();
      render();
      // keep the keyboard where it was: the same control after the redraw — or, when it has just reached its end and
      // is disabled, its twin in the same row (− and +)
      if (!lastKey) return;
      const at = root.querySelector<HTMLButtonElement>(`[data-k="${lastKey}"]`);
      const twin = /-[mp]$/.test(lastKey) ? root.querySelector<HTMLButtonElement>(`[data-k="${lastKey.replace(/-([mp])$/, (_, d: string) => (d === 'm' ? '-p' : '-m'))}"]`) : null;
      (at && !at.disabled ? at : twin ?? at)?.focus({ preventScroll: true });
    };
    for (const el of lengthPart(p, changed)) root.appendChild(el);
    root.appendChild(h('div', { class: 'arcade-sub' }, t('panel.posture')));
    root.appendChild(h('p', { class: 'muted' }, t('panel.postureNote')));
    root.appendChild(h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('panel.posture') },
      POSTURES.map(ps => {
        const on = p.posture === ps;
        return button(t(`posture.${ps}` as Key), () => { if (setPosture(p, ps)) changed(); }, on ? 'btn on' : 'btn', { role: 'radio', 'aria-checked': String(on) });
      })));
    root.appendChild(h('div', { class: 'arcade-sub' }, t('panel.breath')));
    root.appendChild(h('p', { class: 'muted' }, t('panel.breathNote')));
    root.appendChild(h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('panel.breath') },
      (Object.entries(BREATH_PRESETS) as [keyof typeof BREATH_PRESETS, (typeof BREATH_PRESETS)['even']][]).map(([k, pat]) => {
        const on = sameBreath(p.breath, pat);
        return button(t(`preset.${k}` as Key), () => { if (setBreath(p, pat)) changed(); }, on ? 'btn on' : 'btn', { role: 'radio', 'aria-checked': String(on) });
      })));
  };
  render();
  refresh = () => { if (fc.isConnected) fill(); };
  hookLength();
  return root;
}
