import { z } from 'zod';
import { route, body } from '@/server/http';
import { extractMom, HttpError, loadFor } from '@/server/service';
import { visibleClientIds } from '@/core/access';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const In = z.object({ clientId: z.string(), text: z.string().min(10).max(50000) });
export const POST = route(async (req) => {
  const { clientId, text } = In.parse(await body(req));
  const { state, user } = await loadFor();
  const c = state.clients.find((x) => x.id === clientId);
  if (!c || !visibleClientIds(state, user).has(clientId)) throw new HttpError(404, 'Client not found');
  return { insights: await extractMom(text, c.name, state) };
});
