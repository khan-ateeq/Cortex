// Server-side operations shared by the API routes: who is asking, applying actions, research and AI.
import { applyAction, ActionError, type Action } from '../core/actions';
import { canPerform, filterStateFor } from '../core/access';
import { latestActivity, rankClients, ranksOf } from '../core/engine';
import { CompetitorsOut, FitOut, InsightsOut, cleanInsights, competitorPrompt, fitPrompt, momExtractionPrompt, pitchPrompt } from '../core/prompts';
import { pitchContext, pitchView } from '../core/pitch';
import { NarrativeOut, narrativePrompt, templateNarrative, toPlatform } from '../core/report';
import type { Activity, AppState, ResearchReport, SessionUser, UserAccount } from '../core/types';
import { monthKey, uid } from '../core/util';
import { env } from './env';
import { getLLM, llmJson } from './adapters/llm';
import { mockProvider, providerFor, researchMode, searchFor } from './adapters/research';
import { getStore } from './store';
import { hashPassword, sessionUid } from './session';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const SYSTEM: SessionUser = { id: 'system', name: 'system', email: '', role: 'Admin', amId: null };
export const DEMO_PASSWORD = 'demo1234';
export const MASTER_ADMIN_ID = 'us_master_admin';

/* ---------- identity ---------- */

export const toSession = (u: UserAccount): SessionUser => ({ id: u.id, name: u.name, email: u.email, role: u.role, amId: u.amId });

/** The signed-in, approved user, or null. */
export async function sessionUser(state: AppState): Promise<SessionUser | null> {
  const id = await sessionUid();
  const u = id ? state.users.find((x) => x.id === id) : null;
  return u && u.status === 'approved' ? toSession(u) : null;
}

export async function currentUser(state: AppState): Promise<SessionUser> {
  const u = await sessionUser(state);
  if (!u) throw new HttpError(401, 'Log in first');
  return u;
}

/** What the login screen shows. */
export function authInfo(state: AppState, extra: Partial<{ status: 'pending' | 'rejected'; email: string; role: UserAccount['role']; message: string }> = {}) {
  const demo = env.demoLogins ? state.users.filter((u) => u.demo && u.status === 'approved' && u.passwordHash) : [];
  return {
    auth: {
      method: 'password' as const,
      demoAccounts: demo.map((u) => ({ email: u.email, name: u.name, role: u.role })),
      demoPassword: demo.length ? DEMO_PASSWORD : undefined,
      ...extra,
    },
  };
}

/* ---------- state + actions (serialised per server instance) ---------- */

let chain: Promise<unknown> = Promise.resolve();
function serial<T>(f: () => Promise<T>): Promise<T> {
  const run = chain.then(f, f);
  chain = run.catch(() => {});
  return run;
}

let masterReady = false;
/** Ensure the Master Admin account exists so all new signups require explicit approval. */
async function ensureMasterAdmin() {
  if (masterReady) return;
  masterReady = true;
  await serial(async () => {
    const store = getStore();
    const prev = await store.load();
    const email = env.masterAdminEmail;
    const existing = prev.users.find((u) => u.id === MASTER_ADMIN_ID || u.email.toLowerCase() === email);
    if (existing && existing.role === 'Admin' && existing.status === 'approved' && existing.passwordHash && !existing.demo) return;
    const now = new Date().toISOString();
    const master: UserAccount = {
      id: existing?.id ?? MASTER_ADMIN_ID,
      email,
      name: existing?.name || env.masterAdminName,
      role: 'Admin',
      status: 'approved',
      amId: existing?.amId ?? null,
      requestedAt: existing?.requestedAt ?? now,
      decidedAt: existing?.decidedAt ?? now,
      decidedBy: 'system',
      passwordHash: hashPassword(env.masterAdminPassword),
      demo: false,
    };
    const users = existing ? prev.users.map((u) => (u.id === existing.id ? master : u)) : [master, ...prev.users];
    await store.commit(prev, { ...prev, users });
  });
}

let demoReady = false;
/** Give DEMO accounts the shared demo password once (only when DEMO_LOGINS is explicitly enabled). */
async function ensureDemoPasswords() {
  if (demoReady || !env.demoLogins) return;
  demoReady = true;
  await serial(async () => {
    const store = getStore();
    const prev = await store.load();
    if (!prev.users.some((u) => u.demo && !u.passwordHash)) return;
    const next = { ...prev, users: prev.users.map((u) => (u.demo && !u.passwordHash ? { ...u, passwordHash: hashPassword(DEMO_PASSWORD) } : u)) };
    await store.commit(prev, next);
  });
}

