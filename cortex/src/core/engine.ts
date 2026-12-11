// Zehen scoring engine. Pure functions: same state + same "now" = same ranking.
// Formulas follow build prompt v1.0, section "Ranking and recommendation".
import type {
  Activity,
  AppState,
  Client,
  ClientCard,
  Evidence,
  GapResult,
  InsightType,
  Opportunity,
  Platform,
  ServiceDef,
  Weights,
} from './types';
import { clamp, daysBetween, fmtDate, inr, median, mean, n2, PLATFORM_LABEL, prevMonth, round } from './util';

/* ---------- lookups ---------- */

export function latestActivity(
  state: AppState,
  clientId: string,
  competitorId: string | null,
  platform: Platform,
): Activity | null {
  let best: Activity | null = null;
  for (const a of state.activities) {
    if (a.clientId !== clientId || a.competitorId !== competitorId || a.platform !== platform) continue;
    if (!best || a.capturedAt > best.capturedAt) best = a;
  }
  return best;
}

export function clientServiceOf(state: AppState, clientId: string, serviceId: string) {
  return state.clientServices.find((cs) => cs.clientId === clientId && cs.serviceId === serviceId) ?? null;
}

/* ---------- 3. usage gap ---------- */

export function computeGap(state: AppState, client: Client, service: ServiceDef, now: Date): GapResult {
  const w = state.config.weights;
  const comps = state.competitors.filter((c) => c.clientId === client.id && c.status === 'approved');
  const rows: GapResult['rows'] = [];
  for (const c of comps) {
    const a = latestActivity(state, client.id, c.id, service.platform);
    if (a)
      rows.push({
        competitorId: c.id,
        name: c.name,
        count: a.monthlyCount,
        quality: a.quality,
        sourceUrl: a.sourceUrl,
        capturedAt: a.capturedAt,
        demo: a.demo,
      });
  }
  const expected = rows.length ? median(rows.map((r) => r.count)) : null;

  const bought = clientServiceOf(state, client.id, service.id);
  const measured = latestActivity(state, client.id, null, service.platform);
  const delivered = bought ? bought.deliveredMonthly : 0;
  const measuredCount = measured ? measured.monthlyCount : 0;
  const actual = Math.max(delivered, measuredCount);

  let clientRow: GapResult['clientRow'] = null;
  if (bought && delivered >= measuredCount) {
    clientRow = { count: delivered, quality: 'verified', sourceUrl: '', capturedAt: bought.startDate, from: 'delivered' };
  } else if (measured) {
    clientRow = {
      count: measured.monthlyCount,
      quality: measured.quality,
      sourceUrl: measured.sourceUrl,
      capturedAt: measured.capturedAt,
      from: 'measured',
    };
  }

  const gapUnits = expected === null ? null : Math.max(0, expected - actual);
  const gapScore = expected === null ? null : expected > 0 ? (gapUnits as number) / expected : 0;
  const verifiedCompetitors = rows.filter((r) => r.quality === 'verified').length;
  const stale = rows.some((r) => daysBetween(r.capturedAt, now) > w.staleCompetitorDays);

  return {
    serviceId: service.id,
    platform: service.platform,
    expected,
    actual,
    gapUnits,
    gapScore,
    rows,
    clientRow,
    verifiedCompetitors,
    lowConfidence: expected !== null && verifiedCompetitors < 2,
    stale,
    missing: expected === null,
  };
}

/* ---------- 4b. MOM problem score (part of need) ---------- */

export function momProblemScore(state: AppState, clientId: string, serviceId: string, now: Date): number {
  const w = state.config.weights;
  let s = 0;
  for (const i of state.insights) {
    if (i.clientId !== clientId || i.serviceId !== serviceId) continue;
    if (i.type !== 'problem' && i.type !== 'goal') continue;
    const age = daysBetween(i.date, now);
    if (age < 0 || age > w.signalWindowDays) continue;
    s += i.confidence;
  }
  return clamp(s);
}

/* ---------- 4c. buying signals ---------- */

export function signalsScore(state: AppState, clientId: string, serviceId: string, now: Date) {
  const w = state.config.weights;
  const items: Opportunity['parts']['signalItems'] = [];
  let sum = 0;
  for (const i of state.insights) {
    if (i.clientId !== clientId || i.serviceId !== serviceId) continue;
    const weight = w.insightWeights[i.type as InsightType];
    if (weight === undefined) continue;
    const age = daysBetween(i.date, now);
    if (age < 0 || age > w.signalWindowDays) continue;
    if (i.type === 'declined' && age > w.declinedWindowDays) continue;
    const decayed = weight * Math.pow(0.5, age / w.halfLifeDays);
    sum += decayed;
    items.push({ type: i.type, date: i.date, weight, decayed, quote: i.quote });
  }
  items.sort((a, b) => Math.abs(b.decayed) - Math.abs(a.decayed));
  return { score: clamp(sum / w.signalNorm), sum, items };
}

