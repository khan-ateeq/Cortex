import { describe, expect, it } from 'vitest';
import { answerLocally, buildAssistantContext } from '../src/core/assistant';
import { clientRetainer, totalRetainer } from '../src/core/util';
import { makeSeed } from '../src/core/seed';
import { computeGap, evaluatePair, rankClients, readinessScore, signalsScore, momProblemScore } from '../src/core/engine';
import { pitchView, newPitch } from '../src/core/pitch';
import { applyAction, ActionError, parseRateCsv } from '../src/core/actions';
import { canPerform, filterStateFor } from '../src/core/access';
import { calibrate } from '../src/core/calibration';
import type { AppState } from '../src/core/types';
import { addDays, isoDate, monthKey } from '../src/core/util';

const NOW = new Date('2026-12-10T08:00:00Z');
const MONTH = monthKey(NOW);
const fresh = (): AppState => makeSeed(NOW);
const svc = (s: AppState, id: string) => s.services.find((x) => x.id === id)!;
const cli = (s: AppState, id: string) => s.clients.find((x) => x.id === id)!;

describe('usage gap', () => {
  it('uses the median of approved competitors and the larger of delivered or measured', () => {
    const s = fresh();
    const g = computeGap(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), NOW);
    expect(g.expected).toBe(120); // median(140, 120, 95)
    expect(g.actual).toBe(34); // measured 34 > delivered 30
    expect(g.gapUnits).toBe(86);
    expect(g.gapScore).toBeCloseTo(86 / 120);
    expect(g.lowConfidence).toBe(false);
  });

  it('ignores suggested or rejected competitors', () => {
    const s = fresh();
    s.activities.push({ ...s.activities[0], id: 'x', competitorId: 'co_sugg_fin', monthlyCount: 10_000 });
    expect(computeGap(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), NOW).expected).toBe(120);
  });

  it('flags missing when no competitor counts exist', () => {
    const s = fresh();
    const g = computeGap(s, cli(s, 'cl_fintrail'), svc(s, 'x'), NOW);
    expect(g.missing).toBe(true);
    expect(g.gapScore).toBeNull();
  });

  it('flags low confidence with fewer than 2 verified counts', () => {
    const s = fresh();
    const g = computeGap(s, cli(s, 'cl_littlenest'), svc(s, 'instagram'), NOW);
    expect(g.verifiedCompetitors).toBe(0);
    expect(g.lowConfidence).toBe(true);
  });

  it('never goes negative', () => {
    const s = fresh();
    const cs = s.clientServices.find((c) => c.id === 'cs_f2')!;
    cs.deliveredMonthly = 500;
    const g = computeGap(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), NOW);
    expect(g.gapUnits).toBe(0);
    expect(g.gapScore).toBe(0);
  });
});

