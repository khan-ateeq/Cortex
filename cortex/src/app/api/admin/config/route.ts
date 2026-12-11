import { z } from 'zod';
import { route, body } from '@/server/http';
import { HttpError, loadFor, perform } from '@/server/service';
import { ActionS } from '@/core/action-schema';
export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const { state, user } = await loadFor();
  if (user.role !== 'Admin' && user.role !== 'Lead') throw new HttpError(403, 'Admin or Lead only');
  return { config: state.config, history: state.configHistory, services: state.services };
});
const In = z.object({ weights: z.record(z.string(), z.unknown()).optional(), fitMatrix: z.record(z.string(), z.record(z.string(), z.number())).optional() });
export const PUT = route(async (req) => {
  const b = In.parse(await body(req));
  const a = ActionS.parse({ type: 'config.update', ...b });
  const r = await perform(a as never);
  return { config: r.state.config };
});
