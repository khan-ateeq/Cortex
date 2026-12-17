// Every change to the data goes through one reducer, used by the server and by the artifact.
import type {
  Activity,
  AM,
  AppState,
  Client,
  ClientService,
  Competitor,
  Config,
  FitJudgement,
  Mom,
  MomInsight,
  PitchDraft,
  PitchStatus,
  ResearchReport,
  Role,
  ServiceDef,
  UserAccount,
  Weights,
} from './types';
import { PITCH_FLOW } from './pitch';
import { uid } from './util';

export type Action =
  | { type: 'client.create'; client: Client }
  | { type: 'client.update'; clientId: string; patch: Partial<Omit<Client, 'id'>> }
  | { type: 'clientService.upsert'; cs: ClientService }
  | { type: 'clientService.remove'; id: string }
  | { type: 'mom.add'; mom: Mom; insights: MomInsight[] }
  | { type: 'mom.remove'; id: string }
  | { type: 'insight.update'; id: string; patch: Partial<Pick<MomInsight, 'resolved' | 'serviceId' | 'type'>> }
  | { type: 'competitor.add'; competitor: Competitor }
  | { type: 'competitor.setStatus'; id: string; status: Competitor['status'] }
  | { type: 'competitor.remove'; id: string }
  | { type: 'activity.add'; activities: Activity[] }
  | { type: 'activity.verify'; id: string }
  | { type: 'fit.set'; judgement: FitJudgement }
  | { type: 'am.update'; amId: string; patch: Partial<Pick<AM, 'name' | 'leadId'>> }
  | { type: 'ranks.snapshot'; month: string; ranks: Record<string, number> }
  | { type: 'user.signup'; user: UserAccount }
  | { type: 'user.decide'; id: string; status: 'approved' | 'rejected'; role?: Role }
  | { type: 'user.update'; id: string; patch: Partial<Pick<UserAccount, 'role' | 'name' | 'status'>> }
  | { type: 'report.save'; report: ResearchReport }
  | { type: 'pitch.create'; pitch: PitchDraft }
  | { type: 'pitch.update'; id: string; patch: Partial<Pick<PitchDraft, 'body' | 'approvedEstimates' | 'aiWritten'>> }
  | { type: 'pitch.status'; id: string; status: PitchStatus; reason?: string }
  | { type: 'config.update'; weights?: Partial<Weights>; fitMatrix?: Config['fitMatrix'] }
  | { type: 'service.update'; serviceId: string; patch: Partial<Omit<ServiceDef, 'id'>> }
  | { type: 'service.importRates'; rows: { serviceId: string; unitPrice: number }[] }
  | { type: 'state.replace'; state: AppState };

export class ActionError extends Error {}

/** Which client an action touches (for role checks). null = not client-scoped. */
export function actionClientId(state: AppState, a: Action): string | null {
  switch (a.type) {
    case 'client.create':
      return a.client.id;
    case 'client.update':
      return a.clientId;
    case 'clientService.upsert':
      return a.cs.clientId;
    case 'clientService.remove':
      return state.clientServices.find((x) => x.id === a.id)?.clientId ?? null;
    case 'mom.add':
      return a.mom.clientId;
    case 'mom.remove':
      return state.moms.find((x) => x.id === a.id)?.clientId ?? null;
    case 'insight.update':
      return state.insights.find((x) => x.id === a.id)?.clientId ?? null;
    case 'competitor.add':
      return a.competitor.clientId;
    case 'competitor.setStatus':
    case 'competitor.remove':
      return state.competitors.find((x) => x.id === a.id)?.clientId ?? null;
    case 'activity.add':
      return a.activities[0]?.clientId ?? null;
    case 'activity.verify':
      return state.activities.find((x) => x.id === a.id)?.clientId ?? null;
    case 'fit.set':
      return a.judgement.clientId;
    case 'pitch.create':
      return a.pitch.clientId;
    case 'report.save':
      return a.report.clientId;
    case 'pitch.update':
    case 'pitch.status':
      return state.pitches.find((x) => x.id === a.id)?.clientId ?? null;
    default:
      return null;
  }
}

const upd = <T extends { id: string }>(list: T[], id: string, f: (x: T) => T): T[] => {
  if (!list.some((x) => x.id === id)) throw new ActionError(`Not found: ${id}`);
  return list.map((x) => (x.id === id ? f(x) : x));
};

