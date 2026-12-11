'use client';
import React, { useMemo, useState } from 'react';
import { useApp, clientName, slug, svcName } from './app-context';
import { areaCls, Bar, Button, Card, Chip, Demo, Empty, Field, inputCls, SectionTitle, Select, Stat, Table, Tabs } from './kit';
import { parseRateCsv } from '../core/actions';
import { calibrate } from '../core/calibration';
import { rankClients } from '../core/engine';
import { makeSeed } from '../core/seed';
import type { AppState, Role, ServiceDef, Weights } from '../core/types';
import { fmtDate, inr, INDUSTRY_LABEL, n2, PLATFORM_LABEL } from '../core/util';

type Tab = 'approvals' | 'bandwidth' | 'services' | 'weights' | 'fit' | 'calibration' | 'history' | 'data';

export function Admin({ initial }: { initial?: string }) {
  const { user, state, go } = useApp();
  const isAdmin = user.role === 'Admin';
  const amDetail = initial?.startsWith('am-') ? initial.slice(3) : null;
  const start = (amDetail ? 'bandwidth' : (initial as Tab)) || (isAdmin ? 'approvals' : 'bandwidth');
  const [tab, setTab] = useState<Tab>(start);
  const pending = state.users.filter((u) => u.status === 'pending').length;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    ...(isAdmin ? [{ id: 'approvals' as Tab, label: 'Approvals', count: pending }] : []),
    { id: 'bandwidth', label: 'AM bandwidth' },
    { id: 'services', label: 'Services & rate card' },
    { id: 'weights', label: 'Weights' },
    { id: 'fit', label: 'Fit matrix' },
    { id: 'calibration', label: 'Calibration' },
    { id: 'history', label: 'History & audit' },
    ...(isAdmin ? [{ id: 'data' as Tab, label: 'Data' }] : []),
  ];
  return (
    <div>
      <SectionTitle title="Admin" sub={isAdmin ? 'Approve signups, see each AM’s clients and hours, and manage the rate card and weights. Every change is versioned.' : 'Your team’s bandwidth. Settings are read-only for your role.'} />
      <Tabs<Tab> value={tab} onChange={(t) => { setTab(t); if (amDetail) go('admin'); }} tabs={tabs} />
      <div className="pt-5">
        {tab === 'approvals' && isAdmin && <Approvals />}
        {tab === 'bandwidth' && (amDetail ? <AmDetail amSlug={amDetail} /> : <Bandwidth />)}
        {tab === 'services' && <ServicesAdmin />}
        {tab === 'weights' && <WeightsAdmin />}
        {tab === 'fit' && <FitAdmin />}
        {tab === 'calibration' && <CalibrationView />}
        {tab === 'history' && <HistoryView />}
        {tab === 'data' && isAdmin && <DataAdmin />}
      </div>
    </div>
  );
}

const ROLE_OPTS: { value: Role; label: string }[] = [
  { value: 'AM', label: 'AM' },
  { value: 'BD', label: 'BD' },
  { value: 'Lead', label: 'Lead' },
  { value: 'Admin', label: 'Admin' },
];

