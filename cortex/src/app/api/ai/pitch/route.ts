import { z } from 'zod';
import { route, body } from '@/server/http';
import { draftPitch, HttpError, loadFor } from '@/server/service';
import { visibleClientIds } from '@/core/access';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const In = z.object({ pitchId: z.string() });
export const POST = route(async (req) => {
  const { pitchId } = In.parse(await body(req));
  const { state, user } = await loadFor();
  const p = state.pitches.find((x) => x.id === pitchId);
  if (!p || !visibleClientIds(state, user).has(p.clientId)) throw new HttpError(404, 'Pitch not found');
  return { text: await draftPitch(state, pitchId) };
});