export function applyAction(state: AppState, a: Action, actor: string, nowIso: string): AppState {
  const audit = (action: string, detail: string) => [
    { id: uid('au'), at: nowIso, actor, action, detail },
    ...state.audit,
  ].slice(0, 500);

  switch (a.type) {
    case 'client.create':
      return { ...state, clients: [...state.clients, a.client], audit: audit('client.create', a.client.name) };
    case 'client.update':
      return {
        ...state,
        clients: upd(state.clients, a.clientId, (c) => ({
          ...c,
          ...a.patch,
          readiness: a.patch.readiness ? { ...c.readiness, ...a.patch.readiness } : c.readiness,
        })),
      };
    case 'clientService.upsert': {
      const exists = state.clientServices.some((x) => x.id === a.cs.id);
      return {
        ...state,
        clientServices: exists ? state.clientServices.map((x) => (x.id === a.cs.id ? a.cs : x)) : [...state.clientServices, a.cs],
      };
    }
    case 'clientService.remove':
      return { ...state, clientServices: state.clientServices.filter((x) => x.id !== a.id) };
    case 'mom.add':
      return { ...state, moms: [a.mom, ...state.moms], insights: [...a.insights, ...state.insights], audit: audit('mom.add', a.mom.title) };
    case 'mom.remove':
      return { ...state, moms: state.moms.filter((m) => m.id !== a.id), insights: state.insights.filter((i) => i.momId !== a.id) };
    case 'insight.update':
      return { ...state, insights: upd(state.insights, a.id, (i) => ({ ...i, ...a.patch })) };
    case 'competitor.add':
      return { ...state, competitors: [...state.competitors, a.competitor] };
    case 'competitor.setStatus':
      return {
        ...state,
        competitors: upd(state.competitors, a.id, (c) => ({ ...c, status: a.status })),
        audit: audit('competitor.status', `${a.id} → ${a.status}`),
      };
    case 'competitor.remove':
      return {
        ...state,
        competitors: state.competitors.filter((c) => c.id !== a.id),
        activities: state.activities.filter((x) => x.competitorId !== a.id),
      };
    case 'activity.add':
      return { ...state, activities: [...state.activities, ...a.activities] };
    case 'activity.verify':
      return {
        ...state,
        activities: upd(state.activities, a.id, (x) => ({ ...x, quality: 'verified', note: `Verified by ${actor} on ${nowIso.slice(0, 10)}` })),
        audit: audit('activity.verify', a.id),
      };
    case 'fit.set':
      return {
        ...state,
        fit: [
          ...state.fit.filter((f) => !(f.clientId === a.judgement.clientId && f.serviceId === a.judgement.serviceId)),
          a.judgement,
        ],
      };
    case 'am.update':
      return { ...state, ams: upd(state.ams, a.amId, (m) => ({ ...m, ...a.patch })) };
    case 'ranks.snapshot':
      return { ...state, rankHistory: { ...state.rankHistory, [a.month]: a.ranks } };
    case 'user.signup': {
      const email = a.user.email.trim().toLowerCase();
      if (state.users.some((u) => u.email.toLowerCase() === email && u.status !== 'rejected')) throw new ActionError('This email has already signed up');
      return {
        ...state,
        users: [...state.users.filter((u) => u.email.toLowerCase() !== email), { ...a.user, email }],
        audit: audit('user.signup', `${email} asked to join as ${a.user.role}`),
      };
    }
    case 'user.decide': {
      const u = state.users.find((x) => x.id === a.id);
      if (!u) throw new ActionError('Signup request not found');
      const role = a.role ?? u.role;
      let ams = state.ams;
      let amId = u.amId;
      if (a.status === 'approved' && (role === 'AM' || role === 'Lead')) {
        const existing = state.ams.find((m) => m.email.toLowerCase() === u.email.toLowerCase());
        if (existing) {
          amId = existing.id;
          ams = state.ams.map((m) => (m.id === existing.id ? { ...m, role } : m));
        } else {
          amId = `am_${u.id.replace(/[^\w]/g, '').slice(-12)}`;
          ams = [...state.ams, { id: amId, name: u.name, email: u.email, role, leadId: null, demo: false }];
        }
      }
      return {
        ...state,
        ams,
        users: state.users.map((x) => (x.id === a.id ? { ...x, role, status: a.status, amId, decidedAt: nowIso, decidedBy: actor } : x)),
        audit: audit('user.decide', `${u.email}: ${a.status} as ${role}`),
      };
    }
    case 'user.update': {
      const target = state.users.find((u) => u.id === a.id);
      if (!target) throw new ActionError(`Not found: ${a.id}`);
      const nextRole = a.patch.role ?? target.role;
      let ams = state.ams;
      let amId = target.amId;
      if (nextRole === 'AM' || nextRole === 'Lead') {
        const existing = state.ams.find((m) => m.email.toLowerCase() === target.email.toLowerCase());
        if (existing) {
          amId = existing.id;
          ams = state.ams.map((m) => (m.id === existing.id ? { ...m, role: nextRole, name: a.patch.name ?? m.name } : m));
        } else {
          amId = `am_${target.id.replace(/[^\w]/g, '').slice(-12)}`;
          ams = [...state.ams, { id: amId, name: a.patch.name ?? target.name, email: target.email, role: nextRole, leadId: null, demo: target.demo }];
        }
      }
      return {
        ...state,
        ams,
        users: upd(state.users, a.id, (u) => ({ ...u, ...a.patch, amId })),
        audit: audit('user.update', `${target.email}: ${Object.entries(a.patch).map(([k, v]) => `${k}=${v}`).join(', ')}`),
      };
    }
    case 'report.save':
      return {
        ...state,
        reports: [a.report, ...state.reports.filter((r) => r.clientId !== a.report.clientId)],
        audit: audit('report.save', `${a.report.clientId} (${a.report.source})`),
      };
    case 'pitch.create':
      return { ...state, pitches: [a.pitch, ...state.pitches], audit: audit('pitch.create', `${a.pitch.clientId}:${a.pitch.serviceId}`) };
    case 'pitch.update':
      return {
        ...state,
        pitches: upd(state.pitches, a.id, (p) => ({ ...p, ...a.patch, updatedAt: nowIso })),
        audit: a.patch.approvedEstimates !== undefined ? audit('pitch.estimates', `${a.id}: ${a.patch.approvedEstimates ? 'approved' : 'withdrawn'}`) : state.audit,
      };
    case 'pitch.status': {
      const p = state.pitches.find((x) => x.id === a.id);
      if (!p) throw new ActionError('Pitch not found');
      if (!PITCH_FLOW[p.status].includes(a.status)) throw new ActionError(`Cannot move a pitch from ${p.status} to ${a.status}`);
      if ((a.status === 'won' || a.status === 'lost') && !a.reason?.trim()) throw new ActionError('Add a reason for the outcome');
      return {
        ...state,
        pitches: upd(state.pitches, a.id, (x) => ({ ...x, status: a.status, outcomeReason: a.reason ?? x.outcomeReason, updatedAt: nowIso })),
        audit: audit('pitch.status', `${a.id}: ${p.status} → ${a.status}${a.reason ? ` (${a.reason})` : ''}`),
      };
    }
    case 'config.update': {
      const next: Config = {
        version: state.config.version + 1,
        updatedAt: nowIso,
        updatedBy: actor,
        weights: { ...state.config.weights, ...(a.weights ?? {}), insightWeights: { ...state.config.weights.insightWeights, ...(a.weights?.insightWeights ?? {}) } },
        fitMatrix: a.fitMatrix ?? state.config.fitMatrix,
      };
      return {
        ...state,
        config: next,
        configHistory: [state.config, ...state.configHistory].slice(0, 50),
        audit: audit('config.update', `v${state.config.version} → v${next.version}`),
      };
    }
    case 'service.update':
      return {
        ...state,
        services: upd(state.services, a.serviceId, (s) => ({ ...s, ...a.patch })),
        audit: audit('service.update', `${a.serviceId}: ${Object.keys(a.patch).join(', ')}`),
      };
    case 'service.importRates': {
      const map = new Map(a.rows.map((r) => [r.serviceId, r.unitPrice]));
      return {
        ...state,
        services: state.services.map((s) => (map.has(s.id) ? { ...s, unitPrice: map.get(s.id)!, pricePlaceholder: false } : s)),
        audit: audit('service.importRates', `${map.size} prices imported`),
      };
    }
    case 'state.replace':
      return { ...a.state, audit: [{ id: uid('au'), at: nowIso, actor, action: 'state.replace', detail: 'Data reset' }, ...a.state.audit] };
  }
}

