// Shared domain types for the Cortex.
// Used by the scoring engine, the Next.js server and the artifact demo.

export type Platform =
  | 'reddit'
  | 'youtube'
  | 'linkedin'
  | 'x'
  | 'instagram'
  | 'press'
  | 'guest_posts'
  | 'reviews'
  | 'ai_answers'
  | 'maps'
  | 'web';

export type Quality = 'verified' | 'estimated';
export type Tri = 'yes' | 'unclear' | 'no';
export type Relationship = 'strong' | 'neutral' | 'strained';
export type Role = 'AM' | 'Lead' | 'BD' | 'Admin';

export const INSIGHT_TYPES = [
  'request',
  'question',
  'pricing_question',
  'problem',
  'goal',
  'complaint',
  'praise',
  'budget_hint',
  'decision_maker',
  'renewal_talk',
  'declined',
  'considered',
] as const;
export type InsightType = (typeof INSIGHT_TYPES)[number];

export interface ServiceDef {
  id: string;
  name: string;
  brand: string; // O+ve, Reddify, Scrub, add-on
  platform: Platform;
  unit: string; // what one unit of activity is, per month
  unitPrice: number; // INR per unit per month
  pricePlaceholder: boolean; // true until a real rate card is imported
  maxExtraUnits: number;
  isAddon: boolean;
  active: boolean;
}

export interface AM {
  id: string;
  name: string;
  email: string;
  role: Role;
  leadId: string | null;
  demo: boolean;
}

export interface Readiness {
  budget: Tri | null;
  decisionMaker: Tri | null;
  relationship: Relationship | null;
  deliveryPerformance: number | null; // 0..1, optional
  nextDecisionDate: string | null; // ISO date
}

export interface TrackerMetric {
  label: string;
  value: string;
  period?: string;
}

export interface UpsellWin {
  id: string;
  amId: string;
  serviceId: string;
  serviceName: string;
  monthlyValue: number; // INR/mo added
  unitsAdded?: number;
  date: string; // ISO date
  note?: string;
}

export interface Client {
  id: string;
  name: string;
  website: string;
  industry: string; // key into config.fitMatrix
  country: string;
  hoursPerMonth: number; // hours the AM spends on this client each month (bandwidth tracker)
  amId: string;
  status: 'active' | 'at_risk' | 'paused';
  summary: string;
  onboardingDate?: string | null; // ISO date
  monthlyRetainer?: number; // current monthly retainer/charges in INR (explicit override or fallback)
  trackerUrl?: string; // linked Excel / Google Sheet tracker URL
  performanceNotes?: string; // performance insights summary (manual or from tracker)
  trackerMetrics?: TrackerMetric[]; // key metrics imported from Excel/CSV tracker
  upsellWins?: UpsellWin[]; // closed upsells recorded for AM performance tracking
  readiness: Readiness;
  links: { label: string; url: string }[];
  feasibility: Record<string, number>; // serviceId -> 0..1, default 1
  demo: boolean;
}

export interface ClientService {
  id: string;
  clientId: string;
  serviceId: string;
  monthlyUnits: number; // contracted units per month
  deliveredMonthly: number; // activity delivered by us per month, same unit
  monthlyFee?: number; // current monthly retainer/charge in INR for this service
  scopeDetails?: string; // e.g. "15 Reddit threads + 15 comments / month"
  upsellTarget?: string; // e.g. "Upselling +20 threads & comments"
  startDate: string;
  renewalDate: string | null;
}

export interface Mom {
  id: string;
  clientId: string;
  date: string;
  title: string;
  text: string;
  source: 'call_assistant' | 'manual';
  demo: boolean;
}

export interface MomInsight {
  id: string;
  momId: string;
  clientId: string;
  type: InsightType;
  serviceId: string | null;
  quote: string; // verbatim, max 25 words
  date: string;
  confidence: number; // 0..1
  resolved?: boolean; // for complaints
}

export interface Competitor {
  id: string;
  clientId: string;
  name: string;
  website: string;
  status: 'suggested' | 'approved' | 'rejected';
  demo: boolean;
}

/** One measured count. competitorId null means the client itself. */
export interface Activity {
  id: string;
  clientId: string;
  competitorId: string | null;
  platform: Platform;
  monthlyCount: number; // monthly average over the window
  windowDays: number;
  sourceUrl: string;
  capturedAt: string;
  quality: Quality;
  demo: boolean;
  note?: string;
}

export interface FitJudgement {
  clientId: string;
  serviceId: string;
  score: number; // 0..1
  reason: string;
  demo: boolean;
}

export interface Weights {
  need: number;
  signals: number;
  readiness: number;
  fitGate: number;
  fitRuleShare: number; // share of rule score in fit (rest is AI judgement)
  needGapShare: number; // share of gap in need (rest is MOM problems)
  signalNorm: number; // divisor before clamping signals
  signalWindowDays: number;
  halfLifeDays: number;
  declinedWindowDays: number;
  insightWeights: Partial<Record<InsightType, number>>;
  staleCompetitorDays: number;
  staleMomDays: number;
}

