import { route, body } from '@/server/http';
import { LoginS } from '@/core/action-schema';
import { authInfo, HttpError, loadState, loadedPayload, toSession } from '@/server/service';
import { startSession, verifyPassword } from '@/server/session';
export const dynamic = 'force-dynamic';

const tries = new Map<string, { n: number; at: number }>();
export const POST = route(async (req) => {
  const { email, password } = LoginS.parse(await body(req));
  const key = email.toLowerCase();
  const t = tries.get(key);
  if (t && t.n >= 8 && Date.now() - t.at < 10 * 60_000) throw new HttpError(429, 'Too many attempts. Wait 10 minutes.');
  const state = await loadState();
  const u = state.users.find((x) => x.email.toLowerCase() === key);
  if (!u || !verifyPassword(password, u.passwordHash)) {
    tries.set(key, { n: (t?.n ?? 0) + 1, at: Date.now() });
    throw new HttpError(401, 'Wrong email or password');
  }
  tries.delete(key);
  if (u.status !== 'approved') return authInfo(state, { status: u.status === 'rejected' ? 'rejected' : 'pending', email: u.email, role: u.role });
  await startSession(u.id);
  return loadedPayload(state, toSession(u));
});