/** Parse a rate-card CSV: header must include service_id (or service) and unit_price (or price). */
export function parseRateCsv(text: string, services: ServiceDef[]): { rows: { serviceId: string; unitPrice: number }[]; errors: string[] } {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const errors: string[] = [];
  if (lines.length < 2) return { rows: [], errors: ['CSV needs a header row and at least one data row'] };
  const head = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const si = head.findIndex((h) => h === 'service_id' || h === 'service');
  const pi = head.findIndex((h) => h === 'unit_price' || h === 'price');
  if (si < 0 || pi < 0) return { rows: [], errors: ['Header needs service_id and unit_price columns'] };
  const rows: { serviceId: string; unitPrice: number }[] = [];
  lines.slice(1).forEach((l, k) => {
    const cells = l.split(',').map((c) => c.trim());
    const key = cells[si]?.toLowerCase();
    const svc = services.find((s) => s.id === key || s.name.toLowerCase() === key);
    const price = Number(cells[pi]?.replace(/[₹,\s]/g, ''));
    if (!svc) errors.push(`Row ${k + 2}: unknown service "${cells[si]}"`);
    else if (!Number.isFinite(price) || price < 0) errors.push(`Row ${k + 2}: bad price "${cells[pi]}"`);
    else rows.push({ serviceId: svc.id, unitPrice: price });
  });
  return { rows, errors };
}