/* ---------- 4d. buying readiness ---------- */

const TRI = { yes: 1, unclear: 0.5, no: 0 } as const;
const REL = { strong: 1, neutral: 0.6, strained: 0.2 } as const;

export function readinessScore(state: AppState, client: Client, now: Date) {
  const r = client.readiness;
  const missing: string[] = [];

  const budget = r.budget ? TRI[r.budget] : 0.5;
  if (!r.budget) missing.push('Budget availability not confirmed');
  else if (r.budget === 'unclear') missing.push('Budget is unclear: confirm before pitching');

  const decisionMaker = r.decisionMaker ? TRI[r.decisionMaker] : 0.5;
  if (!r.decisionMaker) missing.push('Decision-maker involvement unknown');
  else if (r.decisionMaker === 'unclear') missing.push('Decision-maker unclear: confirm who signs off');

  const dates = [r.nextDecisionDate, ...state.clientServices.filter((c) => c.clientId === client.id).map((c) => c.renewalDate)]
    .filter((d): d is string => !!d)
    .map((d) => daysBetween(now, d))
    .filter((d) => d >= 0);
  const timingDays = dates.length ? Math.min(...dates) : null;
  let timing = 0.5;
  if (timingDays === null) missing.push('No upcoming renewal or decision date');
  else timing = timingDays <= 60 ? 1 : timingDays <= 120 ? 0.7 : 0.4;

  let relationship = r.relationship ? REL[r.relationship] : 0.5;
  if (!r.relationship) missing.push('Relationship status not set');
  const openComplaint = state.insights.some(
    (i) => i.clientId === client.id && i.type === 'complaint' && !i.resolved && daysBetween(i.date, now) <= 90,
  );
  if (openComplaint) relationship -= 0.2;
  if (r.deliveryPerformance !== null && r.deliveryPerformance !== undefined)
    relationship = (relationship + r.deliveryPerformance) / 2;
  relationship = clamp(relationship);

  return {
    score: mean([budget, decisionMaker, timing, relationship]),
    parts: { budget, decisionMaker, timing, relationship },
    timingDays,
    openComplaint,
    missing,
  };
}

/* ---------- full evaluation of one client x service pair ---------- */

function normWeights(w: Weights) {
  const s = w.need + w.signals + w.readiness || 1;
  return { need: w.need / s, signals: w.signals / s, readiness: w.readiness / s, normalised: Math.abs(s - 1) > 1e-6 };
}

