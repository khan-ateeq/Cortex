import { route } from '@/server/http';
import { authInfo, loadState, loadedPayload, sessionUser } from '@/server/service';
export const dynamic = 'force-dynamic';
/** The signed-in user's data, or what the login screen needs. */
export const GET = route(async () => {
  const state = await loadState();
  const user = await sessionUser(state);
  return user ? loadedPayload(state, user) : authInfo(state);
});
