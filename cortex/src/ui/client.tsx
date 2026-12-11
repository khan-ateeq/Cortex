'use client';
import React, { useMemo, useState } from 'react';
import { useApp, slug, fromSlug, amName, svcName } from './app-context';
import { areaCls, Bar, Button, Card, Chip, Demo, Dialog, Empty, Field, inputCls, SafeLink, SectionTitle, Select, Table, Tabs } from './kit';
import { ClientSummary, ConfidenceChip, MathPanel, RankCard, useOpenPitch } from './dashboard';
import { CompetitorsTab } from './research';
import type { Client, ClientService, InsightType, MomInsight, Readiness } from '../core/types';
import { INSIGHT_TYPES } from '../core/types';
import { computeGap } from '../core/engine';
import { fmtDate, inr, INDUSTRY_LABEL, isoDate, n2, PLATFORM_LABEL, round, uid } from '../core/util';

export function ClientsList() {
  const { state, cards, go, user, dispatch, research, researching } = useApp();
  const [adding, setAdding] = useState(false);
  const rankOf = new Map(cards.map((c) => [c.client.id, c]));
  const mayAdd = user.role === 'Admin' || user.role === 'Lead' || (user.role === 'AM' && !!user.amId);
  const hours = state.clients.reduce((s, c) => s + (c.hoursPerMonth || 0), 0);
  return (
    <div>
      <SectionTitle
        title={user.role === 'AM' ? 'My clients' : 'Clients'}
        sub={`${state.clients.length} clients · ${hours} hours a month. Adding a client starts the research agent.`}
        right={mayAdd && <Button kind="primary" onClick={() => setAdding(true)}>Add client</Button>}
      />
      {state.clients.length === 0 ? (
        <Empty title="No clients yet" body="Add your first client, or ask your Lead to assign clients to you." />
      ) : (
        <Table head={['Client', 'AM', 'Country', 'Hours / month', 'Status', 'Services', 'Last MOM', 'Rank', 'Best upsell']}>
          {state.clients.map((c) => {
            const card = rankOf.get(c.id);
            const last = state.moms.filter((m) => m.clientId === c.id).sort((a, b) => b.date.localeCompare(a.date))[0];
            return (
              <tr key={c.id} className="hover:bg-hover cursor-pointer" onClick={() => go(`client-${slug(c.id)}`)}>
                <td className="text-ink">
                  <span className="mr-2">{c.name}</span>
                  {c.demo && <Demo />}
                </td>
                <td className="text-ink2 whitespace-nowrap">{amName(state, c.amId)}</td>
                <td className="text-ink2 whitespace-nowrap">{c.country || '–'}</td>
                <td className="num">{c.hoursPerMonth || 0} h</td>
                <td>{researching[c.id] ? <Chip tone="blue">Researching…</Chip> : c.status === 'at_risk' ? <Chip tone="red">At risk</Chip> : <Chip>{c.status}</Chip>}</td>
                <td className="text-ink2">{state.clientServices.filter((s) => s.clientId === c.id).map((s) => svcName(state, s.serviceId)).join(', ') || '–'}</td>
                <td className="text-ink2 whitespace-nowrap">{last ? fmtDate(last.date) : 'none'}</td>
                <td className="num text-ink">{card?.best ? card.rank : '–'}</td>
                <td className="text-ink whitespace-nowrap">{card?.best ? `${svcName(state, card.best.serviceId)} · ${card.best.opportunityScore}` : '–'}</td>
              </tr>
            );
          })}
        </Table>
      )}
      <AddClient
        open={adding}
        onClose={() => setAdding(false)}
        onSave={async (c, services) => {
          if (!(await dispatch({ type: 'client.create', client: c }))) return;
          for (const cs of services) await dispatch({ type: 'clientService.upsert', cs });
          setAdding(false);
          go(`client-${slug(c.id)}`);
          research(c.id);
        }}
      />
    </div>
  );
}

