import { z } from 'zod';
import { route, body } from '@/server/http';
import { loadFor } from '@/server/service';
import { getLLM } from '@/server/adapters/llm';
import { answerLocally, assistantPrompt, assistantScopeLabel } from '@/core/assistant';

export const dynamic = 'force-dynamic';

const AskS = z.object({
  question: z.string().min(1).max(2000),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) }))
    .max(12)
    .optional(),
});

/** Role-scoped AI assistant: Admin sees all AMs & clients; AM sees only their own clients. */
export const POST = route(async (req) => {
  const { state, user } = await loadFor();
  const { question, history } = AskS.parse(await body(req));
  const llm = getLLM();
  const now = new Date();
  let answer: string;
  let mode: 'live' | 'demo' = 'demo';

  if (!llm.demo) {
    try {
      answer = await llm.complete(assistantPrompt(state, user, question, history ?? [], now), { maxTokens: 1200 });
      mode = 'live';
    } catch {
      answer = answerLocally(state, user, question, now);
    }
  } else {
    answer = answerLocally(state, user, question, now);
  }

  return { answer, mode, model: llm.name, scopeLabel: assistantScopeLabel(user) };
});