export async function loadState() {
  await ensureMasterAdmin();
  await ensureDemoPasswords();
  return getStore().load();
}

export async function loadFor() {
  const state = await loadState();
  const user = await currentUser(state);
  return { store: getStore(), state, user };
}

export function perform(action: Action, actorOverride?: SessionUser): Promise<{ state: AppState; user: SessionUser }> {
  return serial(async () => {
    const store = getStore();
    const prev = await store.load();
    const user = actorOverride ?? (await currentUser(prev));
    const chk = canPerform(prev, user, action);
    if (!chk.ok) throw new HttpError(403, chk.reason);
    let next: AppState;
    try {
      next = applyAction(prev, action, user.name, new Date().toISOString());
    } catch (e) {
      if (e instanceof ActionError) throw new HttpError(400, e.message);
      throw e;
    }
    await store.commit(prev, next, { replace: action.type === 'state.replace' });
    return { state: next, user };
  });
}

/** Change a user's password hash (server only; never goes through the reducer). */
export function setPasswordHash(userId: string, hash: string) {
  return serial(async () => {
    const store = getStore();
    const prev = await store.load();
    const next = { ...prev, users: prev.users.map((u) => (u.id === userId ? { ...u, passwordHash: hash } : u)) };
    await store.commit(prev, next);
  });
}

export function loadedPayload(state: AppState, user: SessionUser) {
  return {
    state: filterStateFor(state, user),
    user,
    mode: 'live' as const,
    research: researchMode(),
    notice: undefined,
  };
}

/* ---------- research agent ---------- */

