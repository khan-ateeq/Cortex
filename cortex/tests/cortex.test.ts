import { describe, expect, it } from 'vitest';
import { makeSeed } from '../src/core/seed';
import { applyAction, ActionError } from '../src/core/actions';
import { canPerform, filterStateFor } from '../src/core/access';
import { reportData, templateNarrative, verifyUrl, NarrativeOut, toPlatform } from '../src/core/report';
import type { SessionUser, UserAccount } from '../src/core/types';

const NOW = new Date('2026-12-11T08:00:00Z');
const iso = NOW.toISOString();
const admin: SessionUser = { id: 'a', name: 'Admin', email: 'admin.demo@example.com', role: 'Admin', amId: null };
const riya: SessionUser = { id: 'r', name: 'Riya', email: 'riya.demo@example.com', role: 'AM', amId: 'am_riya' };

const signup = (email: string, role: UserAccount['role']): UserAccount => ({
  id: `us_${email.split('@')[0]}`, email, name: email, role, status: 'pending', amId: null, requestedAt: iso, decidedAt: null, decidedBy: null, demo: false,
});

describe('signup and approval', () => {
  it('creates a pending request, then an AM record on approval', () => {
    let s = makeSeed(NOW);
    s = applyAction(s, { type: 'user.signup', user: signup('Nisha@Example.com', 'AM') }, 'system', iso);
    const u = s.users.find((x) => x.email === 'nisha@example.com')!;
    expect(u.status).toBe('pending');
    expect(() => applyAction(s, { type: 'user.signup', user: signup('nisha@example.com', 'BD') }, 'system', iso)).toThrow(ActionError);
    s = applyAction(s, { type: 'user.decide', id: u.id, status: 'approved' }, 'Admin', iso);
    const after = s.users.find((x) => x.id === u.id)!;
    expect(after.status).toBe('approved');
    expect(after.amId).toBeTruthy();
    expect(s.ams.find((m) => m.id === after.amId)?.email).toBe('nisha@example.com');
  });

  it('only an Admin can approve, and password hashes never leave the server', () => {
    const s = makeSeed(NOW);
    s.users[0] = { ...s.users[0], passwordHash: 'secret-hash' };
    expect(canPerform(s, riya, { type: 'user.decide', id: 'us_meera', status: 'approved' }).ok).toBe(false);
    expect(canPerform(s, admin, { type: 'user.decide', id: 'us_meera', status: 'approved' }).ok).toBe(true);
    const forAdmin = filterStateFor(s, admin);
    expect(forAdmin.users.length).toBe(s.users.length);
    expect(forAdmin.users.every((u) => !('passwordHash' in u))).toBe(true);
    expect(filterStateFor(s, riya).users.map((u) => u.email)).toEqual(['riya.demo@example.com']);
  });

  it('AMs add clients under their own name only', () => {
    const s = makeSeed(NOW);
    const c = { ...s.clients[0], id: 'cl_new', amId: 'am_riya' };
    expect(canPerform(s, riya, { type: 'client.create', client: c }).ok).toBe(true);
    expect(canPerform(s, riya, { type: 'client.create', client: { ...c, amId: 'am_kabir' } }).ok).toBe(false);
  });
});

describe('research report', () => {
  it('every DEMO client has a report with summary, actions and roadmap', () => {
    const s = makeSeed(NOW);
    expect(s.reports.length).toBe(5);
    for (const r of s.reports) {
      expect(r.overview.length).toBeGreaterThan(20);
      expect(r.actions.length).toBeGreaterThan(0);
      expect(r.roadmap.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('report data shows the client against the competitor median per platform', () => {
    const s = makeSeed(NOW);
    const d = reportData(s, 'cl_fintrail', NOW);
    const reddit = d.platforms.find((p) => p.platform === 'reddit')!;
    expect(reddit.median).toBe(120);
    expect(reddit.client).toBe(34);
    expect(d.lacking[0].serviceId).toBeTruthy();
    expect(d.kpis.competitors).toBe(3);
  });

  it('uses suggested competitors for an indicative view when none are approved', () => {
    const s = makeSeed(NOW);
    s.competitors = s.competitors.map((c) => (c.clientId === 'cl_carewell' ? { ...c, status: 'suggested' as const } : c));
    const d = reportData(s, 'cl_carewell', NOW);
    expect(d.usesSuggested).toBe(true);
    expect(d.platforms.find((p) => p.platform === 'maps')!.median).toBe(45);
  });

  it('template narrative passes the same schema the AI must meet', () => {
    const s = makeSeed(NOW);
    const r = templateNarrative(s, 'cl_littlenest', NOW, 'mock', 'x');
    expect(() => NarrativeOut.parse(r)).not.toThrow();
  });

  it('verify links are https and platform names map back', () => {
    expect(verifyUrl('reddit', 'Fintrail Money')).toMatch(/^https:\/\/www\.reddit\.com\/search/);
    expect(toPlatform('Google Maps')).toBe('maps');
    expect(toPlatform('reddit')).toBe('reddit');
    expect(toPlatform('Myspace')).toBeNull();
  });
});