export function evaluatePair(state: AppState, client: Client, service: ServiceDef, month: string, now: Date): Opportunity {
  const w = state.config.weights;
  const gap = computeGap(state, client, service, now);
  const bought = clientServiceOf(state, client.id, service.id);
  const pl = PLATFORM_LABEL[service.platform] ?? service.platform;

  // a. fit
  const fitRule = state.config.fitMatrix[client.industry]?.[service.id] ?? 0.5;
  const ai = state.fit.find((f) => f.clientId === client.id && f.serviceId === service.id) ?? null;
  const fullScope = !!bought && gap.gapUnits !== null && gap.gapUnits <= 0;
  const fitBlend = ai ? w.fitRuleShare * fitRule + (1 - w.fitRuleShare) * ai.score : fitRule;
  const fit = fullScope ? 0 : fitBlend;
  const gated = fit < w.fitGate;

  // b. need
  const momProblem = momProblemScore(state, client.id, service.id, now);
  const need = gap.gapScore !== null ? w.needGapShare * gap.gapScore + (1 - w.needGapShare) * momProblem : momProblem;

  // c. signals
  const sig = signalsScore(state, client.id, service.id, now);

  // d. readiness
  const rd = readinessScore(state, client, now);

  // e. commercial
  const feasibility = clamp(client.feasibility?.[service.id] ?? 1);
  const unitsEstimated = gap.gapUnits === null;
  const units = Math.round(unitsEstimated ? service.maxExtraUnits / 2 : Math.min(gap.gapUnits as number, service.maxExtraUnits));
  const revenue = service.unitPrice * units * feasibility;

  const nw = normWeights(w);
  const chance = fit * (nw.need * need + nw.signals * sig.score + nw.readiness * rd.score);
  const opportunityScore = Math.round(100 * chance);
  const priority = revenue * chance;

  // missing information
  const missingInfo = [...rd.missing];
  if (gap.missing) missingInfo.push(`No competitor benchmark for ${pl}`);
  else if (gap.lowConfidence) missingInfo.push(`Benchmark has fewer than 2 verified competitor counts on ${pl}`);
  if (gap.stale) missingInfo.push(`Competitor data older than ${w.staleCompetitorDays} days`);
  const lastMom = state.moms.filter((m) => m.clientId === client.id).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!lastMom || daysBetween(lastMom.date, now) > w.staleMomDays) missingInfo.push(`No MOM in the last ${w.staleMomDays} days`);
  if (!ai) missingInfo.push('AI fit check not run');
  if (unitsEstimated) missingInfo.push('Quantity is estimated (no benchmark)');
  if (service.pricePlaceholder) missingInfo.push('Unit price is a placeholder');

  const core = missingInfo.filter((m) => !m.startsWith('Unit price')).length;
  let confidence: Opportunity['confidence'] = core === 0 ? 'high' : core <= 2 ? 'medium' : 'low';
  if (gap.missing && unitsEstimated) confidence = 'low';

  // evidence
  const evidence: Evidence[] = [];
  if (gap.expected !== null) {
    evidence.push({
      text: `Competitors run a median of ${round(gap.expected, 1)} ${service.unit} on ${pl}; ${client.name} is at ${round(gap.actual, 1)}.`,
      kind: 'source',
      href: gap.rows[0]?.sourceUrl,
      quality: gap.verifiedCompetitors >= 2 ? 'verified' : 'estimated',
    });
    for (const r of gap.rows.slice(0, 3))
      evidence.push({
        text: `${r.name}: ${round(r.count, 1)} on ${pl} (${r.quality}, ${fmtDate(r.capturedAt)})`,
        kind: 'source',
        href: r.sourceUrl,
        date: r.capturedAt,
        quality: r.quality,
      });
  }
  for (const s of sig.items.filter((s) => s.decayed > 0).slice(0, 3))
    evidence.push({ text: `“${s.quote}”`, kind: 'mom', date: s.date });
  const decl = sig.items.find((s) => s.type === 'declined');
  if (decl) evidence.push({ text: `Declined before: “${decl.quote}”`, kind: 'mom', date: decl.date });
  if (bought)
    evidence.push({
      text: `Buys ${bought.monthlyUnits} ${service.unit} today${bought.renewalDate ? `, renewal ${fmtDate(bought.renewalDate)}` : ''}.`,
      kind: 'contract',
      date: bought.startDate,
    });
  if (rd.openComplaint) evidence.push({ text: 'Open complaint on record: resolve before pitching.', kind: 'mom' });

  // suggested pitch (deterministic template; AI can rewrite it in the pitch editor)
  const problemQuote = state.insights
    .filter((i) => i.clientId === client.id && i.serviceId === service.id && (i.type === 'problem' || i.type === 'goal' || i.type === 'request'))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const parts: string[] = [];
  if (gap.expected !== null && gap.gapUnits !== null && gap.gapUnits > 0)
    parts.push(
      `${client.name}'s competitors average ${round(gap.expected, 1)} ${service.unit} on ${pl}, while ${client.name} is at ${round(gap.actual, 1)}.`,
    );
  else parts.push(`${client.name} has room to grow on ${pl}.`);
  if (problemQuote) parts.push(`In the ${fmtDate(problemQuote.date)} call they said: “${problemQuote.quote}”`);
  parts.push(
    bought
      ? `Propose expanding ${service.name} from ${bought.monthlyUnits} to ${bought.monthlyUnits + units} ${service.unit}${rd.timingDays !== null && rd.timingDays <= 60 ? ', ahead of the renewal' : ''}.`
      : `Propose ${service.name} at ${units} ${service.unit} to close the gap.`,
  );
  const suggestedPitch = parts.join(' ');

  // arithmetic, shown in the UI ("show the maths")
  const math: string[] = [];
  if (gap.expected !== null) {
    math.push(`expected = median(${gap.rows.map((r) => round(r.count, 1)).join(', ')}) = ${round(gap.expected, 1)}`);
    math.push(
      `gap_units = max(0, ${round(gap.expected, 1)} − ${round(gap.actual, 1)}) = ${round(gap.gapUnits as number, 1)};  gap_score = ${n2(gap.gapScore as number)}`,
    );
  } else math.push('expected = unknown (no approved competitor counts)');
  math.push(
    fullScope
      ? 'fit = 0 (already bought at full scope)'
      : ai
        ? `fit = ${w.fitRuleShare} × ${n2(fitRule)} (rule) + ${round(1 - w.fitRuleShare)} × ${n2(ai.score)} (AI) = ${n2(fit)}`
        : `fit = ${n2(fitRule)} (rule only, AI check not run)`,
  );
  math.push(
    gap.gapScore !== null
      ? `need = ${w.needGapShare} × ${n2(gap.gapScore)} + ${round(1 - w.needGapShare)} × ${n2(momProblem)} = ${n2(need)}`
      : `need = ${n2(momProblem)} (MOM problems only, no benchmark)`,
  );
  math.push(
    `signals = clamp((${sig.items.map((s) => `${n2(s.weight)}×${n2(Math.pow(0.5, daysBetween(s.date, now) / w.halfLifeDays))}`).join(' + ') || '0'}) / ${w.signalNorm}) = ${n2(sig.score)}`,
  );
  math.push(
    `readiness = mean(budget ${n2(rd.parts.budget)}, decision-maker ${n2(rd.parts.decisionMaker)}, timing ${n2(rd.parts.timing)}, relationship ${n2(rd.parts.relationship)}) = ${n2(rd.score)}`,
  );
  math.push(
    `chance_of_yes = ${n2(fit)} × (${n2(nw.need)}×${n2(need)} + ${n2(nw.signals)}×${n2(sig.score)} + ${n2(nw.readiness)}×${n2(rd.score)}) = ${n2(chance)}${nw.normalised ? '  (weights normalised to sum to 1)' : ''}`,
  );
  math.push(
    `revenue = ${inr(service.unitPrice)} × ${units}${unitsEstimated ? ' (estimated)' : ''} × feasibility ${n2(feasibility)} = ${inr(revenue)} / month`,
  );
  math.push(`priority = ${inr(revenue)} × ${n2(chance)} = ${Math.round(priority).toLocaleString('en-IN')}`);

  return {
    key: `${client.id}:${service.id}`,
    clientId: client.id,
    serviceId: service.id,
    month,
    areas: { fit, need, signals: sig.score, readiness: rd.score, commercial: revenue },
    parts: {
      fitRule,
      fitAI: ai ? ai.score : null,
      fitAIReason: ai ? ai.reason : null,
      fullScope,
      momProblem,
      signalItems: sig.items,
      readinessParts: rd.parts,
      timingDays: rd.timingDays,
      units,
      unitsEstimated,
      feasibility,
    },
    gap,
    chanceOfYes: chance,
    opportunityScore,
    expectedRevenueMonthly: revenue,
    expectedRevenueAnnual: revenue * 12,
    priority,
    confidence,
    missingInfo,
    evidence,
    suggestedPitch,
    gated,
    math,
  };
}

