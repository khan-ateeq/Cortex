import { route } from '@/server/http';
import { env } from '@/server/env';
import { HttpError, runResearch, SYSTEM } from '@/server/service';
import { getStore } from '@/server/store';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
/** Weekly research refresh (counts + audit reports) (Vercel Cron, see vercel.json). Vercel sends Authorization: Bearer CRON_SECRET. */
export const GET = route(async (req) => {
  if (!env.cronSecret || req.headers.get('authorization') !== `Bearer ${env.cronSecret}`) throw new HttpError(401, 'Unauthorised');
  const state = await getStore().load();
  const out: { clientId: string; added: number; errors: number }[] = [];
  for (const c of state.clients) {
    const r = await runResearch(c.id, SYSTEM).catch(() => null);
    out.push({ clientId: c.id, added: r?.added ?? 0, errors: r ? r.errors.length : 1 });
  }
  return { refreshed: out.length, results: out };
});