describe('five areas', () => {
  it('fit blends rule and AI 50/50 and gates below 0.3', () => {
    const s = fresh();
    const o = evaluatePair(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), MONTH, NOW);
    expect(o.areas.fit).toBeCloseTo(0.5 * 0.9 + 0.5 * 0.9);
    const footfall = evaluatePair(s, cli(s, 'cl_forgeline'), svc(s, 'footfall'), MONTH, NOW);
    expect(footfall.areas.fit).toBeCloseTo(0.1);
    expect(footfall.gated).toBe(true);
  });

  it('fit is 0 when already bought at full scope', () => {
    const s = fresh();
    s.clientServices.find((c) => c.id === 'cs_f2')!.deliveredMonthly = 500;
    const o = evaluatePair(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), MONTH, NOW);
    expect(o.parts.fullScope).toBe(true);
    expect(o.areas.fit).toBe(0);
    expect(o.gated).toBe(true);
  });

  it('need = 0.7 gap + 0.3 MOM problems, or MOM problems alone with no benchmark', () => {
    const s = fresh();
    const o = evaluatePair(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), MONTH, NOW);
    expect(o.areas.need).toBeCloseTo(0.7 * (86 / 120) + 0.3 * 0.9);
    const noBench = evaluatePair(s, cli(s, 'cl_forgeline'), svc(s, 'x'), MONTH, NOW);
    expect(noBench.areas.need).toBeCloseTo(momProblemScore(s, 'cl_forgeline', 'x', NOW));
    expect(noBench.missingInfo.some((m) => m.startsWith('No competitor benchmark'))).toBe(true);
  });

  it('signals decay with a 60-day half-life and clamp to 1', () => {
    const s = fresh();
    s.insights = [
      { id: 'a', momId: 'm', clientId: 'cl_fintrail', type: 'request', serviceId: 'x', quote: 'q', date: isoDate(addDays(NOW, -60)), confidence: 1 },
    ];
    expect(signalsScore(s, 'cl_fintrail', 'x', NOW).score).toBeCloseTo(0.5 / 1.5);
    s.insights.push(...[1, 2, 3].map((k) => ({ ...s.insights[0], id: `b${k}`, date: isoDate(NOW) })));
    expect(signalsScore(s, 'cl_fintrail', 'x', NOW).score).toBe(1);
  });

  it('a recent decline pulls signals down; an old decline (over 90 days) is ignored', () => {
    const s = fresh();
    const base = { momId: 'm', clientId: 'cl_fintrail', serviceId: 'x', quote: 'q', confidence: 1 };
    s.insights = [
      { ...base, id: 'r', type: 'request', date: isoDate(NOW) },
      { ...base, id: 'd', type: 'declined', date: isoDate(addDays(NOW, -10)) },
    ];
    const withDecline = signalsScore(s, 'cl_fintrail', 'x', NOW);
    expect(withDecline.sum).toBeLessThan(1);
    s.insights[1].date = isoDate(addDays(NOW, -100));
    expect(signalsScore(s, 'cl_fintrail', 'x', NOW).sum).toBeCloseTo(1);
  });

  it('readiness averages four parts with unknowns at 0.5', () => {
    const s = fresh();
    const c = cli(s, 'cl_fintrail');
    const r = readinessScore(s, c, NOW);
    // budget 1, dm 1, renewal in 25 days -> 1, relationship (1 + 0.85)/2
    expect(r.score).toBeCloseTo((1 + 1 + 1 + 0.925) / 4);
    c.readiness = { budget: null, decisionMaker: null, relationship: null, deliveryPerformance: null, nextDecisionDate: null };
    s.clientServices = s.clientServices.filter((x) => x.clientId !== c.id);
    const u = readinessScore(s, c, NOW);
    expect(u.score).toBeCloseTo(0.5);
    expect(u.missing.length).toBe(4);
  });

  it('an open complaint lowers relationship by 0.2', () => {
    const s = fresh();
    const r = readinessScore(s, cli(s, 'cl_learnleap'), NOW);
    expect(r.openComplaint).toBe(true);
    expect(r.parts.relationship).toBeCloseTo((0.2 - 0.2 + 0.5) / 2);
  });

  it('commercial = unit price x min(gap, max extra) x feasibility; priority = revenue x chance', () => {
    const s = fresh();
    cli(s, 'cl_fintrail').feasibility = { reddify: 0.5 };
    const o = evaluatePair(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), MONTH, NOW);
    expect(o.parts.units).toBe(80); // min(86, 80)
    expect(o.expectedRevenueMonthly).toBe(600 * 80 * 0.5);
    expect(o.priority).toBeCloseTo(o.expectedRevenueMonthly * o.chanceOfYes);
    const w = s.config.weights;
    expect(o.chanceOfYes).toBeCloseTo(o.areas.fit * (w.need * o.areas.need + w.signals * o.areas.signals + w.readiness * o.areas.readiness));
    expect(o.opportunityScore).toBe(Math.round(100 * o.chanceOfYes));
  });
});

describe('client ranking', () => {
  it('gives every DEMO client a different rank with a recommended service, evidence and pitch', () => {
    const s = fresh();
    const { cards } = rankClients(s, MONTH, NOW);
    expect(cards.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(cards.map((c) => c.client.id)).size).toBe(5);
    for (const c of cards) {
      expect(c.best).not.toBeNull();
      expect(c.best!.evidence.length).toBeGreaterThan(0);
      expect(c.best!.suggestedPitch.length).toBeGreaterThan(20);
    }
    for (let i = 1; i < cards.length; i++) expect(cards[i - 1].best!.priority).toBeGreaterThanOrEqual(cards[i].best!.priority);
  });

  it('moves a client up when a buying signal arrives', () => {
    const s = fresh();
    const before = rankClients(s, MONTH, NOW).cards.find((c) => c.client.id === 'cl_carewell')!.rank;
    cli(s, 'cl_carewell').readiness.decisionMaker = 'yes';
    s.clientServices.push({ id: 'cs_x', clientId: 'cl_carewell', serviceId: 'footfall', monthlyUnits: 5, deliveredMonthly: 5, startDate: isoDate(NOW), renewalDate: null });
    s.services.find((x) => x.id === 'footfall')!.unitPrice = 5000;
    const after = rankClients(s, MONTH, NOW).cards.find((c) => c.client.id === 'cl_carewell')!.rank;
    expect(after).toBeLessThan(before);
  });
});