export async function runResearch(clientId: string, actor?: SessionUser) {
  const store = getStore();
  const state = await loadState();
  const user = actor ?? (await currentUser(state));
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) throw new HttpError(404, 'Client not found');
  if (!canPerform(state, user, { type: 'report.save', report: { clientId } as ResearchReport }).ok) throw new HttpError(403, 'This client belongs to another AM');
  const llm = getLLM();
  const errors: string[] = [];

  // 1. competitors: suggest more when fewer than 3 are on file
  const comps = state.competitors.filter((c) => c.clientId === clientId && c.status !== 'rejected');
  if (comps.length < 3) {
    const results = await searchFor().search(`${client.name} competitors ${client.country}`).catch(() => []);
    const out = await llmJson(llm, competitorPrompt({ clientName: client.name, website: client.website, industry: client.industry, summary: client.summary, searchResults: results.map((r) => `${r.title} ${r.link} ${r.snippet}`).join('\n') }), CompetitorsOut).catch((e) => {
      errors.push(`Competitors: ${e instanceof Error ? e.message : 'failed'}`);
      return { competitors: [] };
    });
    const have = new Set(state.competitors.filter((c) => c.clientId === clientId).map((c) => c.name.toLowerCase()));
    for (const c of out.competitors.slice(0, 5))
      if (!have.has(c.name.toLowerCase()) && c.name.toLowerCase() !== client.name.toLowerCase())
        await perform({ type: 'competitor.add', competitor: { id: uid('co'), clientId, name: c.name, website: /^https:\/\//.test(c.website) ? c.website : '', status: 'suggested', demo: llm.demo } }, user);
  }

  // 2. counts for the client and its competitors (approved, or suggested ones while none are approved)
  const fresh = await store.load();
  const approved = fresh.competitors.filter((c) => c.clientId === clientId && c.status === 'approved');
  const targets = approved.length ? approved : fresh.competitors.filter((c) => c.clientId === clientId && c.status === 'suggested');
  const platforms = [...new Set(fresh.services.filter((s) => s.active).map((s) => s.platform))];
  const entities = [{ id: null as string | null, name: client.name, website: client.website }, ...targets.map((c) => ({ id: c.id as string | null, name: c.name, website: c.website }))];
  const acts: Activity[] = [];
  for (const e of entities)
    for (const p of platforms) {
      const prov = providerFor(p);
      if (!prov) continue;
      try {
        // Mock mode re-captures existing DEMO counts so a refresh does not scramble the demo ranking.
        const prior = prov === mockProvider ? latestActivity(fresh, clientId, e.id, p) : null;
        const r = prior
          ? { monthlyCount: prior.monthlyCount, windowDays: prior.windowDays, sourceUrl: prior.sourceUrl, quality: prior.quality, demo: true, note: 'DEMO count re-captured by the mock adapter' }
          : await prov.count({ name: e.name, website: e.website, industry: client.industry }, p, store.kv);
        if (r) acts.push({ id: uid('ac'), clientId, competitorId: e.id, platform: p, monthlyCount: r.monthlyCount, windowDays: r.windowDays, sourceUrl: r.sourceUrl, capturedAt: new Date().toISOString(), quality: r.quality, demo: r.demo, note: r.note });
      } catch (err) {
        errors.push(`${prov.name}: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }
  if (acts.length) await perform({ type: 'activity.add', activities: acts }, user);

  // 3. AI fit check for up to 5 services that have none yet
  const s2 = await store.load();
  for (const s of s2.services.filter((x) => x.active && !s2.fit.some((f) => f.clientId === clientId && f.serviceId === x.id)).slice(0, 5)) {
    try {
      const f = await llmJson(llm, fitPrompt({ clientName: client.name, industry: client.industry, summary: client.summary, serviceName: s.name, unit: s.unit }), FitOut);
      await perform({ type: 'fit.set', judgement: { clientId, serviceId: s.id, score: f.score, reason: f.reason, demo: llm.demo } }, user);
    } catch (err) {
      errors.push(`AI fit: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  // 4. the written audit: summary, insights, action plan, roadmap
  const s3 = await store.load();
  const now = new Date();
  const source: ResearchReport['source'] = researchMode() === 'live' ? 'live' : 'mock';
  let report: ResearchReport;
  if (llm.demo) report = templateNarrative(s3, clientId, now, source, uid('rp'));
  else {
    try {
      const n = await llmJson(llm, narrativePrompt(s3, clientId, now), NarrativeOut);
      const ids = new Set(s3.services.map((s) => s.id));
      report = {
        id: uid('rp'), clientId, createdAt: now.toISOString(), source, model: llm.name, overview: n.overview, insights: n.insights, competitorNotes: n.competitorNotes,
        actions: n.actions.map((a) => ({ ...a, platform: toPlatform(a.platform), serviceId: a.serviceId && ids.has(a.serviceId) ? a.serviceId : null })),
        roadmap: n.roadmap.map((r) => ({ ...r, endWeek: Math.max(r.startWeek, r.endWeek) })), demo: false,
      };
    } catch (err) {
      errors.push(`AI audit: ${err instanceof Error ? err.message : 'failed'}`);
      report = { ...templateNarrative(s3, clientId, now, source, uid('rp')), model: 'template (AI writing failed)' };
    }
  }
  const done = await perform({ type: 'report.save', report }, user);
  return { state: done.state, user, added: acts.length, errors };
}

/* ---------- AI helpers ---------- */

export async function extractMom(text: string, clientName: string, state: AppState) {
  const services = state.services.map((s) => ({ id: s.id, name: s.name }));
  const out = await llmJson(getLLM(), momExtractionPrompt({ clientName, text, services }), InsightsOut);
  return cleanInsights(out, text, services.map((s) => s.id));
}

export async function draftPitch(state: AppState, pitchId: string) {
  const p = state.pitches.find((x) => x.id === pitchId);
  if (!p) throw new HttpError(404, 'Pitch not found');
  const month = monthKey(new Date());
  const { all } = rankClients(state, month, new Date());
  const o = all.find((x) => x.clientId === p.clientId && x.serviceId === p.serviceId);
  if (!o) throw new HttpError(400, 'This opportunity can no longer be scored');
  return getLLM().complete(pitchPrompt({ context: pitchContext(state, o, pitchView(state, o, p.approvedEstimates)) }), { maxTokens: 1200 });
}

/** Save this month's ranks and every score input (reproducible rankings). */
export async function snapshotMonth(user: SessionUser) {
  const store = getStore();
  const state = await store.load();
  const now = new Date();
  const month = monthKey(now);
  const { cards, all } = rankClients(state, month, now);
  await store.saveOpportunities(month, state.config.version, all);
  const r = await perform({ type: 'ranks.snapshot', month, ranks: ranksOf(cards) }, user);
  return { state: r.state, month };
}
