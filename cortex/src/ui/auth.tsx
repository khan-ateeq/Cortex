'use client';
import React, { useState } from 'react';
import type { AuthInfo, Backend, LoadResult } from './app-context';
import { Button, Field, inputCls, Select } from './kit';
import type { Role } from '../core/types';

const ROLES: { value: Role; label: string }[] = [
  { value: 'AM', label: 'Account manager (AM)' },
  { value: 'BD', label: 'Business development (BD)' },
  { value: 'Lead', label: 'Team lead' },
  { value: 'Admin', label: 'Admin' },
];

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <span className="rounded-lg bg-blue text-white dark:text-[#202124] grid place-items-center font-medium shrink-0" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      C
    </span>
  );
}

export function AuthScreen({ backend, info, onDone }: { backend: Backend; info: AuthInfo; onDone: (r: LoadResult) => void }) {
  const [tab, setTab] = useState<'login' | 'signup'>(info.method === 'claude' ? 'signup' : 'login');
  const [f, setF] = useState({ email: info.email ?? '', name: '', role: (info.role ?? 'AM') as Role, password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pwd = info.method === 'password';

  const run = async (p: () => Promise<LoadResult>) => {
    setBusy(true);
    setErr(null);
    try {
      onDone(await p());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  if (info.status === 'pending' || info.status === 'rejected')
    return (
      <Shell>
        <h1 className="text-[22px] text-ink font-normal">{info.status === 'pending' ? 'Waiting for approval' : 'Request not approved'}</h1>
        <p className="text-sm text-ink2 mt-2">
          {info.status === 'pending'
            ? `${info.email} asked to join as ${info.role}. An Admin will review the request. You can log in once it is approved.`
            : `An Admin did not approve the request for ${info.email}. Ask your Admin, or sign up again with the right role.`}
        </p>
        <div className="flex gap-2 mt-5">
          <Button kind="primary" disabled={busy} onClick={() => run(() => backend.load())}>Check again</Button>
          {info.status === 'rejected' && <Button onClick={() => onDone({ auth: { ...info, status: undefined } })}>Sign up again</Button>}
          {pwd && <Button kind="ghost" onClick={() => onDone({ auth: { ...info, status: undefined } })}>Back to log in</Button>}
        </div>
      </Shell>
    );

  const signupOk = f.name.trim() && /\S+@\S+\.\S+/.test(f.email) && (!pwd || (f.password.length >= 8 && f.password === f.confirm));
  return (
    <Shell>
      <h1 className="text-[24px] text-ink font-normal">{tab === 'login' ? 'Log in to Cortex' : 'Create your Cortex account'}</h1>
      <p className="text-sm text-ink2 mt-1">
        {tab === 'login' ? 'Use the email you signed up with.' : 'An Admin approves every new account before it can log in.'}
      </p>
      {pwd && (
        <div className="flex gap-1 mt-5 border-b border-line" role="tablist">
          {(['login', 'signup'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setErr(null); }} className={`h-10 px-4 text-sm border-b-2 -mb-px ${tab === t ? 'border-blue text-blue font-medium' : 'border-transparent text-ink2'}`}>
              {t === 'login' ? 'Log in' : 'Sign up'}
            </button>
          ))}
        </div>
      )}
      <form
        className="space-y-3 mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (tab === 'login') run(() => backend.login!(f.email.trim(), f.password));
          else if (signupOk) run(() => backend.signup({ email: f.email.trim(), name: f.name.trim(), role: f.role, password: pwd ? f.password : undefined }));
        }}
      >
        {tab === 'signup' && (
          <Field label="Full name"><input className={inputCls} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        )}
        <Field label="Work email"><input className={inputCls} type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        {tab === 'signup' && (
          <Field label="Sign up as"><Select ariaLabel="Sign up as" value={f.role} options={ROLES} onChange={(v) => setF({ ...f, role: (v || 'AM') as Role })} /></Field>
        )}
        {pwd && (
          <Field label="Password" hint={tab === 'signup' ? 'At least 8 characters' : undefined}>
            <input className={inputCls} type="password" autoComplete={tab === 'login' ? 'current-password' : 'new-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </Field>
        )}
        {pwd && tab === 'signup' && (
          <Field label="Confirm password"><input className={inputCls} type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
        )}
        {pwd && tab === 'signup' && f.confirm && f.confirm !== f.password && <p className="text-xs text-red">Passwords do not match.</p>}
        {err && <p role="alert" className="text-sm text-red">{err}</p>}
        <Button kind="primary" className="w-full !h-10" disabled={busy || (tab === 'signup' ? !signupOk : !f.email || (pwd && !f.password))} onClick={() => {}} type="submit">
          {busy ? 'Please wait…' : tab === 'login' ? 'Log in' : 'Request access'}
        </Button>
      </form>
      {info.method === 'claude' && (
        <p className="text-xs text-ink2 mt-4">In this claude.ai version you sign in with your claude.ai account. Cortex links your account to the email above.</p>
      )}
      {info.message && <p className="text-xs text-ink2 mt-3">{info.message}</p>}
      {info.demoAccounts && info.demoAccounts.length > 0 && (
        <div className="mt-6 rounded-lg bg-surface p-3">
          <div className="text-xs font-medium text-ink2 mb-2">DEMO accounts{info.demoPassword ? ` · password: ${info.demoPassword}` : ''}</div>
          <div className="flex flex-wrap gap-1.5">
            {info.demoAccounts.map((a) => (
              <button
                key={a.email}
                type="button"
                className="text-xs rounded-full border border-line px-2.5 h-7 hover:bg-hover text-ink"
                onClick={() => {
                  setTab('login');
                  setF({ ...f, email: a.email, password: info.demoPassword ?? '' });
                  if (!pwd) run(() => backend.login!(a.email, ''));
                }}
              >
                {a.name} · {a.role}
              </button>
            ))}
          </div>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid place-items-center bg-surface px-4 py-10">
      <div className="w-full max-w-[440px] rounded-2xl border border-line bg-raised p-6 sm:p-9">
        <div className="flex items-center gap-2 mb-6">
          <Logo />
          <span className="text-[20px] text-ink">Cortex</span>
        </div>
        {children}
      </div>
    </div>
  );
}
