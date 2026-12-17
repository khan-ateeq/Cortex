'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Action } from '../core/actions';
import { canPerform } from '../core/access';
import { rankClients } from '../core/engine';
import type { AppState, ClientCard, Opportunity, Role, SessionUser } from '../core/types';
import { monthKey } from '../core/util';

export interface AiClient {
  label: string;
  extractMom(i: { clientName: string; text: string; services: { id: string; name: string }[] }): Promise<{ type: string; service: string | null; quote: string; confidence: number }[]>;
  fitCheck(i: { clientName: string; industry: string; summary: string; serviceName: string; unit: string }): Promise<{ score: number; reason: string }>;
  suggestCompetitors(i: { clientName: string; website: string; industry: string; summary: string }): Promise<{ name: string; website: string }[]>;
  draftPitch(i: { pitchId: string; prompt: string }): Promise<string>;
  askAssistant?: (i: { question: string; history: { role: 'user' | 'assistant'; text: string }[] }) => Promise<{ answer: string; mode: 'live' | 'demo'; model: string; scopeLabel: string }>;
}

export interface Loaded {
  state: AppState;
  user: SessionUser;
  mode: 'demo' | 'live' | 'artifact-preview' | 'artifact-shared';
  notice?: string;
  research: 'live' | 'mock' | 'ai-estimate' | 'none';
}

/** What the login screen needs to know. */
export interface AuthInfo {
  method: 'password' | 'claude'; // password = Vercel app; claude = tied to the viewer's claude.ai account
  status?: 'pending' | 'rejected'; // this person already asked to join
  email?: string;
  role?: Role;
  demoAccounts?: { email: string; name: string; role: Role }[];
  demoPassword?: string;
  message?: string;
}
export type LoadResult = Loaded | { auth: AuthInfo };
export const needsAuth = (r: LoadResult): r is { auth: AuthInfo } => 'auth' in r;

export interface SignupForm {
  email: string;
  name: string;
  role: Role;
  password?: string;
}

export interface Backend {
  kind: 'artifact' | 'server';
  load(): Promise<LoadResult>;
  login?(email: string, password: string): Promise<LoadResult>;
  signup(f: SignupForm): Promise<LoadResult>;
  logout(): Promise<LoadResult>;
  dispatch(action: Action): Promise<AppState>;
  ai: AiClient | null;
  /** Research agent: competitors, counts and the written audit for one client. */
  runResearch?: (clientId: string, onStep?: (step: string) => void) => Promise<AppState>;
  saveShared?: () => Promise<Loaded>;
  saveFile?: (name: string, content: string | ArrayBuffer, mime: string) => Promise<void>;
  canPrint: boolean;
  /** false = signed in by the host (claude.ai shared workspace), no log out */
  canLogout?: boolean;
  subscribe?: (cb: (s: AppState) => void) => () => void;
}

interface Ctx {
  backend: Backend;
  state: AppState;
  user: SessionUser;
  loaded: Loaded;
  now: Date;
  month: string;
  cards: ClientCard[];
  all: Opportunity[];
  dispatch: (a: Action) => Promise<boolean>;
  can: (a: Action) => boolean;
  toast: (msg: string, tone?: 'info' | 'error') => void;
  setLoaded: (l: Loaded) => void;
  route: string;
  go: (r: string) => void;
  research: (clientId: string) => Promise<void>;
  researching: Record<string, string>; // clientId -> current step
  logout: () => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
};

export const slug = (id: string) => id.replace(/_/g, '-');
export const fromSlug = (s: string, ids: string[]) => ids.find((id) => slug(id) === s) ?? null;

function readHash() {
  if (typeof window === 'undefined') return 'dashboard';
  return window.location.hash.replace(/^#/, '') || 'dashboard';
}

export function AppProvider({ backend, loaded: initial, onLogout, children }: { backend: Backend; loaded: Loaded; onLogout: (r: LoadResult) => void; children: React.ReactNode }) {
  const [loaded, setLoadedState] = useState(initial);
  const stateRef = useRef(initial.state);
  stateRef.current = loaded.state;
  const setLoaded = useCallback((next: Loaded) => {
    stateRef.current = next.state;
    setLoadedState(next);
  }, []);
  const [toasts, setToasts] = useState<{ id: number; msg: string; tone: 'info' | 'error' }[]>([]);
  const [route, setRoute] = useState(readHash);
  const [researching, setResearching] = useState<Record<string, string>>({});
  const [now] = useState(() => new Date());
  const month = monthKey(now);

  useEffect(() => {
    const f = () => {
      setRoute(readHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  useEffect(() => {
    if (!backend.subscribe) return;
    return backend.subscribe((s) => {
      stateRef.current = s;
      setLoadedState((l) => ({ ...l, state: s }));
    });
  }, [backend]);

  const toast = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3500);
  }, []);

  const state = loaded.state;
  const user = loaded.user;
  const computed = useMemo(() => rankClients(state, month, now), [state, month, now]);

  const can = useCallback((a: Action) => canPerform(stateRef.current, user, a).ok, [state, user]);
  const dispatch = useCallback(
    async (a: Action) => {
      const chk = canPerform(stateRef.current, user, a);
      if (!chk.ok) {
        toast(chk.reason, 'error');
        return false;
      }
      try {
        const next = await backend.dispatch(a);
        stateRef.current = next;
        setLoadedState((l) => ({ ...l, state: next }));
        return true;
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Something went wrong', 'error');
        return false;
      }
    },
    [backend, user, toast],
  );
  const go = useCallback((r: string) => {
    if (typeof window !== 'undefined') window.location.hash = r;
  }, []);
  const research = useCallback(
    async (clientId: string) => {
      if (!backend.runResearch) return toast('Research is not available here', 'error');
      setResearching((r) => ({ ...r, [clientId]: 'Starting the research agent…' }));
      try {
        const next = await backend.runResearch(clientId, (step) => setResearching((r) => ({ ...r, [clientId]: step })));
        stateRef.current = next;
        setLoadedState((l) => ({ ...l, state: next }));
        toast('Research finished. The audit report is ready.');
      } catch (e) {
        toast(`Research failed: ${e instanceof Error ? e.message : 'error'}`, 'error');
      } finally {
        setResearching((r) => {
          const n = { ...r };
          delete n[clientId];
          return n;
        });
      }
    },
    [backend, toast],
  );
  const logout = useCallback(async () => {
    onLogout(await backend.logout());
  }, [backend, onLogout]);

  const value: Ctx = { backend, state, user, loaded, now, month, ...computed, dispatch, can, toast, setLoaded, route, go, research, researching, logout };
  return (
    <AppCtx.Provider value={value}>
      {children}
      <div aria-live="polite" className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 items-center no-print">
        {toasts.map((t) => (
          <div key={t.id} className={`rounded-md px-4 py-2.5 text-sm shadow-lg max-w-[90vw] ${t.tone === 'error' ? 'bg-red text-white' : 'bg-[#323232] text-white'}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  );
}

export const svcName = (s: AppState, id: string) => s.services.find((x) => x.id === id)?.name ?? id;
export const clientName = (s: AppState, id: string) => s.clients.find((x) => x.id === id)?.name ?? id;
export const amName = (s: AppState, id: string) => s.ams.find((x) => x.id === id)?.name ?? 'Unassigned';
