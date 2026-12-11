import { z } from 'zod';
import { route, body } from '@/server/http';
import { HttpError, loadFor } from '@/server/service';
import { getLLM, llmJson } from '@/server/adapters/llm';
import { searchFor } from '@/server/adapters/research';
import { CompetitorsOut, competitorPrompt } from '@/core/prompts';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const In = z.object({ clientName: z.string().max(200), website: z.string().max(500), industry: z.string().max(60), summary: z.string().max(2000) });
export const POST = route(async (req) => {
  const i = In.parse(await body(req));
  const { user } = await loadFor();
  if (user.role === 'BD') throw new HttpError(403, 'Read-only role');
  const results = await searchFor().search(`${i.clientName} competitors`).catch(() => []);
  const out = await llmJson(getLLM(), competitorPrompt({ ...i, searchResults: results.map((r) => `${r.title} ${r.link} ${r.snippet}`).join('\n') }), CompetitorsOut);
  return { competitors: out.competitors.map((c) => ({ name: c.name, website: /^https:\/\//.test(c.website) ? c.website : '' })) };
});
