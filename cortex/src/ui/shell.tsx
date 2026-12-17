'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, slug } from './app-context';
import { Logo } from './auth';
import { AssistantChat } from './assistant';

const ICONS: Record<string, string> = {
  dashboard: 'M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z',
  clients: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3m-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3m0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5m8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5',
  ranking: 'M7.5 21H2V9h5.5zm7.25-18h-5.5v18h5.5zM22 11h-5.5v10H22z',
  upseller: 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
  research: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14',
  planner: 'M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-2 .9-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2m0 16H5V10h14zM9 14H7v-2h2zm4 0h-2v-2h2zm4 0h-2v-2h2z',
  pitches: 'M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8zm2 16H8v-2h8zm0-4H8v-2h8zm-3-5V3.5L18.5 9z',
  assistant: 'M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z',
  admin: 'M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.46.46 0 0 0-.12-.61zM12 15.6A3.6 3.6 0 1 1 15.6 12 3.6 3.6 0 0 1 12 15.6',
};
export const Icon = ({ name, className = 'w-5 h-5' }: { name: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
    <path d={ICONS[name]} />
  </svg>
);

const ALL_NAV = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'clients', label: 'Clients' },
  { id: 'ranking', label: 'Ranking' },
  { id: 'upseller', label: 'UpSeller' },
  { id: 'research', label: 'Competitor Review' },
  { id: 'pitches', label: 'Pitches' },
  { id: 'assistant', label: 'Cortex AI' },
  { id: 'admin', label: 'Admin' },
];