export const COUNTRIES = ['India', 'United Arab Emirates', 'UAE', 'United States', 'United Kingdom', 'Germany', 'Singapore', 'Australia', 'Canada', 'Saudi Arabia', 'Malaysia', 'Mexico', 'France', 'Netherlands', 'Japan'];

function AddClient({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (c: Client, services: ClientService[]) => void }) {
  const { state, user } = useApp();
  const ams = state.ams.filter((a) => a.role === 'AM' || a.role === 'Lead');
  const [f, setF] = useState({ name: '', website: '', industry: 'finance', country: 'India', hours: '8', amId: user.amId ?? ams[0]?.id ?? '', summary: '' });
  const [svc, setSvc] = useState<Record<string, string>>({});
  const ok = f.name.trim() && f.amId && (!f.website || /^https:\/\//.test(f.website));
  return (
    <Dialog
      open={open}
      title="Add client"
      onClose={onClose}
      footer={
        <>
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            disabled={!ok}
            onClick={() => {
              const id = uid('cl');
              const today = isoDate(new Date());
              onSave(
                {
                  id, name: f.name.trim(), website: f.website.trim(), industry: f.industry, country: f.country.trim(), hoursPerMonth: Math.max(0, Number(f.hours) || 0),
                  amId: f.amId, status: 'active', summary: f.summary.trim(),
                  readiness: { budget: null, decisionMaker: null, relationship: null, deliveryPerformance: null, nextDecisionDate: null },
                  links: [], feasibility: {}, demo: false,
                },
                Object.entries(svc).map(([serviceId, units]) => ({ id: uid('cs'), clientId: id, serviceId, monthlyUnits: Number(units) || 0, deliveredMonthly: Number(units) || 0, startDate: today, renewalDate: null })),
              );
            }}
          >
            Add and start research
          </Button>
        </>
      }
    >
      <Field label="Client name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Website"><input className={inputCls} value={f.website} placeholder="https://" onChange={(e) => setF({ ...f, website: e.target.value })} /></Field>
        <Field label="Country">
          <input className={inputCls} list="cortex-countries" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} />
          <datalist id="cortex-countries">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="Industry">
          <Select value={f.industry} options={Object.keys(state.config.fitMatrix).map((k) => ({ value: k, label: INDUSTRY_LABEL[k] ?? k }))} onChange={(v) => setF({ ...f, industry: v })} />
        </Field>
        <Field label="Your hours on this client / month"><input type="number" min={0} step={0.5} className={inputCls} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
      </div>
      {user.role !== 'AM' && (
        <Field label="Account manager">
          <Select value={f.amId} options={ams.map((a) => ({ value: a.id, label: a.name }))} onChange={(v) => setF({ ...f, amId: v })} />
        </Field>
      )}
      <Field label="Services the client takes today (units a month)">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 max-h-48 overflow-y-auto pr-1">
          {state.services.filter((s) => s.active).map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" className="w-4 h-4 accent-[var(--blue)]" checked={s.id in svc} onChange={(e) => { const n = { ...svc }; if (e.target.checked) n[s.id] = '1'; else delete n[s.id]; setSvc(n); }} />
              <span className="flex-1 truncate">{s.name}</span>
              {s.id in svc && <input type="number" min={0} aria-label={`${s.name} units`} className={`${inputCls} !h-7 w-16`} value={svc[s.id]} onChange={(e) => setSvc({ ...svc, [s.id]: e.target.value })} />}
            </label>
          ))}
        </div>
      </Field>
      <Field label="What the client does"><textarea className={areaCls} rows={2} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
    </Dialog>
  );
}

type Tab = 'overview' | 'services' | 'moms' | 'competitors' | 'gap' | 'opportunities' | 'pitches';

