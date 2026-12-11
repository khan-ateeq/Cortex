import { route } from '@/server/http';
import { HttpError, loadFor } from '@/server/service';
import { filterStateFor } from '@/core/access';
import { rankClients } from '@/core/engine';
import { monthKey } from '@/core/util';
export const dynamic = 'force-dynamic';
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const { state, user } = await loadFor();
  const s = filterStateFor(state, user);
  const client = s.clients.find((c) => c.id === id);
  if (!client) throw new HttpError(404, 'Client not found');
  const now = new Date();
  const { all } = rankClients(s, monthKey(now), now);
  const own = <T extends { clientId: string }>(xs: T[]) => xs.filter((x) => x.clientId === id);
  return {
    client,
    services: own(s.clientServices),
    moms: own(s.moms).sort((a, b) => b.date.localeCompare(a.date)),
    insights: own(s.insights),
    competitors: own(s.competitors),
    activities: own(s.activities),
    opportunities: all.filter((o) => o.clientId === id).sort((a, b) => b.priority - a.priority),
    pitches: own(s.pitches),
  };
});
