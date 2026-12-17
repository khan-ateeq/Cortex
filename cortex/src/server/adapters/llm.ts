// LLMProvider: Gemini (default, free tier), Claude, or a deterministic mock labelled DEMO.
import { GoogleGenAI } from '@google/genai';
import Anthropic from '@anthropic-ai/sdk';
import type { ZodType } from 'zod';
import { env, modes } from '../env';
import { parseJsonLoose } from '../../core/prompts';
import { limit } from './cache';

export interface LLMProvider {
  name: string;
  demo: boolean;
  complete(prompt: string, opts?: { json?: boolean; maxTokens?: number; webSearch?: boolean }): Promise<string>;
}

class GeminiLLM implements LLMProvider {
  name = `Gemini (${env.geminiModel})`;
  demo = false;
  private ai = new GoogleGenAI({ apiKey: env.geminiKey! });
  async complete(prompt: string, opts: { json?: boolean; maxTokens?: number; webSearch?: boolean } = {}) {
    await limit('gemini', 1000);
    const config: Record<string, unknown> = {
      temperature: 0.2,
      maxOutputTokens: opts.maxTokens ?? 2048,
    };
    if (opts.webSearch) {
      config.tools = [{ googleSearch: {} }];
    } else if (opts.json) {
      config.responseMimeType = 'application/json';
    }
    const r = await this.ai.models.generateContent({
      model: env.geminiModel,
      contents: prompt,
      config,
    });
    return r.text ?? '';
  }
}

class ClaudeLLM implements LLMProvider {
  name = `Claude (${env.anthropicModel})`;
  demo = false;
  private c = new Anthropic({ apiKey: env.anthropicKey! });
  async complete(prompt: string, opts: { json?: boolean; maxTokens?: number } = {}) {
    await limit('anthropic', 500);
    const r = await this.c.messages.create({ model: env.anthropicModel, max_tokens: opts.maxTokens ?? 2048, messages: [{ role: 'user', content: prompt }] });
    return r.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  }
}

/** Mock: no network. Good enough to demo every flow end to end; every output is marked DEMO. */
export class MockLLM implements LLMProvider {
  name = 'Mock AI (DEMO)';
  demo = true;
  async complete(prompt: string) {
    if (prompt.includes('extract structured insights')) {
      const data = prompt.slice(prompt.lastIndexOf('<data>') + 6, prompt.lastIndexOf('</data>'));
      const services = [...prompt.matchAll(/(\w+) = ([^;\n]+)/g)].map((m) => ({ id: m[1], name: m[2].toLowerCase() }));
      const insights = data
        .split(/\n|(?<=[.?!])\s+/)
        .map((s) => s.replace(/^[-•*\s]+/, '').trim())
        .filter((s) => s.length > 12)
        .map((s) => {
          const l = s.toLowerCase();
          const type = /cost|price|pricing|quote/.test(l) ? 'pricing_question' : /\?$/.test(s) ? 'question' : /not ready|no for now|decline|not interested/.test(l) ? 'declined' : /late|unhappy|delay|complain/.test(l) ? 'complaint' : /need more|want more|can you|please add/.test(l) ? 'request' : /budget/.test(l) ? 'budget_hint' : /goal|want to be/.test(l) ? 'goal' : /cannot|can't|barely|problem|struggl/.test(l) ? 'problem' : null;
          const svc = services.find((x) => x.name.split(/[ (]/).some((w) => w.length > 3 && l.includes(w))) ?? (l.includes('reddit') ? { id: 'reddify' } : l.includes('video') ? { id: 'youtube' } : l.includes('maps') ? { id: 'footfall' } : null);
          return type ? { type, service: svc?.id ?? null, quote: s.split(/\s+/).slice(0, 25).join(' '), confidence: 0.6 } : null;
        })
        .filter(Boolean)
        .slice(0, 8);
      return JSON.stringify({ insights });
    }
    if (prompt.includes('judge how well an agency service fits')) return JSON.stringify({ score: 0.6, reason: 'DEMO judgement from the mock AI: moderate fit.' });
    if (prompt.includes('Suggest 3 to 5 direct competitors')) {
      const name = /Business: ([^(\n]+)/.exec(prompt)?.[1]?.trim() ?? 'Client';
      return JSON.stringify({ competitors: ['Alpha', 'Beta', 'Gamma'].map((k) => ({ name: `${k} rival of ${name} (DEMO)`, website: `https://example.com/demo/${k.toLowerCase()}` })) });
    }
    if (prompt.includes('Write an upsell pitch')) {
      const data = prompt.slice(prompt.lastIndexOf('<data>') + 6, prompt.lastIndexOf('</data>'));
      return `THE SITUATION\n${/Client: (.*)/.exec(data)?.[1] ?? ''}\n\nTHE GAP\n${/Benchmark.*$/m.exec(data)?.[0] ?? 'No benchmark yet.'}\n\nWHAT WE RECOMMEND\n${/Recommended service: (.*)/.exec(data)?.[1] ?? ''}\n\nWHY NOW\n${/Suggested angle: (.*)/.exec(data)?.[1] ?? ''}\n\n(DEMO text from the mock AI. Set GEMINI_API_KEY for real writing.)`;
    }
    if (prompt.includes('tracked AI prompts')) return JSON.stringify({ appearances: 0 });
    return '{}';
  }
}

let cached: LLMProvider | null = null;
export function getLLM(): LLMProvider {
  if (cached) return cached;
  if (modes.llm === 'live') {
    if (env.llmProvider === 'claude' && env.anthropicKey) cached = new ClaudeLLM();
    else if (env.geminiKey) cached = new GeminiLLM();
  }
  return (cached ??= new MockLLM());
}

/** Structured JSON output validated by Zod, with one retry on invalid output. */
export async function llmJson<T>(llm: LLMProvider, prompt: string, schema: ZodType<T>): Promise<T> {
  let err: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await llm.complete(attempt ? `${prompt}\n\nYour previous reply was not valid JSON for the requested shape. Reply with JSON only.` : prompt, { json: true });
    try {
      return schema.parse(parseJsonLoose(text));
    } catch (e) {
      err = e;
    }
  }
  throw new Error(`AI output did not match the schema: ${err instanceof Error ? err.message.slice(0, 120) : 'invalid'}`);
}