export function ClientPage({ s }: { s: string }) {
  const { state, cards, go, can, research, researching } = useApp();
  const [tab, setTab] = useState<Tab>('overview');
  const id = fromSlug(s, state.clients.map((c) => c.id));
  const client = state.clients.find((c) => c.id === id);
  if (!client) return <Empty title="Client not found" body="It may belong to another AM, or it was removed." action={<Button onClick={() => go('clients')}>All clients</Button>} />;
  const card = cards.find((c) => c.client.id === client.id);
  const count = <T extends { clientId: string }>(xs: T[]) => xs.filter((x) => x.clientId === client.id).length;
  const busy = researching[client.id];
  const mayResearch = can({ type: 'report.save', report: { clientId: client.id } as never });
  return (
    <div>
      <button className="text-sm text-blue mb-2 no-print" onClick={() => go('clients')}>← Clients</button>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h1 className="text-[22px] text-ink font-normal">{client.name}</h1>
        {client.demo && <Demo />}
        {client.status === 'at_risk' && <Chip tone="red">At risk</Chip>}
        {card?.best && <Chip tone="blue">Rank {card.rank}</Chip>}
      </div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <p className="text-sm text-ink2 flex-1 min-w-[240px]">
          {amName(state, client.amId)} · {client.country || 'country not set'} · {client.hoursPerMonth || 0} h / month · {INDUSTRY_LABEL[client.industry] ?? client.industry} · <SafeLink href={client.website}>{client.website.replace(/^https?:\/\//, '')}</SafeLink>
        </p>
        <Button onClick={() => go(`report-${slug(client.id)}`)}>Audit report</Button>
        {mayResearch && <Button kind="primary" disabled={!!busy} onClick={() => research(client.id)}>{busy ? 'Researching…' : 'Run research'}</Button>}
      </div>
      {busy && <p className="text-sm text-blue -mt-2 mb-3" aria-live="polite">{busy}</p>}
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'services', label: 'Services', count: count(state.clientServices) },
          { id: 'moms', label: 'MOMs', count: count(state.moms) },
          { id: 'competitors', label: 'Competitors', count: state.competitors.filter((c) => c.clientId === client.id && c.status === 'approved').length },
          { id: 'gap', label: 'Gap' },
          { id: 'opportunities', label: 'Opportunities' },
          { id: 'pitches', label: 'Pitches', count: count(state.pitches) },
        ]}
      />
      <div className="pt-5">
        {tab === 'overview' && <Overview client={client} />}
        {tab === 'services' && <Services client={client} />}
        {tab === 'moms' && <Moms client={client} />}
        {tab === 'competitors' && <CompetitorsTab client={client} />}
        {tab === 'gap' && <GapTab client={client} />}
        {tab === 'opportunities' && <OppsTab client={client} />}
        {tab === 'pitches' && <ClientPitches client={client} />}
      </div>
    </div>
  );
}