describe('pitch guard and status flow', () => {
  it('hides estimated numbers until the AM approves them', () => {
    const s = fresh();
    const o = evaluatePair(s, cli(s, 'cl_littlenest'), svc(s, 'instagram'), MONTH, NOW);
    const hidden = pitchView(s, o, false);
    expect(hidden.benchmark.every((r) => r.quality === 'verified')).toBe(true);
    expect(hidden.hiddenEstimated).toBe(4);
    expect(pitchView(s, o, true).benchmark.length).toBe(4);
  });

  it('follows Draft > Reviewed > Used > Won/Lost and requires a reason', () => {
    let s = fresh();
    const o = evaluatePair(s, cli(s, 'cl_fintrail'), svc(s, 'reddify'), MONTH, NOW);
    s = applyAction(s, { type: 'pitch.create', pitch: newPitch(s, o, NOW.toISOString(), 'p1') }, 'tester', NOW.toISOString());
    expect(() => applyAction(s, { type: 'pitch.status', id: 'p1', status: 'won', reason: 'x' }, 't', NOW.toISOString())).toThrow(ActionError);
    s = applyAction(s, { type: 'pitch.status', id: 'p1', status: 'reviewed' }, 't', NOW.toISOString());
    s = applyAction(s, { type: 'pitch.status', id: 'p1', status: 'used' }, 't', NOW.toISOString());
    expect(() => applyAction(s, { type: 'pitch.status', id: 'p1', status: 'won' }, 't', NOW.toISOString())).toThrow(/reason/);
    s = applyAction(s, { type: 'pitch.status', id: 'p1', status: 'won', reason: 'Signed' }, 't', NOW.toISOString());
    expect(s.pitches[0].status).toBe('won');
    expect(s.audit.filter((a) => a.action === 'pitch.status').length).toBe(3);
  });
});

describe('config, rate card, access and calibration', () => {
  it('versions every config change and keeps history', () => {
    let s = fresh();
    s = applyAction(s, { type: 'config.update', weights: { need: 0.5 } }, 'admin', NOW.toISOString());
    expect(s.config.version).toBe(2);
    expect(s.configHistory[0].version).toBe(1);
    expect(s.config.weights.signals).toBe(0.35);
  });

  it('imports a rate card CSV and clears the placeholder flag', () => {
    let s = fresh();
    const { rows, errors } = parseRateCsv('service_id,unit_price\nreddify,750\nnope,5\nyoutube,abc', s.services);
    expect(rows).toEqual([{ serviceId: 'reddify', unitPrice: 750 }]);
    expect(errors.length).toBe(2);
    s = applyAction(s, { type: 'service.importRates', rows }, 'admin', NOW.toISOString());
    expect(svc(s, 'reddify')).toMatchObject({ unitPrice: 750, pricePlaceholder: false });
  });

  it('AMs only touch their own clients; BD can add/edit client data but cannot change Admin config', () => {
    const s = fresh();
    const riya = { id: 'u1', name: 'Riya', email: 'r', role: 'AM' as const, amId: 'am_riya' };
    const bd = { id: 'u2', name: 'B', email: 'b', role: 'BD' as const, amId: null };
    const upd = (clientId: string) => ({ type: 'client.update' as const, clientId, patch: { status: 'paused' as const } });
    expect(canPerform(s, riya, upd('cl_fintrail')).ok).toBe(true);
    expect(canPerform(s, riya, upd('cl_learnleap')).ok).toBe(false);
    expect(canPerform(s, riya, { type: 'config.update', weights: {} }).ok).toBe(false);
    expect(canPerform(s, bd, upd('cl_fintrail')).ok).toBe(true);
    expect(canPerform(s, bd, { type: 'config.update', weights: {} }).ok).toBe(false);
    expect(filterStateFor(s, riya).clients.length).toBe(3);
    expect(filterStateFor(s, bd).clients.length).toBe(5);
  });

  it('computes client and portfolio monthly retainers and scopes AI Assistant by role', () => {
    const s = fresh();
    const admin = { id: 'u0', name: 'Admin', email: 'a', role: 'Admin' as const, amId: null };
    const riya = { id: 'u1', name: 'Riya Kapoor', email: 'r', role: 'AM' as const, amId: 'am_riya' };
    expect(clientRetainer(cli(s, 'cl_fintrail'), s.clientServices)).toBe(145000);
    expect(totalRetainer(s.clients, s.clientServices)).toBe(495000);
    const amCtx = buildAssistantContext(s, riya, NOW);
    expect(amCtx).toContain('Fintrail Money');
    expect(amCtx).not.toContain('LearnLeap Academy');
    const adminAns = answerLocally(s, admin, 'What is our total monthly revenue?', NOW);
    expect(adminAns).toContain('₹4,95,000');
    const amAns = answerLocally(s, riya, 'What is my total monthly revenue?', NOW);
    expect(amAns).toContain('₹3,40,000');
  });

  it('waits for enough outcomes, then suggests weights that sum to 1', () => {
    let s = fresh();
    expect(calibrate(s).suggested).toBeNull();
    const { all } = rankClients(s, MONTH, NOW);
    all.filter((o) => !o.gated).slice(0, 6).forEach((o, k) => {
      const p = { ...newPitch(s, o, NOW.toISOString(), `p${k}`), status: (k % 2 ? 'lost' : 'won') as 'won' | 'lost', outcomeReason: 'x' };
      s = { ...s, pitches: [...s.pitches, p] };
    });
    const r = calibrate(s);
    expect(r.n).toBe(6);
    const sw = r.suggested!;
    expect(sw.need + sw.signals + sw.readiness).toBeCloseTo(1, 1);
  });
});
