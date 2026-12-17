'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp, slug, fromSlug, amName, svcName } from './app-context';
import { areaCls, Bar, Button, Card, Chip, Demo, Dialog, Empty, Field, inputCls, SafeLink, SectionTitle, Select, Table, Tabs } from './kit';
import { ClientSummary, ConfidenceChip, MathPanel, RankCard, useOpenPitch } from './dashboard';
import { CompetitorsTab } from './research';
import { parseTrackerFile } from './tracker-import';
import type { Client, ClientService, InsightType, MomInsight, Readiness } from '../core/types';
import { INSIGHT_TYPES } from '../core/types';
import { computeGap } from '../core/engine';
import { clientRetainer, fmtDate, inr, INDUSTRY_LABEL, isoDate, n2, PLATFORM_LABEL, round, totalRetainer, uid } from '../core/util';

export function ClientsList() {
  const { state, cards, go, user, dispatch, can, research, researching } = useApp();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [upsellClient, setUpsellClient] = useState<Client | null>(null);
  const rankOf = new Map(cards.map((c) => [c.client.id, c]));
  const mayAdd = user.role === 'Admin' || user.role === 'Lead' || user.role === 'BD' || (user.role === 'AM' && !!user.amId);
  const hours = state.clients.reduce((s, c) => s + (c.hoursPerMonth || 0), 0);
  const portfolioRetainer = totalRetainer(state.clients, state.clientServices);
  return (
    <div>
      <SectionTitle
        title={user.role === 'AM' ? 'My clients' : 'Clients'}
        sub={`${state.clients.length} clients · ${inr(portfolioRetainer)} / mo retainer · ${hours} hours a month. Adding a client starts the research agent.`}
        right={mayAdd && <Button kind="primary" onClick={() => setAdding(true)}>Add client</Button>}
      />
      {state.clients.length === 0 ? (
        <Empty title="No clients yet" body="Add your first client, or ask your Lead to assign clients to you." />
      ) : (
        <Table head={['Client', 'AM', 'Retainer / mo', 'Status', 'Services', 'Rank', 'Best upsell', 'Actions']}>
          {state.clients.map((c) => {
            const card = rankOf.get(c.id);
            const ret = clientRetainer(c, state.clientServices);
            const wins = c.upsellWins?.length ?? 0;
            const editable = can({ type: 'client.update', clientId: c.id, patch: {} });
            return (
              <tr key={c.id} className="hover:bg-hover cursor-pointer" onClick={() => go(`client-${slug(c.id)}`)}>
                <td className="text-ink">
                  <div className="font-medium">{c.name} {c.demo && <Demo />}</div>
                  <div className="text-[11px] text-ink2">{c.country || '–'} · {c.hoursPerMonth || 0} h/mo{wins > 0 ? ` · ${wins} upsell won` : ''}</div>
                </td>
                <td className="text-ink2 whitespace-nowrap">{amName(state, c.amId)}</td>
                <td className="num text-ink whitespace-nowrap font-medium">{ret > 0 ? inr(ret) : '–'}</td>
                <td>{researching[c.id] ? <Chip tone="blue">Researching…</Chip> : c.status === 'at_risk' ? <Chip tone="red">At risk</Chip> : <Chip tone="green">{c.status}</Chip>}</td>
                <td className="text-ink2 max-w-[220px] truncate">{state.clientServices.filter((s) => s.clientId === c.id).map((s) => svcName(state, s.serviceId)).join(', ') || '–'}</td>
                <td className="num text-ink">{card?.best ? `#${card.rank}` : '–'}</td>
                <td className="text-ink whitespace-nowrap">{card?.best ? `${svcName(state, card.best.serviceId)} · ${card.best.opportunityScore}` : '–'}</td>
                <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  {editable && (
                    <div className="flex items-center gap-1">
                      <Button small kind="ghost" onClick={() => setEditing(c)}>Edit</Button>
                      <Button small onClick={() => setUpsellClient(c)}>Upsell done</Button>
                    </div>
                  )}
                </td>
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
      <EditClientDialog client={editing} onClose={() => setEditing(null)} />
      <UpsellDoneDialog client={upsellClient} onClose={() => setUpsellClient(null)} />
    </div>
  );
}

export function EditClientDialog({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const { state, dispatch, toast } = useApp();
  const ams = state.ams.filter((a) => a.role === 'AM' || a.role === 'Lead');
  const [f, setF] = useState({
    name: '',
    website: '',
    country: '',
    industry: 'finance',
    onboardingDate: '',
    hours: '8',
    retainer: '',
    trackerUrl: '',
    status: 'active' as Client['status'],
    amId: '',
    summary: '',
  });
  useEffect(() => {
    if (client) {
      setF({
        name: client.name,
        website: client.website,
        country: client.country,
        industry: client.industry,
        onboardingDate: client.onboardingDate ?? '',
        hours: String(client.hoursPerMonth ?? 0),
        retainer: String(client.monthlyRetainer ?? ''),
        trackerUrl: client.trackerUrl ?? '',
        status: client.status,
        amId: client.amId,
        summary: client.summary,
      });
    }
  }, [client]);
  const ok = !!client && f.name.trim().length > 0 && (!f.website || /^https:\/\//.test(f.website)) && (!f.trackerUrl || /^https:\/\//.test(f.trackerUrl));
  const save = async () => {
    if (!client || !ok) return;
    const done = await dispatch({
      type: 'client.update',
      clientId: client.id,
      patch: {
        name: f.name.trim(),
        website: f.website.trim(),
        country: f.country.trim(),
        industry: f.industry,
        onboardingDate: f.onboardingDate || null,
        hoursPerMonth: Math.max(0, Number(f.hours) || 0),
        monthlyRetainer: Math.max(0, Number(f.retainer) || 0),
        trackerUrl: f.trackerUrl.trim(),
        status: f.status,
        amId: f.amId || client.amId,
        summary: f.summary.trim(),
      },
    });
    if (done) {
      toast(`Updated ${f.name.trim()}`);
      onClose();
    }
  };
  return (
    <Dialog
      open={!!client}
      title={client ? `Edit client · ${client.name}` : 'Edit client'}
      onClose={onClose}
      footer={
        <>
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={!ok} onClick={save}>Save changes</Button>
        </>
      }
    >
      <Field label="Client name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Website"><input className={inputCls} placeholder="https://" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></Field>
        <Field label="Country">
          <input className={inputCls} list="cortex-countries-edit" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} />
          <datalist id="cortex-countries-edit">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="Industry">
          <Select value={f.industry} options={Object.keys(state.config.fitMatrix).map((k) => ({ value: k, label: INDUSTRY_LABEL[k] ?? k }))} onChange={(v) => setF({ ...f, industry: v })} />
        </Field>
        <Field label="Status">
          <Select value={f.status} options={[{ value: 'active', label: 'Active' }, { value: 'at_risk', label: 'At risk' }, { value: 'paused', label: 'Paused' }]} onChange={(v) => setF({ ...f, status: v as Client['status'] })} />
        </Field>
        <Field label="Onboarding date"><input type="date" className={inputCls} value={f.onboardingDate} onChange={(e) => setF({ ...f, onboardingDate: e.target.value })} /></Field>
        <Field label="Account manager">
          <Select value={f.amId} options={ams.map((a) => ({ value: a.id, label: `${a.name} (${a.role})` }))} onChange={(v) => setF({ ...f, amId: v })} />
        </Field>
        <Field label="AM hours / month"><input type="number" min={0} step={0.5} className={inputCls} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
        <Field label="Base monthly retainer (₹)"><input type="number" min={0} step={1000} className={inputCls} value={f.retainer} onChange={(e) => setF({ ...f, retainer: e.target.value })} /></Field>
      </div>
      <Field label="Tracker URL (Excel / Sheet)"><input className={inputCls} placeholder="https://" value={f.trackerUrl} onChange={(e) => setF({ ...f, trackerUrl: e.target.value })} /></Field>
      <Field label="About the client"><textarea className={areaCls} rows={3} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
    </Dialog>
  );
}

export function UpsellDoneDialog({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const { state, dispatch, toast, now } = useApp();
  const activeServices = state.services.filter((s) => s.active);
  const [serviceId, setServiceId] = useState(activeServices[0]?.id ?? 'ai_seo');
  const [monthlyValue, setMonthlyValue] = useState('35000');
  const [unitsAdded, setUnitsAdded] = useState('5');
  const [scopeDetails, setScopeDetails] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (client) {
      setServiceId(activeServices[0]?.id ?? 'ai_seo');
      setMonthlyValue('35000');
      setUnitsAdded('5');
      setScopeDetails('');
      setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id]);
  const save = async () => {
    if (!client) return;
    const val = Math.max(0, Number(monthlyValue) || 0);
    const units = Math.max(0, Number(unitsAdded) || 0);
    const win = {
      id: uid('uw'),
      serviceId,
      serviceName: svcName(state, serviceId),
      monthlyValue: val,
      unitsAdded: units,
      amId: client.amId,
      date: isoDate(now),
      note: note.trim() || `Upsold ${svcName(state, serviceId)} (+${units} units)`,
    };
    const ok = await dispatch({
      type: 'client.update',
      clientId: client.id,
      patch: { upsellWins: [...(client.upsellWins ?? []), win] },
    });
    if (!ok) return;
    const existing = state.clientServices.find((cs) => cs.clientId === client.id && cs.serviceId === serviceId);
    if (existing) {
      await dispatch({
        type: 'clientService.upsert',
        cs: {
          ...existing,
          monthlyUnits: existing.monthlyUnits + units,
          monthlyFee: (existing.monthlyFee ?? 0) + val,
          scopeDetails: scopeDetails.trim() || existing.scopeDetails,
        },
      });
    } else {
      await dispatch({
        type: 'clientService.upsert',
        cs: {
          id: uid('cs'),
          clientId: client.id,
          serviceId,
          monthlyUnits: Math.max(1, units),
          deliveredMonthly: Math.max(1, units),
          monthlyFee: val,
          scopeDetails: scopeDetails.trim() || undefined,
          startDate: isoDate(now),
          renewalDate: null,
        },
      });
    }
    toast(`Upsell logged (+${inr(val)}/mo) and credited to ${amName(state, client.amId)}.`);
    onClose();
  };
  return (
    <Dialog
      open={!!client}
      title={client ? `Log upsell done · ${client.name}` : 'Log upsell done'}
      onClose={onClose}
      footer={
        <>
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
          <Button kind="primary" onClick={save}>Confirm upsell & credit AM</Button>
        </>
      }
    >
      {client && (
        <>
          <p className="text-xs text-ink2">Records this upsell in <b>{amName(state, client.amId)}</b>&apos;s performance metrics and updates the client&apos;s active services and monthly retainer.</p>
          <Field label="Service upsold">
            <Select value={serviceId} options={activeServices.map((s) => ({ value: s.id, label: s.name }))} onChange={setServiceId} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Added monthly value (₹)"><input type="number" min={0} step={1000} className={inputCls} value={monthlyValue} onChange={(e) => setMonthlyValue(e.target.value)} /></Field>
            <Field label="Units added / month"><input type="number" min={0} className={inputCls} value={unitsAdded} onChange={(e) => setUnitsAdded(e.target.value)} /></Field>
          </div>
          <Field label="Updated scope details (optional)">
            <input className={inputCls} placeholder="e.g. 25 Reddit threads + 25 comments / mo" value={scopeDetails} onChange={(e) => setScopeDetails(e.target.value)} />
          </Field>
          <Field label="What was upsold (note)">
            <textarea className={areaCls} rows={2} placeholder="e.g. Client approved Zeddofy expansion after Q1 review" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </>
      )}
    </Dialog>
  );
}

export const COUNTRIES = ['India', 'United Arab Emirates', 'UAE', 'United States', 'United Kingdom', 'Germany', 'Singapore', 'Australia', 'Canada', 'Saudi Arabia', 'Malaysia', 'Mexico', 'France', 'Netherlands', 'Japan'];

function AddClient({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (c: Client, services: ClientService[]) => void }) {
  const { state, user } = useApp();
  const ams = state.ams.filter((a) => a.role === 'AM' || a.role === 'Lead');
  const defaultForm = () => ({
    name: '',
    website: '',
    industry: 'finance',
    country: 'India',
    hours: '8',
    onboardingDate: isoDate(new Date()),
    retainer: '',
    trackerUrl: '',
    amId: user.amId ?? ams[0]?.id ?? '',
    summary: '',
  });
  const [f, setF] = useState(defaultForm);
  const [svc, setSvc] = useState<Record<string, { units: string; fee: string; scope: string; upsell: string }>>({});

  useEffect(() => {
    if (open) {
      setF(defaultForm());
      setSvc({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const serviceFeeSum = Object.values(svc).reduce((s, v) => s + (Math.max(0, Number(v.fee) || 0)), 0);
  const effectiveRetainer = serviceFeeSum > 0 ? serviceFeeSum : Math.max(0, Number(f.retainer) || 0);
  const ok = f.name.trim() && f.amId && (!f.website || /^https:\/\//.test(f.website)) && (!f.trackerUrl || /^https:\/\//.test(f.trackerUrl));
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
              const startDate = f.onboardingDate || isoDate(new Date());
              onSave(
                {
                  id,
                  name: f.name.trim(),
                  website: f.website.trim(),
                  industry: f.industry,
                  country: f.country.trim(),
                  hoursPerMonth: Math.max(0, Number(f.hours) || 0),
                  onboardingDate: startDate,
                  monthlyRetainer: effectiveRetainer,
                  trackerUrl: f.trackerUrl.trim(),
                  performanceNotes: '',
                  trackerMetrics: [],
                  amId: f.amId,
                  status: 'active',
                  summary: f.summary.trim(),
                  readiness: { budget: null, decisionMaker: null, relationship: null, deliveryPerformance: null, nextDecisionDate: null },
                  links: f.trackerUrl.trim() ? [{ label: 'Performance tracker', url: f.trackerUrl.trim() }] : [],
                  feasibility: {},
                  demo: false,
                },
                Object.entries(svc).map(([serviceId, vals]) => ({
                  id: uid('cs'),
                  clientId: id,
                  serviceId,
                  monthlyUnits: Math.max(0, Number(vals.units) || 0),
                  deliveredMonthly: Math.max(0, Number(vals.units) || 0),
                  monthlyFee: Math.max(0, Number(vals.fee) || 0),
                  scopeDetails: vals.scope.trim() || undefined,
                  upsellTarget: vals.upsell.trim() || undefined,
                  startDate,
                  renewalDate: null,
                })),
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
        <Field label="Onboarding date"><input type="date" className={inputCls} value={f.onboardingDate} onChange={(e) => setF({ ...f, onboardingDate: e.target.value })} /></Field>
        <Field label="AM hours / month"><input type="number" min={0} step={0.5} className={inputCls} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
        <Field label="Current monthly retainer (₹)" hint={serviceFeeSum > 0 ? `Auto-summed from services: ${inr(serviceFeeSum)}` : 'Optional if entered per service below'}>
          <input type="number" min={0} step={1000} className={inputCls} placeholder="e.g. 120000" value={serviceFeeSum > 0 ? String(serviceFeeSum) : f.retainer} disabled={serviceFeeSum > 0} onChange={(e) => setF({ ...f, retainer: e.target.value })} />
        </Field>
      </div>
      <Field label="Performance tracker link (Excel / Google Sheet)">
        <input className={inputCls} value={f.trackerUrl} placeholder="https://docs.google.com/spreadsheets/..." onChange={(e) => setF({ ...f, trackerUrl: e.target.value })} />
      </Field>
      {user.role !== 'AM' && (
        <Field label="Account manager">
          <Select value={f.amId} options={ams.map((a) => ({ value: a.id, label: `${a.name} (${a.role})` }))} onChange={(v) => setF({ ...f, amId: v })} />
        </Field>
      )}
      <Field label="Services the client takes today (select multiple · scope, units, charge & upsell target)">
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1 border border-line rounded-lg p-2.5 bg-surface">
          {state.services.filter((s) => s.active).map((s) => (
            <div key={s.id} className="space-y-1.5 border-b border-line/60 pb-2 last:border-0 last:pb-0 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 flex-1 min-w-[150px] cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-[var(--blue)]"
                    checked={s.id in svc}
                    onChange={(e) => {
                      const n = { ...svc };
                      if (e.target.checked) n[s.id] = { units: '1', fee: '', scope: '', upsell: '' };
                      else delete n[s.id];
                      setSvc(n);
                    }}
                  />
                  <span className="truncate text-ink font-medium">{s.name}</span>
                </label>
                {s.id in svc && (
                  <div className="flex items-center gap-1.5">
                    <input type="number" min={0} placeholder="Units" aria-label={`${s.name} units`} className={`${inputCls} !h-7 w-16`} value={svc[s.id].units} onChange={(e) => setSvc({ ...svc, [s.id]: { ...svc[s.id], units: e.target.value } })} />
                    <input type="number" min={0} step={1000} placeholder="₹ / mo" aria-label={`${s.name} monthly charge`} className={`${inputCls} !h-7 w-24`} value={svc[s.id].fee} onChange={(e) => setSvc({ ...svc, [s.id]: { ...svc[s.id], fee: e.target.value } })} />
                  </div>
                )}
              </div>
              {s.id in svc && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-6">
                  <input
                    className={`${inputCls} !h-7 text-xs`}
                    placeholder={s.id === 'reddify' ? 'Current plan: e.g. 15 threads + 15 comments' : 'Current plan scope (e.g. deliverables/mo)'}
                    value={svc[s.id].scope}
                    onChange={(e) => setSvc({ ...svc, [s.id]: { ...svc[s.id], scope: e.target.value } })}
                  />
                  <input
                    className={`${inputCls} !h-7 text-xs`}
                    placeholder={s.id === 'reddify' ? 'Upselling: e.g. +15 threads & comments' : 'What are we upselling?'}
                    value={svc[s.id].upsell}
                    onChange={(e) => setSvc({ ...svc, [s.id]: { ...svc[s.id], upsell: e.target.value } })}
                  />
                </div>
              )}
            </div>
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
  const [editing, setEditing] = useState(false);
  const [upsellOpen, setUpsellOpen] = useState(false);
  const id = fromSlug(s, state.clients.map((c) => c.id));
  const client = state.clients.find((c) => c.id === id);
  if (!client) return <Empty title="Client not found" body="It may belong to another AM, or it was removed." action={<Button onClick={() => go('clients')}>All clients</Button>} />;
  const card = cards.find((c) => c.client.id === client.id);
  const count = <T extends { clientId: string }>(xs: T[]) => xs.filter((x) => x.clientId === client.id).length;
  const busy = researching[client.id];
  const mayResearch = can({ type: 'report.save', report: { clientId: client.id } as never });
  const editable = can({ type: 'client.update', clientId: client.id, patch: {} });
  const retainer = clientRetainer(client, state.clientServices);
  return (
    <div>
      <button className="text-sm text-blue mb-2 no-print" onClick={() => go('clients')}>← Clients</button>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h1 className="text-[22px] text-ink font-medium">{client.name}</h1>
        {client.demo && <Demo />}
        {client.status === 'at_risk' ? <Chip tone="red">At risk</Chip> : <Chip tone="green">{client.status}</Chip>}
        {retainer > 0 && <Chip tone="grey">{inr(retainer)} / mo</Chip>}
        {card?.best && <Chip tone="blue">Rank #{card.rank}</Chip>}
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <p className="text-sm text-ink2 flex-1 min-w-[240px]">
          {amName(state, client.amId)} · {client.country || 'country not set'} · {client.hoursPerMonth || 0} h / month · {INDUSTRY_LABEL[client.industry] ?? client.industry}
          {client.onboardingDate ? ` · Onboarded ${fmtDate(client.onboardingDate)}` : ''}
          {client.website ? <> · <SafeLink href={client.website}>{client.website.replace(/^https?:\/\//, '')}</SafeLink></> : null}
        </p>
        {editable && <Button onClick={() => setEditing(true)}>Edit client</Button>}
        {editable && <Button onClick={() => setUpsellOpen(true)}>Upsell done</Button>}
        <Button onClick={() => go(`report-${slug(client.id)}`)}>Audit report</Button>
        {mayResearch && <Button kind="primary" disabled={!!busy} onClick={() => research(client.id)}>{busy ? 'Researching…' : 'Run research'}</Button>}
      </div>
      <EditClientDialog client={editing ? client : null} onClose={() => setEditing(false)} />
      <UpsellDoneDialog client={upsellOpen ? client : null} onClose={() => setUpsellOpen(false)} />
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
  const { state, cards, dispatch, can, toast } = useApp();
  const card = cards.find((c) => c.client.id === client.id);
  const editable = can({ type: 'client.update', clientId: client.id, patch: {} });
  const r = client.readiness;
  const setR = (patch: Partial<Readiness>) => dispatch({ type: 'client.update', clientId: client.id, patch: { readiness: { ...r, ...patch } } });
  const [link, setLink] = useState({ label: '', url: '' });
  const [importingTracker, setImportingTracker] = useState(false);
  const tri = [{ value: '', label: 'Unknown' }, { value: 'yes', label: 'Yes' }, { value: 'unclear', label: 'Unclear' }, { value: 'no', label: 'No' }] as const;
  const currentRetainer = clientRetainer(client, state.clientServices);
  const serviceFeeSum = state.clientServices
    .filter((cs) => cs.clientId === client.id && (cs.monthlyFee ?? 0) > 0)
    .reduce((s, cs) => s + (cs.monthlyFee ?? 0), 0);

  const onTrackerFile = async (file: File | undefined) => {
    if (!file) return;
    setImportingTracker(true);
    try {
      const parsed = await parseTrackerFile(file);
      if (!parsed.metrics.length) {
        toast('Could not find metric/value rows in that file. Try a 2-column KPI sheet.', 'error');
        return;
      }
      const nextNotes = client.performanceNotes ? `${client.performanceNotes}\n${parsed.notes}` : parsed.notes;
      if (await dispatch({ type: 'client.update', clientId: client.id, patch: { trackerMetrics: parsed.metrics, performanceNotes: nextNotes.slice(0, 5000) } })) {
        toast(`Imported ${parsed.metrics.length} metrics from ${file.name}`);
      }
    } catch (e) {
      toast(`Could not read tracker: ${e instanceof Error ? e.message : 'invalid file'}`, 'error');
    } finally {
      setImportingTracker(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5">
      <div className="space-y-5 min-w-0">
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium text-ink">Performance insights & Excel tracker</div>
              <p className="text-xs text-ink2">Upload an .xlsx or .csv tracker to extract KPIs directly into Cortex and the AI Assistant.</p>
            </div>
            {editable && (
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-line bg-surface hover:bg-hover text-xs text-blue font-medium cursor-pointer">
                <span>{importingTracker ? 'Importing…' : 'Upload Excel / CSV tracker'}</span>
                <input
                  type="file"
                  accept=".xlsx,.csv,.txt"
                  className="hidden"
                  disabled={importingTracker}
                  onChange={(e) => {
                    onTrackerFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          {client.trackerUrl && (
            <div className="text-xs text-ink2">
              Connected tracker: <SafeLink href={client.trackerUrl}>{client.trackerUrl}</SafeLink>
            </div>
          )}
          {client.trackerMetrics && client.trackerMetrics.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {client.trackerMetrics.map((m, idx) => (
                <div key={idx} className="rounded-lg border border-line bg-surface px-3 py-2">
                  <div className="text-[11px] text-ink2 truncate">{m.label}</div>
                  <div className="text-sm font-medium text-ink truncate">{m.value}</div>
                  {m.period && <div className="text-[10px] text-ink2 truncate">{m.period}</div>}
                </div>
              ))}
            </div>
          )}
          <Field label="Performance insights summary">
            <textarea
              className={`${areaCls} w-full`}
              rows={2}
              disabled={!editable}
              placeholder="Key monthly outcomes, traffic/lead growth, or delivery notes..."
              defaultValue={client.performanceNotes ?? ''}
              key={`perf-${client.id}-${client.performanceNotes ?? ''}`}
              onBlur={(e) => e.target.value !== (client.performanceNotes ?? '') && dispatch({ type: 'client.update', clientId: client.id, patch: { performanceNotes: e.target.value } })}
            />
          </Field>
        </Card>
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
          <p className="text-xs text-ink2 -mt-2">AM/BD entry. Unknown counts as 0.5 and shows up under "Verify before pitching".</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Country">
              <input className={inputCls} list="cortex-countries-2" disabled={!editable} defaultValue={client.country} onBlur={(e) => e.target.value !== client.country && dispatch({ type: 'client.update', clientId: client.id, patch: { country: e.target.value } })} />
              <datalist id="cortex-countries-2">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="AM hours / month">
              <input type="number" min={0} step={0.5} className={inputCls} disabled={!editable} defaultValue={client.hoursPerMonth} onBlur={(e) => Number(e.target.value) !== client.hoursPerMonth && dispatch({ type: 'client.update', clientId: client.id, patch: { hoursPerMonth: Math.max(0, Number(e.target.value) || 0) } })} />
            </Field>
            <Field label="Onboarding date">
              <input type="date" disabled={!editable} className={inputCls} value={client.onboardingDate ?? ''} onChange={(e) => dispatch({ type: 'client.update', clientId: client.id, patch: { onboardingDate: e.target.value || null } })} />
            </Field>
            <Field label="Monthly retainer (₹)" hint={serviceFeeSum > 0 ? `From services: ${inr(serviceFeeSum)}` : undefined}>
              <input
                type="number"
                min={0}
                step={1000}
                className={inputCls}
                disabled={!editable || serviceFeeSum > 0}
                defaultValue={currentRetainer || ''}
                key={`ret-${client.id}-${currentRetainer}`}
                onBlur={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  if (val !== (client.monthlyRetainer ?? 0)) dispatch({ type: 'client.update', clientId: client.id, patch: { monthlyRetainer: val } });
                }}
              />
            </Field>
          </div>
          <Field label="Tracker link (Excel / Sheet)">
            <input
              className={inputCls}
              placeholder="https://"
              disabled={!editable}
              defaultValue={client.trackerUrl ?? ''}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v !== (client.trackerUrl ?? '') && (!v || /^https:\/\//.test(v))) dispatch({ type: 'client.update', clientId: client.id, patch: { trackerUrl: v } });
              }}
            />
          </Field>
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
            <Select disabled={!editable} value={client.amId} options={state.ams.filter((a) => a.role === 'AM' || a.role === 'Lead').map((a) => ({ value: a.id, label: `${a.name} (${a.role})` }))} onChange={(v) => v && dispatch({ type: 'client.update', clientId: client.id, patch: { amId: v } })} />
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
  const { state, dispatch, can, toast } = useApp();
  const rows = state.clientServices.filter((c) => c.clientId === client.id);
  const editable = can({ type: 'clientService.upsert', cs: { clientId: client.id } as ClientService });
  const [draft, setDraft] = useState<ClientService | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSel, setBulkSel] = useState<Record<string, { units: string; delivered: string; fee: string; scope: string; upsell: string }>>({});
  const [bulkDates, setBulkDates] = useState({ startDate: isoDate(new Date()), renewalDate: '' });
  const totalFee = clientRetainer(client, state.clientServices);
  const existingIds = new Set(rows.map((r) => r.serviceId));

  const saveEdit = async () => {
    if (draft && (await dispatch({ type: 'clientService.upsert', cs: draft }))) setDraft(null);
  };

  const openBulk = () => {
    setBulkSel({});
    setBulkDates({ startDate: client.onboardingDate || isoDate(new Date()), renewalDate: '' });
    setBulkOpen(true);
  };

  const saveBulk = async () => {
    const entries = Object.entries(bulkSel);
    if (!entries.length) return;
    let added = 0;
    for (const [serviceId, v] of entries) {
      const units = Math.max(0, Number(v.units) || 0);
      const delivered = Math.max(0, Number(v.delivered) || 0);
      const fee = Math.max(0, Number(v.fee) || 0);
      const ok = await dispatch({
        type: 'clientService.upsert',
        cs: {
          id: uid('cs'),
          clientId: client.id,
          serviceId,
          monthlyUnits: units,
          deliveredMonthly: delivered,
          monthlyFee: fee,
          scopeDetails: v.scope.trim() || undefined,
          upsellTarget: v.upsell.trim() || undefined,
          startDate: bulkDates.startDate || isoDate(new Date()),
          renewalDate: bulkDates.renewalDate || null,
        },
      });
      if (ok) added++;
    }
    if (added > 0) {
      setBulkOpen(false);
      toast(`Added ${added} ${added === 1 ? 'service' : 'services'}.`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <p className="text-sm text-ink2">What the client buys today, including monthly retainer charges. "Delivered" feeds the usage gap.</p>
          <p className="text-sm text-ink mt-1">
            Total current monthly retainer: <strong className="num">{inr(totalFee)} / mo</strong>
            <span className="text-ink2 text-xs ml-2">({inr(totalFee * 12)} / yr)</span>
          </p>
        </div>
        {editable && (
          <Button kind="primary" onClick={openBulk}>
            Add services
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty title="No services recorded" body="Select one or more services this client buys along with their monthly retainer charges." />
      ) : (
        <Table head={['Service & plan scope', 'Contracted / month', 'Delivered / month', 'Monthly charge', 'Start', 'Renewal', '']}>
          {rows.map((r) => {
            const s = state.services.find((x) => x.id === r.serviceId);
            return (
              <tr key={r.id}>
                <td className="text-ink">
                  <div className="font-medium">{s?.name}</div>
                  {r.scopeDetails && <div className="text-xs text-ink2">Plan: {r.scopeDetails}</div>}
                  {r.upsellTarget && <div className="text-xs text-blue">Upselling: {r.upsellTarget}</div>}
                </td>
                <td className="num">{r.monthlyUnits} <span className="text-ink2">{s?.unit}</span></td>
                <td className="num">{r.deliveredMonthly}{r.deliveredMonthly < r.monthlyUnits && <span className="text-red"> · under scope</span>}</td>
                <td className="num text-ink whitespace-nowrap">{r.monthlyFee ? inr(r.monthlyFee) : '–'}</td>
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
      <Dialog
        open={bulkOpen}
        title={`Add services · ${client.name}`}
        onClose={() => setBulkOpen(false)}
        footer={
          <>
            <Button kind="ghost" onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button kind="primary" disabled={Object.keys(bulkSel).length === 0} onClick={saveBulk}>
              Save {Object.keys(bulkSel).length || ''} {Object.keys(bulkSel).length === 1 ? 'service' : 'services'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink2">Check all services this client has acquired, then enter monthly units and retainer charge (₹) for each.</p>
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1 border border-line rounded-lg p-2.5 bg-surface">
          {state.services.filter((s) => s.active).map((s) => {
            const already = existingIds.has(s.id);
            const checked = s.id in bulkSel;
            return (
              <div key={s.id} className="space-y-1.5 border-b border-line/60 pb-2 last:border-0 last:pb-0">
                <label className={`flex items-center gap-2 text-[13px] ${already ? 'opacity-50' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-[var(--blue)]"
                    disabled={already}
                    checked={already || checked}
                    onChange={(e) => {
                      const next = { ...bulkSel };
                      if (e.target.checked) next[s.id] = { units: '1', delivered: '1', fee: '', scope: '', upsell: '' };
                      else delete next[s.id];
                      setBulkSel(next);
                    }}
                  />
                  <span className="flex-1 text-ink">{s.name}</span>
                  {already && <Chip tone="grey">Already added</Chip>}
                </label>
                {checked && (
                  <div className="space-y-1.5 pl-6">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <div className="text-[11px] text-ink2">Contracted ({s.unit})</div>
                        <input type="number" min={0} className={`${inputCls} !h-7`} value={bulkSel[s.id].units} onChange={(e) => setBulkSel({ ...bulkSel, [s.id]: { ...bulkSel[s.id], units: e.target.value, delivered: e.target.value } })} />
                      </div>
                      <div>
                        <div className="text-[11px] text-ink2">Delivered / mo</div>
                        <input type="number" min={0} className={`${inputCls} !h-7`} value={bulkSel[s.id].delivered} onChange={(e) => setBulkSel({ ...bulkSel, [s.id]: { ...bulkSel[s.id], delivered: e.target.value } })} />
                      </div>
                      <div>
                        <div className="text-[11px] text-ink2">Monthly charge (₹)</div>
                        <input type="number" min={0} step={1000} placeholder="₹ / mo" className={`${inputCls} !h-7`} value={bulkSel[s.id].fee} onChange={(e) => setBulkSel({ ...bulkSel, [s.id]: { ...bulkSel[s.id], fee: e.target.value } })} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input className={`${inputCls} !h-7 text-xs`} placeholder={s.id === 'reddify' ? 'Current plan: e.g. 15 threads + 15 comments' : 'Current plan scope'} value={bulkSel[s.id].scope} onChange={(e) => setBulkSel({ ...bulkSel, [s.id]: { ...bulkSel[s.id], scope: e.target.value } })} />
                      <input className={`${inputCls} !h-7 text-xs`} placeholder={s.id === 'reddify' ? 'Upselling: e.g. +15 threads & comments' : 'What are we upselling?'} value={bulkSel[s.id].upsell} onChange={(e) => setBulkSel({ ...bulkSel, [s.id]: { ...bulkSel[s.id], upsell: e.target.value } })} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start date"><input type="date" className={inputCls} value={bulkDates.startDate} onChange={(e) => setBulkDates({ ...bulkDates, startDate: e.target.value })} /></Field>
          <Field label="Renewal date (optional)"><input type="date" className={inputCls} value={bulkDates.renewalDate} onChange={(e) => setBulkDates({ ...bulkDates, renewalDate: e.target.value })} /></Field>
        </div>
      </Dialog>
      <Dialog open={!!draft} title="Edit service" onClose={() => setDraft(null)} footer={<><Button kind="ghost" onClick={() => setDraft(null)}>Cancel</Button><Button kind="primary" onClick={saveEdit}>Save</Button></>}>
        {draft && (
          <>
            <Field label="Service">
              <Select value={draft.serviceId} options={state.services.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => setDraft({ ...draft, serviceId: v })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Contracted units / month"><input type="number" min={0} className={inputCls} value={draft.monthlyUnits} onChange={(e) => setDraft({ ...draft, monthlyUnits: Number(e.target.value) })} /></Field>
              <Field label="Delivered units / month"><input type="number" min={0} className={inputCls} value={draft.deliveredMonthly} onChange={(e) => setDraft({ ...draft, deliveredMonthly: Number(e.target.value) })} /></Field>
              <Field label="Monthly charge (₹)"><input type="number" min={0} step={1000} className={inputCls} value={draft.monthlyFee ?? 0} onChange={(e) => setDraft({ ...draft, monthlyFee: Math.max(0, Number(e.target.value) || 0) })} /></Field>
              <Field label="Start date"><input type="date" className={inputCls} value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></Field>
              <Field label="Renewal date"><input type="date" className={inputCls} value={draft.renewalDate ?? ''} onChange={(e) => setDraft({ ...draft, renewalDate: e.target.value || null })} /></Field>
            </div>
            <Field label="Current plan details (e.g. threads & comments)">
              <input className={inputCls} placeholder="e.g. 15 Reddit threads + 15 comments / mo" value={draft.scopeDetails ?? ''} onChange={(e) => setDraft({ ...draft, scopeDetails: e.target.value })} />
            </Field>
            <Field label="What are we upselling?">
              <input className={inputCls} placeholder="e.g. Upselling +20 threads & comments / mo" value={draft.upsellTarget ?? ''} onChange={(e) => setDraft({ ...draft, upsellTarget: e.target.value })} />
            </Field>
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
