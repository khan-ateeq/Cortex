// Outcome tracking: compare predicted chance_of_yes with what actually happened.
import type { AppState, Weights } from './types';
import { mean, round } from './util';

export const MIN_OUTCOMES = 5;

export interface CalibrationReport {
  n: number;
  won: number;
  lost: number;
  brier: number | null;
  buckets: { label: string; predicted: number; actual: number; n: number }[];
  areaDiff: { need: number; signals: number; readiness: number } | null;
  suggested: Pick<Weights, 'need' | 'signals' | 'readiness'> | null;
  note: string;
}

export function calibrate(state: AppState): CalibrationReport {
  const done = state.pitches.filter((p) => p.status === 'won' || p.status === 'lost');
  const won = done.filter((p) => p.status === 'won');
  const lost = done.filter((p) => p.status === 'lost');
  const n = done.length;
  const brier = n ? mean(done.map((p) => (p.predictedChance - (p.status === 'won' ? 1 : 0)) ** 2)) : null;

  const ranges: [number, number, string][] = [
    [0, 0.34, 'Low (0–33)'],
    [0.34, 0.67, 'Medium (34–66)'],
    [0.67, 1.01, 'High (67–100)'],
  ];
  const buckets = ranges.map(([lo, hi, label]) => {
    const b = done.filter((p) => p.predictedChance >= lo && p.predictedChance < hi);
    return {
      label,
      n: b.length,
      predicted: b.length ? mean(b.map((p) => p.predictedChance)) : 0,
      actual: b.length ? b.filter((p) => p.status === 'won').length / b.length : 0,
    };
  });

  if (n < MIN_OUTCOMES || !won.length || !lost.length)
    return {
      n,
      won: won.length,
      lost: lost.length,
      brier,
      buckets,
      areaDiff: null,
      suggested: null,
      note: `Need at least ${MIN_OUTCOMES} outcomes with both wins and losses before suggesting new weights (have ${n}).`,
    };

  const diff = (k: 'need' | 'signals' | 'readiness') =>
    mean(won.map((p) => p.areaSnapshot[k])) - mean(lost.map((p) => p.areaSnapshot[k]));
  const areaDiff = { need: diff('need'), signals: diff('signals'), readiness: diff('readiness') };
  const w = state.config.weights;
  const raw = {
    need: w.need * (1 + 0.5 * areaDiff.need),
    signals: w.signals * (1 + 0.5 * areaDiff.signals),
    readiness: w.readiness * (1 + 0.5 * areaDiff.readiness),
  };
  const s = raw.need + raw.signals + raw.readiness;
  const suggested = { need: round(raw.need / s), signals: round(raw.signals / s), readiness: round(raw.readiness / s) };
  return {
    n,
    won: won.length,
    lost: lost.length,
    brier,
    buckets,
    areaDiff,
    suggested,
    note: 'Areas that were higher on won pitches than on lost ones get more weight. Review before applying.',
  };
}
