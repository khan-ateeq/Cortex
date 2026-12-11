import { route } from '@/server/http';
import { runResearch } from '@/server/service';
import { filterStateFor } from '@/core/access';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;
/** Research agent for one client: competitors, counts, fit and the written audit report. */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const r = await runResearch(id);
  return { state: filterStateFor(r.state, r.user), added: r.added, errors: r.errors };
});
