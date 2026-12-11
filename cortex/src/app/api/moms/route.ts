import { route, body } from '@/server/http';
import { MomWebhookS } from '@/core/action-schema';
import { env } from '@/server/env';
import { extractMom, HttpError, perform, SYSTEM } from '@/server/service';
import { getStore } from '@/server/store';
import { isoDate, uid } from '@/core/util';
import type { InsightType } from '@/core/types';
export const dynamic = 'force-dynamic';

/**
 * Inbound MOMs from the Call Assistant (v5.3).
 * Header: x-zehen-secret: <MOM_WEBHOOK_SECRET>. Body: { clientId | clientName, text, date?, title?, externalId? }.
 */
export const POST = route(async (req) => {
  if (!env.momWebhookSecret) throw new HttpError(503, 'MOM webhook is disabled: set MOM_WEBHOOK_SECRET');
  if (req.headers.get('x-zehen-secret') !== env.momWebhookSecret) throw new HttpError(401, 'Bad webhook secret');
  const m = MomWebhookS.parse(await body(req));
  const state = await getStore().load();
  const client = m.clientId ? state.clients.find((c) => c.id === m.clientId) : state.clients.find((c) => c.name.toLowerCase() === m.clientName!.toLowerCase());
  if (!client) throw new HttpError(404, 'Client not found');
  const momId = m.externalId ? `mo_ext_${m.externalId.replace(/[^\w-]/g, '').slice(0, 60)}` : uid('mo');
  if (state.moms.some((x) => x.id === momId)) return { momId, duplicate: true };
  const date = m.date?.slice(0, 10) ?? isoDate(new Date());
  let insights: Awaited<ReturnType<typeof extractMom>> = [];
  let extraction = 'ok';
  try {
    insights = await extractMom(m.text, client.name, state);
  } catch {
    extraction = 'failed: MOM saved without insights';
  }
  await perform(
    {
      type: 'mom.add',
      mom: { id: momId, clientId: client.id, date, title: m.title ?? `Call on ${date}`, text: m.text, source: 'call_assistant', demo: false },
      insights: insights.map((i) => ({ id: uid('in'), momId, clientId: client.id, type: i.type as InsightType, serviceId: i.service, quote: i.quote, date, confidence: i.confidence })),
    },
    SYSTEM,
  );
  return { momId, insights: insights.length, extraction };
});
