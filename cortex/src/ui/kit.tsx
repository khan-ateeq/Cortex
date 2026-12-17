'use client';
import React, { useEffect, useRef, useState } from 'react';

type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({
  kind = 'secondary',
  small,
  className = '',
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind; small?: boolean }) {
  const base = 'inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';
  const size = small ? 'h-8 px-3 text-[13px]' : 'h-9 px-4 text-sm';
  const k = {
    primary: 'bg-blue text-white hover:brightness-110 dark:text-[#202124]',
    secondary: 'border border-line text-blue hover:bg-bluebg',
    ghost: 'text-blue hover:bg-bluebg',
    danger: 'border border-line text-red hover:bg-redbg',
  }[kind];
  return <button type={p.type ?? 'button'} className={`${base} ${size} ${k} ${className}`} {...p} />;
}

export function Chip({ tone = 'grey', children, title }: { tone?: 'grey' | 'blue' | 'green' | 'amber' | 'red' | 'outline'; children: React.ReactNode; title?: string }) {
  const t = {
    grey: 'bg-surface text-ink2 border border-line',
    blue: 'bg-bluebg text-blue',
    green: 'bg-greenbg text-green',
    amber: 'bg-amberbg text-amber',
    red: 'bg-redbg text-red',
    outline: 'border border-line text-ink2',
  }[tone];
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2.5 h-6 text-xs font-medium whitespace-nowrap ${t}`}>
      {children}
    </span>
  );
}

export const Demo = () => <Chip tone="outline" title="Invented data for the demo">DEMO</Chip>;

export function Card({ children, className = '', ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`rounded-2xl border border-line bg-raised shadow-[0_1px_2px_rgba(60,64,67,0.06)] transition-shadow ${className}`} {...p}>
      {children}
    </div>
  );
}

export function SectionTitle({ title, sub, right }: { title: string; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div>
        <h1 className="text-[22px] leading-tight font-normal text-ink">{title}</h1>
        {sub && <p className="text-ink2 text-sm mt-1">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap gap-2">{right}</div>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="text-ink2">{label}</span>
      {children}
      {hint && <span className="text-xs text-ink2">{hint}</span>}
    </label>
  );
}

export const inputCls = 'h-9 rounded-md border border-line bg-bg px-2.5 outline-none focus:border-blue';
export const areaCls = 'rounded-md border border-line bg-bg p-2.5 outline-none focus:border-blue';

export function Select<T extends string>({
  value,
  options,
  onChange,
  disabled,
  ariaLabel,
}: {
  value: T | '' | null;
  options: { value: T | ''; label: string }[];
  onChange: (v: T | '') => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <select aria-label={ariaLabel} disabled={disabled} className={inputCls} value={value ?? ''} onChange={(e) => onChange(e.target.value as T | '')}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-line overflow-x-auto no-print">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`h-11 px-4 text-sm whitespace-nowrap border-b-2 -mb-px ${value === t.id ? 'border-blue text-blue font-medium' : 'border-transparent text-ink2 hover:text-ink hover:bg-hover'}`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-xs text-ink2">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line p-8 text-center">
      <p className="text-ink font-medium">{title}</p>
      {body && <p className="text-ink2 text-sm mt-1 max-w-md mx-auto">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Bar({ value, tone = 'blue', label }: { value: number; tone?: 'blue' | 'red' | 'grey'; label?: string }) {
  const c = tone === 'red' ? 'bg-red' : tone === 'grey' ? 'bg-ink2' : 'bg-blue';
  return (
    <div className="h-1.5 w-full rounded-full bg-track overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={value} aria-label={label}>
      <div className={`h-full rounded-full ${c}`} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-24 rounded-xl bg-surface animate-pulse" />
      ))}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red/40 bg-redbg text-red p-4 text-sm flex items-center justify-between gap-3">
      <span>{message}</span>
      {onRetry && <Button small kind="danger" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** Inline dialog (browser dialogs are blocked in the artifact frame). */
export function Dialog({ open, title, children, onClose, footer }: { open: boolean; title: string; children: React.ReactNode; onClose: () => void; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    ref.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus();
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 no-print" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-lg rounded-2xl bg-raised border border-line shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 pt-5 pb-2 text-lg text-ink">{title}</div>
        <div className="px-5 pb-4 space-y-3">{children}</div>
        {footer && <div className="px-5 pb-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

/** Ask for a short reason (pin, skip, won, lost). */
export function useReason() {
  const [st, setSt] = useState<{ title: string; resolve: (v: string | null) => void } | null>(null);
  const [text, setText] = useState('');
  const ask = (title: string) => new Promise<string | null>((resolve) => { setText(''); setSt({ title, resolve }); });
  const close = (v: string | null) => { st?.resolve(v); setSt(null); };
  const node = (
    <Dialog
      open={!!st}
      title={st?.title ?? ''}
      onClose={() => close(null)}
      footer={
        <>
          <Button kind="ghost" onClick={() => close(null)}>Cancel</Button>
          <Button kind="primary" disabled={!text.trim()} onClick={() => close(text.trim())}>Save</Button>
        </>
      }
    >
      <textarea className={`${areaCls} w-full`} rows={3} placeholder="Reason (logged)" value={text} onChange={(e) => setText(e.target.value)} />
    </Dialog>
  );
  return { ask, node };
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line px-4 py-3 bg-raised">
      <div className="text-xs text-ink2">{label}</div>
      <div className="text-[22px] text-ink num mt-0.5 whitespace-nowrap">{value}</div>
      {sub && <div className="text-xs text-ink2 mt-0.5">{sub}</div>}
    </div>
  );
}

export function Table({ head, children, className = '' }: { head: React.ReactNode[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={`scroll rounded-xl border border-line ${className}`}>
      <table className="w-full text-[13px] border-collapse">
        <thead>
          <tr className="text-left text-ink2 bg-surface">
            {head.map((h, i) => (
              <th key={i} className="font-medium px-3 py-2 border-b border-line whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

/** Only link to https URLs from data. */
export function SafeLink({ href, children }: { href?: string; children: React.ReactNode }) {
  if (!href || !/^https:\/\//.test(href)) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  );
}
