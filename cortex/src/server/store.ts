// Data store. No DATABASE_URL: in-memory DEMO store (resets on restart). With DATABASE_URL: Postgres via Drizzle.
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import path from 'node:path';
import * as t from './db/schema';
import type { AppState, Opportunity } from '../core/types';
import { makeSeed } from '../core/seed';
import { env } from './env';

export interface KV {
  get(key: string): Promise<unknown | null>;
  set(key: string, value: unknown): Promise<void>;
}

export interface Store {
  kind: 'memory' | 'postgres';
  load(): Promise<AppState>;
  commit(prev: AppState | null, next: AppState, opts?: { replace?: boolean }): Promise<void>;
  saveOpportunities(month: string, configVersion: number, opps: Opportunity[]): Promise<void>;
  kv: KV;
}

/* ---------------- memory ---------------- */

type G = typeof globalThis & { __zehenMem?: { state: AppState; kv: Map<string, unknown> } };
class MemoryStore implements Store {
  kind = 'memory' as const;
  private get g() {
    const g = globalThis as G;
    return (g.__zehenMem ??= { state: makeSeed(new Date()), kv: new Map() });
  }
  async load() {
    return this.g.state;
  }
  async commit(_prev: AppState | null, next: AppState) {
    this.g.state = next;
  }
  async saveOpportunities(month: string, v: number, opps: Opportunity[]) {
    this.g.kv.set(`opps:${month}`, { configVersion: v, opps });
  }
  kv: KV = { get: async (k) => this.g.kv.get(k) ?? null, set: async (k, v) => void this.g.kv.set(k, v) };
}

/* ---------------- postgres ---------------- */

const COLS = [
  ['services', t.services, null],
  ['ams', t.accountManagers, null],
  ['clients', t.clients, 'id'],
  ['clientServices', t.clientServices, 'clientId'],
  ['moms', t.moms, 'clientId'],
  ['insights', t.momInsights, 'clientId'],
  ['competitors', t.competitors, 'clientId'],
  ['activities', t.competitorActivity, 'clientId'],
  ['fit', t.fitJudgements, 'clientId'],
  ['pitches', t.pitchDrafts, 'clientId'],
  ['users', t.userAccounts, null],
  ['reports', t.researchReports, 'clientId'],
] as const;
type Row = { id: string; clientId: string | null; payload: unknown };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const keyOf = (col: string, x: any): string => (col === 'fit' ? `${x.clientId}~${x.serviceId}` : col === 'reports' ? x.clientId : x.id);

class PgStore implements Store {
  kind = 'postgres' as const;
  private db: PostgresJsDatabase;
  private ready: Promise<void> | null = null;
  constructor(url: string) {
    const isLocal = /localhost|127\.0\.0\.1/.test(url);
    const client = postgres(url, { max: 3, prepare: false, ssl: isLocal ? undefined : 'require' });
    this.db = drizzle(client);
  }
  private init() {
    return (this.ready ??= (async () => {
      await migrate(this.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
      const [{ n }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(t.configVersions);
      if (n === 0 && env.seedDemo) {
        const seed = makeSeed(new Date());
        await this.commit(null, seed, { replace: true });
      }
    })());
  }

  async load(): Promise<AppState> {
    await this.init();
    const base = makeSeed(new Date());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out: any = { ...base, schema: 1 };
    for (const [col, table] of COLS) out[col] = (await this.db.select().from(table)).map((r) => r.payload);
    const versions = await this.db.select().from(t.configVersions).orderBy(desc(t.configVersions.version)).limit(51);
    const live = versions.find((v) => v.isLive) ?? versions[0];
    if (live) out.config = live.payload;
    out.configHistory = versions.filter((v) => v !== live).map((v) => v.payload);
    out.rankHistory = Object.fromEntries((await this.db.select().from(t.rankHistory)).map((r) => [r.month, r.payload]));
    out.audit = (await this.db.select().from(t.auditLog).orderBy(desc(t.auditLog.at)).limit(500)).map((a) => ({ ...a, at: a.at.toISOString() }));
    return out as AppState;
  }

  async commit(prev: AppState | null, next: AppState, opts: { replace?: boolean } = {}) {
    await this.db.transaction(async (tx) => {
      if (opts.replace) {
        for (const [, table] of COLS) await tx.delete(table);
        await tx.delete(t.configVersions);
        await tx.delete(t.rankHistory);
        prev = null;
      }
      for (const [col, table, clientKey] of COLS) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const a = new Map<string, any>((prev ? (prev[col] as any[]) : []).map((x) => [keyOf(col, x), x]));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const b = new Map<string, any>((next[col] as any[]).map((x) => [keyOf(col, x), x]));
        const rows: Row[] = [];
        for (const [k, x] of b) if (a.get(k) !== x) rows.push({ id: k, clientId: clientKey ? x[clientKey] ?? null : null, payload: x });
        if (rows.length)
          await tx
            .insert(table)
            .values(rows)
            .onConflictDoUpdate({ target: table.id, set: { payload: sql`excluded.payload`, clientId: sql`excluded.client_id`, updatedAt: sql`now()` } });
        const gone = [...a.keys()].filter((k) => !b.has(k));
        if (gone.length) await tx.delete(table).where(inArray(table.id, gone));
      }
      if (!prev || prev.config !== next.config) {
        await tx.update(t.configVersions).set({ isLive: false });
        await tx
          .insert(t.configVersions)
          .values({ version: next.config.version, payload: next.config, isLive: true })
          .onConflictDoUpdate({ target: t.configVersions.version, set: { payload: next.config, isLive: true } });
      }
      if (!prev || prev.rankHistory !== next.rankHistory)
        for (const [month, ranks] of Object.entries(next.rankHistory))
          if (!prev || prev.rankHistory[month] !== ranks)
            await tx.insert(t.rankHistory).values({ month, payload: ranks }).onConflictDoUpdate({ target: t.rankHistory.month, set: { payload: ranks } });
      const seen = new Set((prev?.audit ?? []).map((x) => x.id));
      const fresh = next.audit.filter((x) => !seen.has(x.id));
      if (fresh.length) await tx.insert(t.auditLog).values(fresh.map((x) => ({ ...x, at: new Date(x.at) }))).onConflictDoNothing();
    });
  }

  async saveOpportunities(month: string, configVersion: number, opps: Opportunity[]) {
    await this.init();
    const rows = opps.map((o) => ({ id: `${month}:${o.key}`, month, configVersion, payload: o }));
    if (rows.length)
      await this.db
        .insert(t.opportunitySnapshots)
        .values(rows)
        .onConflictDoUpdate({ target: t.opportunitySnapshots.id, set: { payload: sql`excluded.payload`, configVersion: sql`excluded.config_version`, createdAt: sql`now()` } });
  }

  kv: KV = {
    get: async (k) => {
      await this.init();
      const r = await this.db.select().from(t.kvStore).where(eq(t.kvStore.key, k)).limit(1);
      return r[0]?.value ?? null;
    },
    set: async (k, v) => {
      await this.init();
      await this.db.insert(t.kvStore).values({ key: k, value: v }).onConflictDoUpdate({ target: t.kvStore.key, set: { value: v, updatedAt: sql`now()` } });
    },
  };
}

type GS = typeof globalThis & { __zehenStore?: Store };
export function getStore(): Store {
  const g = globalThis as GS;
  return (g.__zehenStore ??= env.databaseUrl ? new PgStore(env.databaseUrl) : new MemoryStore());
}
