import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));

import { runResearch, perform, extractMom, SYSTEM, snapshotMonth, loadState, MASTER_ADMIN_ID } from '../src/server/service';
import { env } from '../src/server/env';
import { getStore } from '../src/server/store';
import { hashPassword, makeToken, readToken, verifyPassword } from '../src/server/session';
import { rankClients } from '../src/core/engine';
import { ActionS } from '../src/core/action-schema';
import { monthKey, uid } from '../src/core/util';
import { buildAuditWorkbook } from '../src/ui/excel';

describe('integration: seed → research agent (mock) → audit report → ranking', () => {
  it('runs end to end with mock adapters and no API keys', async () => {
    const store = getStore();
    expect(store.kind).toBe('memory');
    const before = await loadState();
    const now = new Date();
    const month = monthKey(now);
    const rankBefore = rankClients(before, month, now).cards.map((c) => c.client.id);

    const r = await runResearch('cl_carewell', SYSTEM);
    expect(r.errors).toEqual([]);
    expect(r.added).toBeGreaterThan(0);
    const after = await store.load();
    expect(after.reports.find((x) => x.clientId === 'cl_carewell')?.source).toBe('mock');
    expect(rankClients(after, month, now).cards.map((c) => c.client.id)).toEqual(rankBefore);

    const snap = await snapshotMonth(SYSTEM);
    expect(Object.keys(snap.state.rankHistory[month]).length).toBe(5);
  });

  it('a new client gets competitors, counts and a report from the agent', async () => {
    const id = uid('cl');
    await perform(
      {
        type: 'client.create',
        client: {
          id, name: 'Nova Bikes', website: 'https://example.com/demo/nova', industry: 'finance', country: 'India', hoursPerMonth: 6, amId: 'am_riya', status: 'active', summary: 'DEMO test client',
          readiness: { budget: null, decisionMaker: null, relationship: null, deliveryPerformance: null, nextDecisionDate: null }, links: [], feasibility: {}, demo: true,
        },
      },
      SYSTEM,
    );
    const r = await runResearch(id, SYSTEM);
    expect(r.state.competitors.filter((c) => c.clientId === id).length).toBeGreaterThanOrEqual(3);
    expect(r.state.activities.filter((a) => a.clientId === id).length).toBeGreaterThan(0);
    const report = r.state.reports.find((x) => x.clientId === id)!;
    expect(report.actions.length + report.roadmap.length).toBeGreaterThan(0);
    const buf = await buildAuditWorkbook(r.state, report, new Date());
    expect((buf as ArrayBuffer).byteLength).toBeGreaterThan(5000);
  });

  it('Master Admin account is provisioned; sessions are signed', async () => {
    const s = await loadState();
    const master = s.users.find((u) => u.id === MASTER_ADMIN_ID)!;
    expect(master).toBeTruthy();
    expect(master.role).toBe('Admin');
    expect(master.status).toBe('approved');
    expect(verifyPassword(env.masterAdminPassword, master.passwordHash)).toBe(true);
    expect(verifyPassword('wrong', master.passwordHash)).toBe(false);
    const h = hashPassword('s3cret-pass');
    expect(verifyPassword('s3cret-pass', h)).toBe(true);
    const t = makeToken(MASTER_ADMIN_ID);
    expect(readToken(t)).toBe(MASTER_ADMIN_ID);
    expect(readToken(t.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')))).toBeNull();
    expect(readToken(makeToken(MASTER_ADMIN_ID, Date.now() - 8 * 86_400_000))).toBeNull();
  });

  it('extracts MOM signals with the mock AI and keeps only verbatim quotes', async () => {
    const state = await getStore().load();
    const text = 'Attendees: export head, Kabir.\n- Can you help us get press coverage for the launch?\n- What would 3 press releases cost?\n- Budget opens in January.';
    const ins = await extractMom(text, 'Forgeline Sensors', state);
    expect(ins.some((i) => i.type === 'pricing_question')).toBe(true);
    for (const i of ins) expect(text.toLowerCase()).toContain(i.quote.toLowerCase().slice(0, 20));
  });

  it('validates actions and blocks AMs from other clients', async () => {
    expect(() => ActionS.parse({ type: 'client.update', clientId: 'x', patch: { website: 'javascript:alert(1)' } })).toThrow();
    const kabir = { id: 'k', name: 'Kabir', email: '', role: 'AM' as const, amId: 'am_kabir' };
    await expect(perform({ type: 'client.update', clientId: 'cl_fintrail', patch: { status: 'paused' } }, kabir)).rejects.toThrow(/another AM/);
  });
});