function Search() {
  const { state, go } = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const out: { label: string; sub: string; route: string }[] = [];
    for (const c of state.clients) if (c.name.toLowerCase().includes(t)) out.push({ label: c.name, sub: 'Client', route: `client-${slug(c.id)}` });
    for (const m of state.moms)
      if ((m.title + ' ' + m.text).toLowerCase().includes(t)) {
        const c = state.clients.find((x) => x.id === m.clientId);
        out.push({ label: m.title, sub: `MOM · ${c?.name ?? ''} · ${m.date}`, route: `client-${slug(m.clientId)}` });
      }
    for (const c of state.competitors)
      if (c.name.toLowerCase().includes(t)) out.push({ label: c.name, sub: `Competitor of ${state.clients.find((x) => x.id === c.clientId)?.name ?? ''}`, route: `client-${slug(c.clientId)}` });
    return out.slice(0, 8);
  }, [q, state]);
  return (
    <div className="relative flex-1 max-w-[720px]">
      <div className="flex items-center gap-2 h-11 rounded-full bg-surface px-4 border border-transparent focus-within:bg-raised focus-within:border-line focus-within:shadow-sm">
        <Icon name="research" className="w-5 h-5 text-ink2" />
        <input
          ref={ref}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search clients, MOMs, competitors   ( / )"
          aria-label="Search"
          className="flex-1 bg-transparent outline-none h-full"
        />
      </div>
      {open && results.length > 0 && (
        <div className="absolute top-12 inset-x-0 z-40 rounded-xl border border-line bg-raised shadow-lg py-1">
          {results.map((r, i) => (
            <button key={i} className="w-full text-left px-4 py-2 hover:bg-hover" onMouseDown={() => { go(r.route); setQ(''); }}>
              <div className="text-sm text-ink truncate">{r.label}</div>
              <div className="text-xs text-ink2 truncate">{r.sub}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout, loaded, backend } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-2 h-10 pl-1 pr-3 rounded-full hover:bg-hover" aria-label="Account menu">
        <span className="w-8 h-8 rounded-full bg-bluebg text-blue grid place-items-center text-sm font-medium">{(user.name || '?').slice(0, 1).toUpperCase()}</span>
        <span className="text-left hidden lg:block leading-tight">
          <span className="block text-[13px] text-ink">{user.name}</span>
          <span className="block text-[11px] text-ink2">{user.role}</span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-40 w-64 rounded-xl border border-line bg-raised shadow-lg p-3" onMouseLeave={() => setOpen(false)}>
          <div className="text-sm text-ink">{user.name}</div>
          <div className="text-xs text-ink2">{user.email || 'no email'} · {user.role}</div>
          {loaded.mode === 'demo' && <div className="text-xs text-ink2 mt-1">Demo mode</div>}
          {backend.canLogout === false ? (
            <p className="text-xs text-ink2 mt-3">Signed in through your claude.ai account.</p>
          ) : (
            <button className="mt-3 w-full h-9 rounded-md border border-line text-sm text-blue hover:bg-bluebg" onClick={() => { setOpen(false); logout(); }}>
              {loaded.mode === 'artifact-preview' ? 'Switch DEMO account' : 'Log out'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { route, go, loaded, backend, toast, setLoaded, user, state } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const NAV = ALL_NAV.filter((n) => n.id !== 'admin' || user.role === 'Admin' || user.role === 'Lead');
  const pending = user.role === 'Admin' ? state.users.filter((u) => u.status === 'pending').length : 0;
  const active = route.startsWith('client-') || route.startsWith('report-') ? 'clients' : route.startsWith('pitch-') ? 'pitches' : route.startsWith('assistant') ? 'assistant' : route.startsWith('admin') ? 'admin' : NAV.some((n) => n.id === route) ? route : 'dashboard';
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 bg-bg/95 backdrop-blur border-b border-line no-print">
        <div className="h-[3px] w-full" style={{ background: 'linear-gradient(90deg, #1a73e8 0%, #34a853 34%, #fbbc04 68%, #ea4335 100%)' }} />
        <div className="flex items-center gap-3 px-3 sm:px-5 h-16">
          <button onClick={() => go('dashboard')} className="flex items-center gap-2 shrink-0" aria-label="Cortex home">
            <Logo />
            <span className="text-[20px] font-medium tracking-tight text-ink hidden sm:inline">Cortex</span>
          </button>
          <Search />
          <div className="flex items-center gap-2 shrink-0">
            <UserMenu />
          </div>
        </div>
        {(loaded.mode === 'demo' || loaded.mode === 'artifact-preview' || loaded.notice) && (
          <div className="px-5 py-1.5 text-xs bg-surface border-t border-line text-ink2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {loaded.mode === 'artifact-preview'
                ? 'Preview with DEMO data. Changes stay on this screen until you save them to the shared workspace.'
                : loaded.mode === 'demo'
                  ? 'Demo mode: DEMO data. Changes reset when the server restarts.'
                  : loaded.notice}
            </span>
            {loaded.mode === 'artifact-preview' && backend.saveShared && (
              <button
                className="text-blue font-medium"
                onClick={async () => {
                  try {
                    setLoaded(await backend.saveShared!());
                    toast('Saved. Your team now sees the same data.');
                  } catch (e) {
                    toast(e instanceof Error ? e.message : 'Could not save', 'error');
                  }
                }}
              >
                Save to shared workspace
              </button>
            )}
            {loaded.mode !== 'artifact-preview' && loaded.notice && loaded.mode !== 'live' && <span>{loaded.notice}</span>}
          </div>
        )}
      </header>
      <div className="flex flex-1">
        <nav className="hidden md:flex flex-col w-60 shrink-0 py-3 pr-3 no-print" aria-label="Main">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => go(n.id)}
              aria-current={active === n.id ? 'page' : undefined}
              className={`flex items-center gap-4 h-10 pl-6 rounded-r-full text-sm ${active === n.id ? 'bg-bluebg text-blue font-medium' : 'text-ink hover:bg-hover'}`}
            >
              <Icon name={n.id} />
              <span className="flex-1 text-left">{n.label}</span>
              {n.id === 'admin' && pending > 0 && <span className="mr-4 min-w-5 h-5 px-1.5 rounded-full bg-red text-white text-[11px] grid place-items-center" aria-label={`${pending} pending approvals`}>{pending}</span>}
            </button>
          ))}
          <div className="mt-auto px-6 py-4 text-xs text-ink2 leading-relaxed">
            Cortex by Team Zehen
            <br />
            AI Forge 2.0 · Problem 2.3
          </div>
        </nav>
        <main className="flex-1 min-w-0 px-4 sm:px-6 py-5 pb-24 md:pb-8 max-w-[1240px]">{children}</main>
      </div>
      {active !== 'assistant' && (
        <div className="no-print">
          {drawerOpen && (
            <div className="fixed bottom-20 md:bottom-20 right-4 z-50 w-[min(420px,calc(100vw-2rem))] rounded-2xl border border-line bg-raised shadow-2xl p-4 flex flex-col max-h-[75vh]">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 text-sm font-medium text-ink">
                  <Icon name="assistant" className="w-4 h-4 text-blue" />
                  Cortex AI
                </div>
                <div className="flex items-center gap-2">
                  <button className="text-xs text-blue hover:underline" onClick={() => { setDrawerOpen(false); go('assistant'); }}>Full screen</button>
                  <button className="text-xs text-ink2 hover:text-ink px-1.5" onClick={() => setDrawerOpen(false)} aria-label="Close assistant">✕</button>
                </div>
              </div>
              <AssistantChat compact />
            </div>
          )}
          <button
            onClick={() => setDrawerOpen((v) => !v)}
            className="fixed bottom-18 md:bottom-5 right-4 z-40 h-11 px-4 rounded-full bg-blue text-white shadow-lg hover:opacity-95 flex items-center gap-2 text-sm font-medium"
            aria-label="Toggle Cortex AI Assistant"
          >
            <Icon name="assistant" className="w-4 h-4" />
            <span>{drawerOpen ? 'Close AI' : 'Ask Cortex AI'}</span>
          </button>
        </div>
      )}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-bg border-t border-line flex overflow-x-auto no-print" aria-label="Main">
        {NAV.map((n) => (
          <button key={n.id} onClick={() => go(n.id)} className={`flex-1 min-w-[60px] flex flex-col items-center justify-center h-14 text-[11px] ${active === n.id ? 'text-blue' : 'text-ink2'}`}>
            <Icon name={n.id} />
            {n.label.split(' ')[0]}
          </button>
        ))}
      </nav>
    </div>
  );
}
