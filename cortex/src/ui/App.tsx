'use client';
import React, { useEffect, useState } from 'react';
import { AppProvider, needsAuth, useApp, type Backend, type LoadResult } from './app-context';
import { Shell } from './shell';
import { Dashboard } from './dashboard';
import { HomeDashboard } from './home-dashboard';
import { UpSellerPage } from './upseller';
import { ClientPage, ClientsList } from './client';
import { CompetitorReview } from './research';
import { PitchEditor, PitchesList } from './pitch';
import { ReportPage } from './report';
import { Admin } from './admin';
import { AssistantPage } from './assistant';
import { AuthScreen } from './auth';
import { ErrorBox, Skeleton } from './kit';

function Routes() {
  const { route } = useApp();
  if (route.startsWith('client-')) return <ClientPage s={route.slice(7)} />;
  if (route.startsWith('pitch-')) return <PitchEditor s={route.slice(6)} />;
  if (route.startsWith('report-')) return <ReportPage s={route.slice(7)} />;
  if (route.startsWith('admin-')) return <Admin initial={route.slice(6)} />;
  if (route === 'assistant-summary') return <AssistantPage initialPrompt="Give me a monthly executive summary of revenue, top-performing clients, at-risk accounts, and recent MOM highlights." />;
  switch (route) {
    case 'clients':
      return <ClientsList />;
    case 'ranking':
      return <Dashboard />;
    case 'upseller':
      return <UpSellerPage />;
    case 'research':
      return <CompetitorReview />;
    case 'pitches':
      return <PitchesList />;
    case 'assistant':
      return <AssistantPage />;
    case 'admin':
      return <Admin />;
    default:
      return <HomeDashboard />;
  }
}

class Boundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  render() {
    if (this.state.err)
      return (
        <div className="p-6 max-w-xl">
          <ErrorBox message={`This screen hit an error: ${this.state.err.message}`} onRetry={() => this.setState({ err: null })} />
        </div>
      );
    return this.props.children;
  }
}

export function ZehenApp({ backend }: { backend: Backend }) {
  const [res, setRes] = useState<LoadResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => {
    setErr(null);
    backend.load().then(setRes).catch((e) => setErr(e instanceof Error ? e.message : 'Could not load data'));
  };
  useEffect(load, [backend]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err)
    return (
      <div className="p-6 max-w-xl mx-auto mt-16">
        <ErrorBox message={err} onRetry={load} />
      </div>
    );
  if (!res)
    return (
      <div className="p-6 max-w-5xl mx-auto mt-10">
        <div className="text-ink2 mb-4">Loading Cortex…</div>
        <Skeleton rows={4} />
      </div>
    );
  if (needsAuth(res)) return <AuthScreen backend={backend} info={res.auth} onDone={setRes} />;
  return (
    <AppProvider key={res.user.id} backend={backend} loaded={res} onLogout={setRes}>
      <Shell>
        <Boundary>
          <Routes />
        </Boundary>
      </Shell>
    </AppProvider>
  );
}

export const CortexApp = ZehenApp;
