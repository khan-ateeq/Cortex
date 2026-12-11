import { route, body } from '@/server/http';
import { SignupS } from '@/core/action-schema';
import { env } from '@/server/env';
import { authInfo, HttpError, loadState, loadedPayload, perform, setPasswordHash, SYSTEM, toSession } from '@/server/service';
import { hashPassword, startSession } from '@/server/session';
import { uid } from '@/core/util';
export const dynamic = 'force-dynamic';

/** Sign up: creates a pending request. Emails in ROLE_ADMINS, or the very first account, are approved as Admin. */
export const POST = route(async (req) => {
  const f = SignupS.parse(await body(req));
  if (!f.password) throw new HttpError(400, 'Choose a password of at least 8 characters');
  const email = f.email.trim().toLowerCase();
  if (env.allowedDomain && !email.endsWith(`@${env.allowedDomain.toLowerCase()}`)) throw new HttpError(400, `Use your @${env.allowedDomain} email`);
  const state = await loadState();
  // bootstrap: ROLE_ADMINS emails, or (when ROLE_ADMINS is empty) the first real account
  const bootstrap = env.admins.includes(email) || (env.admins.length === 0 && !state.users.some((u) => u.role === 'Admin' && u.status === 'approved' && !u.demo));
  const now = new Date().toISOString();
  const id = uid('us');
  await perform({ type: 'user.signup', user: { id, email, name: f.name.trim(), role: bootstrap ? 'Admin' : f.role, status: 'pending', amId: null, requestedAt: now, decidedAt: null, decidedBy: null, demo: false } }, SYSTEM);
  await setPasswordHash(id, hashPassword(f.password));
  if (!bootstrap) return authInfo(state, { status: 'pending', email, role: f.role });
  const r = await perform({ type: 'user.decide', id, status: 'approved', role: 'Admin' }, SYSTEM);
  await startSession(id);
  return loadedPayload(r.state, toSession(r.state.users.find((u) => u.id === id)!));
});
