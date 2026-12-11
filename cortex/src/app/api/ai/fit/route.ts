import { z } from 'zod';
import { route, body } from '@/server/http';
import { HttpError, loadFor } from '@/server/service';
import { getLLM, llmJson } from '@/server/adapters/llm';
import { FitOut, fitPrompt } from '@/core/prompts';
export const dynamic = 'force-dynamic';
const In = z.object({ clientName: z.string().max(200), industry: z.string().max(60), summary: z.string().max(2000), serviceName: z.string().max(200), unit: z.string().max(200) });
export const POST = route(async (req) => {
  const i = In.parse(await body(req));
  const { user } = await loadFor();
  if (user.role === 'BD') throw new HttpError(403, 'Read-only role');
  return llmJson(getLLM(), fitPrompt(i), FitOut);
});
