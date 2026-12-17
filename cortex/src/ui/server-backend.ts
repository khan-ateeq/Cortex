'use client';
// Backend for the Next.js app: every read and write goes through the API, which checks the session and role.
import type { AiClient, Backend, LoadResult, SignupForm } from './app-context';
import type { Action } from '../core/actions';
import type { AppState } from '../core/types';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ? `${j.error}${j.issues ? `: ${j.issues.join('; ')}` : ''}` : `Request failed (${r.status})`);
  return j as T;
}
const post = <T>(url: string, body: unknown) => call<T>(url, { method: 'POST', body: JSON.stringify(body) });

export class ServerBackend implements Backend {
  kind = 'server' as const;
  canPrint = true;
  canLogout = true;
  ai: AiClient = {
    label: 'server AI',
    extractMom: async (i) => {
      const clientId = this.last?.clients.find((c) => c.name === i.clientName)?.id ?? '';
      return (await post<{ insights: Awaited<ReturnType<AiClient['extractMom']>> }>('/api/ai/mom', { clientId, text: i.text })).insights;
    },
    fitCheck: (i) => post('/api/ai/fit', i),
    suggestCompetitors: async (i) => (await post<{ competitors: { name: string; website: string }[] }>('/api/ai/competitors', i)).competitors,
    draftPitch: async ({ pitchId }) => (await post<{ text: string }>('/api/ai/pitch', { pitchId })).text,
    askAssistant: (i) => post<{ answer: string; mode: 'live' | 'demo'; model: string; scopeLabel: string }>('/api/ai/assistant', i),
  };
  private last: AppState | null = null;
  private keep = (r: LoadResult) => {
    if (!('auth' in r)) this.last = r.state;
    return r;
  };

  load = async () => this.keep(await call<LoadResult>('/api/state'));
  login = async (email: string, password: string) => this.keep(await post<LoadResult>('/api/auth/login', { email, password }));
  signup = async (f: SignupForm) => this.keep(await post<LoadResult>('/api/auth/signup', f));
  logout = async () => post<LoadResult>('/api/auth/logout', {});

  async dispatch(action: Action) {
    const { state } = await post<{ state: AppState }>('/api/actions', { action });
    this.last = state;
    return state;
  }
  runResearch = async (clientId: string, onStep?: (s: string) => void) => {
    onStep?.('Researching competitors, counting activity and writing the audit. This can take a minute…');
    const r = await post<{ state: AppState; errors: string[] }>(`/api/clients/${encodeURIComponent(clientId)}/research`, {});
    this.last = r.state;
    if (r.errors.length) console.warn('Research warnings:', r.errors.length);
    return r.state;
  };
  saveFile = async (name: string, content: string | ArrayBuffer, mime: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}