function Overview({ client }: { client: Client }) {
  const { state, cards, dispatch, can } = useApp();
  const card = cards.find((c) => c.client.id === client.id);
  const editable = can({ type: 'client.update', clientId: client.id, patch: {} });
  const r = client.readiness;
  const setR = (patch: Partial<Readiness>) => dispatch({ type: 'client.update', clientId: client.id, patch: { readiness: { ...r, ...patch } } });
  const [link, setLink] = useState({ label: '', url: '' });
  const tri = [{ value: '', label: 'Unknown' }, { value: 'yes', label: 'Yes' }, { value: 'unclear', label: 'Unclear' }, { value: 'no', label: 'No' }] as const;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5">
      <div className="space-y-5 min-w-0">
        <Card className="p-4">
          <div className="text-sm font-medium text-ink mb-2">Summary from the audit</div>
          <ClientSummary clientId={client.id} />
        </Card>
        {card && <RankCard card={card} />}
        <Card className="p-4">
          <div className="text-sm font-medium text-ink mb-2">About</div>
          <textarea
            className={`${areaCls} w-full`}
            rows={3}
            disabled={!editable}
            defaultValue={client.summary}
            onBlur={(e) => e.target.value !== client.summary && dispatch({ type: 'client.update', clientId: client.id, patch: { summary: e.target.value } })}
          />
        </Card>
      </div>
      <div className="space-y-5">
        <Card className="p-4 space-y-3">
          <div className="text-sm font-medium text-ink">Client details and buying readiness</div>
          <p className="text-xs text-ink2 -mt-2">AM entry. Unknown counts as 0.5 and shows up under "Verify before pitching".</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Country">
              <input className={inputCls} list="cortex-countries-2" disabled={!editable} defaultValue={client.country} onBlur={(e) => e.target.value !== client.country && dispatch({ type: 'client.update', clientId: client.id, patch: { country: e.target.value } })} />
              <datalist id="cortex-countries-2">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="AM hours / month">
              <input type="number" min={0} step={0.5} className={inputCls} disabled={!editable} defaultValue={client.hoursPerMonth} onBlur={(e) => Number(e.target.value) !== client.hoursPerMonth && dispatch({ type: 'client.update', clientId: client.id, patch: { hoursPerMonth: Math.max(0, Number(e.target.value) || 0) } })} />
            </Field>
          </div>
          <Field label="Project status">
            <Select disabled={!editable} value={client.status} options={[{ value: 'active', label: 'Active' }, { value: 'at_risk', label: 'At risk' }, { value: 'paused', label: 'Paused' }]} onChange={(v) => v && dispatch({ type: 'client.update', clientId: client.id, patch: { status: v } })} />
          </Field>
          <Field label="Budget available">
            <Select disabled={!editable} value={r.budget} options={[...tri]} onChange={(v) => setR({ budget: (v || null) as Readiness['budget'] })} />
          </Field>
          <Field label="Decision-maker involved">
            <Select disabled={!editable} value={r.decisionMaker} options={[...tri]} onChange={(v) => setR({ decisionMaker: (v || null) as Readiness['decisionMaker'] })} />
          </Field>
          <Field label="Relationship">
            <Select disabled={!editable} value={r.relationship} options={[{ value: '', label: 'Unknown' }, { value: 'strong', label: 'Strong' }, { value: 'neutral', label: 'Neutral' }, { value: 'strained', label: 'Strained' }]} onChange={(v) => setR({ relationship: (v || null) as Readiness['relationship'] })} />
          </Field>
          <Field label={`Delivery performance: ${r.deliveryPerformance === null ? 'not entered' : n2(r.deliveryPerformance)}`}>
            <input type="range" min={0} max={1} step={0.05} disabled={!editable} value={r.deliveryPerformance ?? 0.5} onChange={(e) => setR({ deliveryPerformance: Number(e.target.value) })} className="accent-[var(--blue)]" />
          </Field>
          <Field label="Next decision date" hint="Renewal dates come from the Services tab.">
            <input type="date" disabled={!editable} className={inputCls} value={r.nextDecisionDate ?? ''} onChange={(e) => setR({ nextDecisionDate: e.target.value || null })} />
          </Field>
          <Field label="Account manager">
            <Select disabled={!editable} value={client.amId} options={state.ams.filter((a) => a.role === 'AM').map((a) => ({ value: a.id, label: a.name }))} onChange={(v) => v && dispatch({ type: 'client.update', clientId: client.id, patch: { amId: v } })} />
          </Field>
        </Card>
        <Card className="p-4">
          <div className="text-sm font-medium text-ink mb-2">Important docs and links</div>
          {client.links.length === 0 && <p className="text-xs text-ink2">No links yet.</p>}
          <ul className="space-y-1.5 text-[13px]">
            {client.links.map((l, i) => (
              <li key={i} className="flex items-center justify-between gap-2">
                <SafeLink href={l.url}>{l.label}</SafeLink>
                {editable && <button className="text-xs text-ink2 hover:text-red" aria-label={`Remove ${l.label}`} onClick={() => dispatch({ type: 'client.update', clientId: client.id, patch: { links: client.links.filter((_, k) => k !== i) } })}>Remove</button>}
              </li>
            ))}
          </ul>
          {editable && (
            <div className="flex flex-col gap-2 mt-3">
              <input className={inputCls} placeholder="Label" value={link.label} onChange={(e) => setLink({ ...link, label: e.target.value })} />
              <input className={inputCls} placeholder="https://" value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} />
              <Button small disabled={!link.label || !/^https:\/\//.test(link.url)} onClick={async () => { if (await dispatch({ type: 'client.update', clientId: client.id, patch: { links: [...client.links, link] } })) setLink({ label: '', url: '' }); }}>Add link</Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Services({ client }: { client: Client }) {
  const { state, dispatch, can } = useApp();
  const rows = state.clientServices.filter((c) => c.clientId === client.id);
  const editable = can({ type: 'clientService.upsert', cs: { clientId: client.id } as ClientService });
  const [draft, setDraft] = useState<ClientService | null>(null);
  const save = async () => { if (draft && (await dispatch({ type: 'clientService.upsert', cs: draft }))) setDraft(null); };
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-ink2">What the client buys today. "Delivered" is the actual activity we produce each month, used in the gap.</p>
        {editable && (
          <Button kind="primary" onClick={() => setDraft({ id: uid('cs'), clientId: client.id, serviceId: state.services[0].id, monthlyUnits: 0, deliveredMonthly: 0, startDate: isoDate(new Date()), renewalDate: null })}>
            Add service
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty title="No services recorded" body="Add what the client buys so the gap uses real delivery numbers." />
      ) : (
        <Table head={['Service', 'Contracted / month', 'Delivered / month', 'Start', 'Renewal', '']}>
          {rows.map((r) => {
            const s = state.services.find((x) => x.id === r.serviceId);
            return (
              <tr key={r.id}>
                <td className="text-ink">{s?.name}</td>
                <td className="num">{r.monthlyUnits} <span className="text-ink2">{s?.unit}</span></td>
                <td className="num">{r.deliveredMonthly}{r.deliveredMonthly < r.monthlyUnits && <span className="text-red"> · under scope</span>}</td>
                <td className="whitespace-nowrap">{fmtDate(r.startDate)}</td>
                <td className="whitespace-nowrap">{fmtDate(r.renewalDate)}</td>
                <td className="text-right whitespace-nowrap">
                  {editable && (
                    <>
                      <Button small kind="ghost" onClick={() => setDraft({ ...r })}>Edit</Button>
                      <Button small kind="ghost" className="!text-red" onClick={() => dispatch({ type: 'clientService.remove', id: r.id })}>Remove</Button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
      <Dialog open={!!draft} title="Service" onClose={() => setDraft(null)} footer={<><Button kind="ghost" onClick={() => setDraft(null)}>Cancel</Button><Button kind="primary" onClick={save}>Save</Button></>}>
        {draft && (
          <>
            <Field label="Service">
              <Select value={draft.serviceId} options={state.services.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => setDraft({ ...draft, serviceId: v })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Contracted units / month"><input type="number" min={0} className={inputCls} value={draft.monthlyUnits} onChange={(e) => setDraft({ ...draft, monthlyUnits: Number(e.target.value) })} /></Field>
              <Field label="Delivered units / month"><input type="number" min={0} className={inputCls} value={draft.deliveredMonthly} onChange={(e) => setDraft({ ...draft, deliveredMonthly: Number(e.target.value) })} /></Field>
              <Field label="Start date"><input type="date" className={inputCls} value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></Field>
              <Field label="Renewal date"><input type="date" className={inputCls} value={draft.renewalDate ?? ''} onChange={(e) => setDraft({ ...draft, renewalDate: e.target.value || null })} /></Field>
            </div>
            <p className="text-xs text-ink2">Unit: {state.services.find((s) => s.id === draft.serviceId)?.unit}</p>
          </>
        )}
      </Dialog>
    </div>
  );
}

const TYPE_LABEL: Record<InsightType, string> = {
  request: 'Request', question: 'Question', pricing_question: 'Pricing question', problem: 'Problem', goal: 'Goal', complaint: 'Complaint',
  praise: 'Praise', budget_hint: 'Budget hint', decision_maker: 'Decision-maker', renewal_talk: 'Renewal talk', declined: 'Declined', considered: 'Considered',
};
const POSITIVE = new Set<InsightType>(['request', 'pricing_question', 'question', 'considered', 'goal', 'problem']);

function Moms({ client }: { client: Client }) {
  const { state, dispatch, can, backend, toast, user } = useApp();
  const [q, setQ] = useState('');
  const [importing, setImporting] = useState(false);
  const editable = can({ type: 'mom.add', mom: { clientId: client.id } as never, insights: [] });
  const moms = state.moms
    .filter((m) => m.clientId === client.id)
    .filter((m) => !q || (m.title + m.text).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <input className={`${inputCls} flex-1 min-w-[200px]`} placeholder="Search this client's MOMs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search MOMs" />
        {editable && <Button kind="primary" onClick={() => setImporting(true)}>Import MOM</Button>}
      </div>
      <p className="text-xs text-ink2">
        MOMs arrive from the Call Assistant (POST /api/moms) or are pasted here. AI pulls out requests, questions, problems and other signals with a word-for-word quote.
        {backend.kind === 'artifact' && ' In this preview, paste a MOM to try the AI extraction.'}
      </p>
      {moms.length === 0 ? (
        <Empty title={q ? 'No MOM matches' : 'No MOMs yet'} body={q ? 'Try other words.' : 'Import the minutes of the last client call.'} />
      ) : (
        moms.map((m) => {
          const ins = state.insights.filter((i) => i.momId === m.id);
          return (
            <Card key={m.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink font-medium">{m.title}</span>
                <span className="text-xs text-ink2">{fmtDate(m.date)} · {m.source === 'call_assistant' ? 'Call Assistant' : 'Manual import'}</span>
                {m.demo && <Demo />}
              </div>
              <details className="mt-2">
                <summary className="text-xs text-blue">Show minutes</summary>
                <pre className="mt-2 whitespace-pre-wrap text-[13px] text-ink font-sans">{m.text}</pre>
              </details>
              {ins.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {ins.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-start gap-2 text-[13px]">
                      <Chip tone={i.type === 'complaint' || i.type === 'declined' ? 'red' : POSITIVE.has(i.type) ? 'blue' : 'grey'}>{TYPE_LABEL[i.type]}</Chip>
                      {i.serviceId && <Chip tone="outline">{svcName(state, i.serviceId)}</Chip>}
                      <span className="text-ink flex-1 min-w-[200px]">“{i.quote}”</span>
                      <span className="text-xs text-ink2 num">{Math.round(i.confidence * 100)}%</span>
                      {i.type === 'complaint' && (
                        <button className="text-xs text-blue" disabled={!editable} onClick={() => dispatch({ type: 'insight.update', id: i.id, patch: { resolved: !i.resolved } })}>
                          {i.resolved ? 'Resolved · reopen' : 'Mark resolved'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {editable && (
                <div className="mt-3 text-right">
                  <button className="text-xs text-ink2 hover:text-red" onClick={() => dispatch({ type: 'mom.remove', id: m.id })}>Delete MOM</button>
                </div>
              )}
            </Card>
          );
        })
      )}
      <ImportMom client={client} open={importing} onClose={() => setImporting(false)} actor={user.name} onToast={toast} />
    </div>
  );
}

function ImportMom({ client, open, onClose, onToast }: { client: Client; open: boolean; onClose: () => void; actor: string; onToast: (m: string, t?: 'info' | 'error') => void }) {
  const { state, backend, dispatch } = useApp();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(isoDate(new Date()));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<MomInsight[] | null>(null);
  const momId = useMemo(() => uid('mo'), [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const extract = async () => {
    if (!backend.ai) return onToast('AI is not available here. Add insights by hand below.', 'error');
    setBusy(true);
    try {
      const out = await backend.ai.extractMom({ clientName: client.name, text, services: state.services.map((s) => ({ id: s.id, name: s.name })) });
      setFound(out.map((o) => ({ id: uid('in'), momId, clientId: client.id, type: o.type as InsightType, serviceId: o.service, quote: o.quote, date, confidence: o.confidence })));
      if (!out.length) onToast('No signals found in this MOM.');
    } catch (e) {
      onToast(`AI extraction failed: ${e instanceof Error ? e.message : 'unknown error'}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const ok = await dispatch({
      type: 'mom.add',
      mom: { id: momId, clientId: client.id, date, title: title.trim() || `Call on ${date}`, text, source: 'manual', demo: false },
      insights: (found ?? []).map((i) => ({ ...i, date })),
    });
    if (ok) {
      setTitle(''); setText(''); setFound(null); onClose();
      onToast('MOM saved. Ranking updated.');
    }
  };
  const addManual = () => setFound([...(found ?? []), { id: uid('in'), momId, clientId: client.id, type: 'request', serviceId: null, quote: '', date, confidence: 1 }]);
  const setI = (k: number, patch: Partial<MomInsight>) => setFound((f) => (f ?? []).map((x, j) => (j === k ? { ...x, ...patch } : x)));
  return (
    <Dialog
      open={open}
      title={`Import MOM · ${client.name}`}
      onClose={onClose}
      footer={
        <>
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={!text.trim() || busy} onClick={save}>Save MOM</Button>
        </>
      }
    >
      <div className="grid grid-cols-[1fr_150px] gap-3">
        <Field label="Title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Monthly review" /></Field>
        <Field label="Call date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Minutes (paste text or load a .txt file)">
        <textarea className={areaCls} rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Attendees, what was discussed, what the client asked for…" />
      </Field>
      <input
        type="file"
        accept=".txt,.md,text/plain"
        aria-label="Load MOM file"
        className="text-xs"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }}
      />
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" disabled={!text.trim() || busy || !backend.ai} onClick={extract}>{busy ? 'Reading the MOM…' : `Extract signals with AI${backend.ai ? ` (${backend.ai.label})` : ''}`}</Button>
        <Button kind="ghost" onClick={addManual}>Add a signal by hand</Button>
      </div>
      {found && found.length > 0 && (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {found.map((i, k) => (
            <div key={i.id} className="rounded-lg border border-line p-2 space-y-1.5">
              <div className="flex gap-2">
                <Select value={i.type} options={INSIGHT_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} onChange={(v) => setI(k, { type: v as InsightType })} />
                <Select value={i.serviceId ?? ''} options={[{ value: '', label: 'No service' }, ...state.services.map((s) => ({ value: s.id, label: s.name }))]} onChange={(v) => setI(k, { serviceId: v || null })} />
                <button className="text-xs text-ink2 hover:text-red ml-auto" onClick={() => setFound(found.filter((_, j) => j !== k))}>Remove</button>
              </div>
              <input className={`${inputCls} w-full`} value={i.quote} placeholder="Quote, word for word" onChange={(e) => setI(k, { quote: e.target.value })} />
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}

function GapTab({ client }: { client: Client }) {
  const { state, now } = useApp();
  const rows = state.services.filter((s) => s.active).map((s) => ({ s, g: computeGap(state, client, s, now) }));
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink2">expected = median of approved competitors' monthly activity · actual = what we deliver (or the client's measured activity, if higher) · gap_score = gap ÷ expected.</p>
      <Table head={['Service', 'Platform', 'Expected', 'Actual', 'Gap', 'Gap score', 'Benchmark']}>
        {rows.map(({ s, g }) => (
          <tr key={s.id}>
            <td className="text-ink">{s.name}</td>
            <td className="text-ink2 whitespace-nowrap">{PLATFORM_LABEL[s.platform]}</td>
            <td className="num">{g.expected === null ? <span className="text-ink2">unknown</span> : round(g.expected, 1)}</td>
            <td className="num">{round(g.actual, 1)}</td>
            <td className="num">{g.gapUnits === null ? '–' : round(g.gapUnits, 1)}</td>
            <td className="min-w-[120px]">
              {g.gapScore === null ? <span className="text-ink2">–</span> : (
                <div className="flex items-center gap-2"><Bar value={g.gapScore} tone={g.gapScore > 0.5 ? 'red' : 'blue'} /><span className="num w-9 text-right">{n2(g.gapScore)}</span></div>
              )}
            </td>
            <td className="whitespace-nowrap">
              {g.missing ? <Chip>No data</Chip> : g.lowConfidence ? <Chip tone="red">Low confidence</Chip> : <Chip tone="blue">{g.verifiedCompetitors} verified</Chip>}
              {g.stale && <Chip tone="red">Stale</Chip>}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function OppsTab({ client }: { client: Client }) {
  const { state, all, dispatch, can } = useApp();
  const openPitch = useOpenPitch();
  const opps = all.filter((o) => o.clientId === client.id).sort((a, b) => Number(a.gated) - Number(b.gated) || b.priority - a.priority);
  const editable = can({ type: 'client.update', clientId: client.id, patch: {} });
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink2">Every service scored on the five areas. Greyed rows fail the fit gate (below {state.config.weights.fitGate}) or add nothing. Lower feasibility if delivery capacity is limited.</p>
      <Table head={['Service', 'Fit', 'Need', 'Signals', 'Readiness', 'Score', 'Revenue / mo', 'Priority', 'Feasibility', '']}>
        {opps.map((o) => (
          <tr key={o.key} className={o.gated || o.parts.units === 0 ? 'opacity-50' : ''}>
            <td className="text-ink">
              {svcName(state, o.serviceId)}
              <div className="mt-1"><ConfidenceChip c={o.confidence} /></div>
            </td>
            <td className="num">{n2(o.areas.fit)}</td>
            <td className="num">{n2(o.areas.need)}</td>
            <td className="num">{n2(o.areas.signals)}</td>
            <td className="num">{n2(o.areas.readiness)}</td>
            <td className="num text-ink">{o.opportunityScore}</td>
            <td className="num whitespace-nowrap">{inr(o.expectedRevenueMonthly)}</td>
            <td className="num">{Math.round(o.priority).toLocaleString('en-IN')}</td>
            <td>
              <input
                type="number" min={0} max={1} step={0.1} disabled={!editable} aria-label="Feasibility"
                className={`${inputCls} w-20`} value={o.parts.feasibility}
                onChange={(e) => dispatch({ type: 'client.update', clientId: client.id, patch: { feasibility: { ...client.feasibility, [o.serviceId]: Math.max(0, Math.min(1, Number(e.target.value))) } } })}
              />
            </td>
            <td className="min-w-[170px]">
              {!o.gated && o.parts.units > 0 && <Button small kind="ghost" onClick={() => openPitch(o)}>Pitch</Button>}
              <MathPanel o={o} />
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function ClientPitches({ client }: { client: Client }) {
  const { state, go } = useApp();
  const list = state.pitches.filter((p) => p.clientId === client.id);
  if (!list.length) return <Empty title="No pitches yet" body="Open a pitch from the ranking card or the Opportunities tab." />;
  return (
    <Table head={['Service', 'Month', 'Status', 'Updated']}>
      {list.map((p) => (
        <tr key={p.id} className="hover:bg-hover cursor-pointer" onClick={() => go(`pitch-${slug(p.id)}`)}>
          <td className="text-ink">{svcName(state, p.serviceId)}</td>
          <td>{p.month}</td>
          <td><Chip tone={p.status === 'won' ? 'blue' : p.status === 'lost' ? 'red' : 'grey'}>{p.status}</Chip></td>
          <td>{fmtDate(p.updatedAt)}</td>
        </tr>
      ))}
    </Table>
  );
}
