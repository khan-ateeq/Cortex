// Zod schemas: every action that reaches the server is validated before the reducer runs.
import { z } from 'zod';
import { INSIGHT_TYPES } from './types';

const id = z.string().min(1).max(120);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Expected a date');
const unit = z.number().min(0).max(1);
const text = (max: number) => z.string().max(max);
const url = z.string().max(500).refine((u) => u === '' || /^https:\/\//.test(u), 'Links must start with https://');
const tri = z.enum(['yes', 'unclear', 'no']).nullable();
const platform = z.enum(['reddit', 'youtube', 'linkedin', 'x', 'instagram', 'press', 'guest_posts', 'reviews', 'ai_answers', 'maps', 'web']);

export const ReadinessS = z.object({
  budget: tri,
  decisionMaker: tri,
  relationship: z.enum(['strong', 'neutral', 'strained']).nullable(),
  deliveryPerformance: unit.nullable(),
  nextDecisionDate: date.nullable(),
});

export const TrackerMetricS = z.object({
  label: text(120).min(1),
  value: text(200),
  period: text(80).optional(),
});

export const UpsellWinS = z.object({
  id,
  amId: id,
  serviceId: id,
  serviceName: text(150).min(1),
  monthlyValue: z.number().min(0).max(1e9),
  unitsAdded: z.number().min(0).max(100000).optional(),
  date,
  note: text(500).optional(),
});

export const ClientS = z.object({
  id,
  name: text(200).min(1),
  website: url,
  industry: text(60),
  country: text(80),
  hoursPerMonth: z.number().min(0).max(744),
  amId: id,
  status: z.enum(['active', 'at_risk', 'paused']),
  summary: text(2000),
  onboardingDate: date.nullable().optional(),
  monthlyRetainer: z.number().min(0).max(1e9).optional(),
  trackerUrl: url.optional(),
  performanceNotes: text(5000).optional(),
  trackerMetrics: z.array(TrackerMetricS).max(50).optional(),
  upsellWins: z.array(UpsellWinS).max(100).optional(),
  readiness: ReadinessS,
  links: z.array(z.object({ label: text(120), url })).max(50),
  feasibility: z.record(z.string(), unit),
  demo: z.boolean(),
});

const ClientServiceS = z.object({
  id,
  clientId: id,
  serviceId: id,
  monthlyUnits: z.number().min(0).max(100000),
  deliveredMonthly: z.number().min(0).max(100000),
  monthlyFee: z.number().min(0).max(1e9).optional(),
  scopeDetails: text(300).optional(),
  upsellTarget: text(300).optional(),
  startDate: date,
  renewalDate: date.nullable(),
});
const MomS = z.object({ id, clientId: id, date, title: text(200), text: text(50000), source: z.enum(['call_assistant', 'manual']), demo: z.boolean() });
const InsightS = z.object({ id, momId: id, clientId: id, type: z.enum(INSIGHT_TYPES), serviceId: id.nullable(), quote: text(400), date, confidence: unit, resolved: z.boolean().optional() });
const CompetitorS = z.object({ id, clientId: id, name: text(200).min(1), website: url, status: z.enum(['suggested', 'approved', 'rejected']), demo: z.boolean() });
const ActivityS = z.object({ id, clientId: id, competitorId: id.nullable(), platform, monthlyCount: z.number().min(0).max(1e7), windowDays: z.number().int().min(1).max(366), sourceUrl: url.refine((u) => u !== '', 'No source, no score'), capturedAt: z.string(), quality: z.enum(['verified', 'estimated']), demo: z.boolean(), note: text(300).optional() });
const AreasS = z.object({ fit: z.number(), need: z.number(), signals: z.number(), readiness: z.number(), commercial: z.number() });
const PitchS = z.object({ id, clientId: id, serviceId: id, month: z.string().regex(/^\d{4}-\d{2}$/), status: z.literal('draft'), body: text(20000), approvedEstimates: z.literal(false), outcomeReason: z.null(), predictedChance: unit, areaSnapshot: AreasS, createdAt: z.string(), updatedAt: z.string(), aiWritten: z.boolean() });
const role = z.enum(['AM', 'Lead', 'BD', 'Admin']);
const ReportS = z.object({
  id, clientId: id, createdAt: z.string(), source: z.enum(['demo', 'ai-estimate', 'live', 'mock']), model: text(80), overview: text(1000),
  insights: z.array(text(400)).max(10),
  competitorNotes: z.array(z.object({ name: text(200), strengths: text(300), weaknesses: text(300) })).max(10),
  actions: z.array(z.object({ priority: z.enum(['High', 'Medium', 'Low']), action: text(250), platform: platform.nullable(), serviceId: id.nullable(), why: text(400) })).max(10),
  roadmap: z.array(z.object({ phase: text(80), startWeek: z.number().int().min(1).max(52), endWeek: z.number().int().min(1).max(52), milestone: text(200), deliverables: text(300), kpi: text(150) })).max(10),
  demo: z.boolean(),
});
const WeightsPatch = z
  .object({
    need: z.number().min(0).max(5), signals: z.number().min(0).max(5), readiness: z.number().min(0).max(5), fitGate: unit, fitRuleShare: unit, needGapShare: unit,
    signalNorm: z.number().min(0.1).max(20), signalWindowDays: z.number().min(1).max(730), halfLifeDays: z.number().min(1).max(730), declinedWindowDays: z.number().min(1).max(730),
    insightWeights: z.record(z.string(), z.number().min(-5).max(5)), staleCompetitorDays: z.number().min(1).max(365), staleMomDays: z.number().min(1).max(365),
  })
  .partial();

export const ActionS = z.discriminatedUnion('type', [
  z.object({ type: z.literal('client.create'), client: ClientS }),
  z.object({ type: z.literal('client.update'), clientId: id, patch: ClientS.omit({ id: true }).partial() }),
  z.object({ type: z.literal('clientService.upsert'), cs: ClientServiceS }),
  z.object({ type: z.literal('clientService.remove'), id }),
  z.object({ type: z.literal('mom.add'), mom: MomS, insights: z.array(InsightS).max(60) }),
  z.object({ type: z.literal('mom.remove'), id }),
  z.object({ type: z.literal('insight.update'), id, patch: z.object({ resolved: z.boolean(), serviceId: id.nullable(), type: z.enum(INSIGHT_TYPES) }).partial() }),
  z.object({ type: z.literal('competitor.add'), competitor: CompetitorS }),
  z.object({ type: z.literal('competitor.setStatus'), id, status: z.enum(['suggested', 'approved', 'rejected']) }),
  z.object({ type: z.literal('competitor.remove'), id }),
  z.object({ type: z.literal('activity.add'), activities: z.array(ActivityS).min(1).max(200) }),
  z.object({ type: z.literal('activity.verify'), id }),
  z.object({ type: z.literal('fit.set'), judgement: z.object({ clientId: id, serviceId: id, score: unit, reason: text(300), demo: z.boolean() }) }),
  z.object({ type: z.literal('am.update'), amId: id, patch: z.object({ name: text(120), leadId: id.nullable() }).partial() }),
  z.object({ type: z.literal('ranks.snapshot'), month: z.string().regex(/^\d{4}-\d{2}$/), ranks: z.record(z.string(), z.number().int().min(1)) }),
  z.object({ type: z.literal('user.decide'), id, status: z.enum(['approved', 'rejected']), role: role.optional() }),
  z.object({ type: z.literal('user.update'), id, patch: z.object({ role, name: text(120), status: z.enum(['pending', 'approved', 'rejected']) }).partial() }),
  z.object({ type: z.literal('report.save'), report: ReportS }),
  z.object({ type: z.literal('pitch.create'), pitch: PitchS }),
  z.object({ type: z.literal('pitch.update'), id, patch: z.object({ body: text(20000), approvedEstimates: z.boolean(), aiWritten: z.boolean() }).partial() }),
  z.object({ type: z.literal('pitch.status'), id, status: z.enum(['draft', 'reviewed', 'used', 'won', 'lost']), reason: text(500).optional() }),
  z.object({ type: z.literal('config.update'), weights: WeightsPatch.optional(), fitMatrix: z.record(z.string(), z.record(z.string(), unit)).optional() }),
  z.object({ type: z.literal('service.update'), serviceId: id, patch: z.object({ name: text(120), unitPrice: z.number().min(0).max(1e8), pricePlaceholder: z.boolean(), maxExtraUnits: z.number().min(0).max(1e5), active: z.boolean(), unit: text(120) }).partial() }),
  z.object({ type: z.literal('service.importRates'), rows: z.array(z.object({ serviceId: id, unitPrice: z.number().min(0).max(1e8) })).min(1).max(200) }),
  z.object({ type: z.literal('state.replace'), state: z.object({ schema: z.literal(1) }).passthrough() }),
]);

/** Inbound MOM from the Call Assistant (POST /api/moms). */
export const MomWebhookS = z
  .object({
    clientId: id.optional(),
    clientName: text(200).optional(),
    date: date.optional(),
    title: text(200).optional(),
    text: text(50000).min(20),
    externalId: text(200).optional(),
  })
  .refine((m) => m.clientId || m.clientName, 'clientId or clientName is required');

/** Signup form (password only on the server app). */
export const SignupS = z.object({
  email: z.string().email().max(200),
  name: z.string().min(1).max(120),
  role,
  password: z.string().min(8, 'Use at least 8 characters').max(200).optional(),
});
export const LoginS = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });
