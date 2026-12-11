// Backend for the claude.ai artifact: the same reducer and engine run in the browser,
// data lives in the artifact's shared db, sign-in is the viewer's claude.ai account,
// and Claude (sample) is the AI and the research agent.
import type { AiClient, AuthInfo, Backend, Loaded, LoadResult, SignupForm } from '../src/ui/app-context';
import { applyAction, type Action } from '../src/core/actions';
import { filterStateFor } from '../src/core/access';
import { makeSeed } from '../src/core/seed';
import { CompetitorsOut, FitOut, InsightsOut, cleanInsights, competitorPrompt, fitPrompt, momExtractionPrompt, parseJsonLoose } from '../src/core/prompts';
import { EstimateOut, NarrativeOut, estimatePrompt, narrativePrompt, templateNarrative, toPlatform, verifyUrl } from '../src/core/report';
import type { Activity, AppState, Platform, ResearchReport, SessionUser, UserAccount } from '../src/core/types';
import { uid } from '../src/core/util';
import type { ZodType } from 'zod';

/* eslint-disable @typescript-eslint/no-explicit-any */
type DB = any;
declare global {
  interface Window {
    claude?: { use(name: string): Promise<any> };
  }
}

const COLS = ['services', 'ams', 'clients', 'clientServices', 'moms', 'insights', 'competitors', 'activities', 'fit', 'pitches', 'reports'] as const;
type Col = (typeof COLS)[number];
const keyOf = (col: Col, x: any): string => (col === 'fit' ? `${x.clientId}~${x.serviceId}` : col === 'reports' ? x.clientId : x.id);

function timeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}
const use = async (name: string) => {
  try {
    return window.claude ? await timeout(window.claude.use(name), 9000, null) : null;
  } catch {
    return null;
  }
};
const clone = (x: unknown) => JSON.parse(JSON.stringify(x));
const sessionOf = (u: UserAccount): SessionUser => ({ id: u.id, name: u.name, email: u.email, role: u.role, amId: u.amId });

export class ArtifactBackend implements Backend {
  kind = 'artifact' as const;
  canPrint = false;
  ai: AiClient | null = null;
  saveFile?: (name: string, content: string | ArrayBuffer, mime: string) => Promise<void>;
  private sample: any = null;
  private full: AppState = makeSeed(new Date());
  private mode: Loaded['mode'] = 'artifact-preview';
  private user: SessionUser | null = null;
  private db: DB | null = null;
  private me: { id: string | null; owner: boolean } = { id: null, owner: false };
  private listeners = new Set<(s: AppState) => void>();
  private unsubs: (() => void)[] = [];
  private queue: Promise<void> = Promise.resolve();
  private started = false;

  get canLogout() {
    return this.mode === 'artifact-preview';
  }

  private loaded(notice?: string): Loaded {
    return { state: filterStateFor(this.full, this.user!), user: this.user!, mode: this.mode, research: this.sample ? 'ai-estimate' : 'none', notice };
  }
  private demoAuth(message?: string): { auth: AuthInfo } {
    return {
      auth: {
        method: 'claude',
        demoAccounts: this.full.users.filter((u) => u.status === 'approved').map((u) => ({ email: u.email, name: u.name, role: u.role })),
        message: message ?? 'Preview with DEMO data: choose a DEMO account to see Cortex as that person. Signups work once the owner saves the shared workspace.',
      },
    };
  }

  private async start() {
    if (this.started) return;
    this.started = true;
    const [db, sample, downloads, user] = await Promise.all([use('db'), use('sample'), use('downloads'), use('user')]);
    this.sample = sample;
    if (sample) this.ai = makeAi(sample);
    if (downloads)
      this.saveFile = async (filename, content, mime) => {
        await downloads.save({ filename, data: typeof content === 'string' ? content : new Blob([content], { type: mime }) });
      };
    if (user) {
      try {
        this.me = { id: await user.id(), owner: (await user.isOwner()) ?? false };
      } catch {
        /* no identity */
      }
    }
    this.db = db;
  }

  async load(): Promise<LoadResult> {
    await this.start();
    if (this.db) {
      try {
        const st = await timeout<{ s: AppState | null } | 'timeout'>(this.readAll().then((s) => ({ s })), 10000, 'timeout');
        if (st !== 'timeout' && st.s) {
          this.full = st.s;
          this.mode = 'artifact-shared';
          this.attach();
          return this.identify();
        }
        if (st === 'timeout') return this.previewAs('Admin', 'The shared workspace could not be reached yet. Showing DEMO data.');
      } catch {
        return this.previewAs('Admin', 'The shared workspace could not be read. Showing DEMO data.');
      }
    }
    // workspace never saved (or no db in this view): preview with DEMO data
    if (this.user) return this.loaded();
    return this.previewAs('Admin');
  }

  private previewAs(role: 'Admin', notice?: string): LoadResult {
    this.mode = 'artifact-preview';
    const u = this.full.users.find((x) => x.role === role && x.status === 'approved')!;
    this.user = sessionOf(u);
    return this.loaded(notice);
  }

  /** Who is this claude.ai viewer in Cortex? */
  private identify(): LoadResult {
    const id = this.me.id;
    const mine = id ? this.full.users.find((u) => u.id === id) : null;
    if (mine?.status === 'approved') {
      this.user = sessionOf(mine);
      return this.loaded();
    }
    if (this.me.owner) {
      // the artifact owner is always an Admin (bootstrap)
      this.user = { id: id ?? 'owner', name: mine?.name ?? 'Owner (Admin)', email: mine?.email ?? '', role: 'Admin', amId: mine?.amId ?? null };
      return this.loaded();
    }
    if (!id) return { auth: { method: 'claude', message: 'Sign in to claude.ai to request access to this workspace.' } };
    if (mine) return { auth: { method: 'claude', status: mine.status === 'rejected' ? 'rejected' : 'pending', email: mine.email, role: mine.role } };
    return { auth: { method: 'claude' } };
  }

  async login(email: string): Promise<LoadResult> {
    // only DEMO accounts in preview mode; in the shared workspace the claude.ai account is the login
    if (this.mode !== 'artifact-preview') return this.identify();
    const u = this.full.users.find((x) => x.email.toLowerCase() === email.toLowerCase() && x.status === 'approved');
    if (!u) throw new Error('No approved DEMO account with that email');
    this.user = sessionOf(u);
    return this.loaded();
  }

  async logout(): Promise<LoadResult> {
    if (this.mode === 'artifact-preview') {
      this.user = null;
      return this.demoAuth();
    }
    return this.identify();
  }

  async signup(f: SignupForm): Promise<LoadResult> {
    if (!this.db || this.mode !== 'artifact-shared') throw new Error('Signups open once the owner saves the shared workspace. Use a DEMO account to look around.');
    if (!this.me.id) throw new Error('Sign in to claude.ai first.');
    const u: UserAccount = {
      id: this.me.id, email: f.email.trim().toLowerCase(), name: f.name.trim(), role: f.role, status: 'pending', amId: null,
      requestedAt: new Date().toISOString(), decidedAt: null, decidedBy: null, demo: false,
    };
    const next = applyAction(this.full, { type: 'user.signup', user: u }, u.name, u.requestedAt);
    await this.db.doc(`signups/${u.id}`).set(clone({ email: u.email, name: u.name, role: u.role, requestedAt: u.requestedAt, demo: false }));
    this.full = next;
    return { auth: { method: 'claude', status: 'pending', email: u.email, role: u.role } };
  }

  /** Read everything. Returns null when the workspace has never been saved. */
  private async readAll(): Promise<AppState | null> {
    const db = this.db;
    const meta = await db.doc('meta/config').get();
    if (!meta.exists) {
      if (meta.metadata?.fromCache) throw new Error('The shared workspace could not be confirmed. Try again in a moment.');
      return null;
    }
    const base = makeSeed(new Date());
    const out: any = { ...base, schema: 1 };
    out.config = (meta.data() as any).config;
    for (const col of COLS) {
      const snap = await db.collection(col).get();
      out[col] = snap.docs.map((d: any) => ({ ...d.data() }));
    }
    const [signups, approvals] = await Promise.all([db.collection('signups').get(), db.collection('approvals').get()]);
    out.users = mergeUsers(signups.docs, approvals.docs);
    const [hist, ranks, audit] = await Promise.all([db.doc('meta/configHistory').get(), db.doc('meta/rankHistory').get(), db.doc('meta/audit').get()]);
    out.configHistory = hist.exists ? (hist.data() as any).list : [];
    out.rankHistory = ranks.exists ? (ranks.data() as any).map : {};
    out.audit = audit.exists ? (audit.data() as any).entries : [];
    return out as AppState;
  }

  private attach() {
    if (!this.db || this.unsubs.length) return;
    const emit = () => this.user && this.listeners.forEach((cb) => cb(filterStateFor(this.full, this.user!)));
    for (const col of COLS)
      this.unsubs.push(
        this.db.collection(col).onSnapshot(
          (snap: any) => {
            if (snap.metadata?.fromCache) return;
            this.full = { ...this.full, [col]: snap.docs.map((d: any) => ({ ...d.data() })) };
            emit();
          },
          () => {},
        ),
      );
    let su: any[] = [];
    let ap: any[] = [];
    const users = () => {
      this.full = { ...this.full, users: mergeUsers(su, ap) };
      emit();
    };
    this.unsubs.push(this.db.collection('signups').onSnapshot((s: any) => { if (!s.metadata?.fromCache) { su = s.docs; users(); } }, () => {}));
    this.unsubs.push(this.db.collection('approvals').onSnapshot((s: any) => { if (!s.metadata?.fromCache) { ap = s.docs; users(); } }, () => {}));
    const metaDoc = (path: string, f: (d: any) => Partial<AppState>) =>
      this.unsubs.push(this.db.doc(path).onSnapshot((snap: any) => { if (snap.exists && !snap.metadata?.fromCache) { this.full = { ...this.full, ...f(snap.data()) }; emit(); } }, () => {}));
    metaDoc('meta/config', (d) => ({ config: d.config }));
    metaDoc('meta/rankHistory', (d) => ({ rankHistory: d.map }));
    metaDoc('meta/audit', (d) => ({ audit: d.entries }));
  }

  subscribe(cb: (s: AppState) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Write what changed between two states, one document at a time. */
  private async persist(prev: AppState | null, next: AppState) {
    const db = this.db;
    if (!db) return;
    for (const col of COLS) {
      const a = new Map<string, any>((prev ? (prev[col] as any[]) : []).map((x) => [keyOf(col, x), x]));
      const b = new Map<string, any>((next[col] as any[]).map((x) => [keyOf(col, x), x]));
      for (const [k, x] of b) if (a.get(k) !== x) await db.collection(col).doc(k).set(clone(x));
      for (const k of a.keys()) if (!b.has(k)) await db.collection(col).doc(k).delete();
    }
    const before = new Map((prev?.users ?? []).map((u) => [u.id, u]));
    for (const u of next.users) {
      const o = before.get(u.id);
      if (o === u) continue;
      if (!o || o.email !== u.email || o.name !== u.name || (o.role !== u.role && u.status === 'pending'))
        await db.doc(`signups/${u.id}`).set(clone({ email: u.email, name: u.name, role: u.role, requestedAt: u.requestedAt, demo: u.demo }));
      if (u.status !== 'pending' && (!o || o.status !== u.status || o.role !== u.role || o.amId !== u.amId))
        await db.doc(`approvals/${u.id}`).set(clone({ status: u.status, role: u.role, amId: u.amId, decidedAt: u.decidedAt, decidedBy: u.decidedBy }));
    }
    if (!prev || prev.configHistory !== next.configHistory) await db.doc('meta/configHistory').set({ list: clone(next.configHistory.slice(0, 30)) });
    if (!prev || prev.rankHistory !== next.rankHistory) await db.doc('meta/rankHistory').set({ map: clone(next.rankHistory) });
    if (!prev || prev.audit !== next.audit) await db.doc('meta/audit').set({ entries: clone(next.audit.slice(0, 200)) });
    if (!prev || prev.config !== next.config) await db.doc('meta/config').set({ config: clone(next.config) });
  }

  async dispatch(action: Action): Promise<AppState> {
    if (!this.user) throw new Error('Log in first');
    const prev = this.full;
    const next = applyAction(prev, action, this.user.name, new Date().toISOString());
    this.full = next;
    if (this.mode === 'artifact-shared') {
      const job = this.queue.then(() => this.persist(prev, next));
      this.queue = job.catch(() => {});
      try {
        await job;
      } catch (e: any) {
        if (e?.code === 'invalid_argument')
          throw new Error(action.type.startsWith('user.') ? 'In this version only the artifact owner and its Editors can approve signups.' : 'Your claude.ai access to this artifact is view-only.');
        if (e?.code === 'quota_exceeded') throw new Error('The shared workspace is full. Delete old MOMs or counts.');
        throw new Error('Saved on this screen, but the shared workspace did not accept the change. Try again.');
      }
    }
    return filterStateFor(this.full, this.user);
  }

  async saveShared(): Promise<Loaded> {
    if (!this.db) throw new Error('The shared workspace is not available in this view. Open the artifact on claude.ai while signed in.');
    const current = await timeout<{ s: AppState | null } | 'timeout'>(this.readAll().then((s) => ({ s })), 10000, 'timeout');
    if (current === 'timeout') throw new Error('The shared workspace did not answer. Try again.');
    if (current.s) this.full = current.s;
    else await this.persist(null, this.full);
    this.mode = 'artifact-shared';
    this.attach();
    const r = this.identify();
    if ('auth' in r) throw new Error('Saved. Reload the page to sign in.');
    return r;
  }

  /** Research agent: competitors + activity estimates (Claude, no live web), then the written audit. */
  runResearch = async (clientId: string, onStep?: (s: string) => void): Promise<AppState> => {
    const client = this.full.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Client not found');
    const now = new Date();
    if (this.sample) {
      onStep?.('Step 1 of 3 · Finding competitors and estimating their activity…');
      const platforms = [...new Map(this.full.services.filter((s) => s.active).map((s) => [s.platform, { id: s.platform, unit: s.unit }])).values()];
      const known = this.full.competitors.filter((c) => c.clientId === clientId && c.status !== 'rejected');
      const est = await ask(this.sample, estimatePrompt({ name: client.name, website: client.website, industry: client.industry, country: client.country, summary: client.summary, platforms, known: known.map((k) => k.name) }), EstimateOut, 'default');
      onStep?.('Step 2 of 3 · Saving competitors and counts…');
      const byName = new Map(known.map((k) => [k.name.toLowerCase(), k.id]));
      for (const c of est.competitors.slice(0, 5)) {
        if (byName.has(c.name.toLowerCase()) || c.name.toLowerCase() === client.name.toLowerCase()) continue;
        const id = uid('co');
        await this.dispatch({ type: 'competitor.add', competitor: { id, clientId, name: c.name, website: /^https:\/\//.test(c.website) ? c.website : '', status: 'suggested', demo: false } });
        byName.set(c.name.toLowerCase(), id);
      }
      const valid = new Set(platforms.map((p) => p.id));
      const acts: Activity[] = [];
      for (const e of est.estimates) {
        const p = toPlatform(e.platform) as Platform | null;
        if (!p || !valid.has(p) || e.monthly === null) continue;
        const isClient = e.who.toLowerCase() === 'client' || e.who.toLowerCase() === client.name.toLowerCase();
        const compId = isClient ? null : byName.get(e.who.toLowerCase());
        if (!isClient && !compId) continue;
        const name = isClient ? client.name : this.full.competitors.find((c) => c.id === compId)?.name ?? e.who;
        acts.push({ id: uid('ac'), clientId, competitorId: compId ?? null, platform: p, monthlyCount: Math.round(e.monthly * 10) / 10, windowDays: 90, sourceUrl: verifyUrl(p, name), capturedAt: now.toISOString(), quality: 'estimated', demo: false, note: 'AI estimate (no live web data): check at the link' });
      }
      if (acts.length) await this.dispatch({ type: 'activity.add', activities: acts.slice(0, 200) });
      onStep?.('Step 3 of 3 · Writing the audit: summary, action plan and roadmap…');
      try {
        const n = await ask(this.sample, narrativePrompt(this.full, clientId, now), NarrativeOut, 'default');
        const ids = new Set(this.full.services.map((s) => s.id));
        const report: ResearchReport = {
          id: uid('rp'), clientId, createdAt: now.toISOString(), source: 'ai-estimate', model: 'Claude', overview: n.overview, insights: n.insights,
          competitorNotes: n.competitorNotes,
          actions: n.actions.map((a) => ({ ...a, platform: toPlatform(a.platform), serviceId: a.serviceId && ids.has(a.serviceId) ? a.serviceId : null })),
          roadmap: n.roadmap.map((r) => ({ ...r, endWeek: Math.max(r.startWeek, r.endWeek) })), demo: false,
        };
        await this.dispatch({ type: 'report.save', report });
      } catch {
        await this.dispatch({ type: 'report.save', report: { ...templateNarrative(this.full, clientId, now, 'ai-estimate', uid('rp')), model: 'template (AI writing failed)' } });
      }
    } else {
      onStep?.('AI is not available here: writing the audit from the data on file…');
      await this.dispatch({ type: 'report.save', report: templateNarrative(this.full, clientId, now, client.demo ? 'demo' : 'mock', uid('rp')) });
    }
    return filterStateFor(this.full, this.user!);
  };
}

function mergeUsers(signups: any[], approvals: any[]): UserAccount[] {
  const ap = new Map(approvals.map((d: any) => [d.id, d.data()]));
  return signups.map((d: any) => {
    const s = d.data();
    const a: any = ap.get(d.id);
    return {
      id: d.id, email: s.email, name: s.name, role: a?.role ?? s.role, status: a?.status ?? 'pending', amId: a?.amId ?? null,
      requestedAt: s.requestedAt, decidedAt: a?.decidedAt ?? null, decidedBy: a?.decidedBy ?? null, demo: !!s.demo,
    } as UserAccount;
  });
}

async function ask<T>(sample: any, prompt: string, schema: ZodType<T>, tier: 'quick' | 'default' = 'quick'): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await sample(attempt ? `${prompt}\n\nYour last reply was not valid JSON for the schema. Reply with JSON only.` : prompt, { modelTier: tier, cache: false });
    try {
      return schema.parse(parseJsonLoose(res.text));
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`AI reply did not match the expected format${last instanceof Error ? `: ${last.message.slice(0, 80)}` : ''}`);
}

function makeAi(sample: any): AiClient {
  const wrap = async <T>(f: () => Promise<T>) => {
    try {
      return await f();
    } catch (e: any) {
      if (e?.code === 'not_granted') throw new Error('AI access was not granted for this page.');
      if (e?.code === 'rate_limited') throw new Error('AI is busy. Wait a minute and try again.');
      throw e;
    }
  };
  return {
    label: 'Claude',
    extractMom: (i) => wrap(async () => cleanInsights(await ask(sample, momExtractionPrompt(i), InsightsOut), i.text, i.services.map((s) => s.id))),
    fitCheck: (i) => wrap(() => ask(sample, fitPrompt(i), FitOut)),
    suggestCompetitors: (i) => wrap(async () => (await ask(sample, competitorPrompt(i), CompetitorsOut)).competitors.filter((c) => /^https:\/\//.test(c.website) || !c.website)),
    draftPitch: ({ prompt }) => wrap(async () => (await sample(prompt, { modelTier: 'default', cache: false })).text as string),
  };
}
