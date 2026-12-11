import { route, body } from '@/server/http';
import { ActionS } from '@/core/action-schema';
import { filterStateFor } from '@/core/access';
import type { Action } from '@/core/actions';
import { perform } from '@/server/service';
export const dynamic = 'force-dynamic';
/** Generic action endpoint used by the UI. Every action is validated, role-checked and audited. */
export const POST = route(async (req) => {
  const { action } = await body<{ action: unknown }>(req);
  const a = ActionS.parse(action) as unknown as Action;
  const { state, user } = await perform(a);
  return { state: filterStateFor(state, user) };
});
