import { route } from '@/server/http';
import { loadFor, snapshotMonth } from '@/server/service';
import { filterStateFor } from '@/core/access';
export const dynamic = 'force-dynamic';
/** Save this month's client ranks and every score input with the config version. */
export const POST = route(async () => {
  const { user } = await loadFor();
  const r = await snapshotMonth(user);
  return { month: r.month, state: filterStateFor(r.state, user) };
});