export interface Config {
  version: number;
  updatedAt: string;
  updatedBy: string;
  weights: Weights;
  fitMatrix: Record<string, Record<string, number>>; // industry -> serviceId -> 0..1
}

export type PitchStatus = 'draft' | 'reviewed' | 'used' | 'won' | 'lost';

export interface PitchDraft {
  id: string;
  clientId: string;
  serviceId: string;
  month: string; // YYYY-MM
  status: PitchStatus;
  body: string; // editable narrative (markdown-ish plain text)
  approvedEstimates: boolean;
  outcomeReason: string | null;
  predictedChance: number;
  areaSnapshot: AreaScores;
  createdAt: string;
  updatedAt: string;
  aiWritten: boolean;
}

export type UserStatus = 'pending' | 'approved' | 'rejected';

/** A Cortex account. passwordHash only exists on the server and is never sent to a browser. */
export interface UserAccount {
  id: string;
  email: string;
  name: string;
  role: Role; // the role asked for at signup, or set by the Admin
  status: UserStatus;
  amId: string | null; // linked AM record for AM and Lead accounts
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  passwordHash?: string;
  demo: boolean;
}

export interface ReportAction {
  priority: 'High' | 'Medium' | 'Low';
  action: string;
  platform: Platform | null;
  serviceId: string | null;
  why: string;
}
export interface RoadmapPhase {
  phase: string;
  startWeek: number;
  endWeek: number;
  milestone: string;
  deliverables: string;
  kpi: string;
}

/** The research agent's written part of a client audit. Numbers come from the live data, not from here. */
export interface ResearchReport {
  id: string;
  clientId: string;
  createdAt: string;
  source: 'demo' | 'ai-estimate' | 'live' | 'mock';
  model: string;
  overview: string;
  insights: string[];
  competitorNotes: { name: string; strengths: string; weaknesses: string }[];
  actions: ReportAction[];
  roadmap: RoadmapPhase[];
  demo: boolean;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface AppState {
  schema: 1;
  services: ServiceDef[];
  ams: AM[];
  clients: Client[];
  clientServices: ClientService[];
  moms: Mom[];
  insights: MomInsight[];
  competitors: Competitor[];
  activities: Activity[];
  fit: FitJudgement[];
  config: Config;
  configHistory: Config[];
  pitches: PitchDraft[];
  users: UserAccount[];
  reports: ResearchReport[];
  rankHistory: Record<string, Record<string, number>>; // month -> clientId -> rank
  audit: AuditEntry[];
}

export interface AreaScores {
  fit: number;
  need: number;
  signals: number;
  readiness: number;
  commercial: number; // expected monthly revenue, INR
}

export interface Evidence {
  text: string;
  kind: 'mom' | 'source' | 'contract' | 'rule';
  href?: string;
  date?: string;
  quality?: Quality;
}

export interface GapResult {
  serviceId: string;
  platform: Platform;
  expected: number | null;
  actual: number;
  gapUnits: number | null;
  gapScore: number | null;
  rows: {
    competitorId: string;
    name: string;
    count: number;
    quality: Quality;
    sourceUrl: string;
    capturedAt: string;
    demo: boolean;
  }[];
  clientRow: { count: number; quality: Quality; sourceUrl: string; capturedAt: string; from: 'delivered' | 'measured' } | null;
  verifiedCompetitors: number;
  lowConfidence: boolean;
  stale: boolean;
  missing: boolean;
}

export interface Opportunity {
  key: string; // clientId:serviceId
  clientId: string;
  serviceId: string;
  month: string;
  areas: AreaScores;
  parts: {
    fitRule: number;
    fitAI: number | null;
    fitAIReason: string | null;
    fullScope: boolean;
    momProblem: number;
    signalItems: { type: InsightType; date: string; weight: number; decayed: number; quote: string }[];
    readinessParts: { budget: number; decisionMaker: number; timing: number; relationship: number };
    timingDays: number | null;
    units: number;
    unitsEstimated: boolean;
    feasibility: number;
  };
  gap: GapResult;
  chanceOfYes: number;
  opportunityScore: number;
  expectedRevenueMonthly: number;
  expectedRevenueAnnual: number;
  priority: number;
  confidence: 'high' | 'medium' | 'low';
  missingInfo: string[];
  evidence: Evidence[];
  suggestedPitch: string;
  gated: boolean; // removed from ranking by the fit gate
  math: string[]; // human-readable arithmetic lines
}

export interface ClientCard {
  rank: number;
  client: Client;
  best: Opportunity | null;
  others: Opportunity[];
  previousRank: number | null;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  amId: string | null;
}