/** An opportunity can be ranked when it passes the fit gate and adds at least one unit. */
export const isEligible = (o: Opportunity) => !o.gated && o.parts.units > 0 && o.priority > 0;

export function compareOpps(a: Opportunity, b: Opportunity) {
  return b.priority - a.priority || b.opportunityScore - a.opportunityScore || a.key.localeCompare(b.key);
}

/** Evaluate every client x active service pair and rank clients by their best opportunity. */
export function rankClients(state: AppState, month: string, now: Date): { cards: ClientCard[]; all: Opportunity[] } {
  const services = state.services.filter((s) => s.active);
  const all: Opportunity[] = [];
  const perClient = new Map<string, Opportunity[]>();
  for (const c of state.clients) {
    const list = services.map((s) => evaluatePair(state, c, s, month, now));
    all.push(...list);
    perClient.set(c.id, list);
  }
  const prev = state.rankHistory[prevMonth(month)] ?? {};
  const cards: ClientCard[] = state.clients.map((client) => {
    const eligible = (perClient.get(client.id) ?? []).filter(isEligible).sort(compareOpps);
    return { rank: 0, client, best: eligible[0] ?? null, others: eligible.slice(1), previousRank: prev[client.id] ?? null };
  });
  cards.sort((a, b) => {
    if (!a.best && !b.best) return a.client.name.localeCompare(b.client.name);
    if (!a.best) return 1;
    if (!b.best) return -1;
    return compareOpps(a.best, b.best);
  });
  cards.forEach((c, i) => (c.rank = i + 1));
  return { cards, all };
}

export function ranksOf(cards: ClientCard[]): Record<string, number> {
  return Object.fromEntries(cards.filter((c) => c.best).map((c) => [c.client.id, c.rank]));
}
