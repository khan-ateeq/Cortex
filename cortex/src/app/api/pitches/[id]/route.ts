import { z } from 'zod';
import { route, body } from '@/server/http';
import { perform } from '@/server/service';
import { filterStateFor } from '@/core/access';
export const dynamic = 'force-dynamic';
const In = z.object({
  status: z.enum(['draft', 'reviewed', 'used', 'won', 'lost']).optional(),
  reason: z.string().max(500).optional(),
  body: z.string().max(20000).optional(),
  approvedEstimates: z.boolean().optional(),
});
/** Update a pitch: status (Draft > AM reviewed > Used > Won/Lost, reason required for outcomes), text or estimate approval. */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const p = In.parse(await body(req));
  let r;
  if (p.body !== undefined || p.approvedEstimates !== undefined)
    r = await perform({ type: 'pitch.update', id, patch: { ...(p.body !== undefined && { body: p.body }), ...(p.approvedEstimates !== undefined && { approvedEstimates: p.approvedEstimates }) } });
  if (p.status) r = await perform({ type: 'pitch.status', id, status: p.status, reason: p.reason });
  if (!r) return { ok: true };
  return { pitch: r.state.pitches.find((x) => x.id === id), state: filterStateFor(r.state, r.user) };
});
