// Role rules. The server enforces these on every route; the UI uses them only to hide buttons.
import type { Action } from './actions';
import { actionClientId } from './actions';
import type { AppState, SessionUser } from './types';

const ADMIN_ONLY = new Set<Action['type']>(['config.update', 'service.update', 'service.importRates', 'state.replace', 'user.decide', 'user.update', 'user.signup']);

/** Client ids a user may see. */
export function visibleClientIds(state: AppState, user: SessionUser): Set<string> {
  if (user.role === 'Admin' || user.role === 'BD') return new Set(state.clients.map((c) => c.id));
  if (user.role === 'Lead') {
    const team = state.ams.filter((a) => a.leadId === user.amId).map((a) => a.id);
    const ids = team.length ? new Set([...team, user.amId ?? '']) : null;
    return new Set(state.clients.filter((c) => !ids || ids.has(c.amId)).map((c) => c.id));
  }
  return new Set(state.clients.filter((c) => c.amId === user.amId).map((c) => c.id));
}

export function canPerform(state: AppState, user: SessionUser, a: Action): { ok: true } | { ok: false; reason: string } {
  if (user.role === 'Admin') return { ok: true };
  if (ADMIN_ONLY.has(a.type)) return { ok: false, reason: 'Only an Admin can do this' };
  if (user.role === 'BD') return { ok: false, reason: 'BD has read-only access' };
  if (a.type === 'am.update') {
    if (user.role === 'Lead') return { ok: true };
    return a.amId === user.amId ? { ok: true } : { ok: false, reason: 'You can only change your own hours' };
  }
  if (a.type === 'ranks.snapshot') return { ok: true };
  const cid = actionClientId(state, a);
  if (cid === null) return { ok: false, reason: 'Unknown target' };
  if (a.type === 'client.create')
    return user.role === 'Lead' || (user.amId && a.client.amId === user.amId) ? { ok: true } : { ok: false, reason: 'Add clients under your own name' };
  return visibleClientIds(state, user).has(cid) ? { ok: true } : { ok: false, reason: 'This client belongs to another AM' };
}

/** The slice of state a user receives. BD sees summaries: MOM text is withheld. */
export function filterStateFor(state: AppState, user: SessionUser): AppState {
  const ids = visibleClientIds(state, user);
  const keep = <T extends { clientId: string }>(xs: T[]) => xs.filter((x) => ids.has(x.clientId));
  return {
    ...state,
    clients: state.clients.filter((c) => ids.has(c.id)),
    clientServices: keep(state.clientServices),
    moms: keep(state.moms).map((m) => (user.role === 'BD' ? { ...m, text: '(MOM text is visible to the account team only)' } : m)),
    insights: keep(state.insights),
    competitors: keep(state.competitors),
    activities: keep(state.activities),
    fit: keep(state.fit),
    pitches: keep(state.pitches),
    reports: keep(state.reports),
    users: state.users
      .filter((u) => user.role === 'Admin' || u.email.toLowerCase() === user.email.toLowerCase())
      .map(({ passwordHash: _ph, ...u }) => u), // eslint-disable-line @typescript-eslint/no-unused-vars
    audit: user.role === 'Admin' || user.role === 'Lead' ? state.audit : [],
  };
}