function Approvals() {
  const { state, dispatch, toast } = useApp();
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const pending = state.users.filter((u) => u.status === 'pending').sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const others = state.users.filter((u) => u.status !== 'pending');
  const decide = async (id: string, status: 'approved' | 'rejected', role?: Role) => {
    if (await dispatch({ type: 'user.decide', id, status, role })) toast(status === 'approved' ? 'Approved. They can log in now.' : 'Request rejected');
  };
  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-[15px] text-ink mb-2">Waiting for approval <span className="text-ink2 text-sm">{pending.length}</span></h2>
        {pending.length === 0 ? <Empty title="No pending requests" body="New signups appear here. They cannot log in until you approve them." /> : (
          <Table head={['Name', 'Email', 'Signed up as', 'Requested', '']}>
            {pending.map((u) => (
              <tr key={u.id}>
                <td className="text-ink">{u.name} {u.demo && <Demo />}</td>
                <td>{u.email}</td>
                <td><Select ariaLabel={`Role for ${u.email}`} value={roles[u.id] ?? u.role} options={ROLE_OPTS} onChange={(v) => setRoles({ ...roles, [u.id]: (v || u.role) as Role })} /></td>
                <td className="whitespace-nowrap">{fmtDate(u.requestedAt)}</td>
                <td className="text-right whitespace-nowrap">
                  <Button small kind="primary" onClick={() => decide(u.id, 'approved', roles[u.id] ?? u.role)}>Approve</Button>{' '}
                  <Button small kind="ghost" onClick={() => decide(u.id, 'rejected')}>Reject</Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      <section>
        <h2 className="text-[15px] text-ink mb-2">All accounts</h2>
        <Table head={['Name', 'Email', 'Role', 'Status', 'Decided', '']}>
          {others.map((u) => (
            <tr key={u.id}>
              <td className="text-ink">{u.name} {u.demo && <Demo />}</td>
              <td>{u.email}</td>
              <td><Select ariaLabel={`Role for ${u.email}`} value={u.role} options={ROLE_OPTS} onChange={(v) => v && v !== u.role && dispatch({ type: 'user.update', id: u.id, patch: { role: v as Role } })} /></td>
              <td><Chip tone={u.status === 'approved' ? 'blue' : 'red'}>{u.status}</Chip></td>
              <td className="whitespace-nowrap">{fmtDate(u.decidedAt)}{u.decidedBy ? ` · ${u.decidedBy}` : ''}</td>
              <td className="text-right">
                {u.status === 'approved'
                  ? <Button small kind="ghost" className="!text-red" onClick={() => dispatch({ type: 'user.update', id: u.id, patch: { status: 'rejected' } })}>Remove access</Button>
                  : <Button small kind="ghost" onClick={() => decide(u.id, 'approved')}>Approve</Button>}
              </td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}

function amRows(state: AppState) {
  return state.ams
    .filter((a) => a.role === 'AM' || a.role === 'Lead')
    .map((a) => {
      const clients = state.clients.filter((c) => c.amId === a.id);
      return {
        am: a,
        clients,
        hours: clients.reduce((s, c) => s + (c.hoursPerMonth || 0), 0),
        countries: [...new Set(clients.map((c) => c.country).filter(Boolean))],
        services: [...new Set(state.clientServices.filter((cs) => clients.some((c) => c.id === cs.clientId)).map((cs) => cs.serviceId))],
      };
    })
    .filter((r) => r.clients.length || r.am.role === 'AM');
}

function Bandwidth() {
  const { state, go, user, dispatch } = useApp();
  const rows = amRows(state);
  const max = Math.max(1, ...rows.map((r) => r.hours));
  const leads = state.ams.filter((a) => a.role === 'Lead');
  const total = rows.reduce((s, r) => s + r.hours, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Account managers" value={rows.length} />
        <Stat label="Clients" value={state.clients.length} />
        <Stat label="Hours a month" value={total} sub="logged by AMs, all clients" />
        <Stat label="Countries" value={new Set(state.clients.map((c) => c.country).filter(Boolean)).size} />
      </div>
      <p className="text-sm text-ink2">AMs add their clients and the hours they spend on each. Click an AM to see their clients.</p>
      {rows.length === 0 ? <Empty title="No AMs yet" body="Approve AM signups to see them here." /> : (
        <Table head={['Account manager', 'Lead', 'Clients', 'Hours / month', 'Countries', 'Services taken']}>
          {rows.map((r) => (
            <tr key={r.am.id} className="hover:bg-hover cursor-pointer" onClick={() => go(`admin-am-${slug(r.am.id)}`)}>
              <td className="text-blue whitespace-nowrap">{r.am.name} {r.am.role === 'Lead' && <Chip>Lead</Chip>}</td>
              <td onClick={(e) => e.stopPropagation()}>
                {user.role === 'Admin' && r.am.role === 'AM' ? (
                  <Select ariaLabel={`Lead for ${r.am.name}`} value={r.am.leadId ?? ''} options={[{ value: '', label: 'None' }, ...leads.map((l) => ({ value: l.id, label: l.name }))]} onChange={(v) => dispatch({ type: 'am.update', amId: r.am.id, patch: { leadId: v || null } })} />
                ) : (
                  <span className="text-ink2">{state.ams.find((x) => x.id === r.am.leadId)?.name ?? '–'}</span>
                )}
              </td>
              <td className="num">{r.clients.length}</td>
              <td className="min-w-[150px]"><div className="flex items-center gap-2"><Bar value={r.hours / max} /><span className="num w-12 text-right">{r.hours} h</span></div></td>
              <td className="text-ink2">{r.countries.join(', ') || '–'}</td>
              <td className="text-ink2">{r.services.map((id) => svcName(state, id)).join(', ') || '–'}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function AmDetail({ amSlug }: { amSlug: string }) {
  const { state, go, cards } = useApp();
  const row = amRows(state).find((r) => slug(r.am.id) === amSlug);
  if (!row) return <Empty title="AM not found" action={<Button onClick={() => go('admin-bandwidth')}>All AMs</Button>} />;
  const max = Math.max(1, ...row.clients.map((c) => c.hoursPerMonth || 0));
  return (
    <div className="space-y-4">
      <button className="text-sm text-blue" onClick={() => go('admin-bandwidth')}>← All AMs</button>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[20px] text-ink font-normal">{row.am.name}</h2>
        <Chip>{row.am.role}</Chip>
        <span className="text-sm text-ink2">{row.am.email}</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Clients" value={row.clients.length} />
        <Stat label="Hours a month" value={row.hours} />
        <Stat label="Average per client" value={row.clients.length ? `${Math.round((row.hours / row.clients.length) * 10) / 10} h` : '–'} />
        <Stat label="Countries" value={row.countries.length} sub={row.countries.join(', ')} />
      </div>
      {row.clients.length === 0 ? <Empty title="No clients yet" body="This AM has not added clients." /> : (
        <Table head={['Client', 'Country', 'Services taken (units / month)', 'Hours / month', 'Status', 'Best upsell']}>
          {row.clients.map((c) => {
            const card = cards.find((x) => x.client.id === c.id);
            const svcs = state.clientServices.filter((cs) => cs.clientId === c.id);
            return (
              <tr key={c.id} className="hover:bg-hover cursor-pointer" onClick={() => go(`client-${slug(c.id)}`)}>
                <td className="text-ink whitespace-nowrap">{c.name} {c.demo && <Demo />}</td>
                <td className="whitespace-nowrap">{c.country || '–'}</td>
                <td className="text-ink2 min-w-[200px]">{svcs.map((cs) => `${svcName(state, cs.serviceId)} (${cs.monthlyUnits})`).join(', ') || '–'}</td>
                <td className="min-w-[140px]"><div className="flex items-center gap-2"><Bar value={(c.hoursPerMonth || 0) / max} /><span className="num w-12 text-right">{c.hoursPerMonth || 0} h</span></div></td>
                <td>{c.status === 'at_risk' ? <Chip tone="red">At risk</Chip> : <Chip>{c.status}</Chip>}</td>
                <td className="whitespace-nowrap">{card?.best ? `${svcName(state, card.best.serviceId)} · ${card.best.opportunityScore}` : '–'}</td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}

function ServicesAdmin() {
  const { state, dispatch, can, toast } = useApp();
  const editable = can({ type: 'service.update', serviceId: 'x', patch: {} });
  const [csv, setCsv] = useState('');
  const upd = (s: ServiceDef, patch: Partial<ServiceDef>) => dispatch({ type: 'service.update', serviceId: s.id, patch });
  const anyPlaceholder = state.services.some((s) => s.pricePlaceholder);
  return (
    <div className="space-y-5">
      {anyPlaceholder && (
        <div className="rounded-xl bg-redbg text-ink p-3 text-[13px]">
          <b className="text-red">Prices marked PLACEHOLDER are not real.</b> Revenue and priority use them until the rate card is imported below.
        </div>
      )}
      <Table head={['Service', 'Platform', 'Unit (per month)', 'Unit price', 'Max extra units', 'Active']}>
        {state.services.map((s) => (
          <tr key={s.id}>
            <td className="text-ink">{s.name}<div className="text-xs text-ink2">{s.brand}</div></td>
            <td className="whitespace-nowrap">{PLATFORM_LABEL[s.platform]}</td>
            <td className="text-ink2 min-w-[160px]">{s.unit}</td>
            <td className="whitespace-nowrap">
              <input type="number" min={0} disabled={!editable} aria-label={`${s.name} unit price`} className={`${inputCls} w-24`} defaultValue={s.unitPrice}
                onBlur={(e) => Number(e.target.value) !== s.unitPrice && upd(s, { unitPrice: Number(e.target.value), pricePlaceholder: false })} />
              {s.pricePlaceholder && <div className="mt-1"><Chip tone="red">PLACEHOLDER</Chip></div>}
            </td>
            <td><input type="number" min={0} disabled={!editable} aria-label={`${s.name} max extra units`} className={`${inputCls} w-20`} defaultValue={s.maxExtraUnits} onBlur={(e) => Number(e.target.value) !== s.maxExtraUnits && upd(s, { maxExtraUnits: Number(e.target.value) })} /></td>
            <td><input type="checkbox" disabled={!editable} aria-label={`${s.name} active`} checked={s.active} onChange={(e) => upd(s, { active: e.target.checked })} className="w-4 h-4 accent-[var(--blue)]" /></td>
          </tr>
        ))}
      </Table>
      {editable && (
        <Card className="p-4 space-y-2">
          <div className="text-sm font-medium text-ink">Import rate card (CSV)</div>
          <p className="text-xs text-ink2">Columns: service_id, unit_price (INR per unit per month). Service ids: {state.services.map((s) => s.id).join(', ')}.</p>
          <textarea className={`${areaCls} w-full font-mono text-[12px]`} rows={4} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'service_id,unit_price\nreddify,650\nyoutube,9500'} />
          <div className="flex gap-2 items-center">
            <input type="file" accept=".csv,text/csv" aria-label="Load CSV file" className="text-xs" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} />
            <div className="flex-1" />
            <Button kind="primary" disabled={!csv.trim()} onClick={async () => {
              const { rows, errors } = parseRateCsv(csv, state.services);
              if (errors.length) toast(errors.slice(0, 3).join(' · '), 'error');
              if (rows.length && (await dispatch({ type: 'service.importRates', rows }))) { toast(`${rows.length} prices imported`); setCsv(''); }
            }}>Import</Button>
          </div>
        </Card>
      )}
    </div>
  );
}

const W_FIELDS: { k: keyof Weights; label: string; step: number; hint: string }[] = [
  { k: 'need', label: 'Need weight', step: 0.05, hint: 'Share of need in chance of yes' },
  { k: 'signals', label: 'Signals weight', step: 0.05, hint: 'Share of buying signals' },
  { k: 'readiness', label: 'Readiness weight', step: 0.05, hint: 'Share of buying readiness' },
  { k: 'fitGate', label: 'Fit gate', step: 0.05, hint: 'Pairs below this fit are removed' },
  { k: 'fitRuleShare', label: 'Fit: rule share', step: 0.1, hint: 'Rest is the AI judgement' },
  { k: 'needGapShare', label: 'Need: gap share', step: 0.1, hint: 'Rest is MOM problems' },
  { k: 'signalNorm', label: 'Signal divisor', step: 0.1, hint: 'Signals = clamp(sum / this)' },
  { k: 'halfLifeDays', label: 'Signal half-life (days)', step: 5, hint: 'Older signals count less' },
  { k: 'signalWindowDays', label: 'Signal window (days)', step: 10, hint: 'Signals older than this are ignored' },
  { k: 'staleCompetitorDays', label: 'Stale competitor data (days)', step: 5, hint: 'Flags old counts' },
  { k: 'staleMomDays', label: 'Stale MOM (days)', step: 5, hint: 'Flags clients with no recent call' },
];

function WeightsAdmin() {
  const { state, dispatch, can, cards, month, now, toast } = useApp();
  const editable = can({ type: 'config.update' });
  const [draft, setDraft] = useState<Weights>(state.config.weights);
  const changed = JSON.stringify(draft) !== JSON.stringify(state.config.weights);
  const preview = useMemo(() => (changed ? rankClients({ ...state, config: { ...state.config, weights: draft } }, month, now).cards : null), [changed, draft, state, month, now]);
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_1fr] gap-5">
      <Card className="p-4 space-y-3">
        <div className="text-sm font-medium text-ink">Formula weights · version {state.config.version}</div>
        <p className="text-xs text-ink2">chance_of_yes = fit × (need × need_score + signals × signals_score + readiness × readiness_score). If the three weights do not add up to 1 they are normalised.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {W_FIELDS.map((f) => (
            <Field key={f.k} label={f.label} hint={f.hint}>
              <input type="number" step={f.step} min={0} disabled={!editable} className={inputCls} value={draft[f.k] as number} onChange={(e) => setDraft({ ...draft, [f.k]: Number(e.target.value) })} />
            </Field>
          ))}
        </div>
        <div className="text-sm font-medium text-ink pt-2">MOM signal weights</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Object.entries(draft.insightWeights).map(([k, v]) => (
            <Field key={k} label={k.replace('_', ' ')}>
              <input type="number" step={0.1} disabled={!editable} className={inputCls} value={v as number} onChange={(e) => setDraft({ ...draft, insightWeights: { ...draft.insightWeights, [k]: Number(e.target.value) } })} />
            </Field>
          ))}
        </div>
        {editable && (
          <div className="flex gap-2 justify-end">
            <Button kind="ghost" disabled={!changed} onClick={() => setDraft(state.config.weights)}>Discard</Button>
            <Button kind="primary" disabled={!changed} onClick={async () => { if (await dispatch({ type: 'config.update', weights: draft })) toast(`Saved as version ${state.config.version + 1}`); }}>Save new version</Button>
          </div>
        )}
      </Card>
      <Card className="p-4">
        <div className="text-sm font-medium text-ink mb-1">What-if preview</div>
        <p className="text-xs text-ink2 mb-3">Change a weight to see how the ranking would move before you save.</p>
        <Table head={['Client', 'Rank now', 'With draft', 'Best upsell', 'Score']}>
          {cards.map((c) => {
            const p = preview?.find((x) => x.client.id === c.client.id);
            const d = p ? c.rank - p.rank : 0;
            return (
              <tr key={c.client.id}>
                <td className="text-ink">{c.client.name}</td>
                <td className="num">{c.best ? c.rank : '–'}</td>
                <td className="num">{p ? <>{p.best ? p.rank : '–'} {d !== 0 && <span className={d > 0 ? 'text-blue' : 'text-red'}>{d > 0 ? `▲${d}` : `▼${-d}`}</span>}</> : '–'}</td>
                <td>{svcName(state, (p ?? c).best?.serviceId ?? '') || '–'}</td>
                <td className="num">{c.best?.opportunityScore ?? '–'}{p?.best && p.best.opportunityScore !== c.best?.opportunityScore && <span className="text-ink2"> → {p.best.opportunityScore}</span>}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}

function FitAdmin() {
  const { state, dispatch, can, toast } = useApp();
  const editable = can({ type: 'config.update' });
  const [m, setM] = useState(state.config.fitMatrix);
  const inds = Object.keys(m);
  const changed = JSON.stringify(m) !== JSON.stringify(state.config.fitMatrix);
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink2">Rule score (0 to 1) for how well a service fits an industry. Fit = {state.config.weights.fitRuleShare} × rule + {1 - state.config.weights.fitRuleShare} × AI judgement.</p>
      <Table head={['Service', ...inds.map((i) => INDUSTRY_LABEL[i] ?? i)]}>
        {state.services.map((s) => (
          <tr key={s.id}>
            <td className="text-ink whitespace-nowrap">{s.name}</td>
            {inds.map((i) => (
              <td key={i}>
                <input type="number" min={0} max={1} step={0.1} disabled={!editable} aria-label={`${s.name} fit for ${i}`} className={`${inputCls} w-16`} value={m[i]?.[s.id] ?? 0.5}
                  onChange={(e) => setM({ ...m, [i]: { ...m[i], [s.id]: Math.max(0, Math.min(1, Number(e.target.value))) } })} />
              </td>
            ))}
          </tr>
        ))}
      </Table>
      {editable && <div className="flex justify-end"><Button kind="primary" disabled={!changed} onClick={async () => { if (await dispatch({ type: 'config.update', fitMatrix: m })) toast('Fit matrix saved'); }}>Save new version</Button></div>}
    </div>
  );
}

function CalibrationView() {
  const { state } = useApp();
  const r = calibrate(state);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3"><div className="text-xs text-ink2">Outcomes</div><div className="text-[22px] num">{r.n}</div></Card>
        <Card className="p-3"><div className="text-xs text-ink2">Won</div><div className="text-[22px] num text-blue">{r.won}</div></Card>
        <Card className="p-3"><div className="text-xs text-ink2">Lost</div><div className="text-[22px] num text-red">{r.lost}</div></Card>
        <Card className="p-3"><div className="text-xs text-ink2">Brier score (lower is better)</div><div className="text-[22px] num">{r.brier === null ? '–' : n2(r.brier)}</div></Card>
      </div>
      <Table head={['Predicted band', 'Pitches', 'Average predicted', 'Actual win rate']}>
        {r.buckets.map((b) => (
          <tr key={b.label}><td>{b.label}</td><td className="num">{b.n}</td><td className="num">{b.n ? `${Math.round(b.predicted * 100)}%` : '–'}</td><td className="num">{b.n ? `${Math.round(b.actual * 100)}%` : '–'}</td></tr>
        ))}
      </Table>
      <Card className="p-4">
        <p className="text-[13px] text-ink">{r.note}</p>
        {r.suggested && (
          <p className="text-[13px] text-ink mt-2">
            Suggested: need {r.suggested.need}, signals {r.suggested.signals}, readiness {r.suggested.readiness} (now {state.config.weights.need}, {state.config.weights.signals}, {state.config.weights.readiness}). Apply them in the Weights tab after review.
          </p>
        )}
      </Card>
    </div>
  );
}

function HistoryView() {
  const { state } = useApp();
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <div>
        <h2 className="text-[15px] text-ink mb-2">Config versions</h2>
        <Table head={['Version', 'Saved', 'By', 'Weights (need / signals / readiness)']}>
          {[state.config, ...state.configHistory].map((c) => (
            <tr key={c.version}><td className="num">v{c.version}{c === state.config && <Chip tone="blue">live</Chip>}</td><td>{fmtDate(c.updatedAt)}</td><td>{c.updatedBy}</td><td className="num">{c.weights.need} / {c.weights.signals} / {c.weights.readiness}</td></tr>
          ))}
        </Table>
      </div>
      <div>
        <h2 className="text-[15px] text-ink mb-2">Audit log</h2>
        {state.audit.length === 0 ? <Empty title="Nothing logged yet" /> : (
          <div className="rounded-xl border border-line divide-y divide-line max-h-[520px] overflow-y-auto">
            {state.audit.map((a) => (
              <div key={a.id} className="px-3 py-2 text-[13px]">
                <div className="flex justify-between gap-2"><span className="text-ink">{a.action}</span><span className="text-xs text-ink2 whitespace-nowrap">{new Date(a.at).toLocaleString('en-IN')}</span></div>
                <div className="text-xs text-ink2 break-words">{a.actor} · {a.detail.replace(/cl_[a-z0-9_]+/g, (m) => clientName(state, m))}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DataAdmin() {
  const { state, dispatch, can, backend, toast } = useApp();
  const isAdmin = can({ type: 'state.replace', state });
  const [confirm, setConfirm] = useState(false);
  const potential = state.services.filter((s) => s.pricePlaceholder).length;
  return (
    <div className="space-y-4 max-w-2xl">
      <Card className="p-4 space-y-2">
        <div className="text-sm font-medium text-ink">Export</div>
        <p className="text-[13px] text-ink2">Download everything as JSON: clients, MOMs, competitors, counts, pitches, config and audit.</p>
        {backend.saveFile ? (
          <Button onClick={() => backend.saveFile!('zehen-export.json', JSON.stringify(state, null, 2), 'application/json').catch(() => toast('Download was declined', 'error'))}>Download JSON</Button>
        ) : (
          <p className="text-xs text-ink2">Downloads are not available in this view.</p>
        )}
      </Card>
      <Card className="p-4 space-y-2">
        <div className="text-sm font-medium text-ink">Reset to DEMO data</div>
        <p className="text-[13px] text-ink2">Replaces all data with the five DEMO clients. {potential} services still use placeholder prices. Logged in the audit.</p>
        {isAdmin ? (
          confirm ? (
            <div className="flex gap-2">
              <Button kind="danger" onClick={async () => { if (await dispatch({ type: 'state.replace', state: makeSeed(new Date()) })) { toast('DEMO data restored'); setConfirm(false); } }}>Yes, replace everything</Button>
              <Button kind="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            </div>
          ) : <Button kind="danger" onClick={() => setConfirm(true)}>Reset data</Button>
        ) : <p className="text-xs text-ink2">Admin only.</p>}
      </Card>
    </div>
  );
}
