// Evidence-based pitch: structure, guard and default text.
import type { AppState, Opportunity, PitchDraft, Quality } from './types';
import { fmtDate, inr, PLATFORM_LABEL, round } from './util';

export interface BenchmarkRow {
  name: string;
  count: number;
  quality: Quality;
  isClient: boolean;
  sourceUrl: string;
  demo: boolean;
}

export interface PitchView {
  benchmark: BenchmarkRow[]; // rows allowed in the client-facing view
  hiddenEstimated: number; // estimated rows withheld until the AM approves them
  sources: { n: number; label: string; href?: string; date?: string }[];
  quotes: { quote: string; date: string }[];
  unit: string;
  platform: string;
}

/** Principle 2: estimated numbers never appear client-facing unless the AM approves them. */
export function pitchView(state: AppState, opp: Opportunity, approvedEstimates: boolean): PitchView {
  const svc = state.services.find((s) => s.id === opp.serviceId)!;
  const client = state.clients.find((c) => c.id === opp.clientId)!;
  const all: BenchmarkRow[] = opp.gap.rows.map((r) => ({
    name: r.name,
    count: r.count,
    quality: r.quality,
    isClient: false,
    sourceUrl: r.sourceUrl,
    demo: r.demo,
  }));
  if (opp.gap.clientRow)
    all.unshift({
      name: client.name,
      count: opp.gap.clientRow.count,
      quality: opp.gap.clientRow.quality,
      isClient: true,
      sourceUrl: opp.gap.clientRow.sourceUrl,
      demo: client.demo,
    });
  const benchmark = approvedEstimates ? all : all.filter((r) => r.quality === 'verified');
  const hiddenEstimated = all.length - benchmark.length;

  const sources: PitchView['sources'] = [];
  let n = 1;
  for (const r of benchmark)
    if (r.sourceUrl) sources.push({ n: n++, label: `${r.name}, ${PLATFORM_LABEL[svc.platform]} activity (${r.quality})`, href: r.sourceUrl });
  const momDates = [...new Set(opp.evidence.filter((e) => e.kind === 'mom' && e.date).map((e) => e.date as string))];
  for (const d of momDates) sources.push({ n: n++, label: `Client call MOM, ${fmtDate(d)}` });
  for (const e of opp.evidence.filter((e) => e.kind === 'contract'))
    sources.push({ n: n++, label: `Contract record: ${e.text}` });

  const quotes = opp.parts.signalItems
    .filter((s) => s.decayed > 0)
    .slice(0, 3)
    .map((s) => ({ quote: s.quote, date: s.date }));

  return { benchmark, hiddenEstimated, sources, quotes, unit: svc.unit, platform: PLATFORM_LABEL[svc.platform] };
}

export function defaultPitchBody(state: AppState, opp: Opportunity): string {
  const svc = state.services.find((s) => s.id === opp.serviceId)!;
  const client = state.clients.find((c) => c.id === opp.clientId)!;
  const pl = PLATFORM_LABEL[svc.platform];
  const g = opp.gap;
  const lines: string[] = [];
  lines.push('THE SITUATION');
  lines.push(client.summary || `${client.name} works with us today.`);
  lines.push('');
  lines.push('THE GAP');
  if (g.expected !== null)
    lines.push(
      `Competitors run a median of ${round(g.expected, 1)} ${svc.unit} on ${pl}. ${client.name} is at ${round(g.actual, 1)}. That is a gap of ${round(g.gapUnits ?? 0, 1)} a month.`,
    );
  else lines.push(`We have no competitor benchmark on ${pl} yet. The need comes from what the client told us.`);
  lines.push('');
  lines.push('WHAT WE RECOMMEND');
  lines.push(
    `${svc.name}: ${opp.parts.units} more ${svc.unit}. Expected value ${inr(opp.expectedRevenueMonthly)} a month (${inr(opp.expectedRevenueAnnual)} a year).`,
  );
  lines.push('');
  lines.push('WHY NOW');
  lines.push(opp.suggestedPitch);
  return lines.join('\n');
}

export function newPitch(state: AppState, opp: Opportunity, nowIso: string, id: string): PitchDraft {
  return {
    id,
    clientId: opp.clientId,
    serviceId: opp.serviceId,
    month: opp.month,
    status: 'draft',
    body: defaultPitchBody(state, opp),
    approvedEstimates: false,
    outcomeReason: null,
    predictedChance: opp.chanceOfYes,
    areaSnapshot: opp.areas,
    createdAt: nowIso,
    updatedAt: nowIso,
    aiWritten: false,
  };
}

export const PITCH_FLOW: Record<PitchDraft['status'], PitchDraft['status'][]> = {
  draft: ['reviewed'],
  reviewed: ['draft', 'used'],
  used: ['won', 'lost'],
  won: [],
  lost: [],
};

/** Context for the AI pitch writer: only numbers allowed in the client-facing view. */
export function pitchContext(state: AppState, o: Opportunity, view: PitchView): string {
  const c = state.clients.find((x) => x.id === o.clientId)!;
  const s = state.services.find((x) => x.id === o.serviceId)!;
  const rows = view.benchmark;
  return [
    `Client: ${c.name}. About: ${c.summary}`,
    `Recommended service: ${s.name}, ${o.parts.units} more ${s.unit}.`,
    `Expected value: ${inr(o.expectedRevenueMonthly)} a month.`,
    rows.length ? `Benchmark (${s.unit}): ${rows.map((r) => `${r.name} ${round(r.count, 1)}`).join('; ')}.` : 'No benchmark numbers may be used.',
    o.gap.expected !== null && rows.length > 1 ? `Competitor median: ${round(o.gap.expected, 1)}.` : '',
    view.quotes.length ? `What the client said: ${view.quotes.map((q) => `"${q.quote}" (${q.date})`).join(' ')}` : '',
    `Suggested angle: ${o.suggestedPitch}`,
  ]
    .filter(Boolean)
    .join('\n');
}
