import { route } from '@/server/http';
import { loadFor } from '@/server/service';
import { filterStateFor } from '@/core/access';
import { rankClients } from '@/core/engine';
import { monthKey } from '@/core/util';
export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const { state, user } = await loadFor();
  const s = filterStateFor(state, user);
  const now = new Date();
  const { cards } = rankClients(s, monthKey(now), now);
  return {
    clients: cards.map((c) => ({ ...c.client, rank: c.best ? c.rank : null, bestService: c.best?.serviceId ?? null, opportunityScore: c.best?.opportunityScore ?? null })),
  };
});
