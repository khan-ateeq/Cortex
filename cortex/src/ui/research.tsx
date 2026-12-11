'use client';
import React, { useState } from 'react';
import { useApp, slug, clientName, svcName } from './app-context';
import { Button, Card, Chip, Demo, Dialog, Empty, Field, inputCls, SafeLink, SectionTitle, Select, Stat, Table } from './kit';
import { PlatformChart } from './report';
import { useOpenPitch } from './dashboard';
import { reportData, sourceLabel, verifyUrl } from '../core/report';
import type { Activity, Client, Competitor, Platform } from '../core/types';
import { daysBetween, fmtDate, inr, PLATFORM_LABEL, round, uid } from '../core/util';

function latestRows(acts: Activity[]) {
  const m = new Map<string, Activity>();
  for (const a of acts) {
    const k = `${a.competitorId}:${a.platform}`;
    const cur = m.get(k);
    if (!cur || a.capturedAt > cur.capturedAt) m.set(k, a);
  }
  return [...m.values()];
}

export function CompetitorsTab({ client }: { client: Client }) {
  const { state, dispatch, can, backend, loaded, toast, now, research, researching } = useApp();
  const [busy, setBusy] = useState<'' | 'suggest'>('');
  const [adding, setAdding] = useState(false);
  const [counting, setCounting] = useState(false);
  const [nc, setNc] = useState({ name: '', website: '' });
  const editable = can({ type: 'competitor.add', competitor: { clientId: client.id } as Competitor });
  const comps = state.competitors.filter((c) => c.clientId === client.id);
  const acts = latestRows(state.activities.filter((a) => a.clientId === client.id)).sort(
    (a, b) => (a.competitorId ?? '').localeCompare(b.competitorId ?? '') || a.platform.localeCompare(b.platform),
  );
  const nameOf = (id: string | null) => (id === null ? `${client.name} (client)` : comps.find((c) => c.id === id)?.name ?? id);
  const stale = state.config.weights.staleCompetitorDays;

  const suggest = async () => {
    if (!backend.ai) return;
    setBusy('suggest');
    try {
      const out = await backend.ai.suggestCompetitors({ clientName: client.name, website: client.website, industry: client.industry, summary: client.summary });
      const have = new Set(comps.map((c) => c.name.toLowerCase()));
      let n = 0;
      for (const c of out.slice(0, 5)) {
        if (have.has(c.name.toLowerCase())) continue;
        await dispatch({ type: 'competitor.add', competitor: { id: uid('co'), clientId: client.id, name: c.name, website: c.website, status: 'suggested', demo: false } });
        n++;
      }
      toast(n ? `${n} competitors suggested. Approve or reject each one.` : 'No new competitors suggested.');
    } catch (e) {
      toast(`Suggestion failed: ${e instanceof Error ? e.message : 'error'}`, 'error');
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 items-center">
        <p className="text-sm text-ink2 flex-1 min-w-[240px]">
          Keep 3 to 5 competitors. The tool suggests, the AM approves. Only approved competitors count in the benchmark.
        </p>
        {editable && backend.ai && <Button disabled={!!busy} onClick={suggest}>{busy === 'suggest' ? 'Thinking…' : 'Suggest with AI'}</Button>}
        {editable && <Button onClick={() => setAdding(true)}>Add competitor</Button>}
        {editable && (
          <Button kind="primary" disabled={!!busy || !!researching[client.id]} onClick={() => research(client.id)}>
            {researching[client.id] ? 'Researching…' : 'Run research'}
          </Button>
        )}
      </div>
      {loaded.research === 'ai-estimate' && <p className="text-xs text-ink2 -mt-3">This version has no live web access: the research agent writes AI estimates, each with a link to check it. The Vercel app uses live Reddit, YouTube, Google Places and search data.</p>}
      {loaded.research === 'mock' && <p className="text-xs text-ink2 -mt-3">Research adapters are in mock mode: counts are DEMO fixtures.</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {comps.length === 0 && <div className="md:col-span-2 xl:col-span-3"><Empty title="No competitors yet" body="Add 3 to 5 competitors to build the benchmark." /></div>}
        {comps.map((c) => (
          <Card key={c.id} className="p-3">
            <div className="flex items-center gap-2">
              <span className="text-ink font-medium flex-1 truncate">{c.name}</span>
              {c.demo && <Demo />}
              <Chip tone={c.status === 'approved' ? 'blue' : c.status === 'rejected' ? 'red' : 'grey'}>{c.status}</Chip>
            </div>
            <div className="text-xs mt-1 truncate"><SafeLink href={c.website}>{c.website.replace(/^https?:\/\//, '')}</SafeLink></div>
            {editable && (
              <div className="flex gap-1 mt-2">
                {c.status !== 'approved' && <Button small onClick={() => dispatch({ type: 'competitor.setStatus', id: c.id, status: 'approved' })}>Approve</Button>}
                {c.status !== 'rejected' && <Button small kind="ghost" onClick={() => dispatch({ type: 'competitor.setStatus', id: c.id, status: 'rejected' })}>Reject</Button>}
                <Button small kind="ghost" className="!text-ink2 ml-auto" onClick={() => dispatch({ type: 'competitor.remove', id: c.id })}>Remove</Button>
              </div>
            )}
          </Card>
        ))}
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[15px] text-ink">Activity counts (monthly average over the window)</h2>
          {editable && <Button small onClick={() => setCounting(true)}>Add a count</Button>}
        </div>
        {acts.length === 0 ? (
          <Empty title="No counts yet" body="Refresh research or add a count you checked yourself." />
        ) : (
          <Table head={['Who', 'Platform', 'Per month', 'Quality', 'Captured', 'Source', '']}>
            {acts.map((a) => {
              const old = daysBetween(a.capturedAt, now) > stale;
              const comp = comps.find((c) => c.id === a.competitorId);
              return (
                <tr key={a.id} className={comp && comp.status !== 'approved' ? 'opacity-50' : ''}>
                  <td className="text-ink">{nameOf(a.competitorId)}</td>
                  <td className="whitespace-nowrap">{PLATFORM_LABEL[a.platform]}</td>
                  <td className="num">{a.monthlyCount}</td>
                  <td>
                    <Chip tone={a.quality === 'verified' ? 'blue' : 'red'}>{a.quality}</Chip>
                    {a.demo && <span className="ml-1"><Demo /></span>}
                  </td>
                  <td className={`whitespace-nowrap ${old ? 'text-red' : ''}`}>{fmtDate(a.capturedAt)}{old && ' · stale'}</td>
                  <td className="max-w-[220px] truncate"><SafeLink href={a.sourceUrl}>{a.sourceUrl.replace(/^https?:\/\//, '') || 'contract record'}</SafeLink>{a.note && <div className="text-xs text-ink2">{a.note}</div>}</td>
                  <td>{editable && a.quality === 'estimated' && <Button small kind="ghost" onClick={() => dispatch({ type: 'activity.verify', id: a.id })} title="I opened the source and the number is right">Verify</Button>}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>

      <Dialog open={adding} title="Add competitor" onClose={() => setAdding(false)} footer={<><Button kind="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button kind="primary" disabled={!nc.name.trim()} onClick={async () => { if (await dispatch({ type: 'competitor.add', competitor: { id: uid('co'), clientId: client.id, name: nc.name.trim(), website: nc.website.trim(), status: 'approved', demo: false } })) { setNc({ name: '', website: '' }); setAdding(false); } }}>Add as approved</Button></>}>
        <Field label="Name"><input className={inputCls} value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
        <Field label="Website"><input className={inputCls} placeholder="https://" value={nc.website} onChange={(e) => setNc({ ...nc, website: e.target.value })} /></Field>
      </Dialog>
      <AddCount client={client} open={counting} onClose={() => setCounting(false)} />
    </div>
  );
}

function AddCount({ client, open, onClose }: { client: Client; open: boolean; onClose: () => void }) {
  const { state, dispatch, now } = useApp();
  const comps = state.competitors.filter((c) => c.clientId === client.id && c.status !== 'rejected');
  const [f, setF] = useState({ who: comps[0]?.id ?? '__client', platform: 'reddit' as Platform, count: '', url: '', opened: true });
  const ok = f.count !== '' && Number(f.count) >= 0 && /^https:\/\//.test(f.url);
  return (
    <Dialog
      open={open}
      title="Add an activity count"
      onClose={onClose}
      footer={
        <>
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            disabled={!ok}
            onClick={async () => {
              const a: Activity = {
                id: uid('ac'), clientId: client.id, competitorId: f.who === '__client' ? null : f.who, platform: f.platform,
                monthlyCount: Number(f.count), windowDays: 90, sourceUrl: f.url, capturedAt: now.toISOString(),
                quality: f.opened ? 'verified' : 'estimated', demo: false, note: 'Entered by AM',
              };
              if (await dispatch({ type: 'activity.add', activities: [a] })) onClose();
            }}
          >
            Save count
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Who">
          <Select value={f.who} options={[{ value: '__client', label: `${client.name} (client)` }, ...comps.map((c) => ({ value: c.id, label: c.name }))]} onChange={(v) => setF({ ...f, who: v })} />
        </Field>
        <Field label="Platform">
          <Select value={f.platform} options={Object.entries(PLATFORM_LABEL).map(([value, label]) => ({ value: value as Platform, label }))} onChange={(v) => setF({ ...f, platform: v as Platform })} />
        </Field>
      </div>
      <Field label="Monthly count (average over the last 90 days)"><input type="number" min={0} className={inputCls} value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></Field>
      <Field label="Source URL" hint="Required. No source, no score."><input className={inputCls} placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={f.opened} onChange={(e) => setF({ ...f, opened: e.target.checked })} className="accent-[var(--blue)]" />
        I opened this page myself and counted (marks it verified)
      </label>
    </Dialog>
  );
}

function ClientDashboard({ clientId }: { clientId: string }) {
  const { state, cards, now, go, dispatch, can } = useApp();
  const openPitch = useOpenPitch();
  const client = state.clients.find((c) => c.id === clientId)!;
  const report = state.reports.find((r) => r.clientId === clientId);
  const d = reportData(state, clientId, now);
  const card = cards.find((c) => c.client.id === clientId);
  const o = card?.best ?? null;
  const comps = state.competitors.filter((c) => c.clientId === clientId);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_1fr] gap-4">
        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="text-[17px] text-ink">{client.name}</span>
            {client.demo && <Demo />}
            {report && <Chip tone={report.source === 'ai-estimate' ? 'red' : 'outline'}>{sourceLabel(report.source)}</Chip>}
            <span className="text-xs text-ink2">{client.country || ''}</span>
          </div>
          <p className="text-[14px] text-ink leading-relaxed">{report?.overview ?? 'No audit yet. Run research from the client page.'}</p>
          {report && report.insights.length > 0 && (
            <ul className="mt-3 space-y-1 text-[13px] text-ink list-disc pl-5">{report.insights.slice(0, 4).map((i, k) => <li key={k}>{i}</li>)}</ul>
          )}
          <div className="flex flex-wrap gap-2 mt-4">
            <Button kind="primary" onClick={() => go(`report-${slug(clientId)}`)}>Open audit report</Button>
            {o && <Button onClick={() => openPitch(o)}>Open pitch</Button>}
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-3 content-start">
          <Stat label="Competitors" value={d.kpis.competitors} sub={d.usesSuggested ? 'suggested, not approved' : 'approved'} />
          <Stat label="Platforms behind" value={d.kpis.platformsBehind} sub="30% or more" />
          <Stat label="Best upsell" value={<span className="text-[15px]">{o ? svcName(state, o.serviceId) : '–'}</span>} sub={o ? `${o.opportunityScore} / 100 · ${o.confidence} confidence` : 'none yet'} />
          <Stat label="Potential" value={o ? inr(o.expectedRevenueMonthly) : '–'} sub="a month" />
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card className="p-4">
          <div className="text-sm font-medium text-ink mb-3">Client vs competitor median</div>
          <PlatformChart d={d} limit={6} />
        </Card>
        <Card className="p-4">
          <div className="text-sm font-medium text-ink mb-2">Why upsell: evidence and reasoning</div>
          {!o ? <p className="text-[13px] text-ink2">No opportunity passes the fit gate yet.</p> : (
            <>
              <p className="text-[13px] text-ink mb-2">{o.suggestedPitch}</p>
              <ul className="space-y-1.5 text-[13px]">
                {o.evidence.slice(0, 5).map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${e.kind === 'mom' ? 'bg-ink2' : 'bg-blue'}`} />
                    <span className="text-ink">{e.kind === 'source' ? <button className="text-blue text-left hover:underline" onClick={() => go(`report-${slug(clientId)}`)}>{e.text}</button> : e.text}</span>
                  </li>
                ))}
              </ul>
              {o.missingInfo.length > 0 && (
                <div className="mt-3 text-[13px]">
                  <span className="text-xs font-medium text-ink2">Verify before pitching: </span>
                  <span className="text-ink">{o.missingInfo.slice(0, 4).join(' · ')}</span>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
      <Table head={['Competitor', 'Status', 'Top platforms (monthly)', '']}>
        {comps.length === 0 && <tr><td colSpan={4} className="text-ink2">No competitors yet. Run research or add them on the client page.</td></tr>}
        {comps.map((c) => {
          const col = d.competitors.find((x) => x.id === c.id);
          const top = Object.entries(col?.counts ?? {}).sort((a, b) => (b[1]?.count ?? 0) - (a[1]?.count ?? 0)).slice(0, 3);
          return (
            <tr key={c.id}>
              <td className="text-ink whitespace-nowrap">{c.name} {c.demo && <Demo />}</td>
              <td><Chip tone={c.status === 'approved' ? 'blue' : c.status === 'rejected' ? 'red' : 'grey'}>{c.status}</Chip></td>
              <td className="text-ink2">{top.map(([p, v]) => `${PLATFORM_LABEL[p]} ${round(v!.count, 1)}${v!.quality === 'estimated' ? '*' : ''}`).join(' · ') || '–'}</td>
              <td className="text-right whitespace-nowrap">
                {can({ type: 'competitor.setStatus', id: c.id, status: 'approved' }) && c.status !== 'approved' && <Button small onClick={() => dispatch({ type: 'competitor.setStatus', id: c.id, status: 'approved' })}>Approve</Button>}{' '}
                {can({ type: 'competitor.setStatus', id: c.id, status: 'rejected' }) && c.status !== 'rejected' && <Button small kind="ghost" onClick={() => dispatch({ type: 'competitor.setStatus', id: c.id, status: 'rejected' })}>Reject</Button>}
              </td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}

export function CompetitorReview() {
  const { state, dispatch, can, go, now, cards } = useApp();
  const ordered = cards.map((c) => c.client);
  const [sel, setSel] = useState<string>(ordered[0]?.id ?? '');
  const current = state.clients.some((c) => c.id === sel) ? sel : ordered[0]?.id ?? '';
  const suggested = state.competitors.filter((c) => c.status === 'suggested');
  const estimated = latestRows(state.activities).filter((a) => a.quality === 'estimated' && a.competitorId);
  const stale = latestRows(state.activities).filter((a) => daysBetween(a.capturedAt, now) > state.config.weights.staleCompetitorDays);
  const compName = (id: string | null) => state.competitors.find((c) => c.id === id)?.name ?? 'Client';
  return (
    <div className="space-y-6">
      <SectionTitle title="Competitor review" sub="Each client's position against its competitors, with the evidence behind the upsell. Approve competitors and check estimates below." />
      {ordered.length === 0 ? <Empty title="No clients yet" body="Add a client to start." /> : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1 no-print" role="tablist" aria-label="Client">
            {ordered.map((c) => (
              <button key={c.id} role="tab" aria-selected={current === c.id} onClick={() => setSel(c.id)} className={`h-9 px-4 rounded-full text-sm whitespace-nowrap border ${current === c.id ? 'bg-bluebg border-transparent text-blue font-medium' : 'border-line text-ink hover:bg-hover'}`}>
                {c.name}
              </button>
            ))}
          </div>
          {current && <ClientDashboard clientId={current} />}
        </>
      )}
      <section>
        <h2 className="text-[15px] text-ink mb-2">Suggested competitors, all clients <span className="text-ink2 text-sm">{suggested.length}</span></h2>
        {suggested.length === 0 ? (
          <Empty title="Nothing to approve" body="New suggestions appear here after the research agent runs." />
        ) : (
          <Table head={['Competitor', 'For client', 'Website', '']}>
            {suggested.map((c) => (
              <tr key={c.id}>
                <td className="text-ink">{c.name} {c.demo && <Demo />}</td>
                <td><button className="text-blue" onClick={() => go(`client-${slug(c.clientId)}`)}>{clientName(state, c.clientId)}</button></td>
                <td className="truncate max-w-[220px]"><SafeLink href={c.website}>{c.website}</SafeLink></td>
                <td className="text-right whitespace-nowrap">
                  {can({ type: 'competitor.setStatus', id: c.id, status: 'approved' }) && (
                    <>
                      <Button small onClick={() => dispatch({ type: 'competitor.setStatus', id: c.id, status: 'approved' })}>Approve</Button>{' '}
                      <Button small kind="ghost" onClick={() => dispatch({ type: 'competitor.setStatus', id: c.id, status: 'rejected' })}>Reject</Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      <section>
        <h2 className="text-[15px] text-ink mb-1">Estimated counts <span className="text-ink2 text-sm">{estimated.length}</span></h2>
        <p className="text-xs text-ink2 mb-2">Search-based or AI numbers. They stay out of client-facing pitches until an AM verifies them or approves estimates for a pitch.</p>
        {estimated.length === 0 ? (
          <Empty title="All counts are verified" />
        ) : (
          <Table head={['Competitor', 'Client', 'Platform', 'Per month', 'Check at', '']}>
            {estimated.slice(0, 60).map((a) => (
              <tr key={a.id}>
                <td className="text-ink">{compName(a.competitorId)}</td>
                <td>{clientName(state, a.clientId)}</td>
                <td>{PLATFORM_LABEL[a.platform]}</td>
                <td className="num">{a.monthlyCount}</td>
                <td className="truncate max-w-[200px]"><SafeLink href={a.sourceUrl}>{a.sourceUrl.replace(/^https?:\/\//, '')}</SafeLink></td>
                <td>{can({ type: 'activity.verify', id: a.id }) && <Button small kind="ghost" onClick={() => dispatch({ type: 'activity.verify', id: a.id })}>Verify</Button>}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      {stale.length > 0 && (
        <section>
          <h2 className="text-[15px] text-ink mb-2">Stale counts <span className="text-ink2 text-sm">{stale.length}</span></h2>
          <ul className="text-[13px] space-y-1">
            {stale.map((a) => (
              <li key={a.id}>
                <span className="text-ink">{compName(a.competitorId)}</span> · {clientName(state, a.clientId)} · {PLATFORM_LABEL[a.platform]} · <span className="text-red">captured {fmtDate(a.capturedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
