'use client';
import React, { useMemo, useState } from 'react';
import { useApp, amName, fromSlug, slug, svcName } from './app-context';
import { Bar, Button, Card, Chip, Empty, SafeLink, Stat, Table, Tabs } from './kit';
import { reportData, sourceLabel, type ReportData } from '../core/report';
import type { Client, Platform, ResearchReport } from '../core/types';
import { clientRetainer, fmtDate, inr, INDUSTRY_LABEL, PLATFORM_LABEL, round } from '../core/util';
import { buildAuditWorkbook } from './excel';
import { useOpenPitch } from './dashboard';

type Tab = 'full' | 'summary' | 'audit' | 'actions' | 'roadmap';

/** Client bar (blue) against the competitor median (grey), per platform. */
export function PlatformChart({ d, limit }: { d: ReportData; limit?: number }) {
  const rows = d.platforms.filter((p) => p.median !== null && p.client !== null).sort((a, b) => (b.gapScore ?? 0) - (a.gapScore ?? 0)).slice(0, limit ?? 99);
  if (!rows.length) return <p className="text-[13px] text-ink2">No platform has both a client and a competitor count yet.</p>;
  return (
    <figure className="m-0">
      <div className="flex gap-4 text-xs text-ink2 mb-2">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm bg-blue" />Client</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm bg-ink2/60" />Competitor median</span>
      </div>
      <div className="space-y-3">
        {rows.map((p) => {
          const max = Math.max(1, p.client ?? 0, p.median ?? 0);
          return (
            <div key={p.platform} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] gap-3 items-center">
              <span className="text-[13px] text-ink truncate">{p.label}</span>
              <div className="space-y-1">
                <div className="h-2.5 rounded bg-blue" style={{ width: `${((p.client ?? 0) / max) * 100}%`, minWidth: 2 }} />
                <div className="h-2.5 rounded bg-ink2/60" style={{ width: `${((p.median ?? 0) / max) * 100}%`, minWidth: 2 }} />
              </div>
              <span className="num text-[12px] text-ink2 text-right whitespace-nowrap w-24">
                {round(p.client ?? 0, 1)} vs {round(p.median ?? 0, 1)}
                {(p.gapScore ?? 0) >= 0.3 && <span className="block text-red">{Math.round((p.gapScore ?? 0) * 100)}% behind</span>}
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="text-xs text-ink2 mt-2">Monthly activity, each platform in its own unit.{d.usesSuggested && ' Based on suggested competitors.'}</figcaption>
    </figure>
  );
}

export function ReportPage({ s }: { s: string }) {
  const { state, now, go, backend, toast, research, researching, can } = useApp();
  const [tab, setTab] = useState<Tab>('full');
  const [busy, setBusy] = useState(false);
  const id = fromSlug(s, state.clients.map((c) => c.id));
  const client = state.clients.find((c) => c.id === id);
  const report = state.reports.find((r) => r.clientId === id);
  const d = useMemo(() => (client ? reportData(state, client.id, now) : null), [state, client, now]);
  if (!client || !d) return <Empty title="Client not found" action={<Button onClick={() => go('clients')}>All clients</Button>} />;
  const running = researching[client.id];
  const mayRun = can({ type: 'report.save', report: { clientId: client.id } as ResearchReport });

  const download = async () => {
    if (!report || !backend.saveFile) return;
    setBusy(true);
    try {
      const buf = await buildAuditWorkbook(state, report, now);
      await backend.saveFile(`${client.name} audit.xlsx`.replace(/[^\w .-]/g, ''), buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      toast('Excel file ready');
    } catch (e) {
      toast(`Could not build the Excel file: ${e instanceof Error ? e.message : 'error'}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <button className="text-sm text-blue no-print" onClick={() => go(`client-${slug(client.id)}`)}>← {client.name}</button>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[240px]">
          <h1 className="text-[22px] text-ink font-normal">{client.name}: competitor audit</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1 text-sm text-ink2">
            {report ? (
              <>
                <Chip tone={report.source === 'live' ? 'blue' : report.source === 'ai-estimate' ? 'red' : 'outline'}>{sourceLabel(report.source)}</Chip>
                <span>Written {fmtDate(report.createdAt)}{report.model !== 'template' ? ` · ${report.model}` : ''}</span>
              </>
            ) : (
              <span>No report yet</span>
            )}
            <span>· {client.country || 'country not set'}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          {report && backend.saveFile && <Button kind="primary" disabled={busy} onClick={download}>{busy ? 'Building…' : 'Download Excel'}</Button>}
          {mayRun && <Button disabled={!!running} onClick={() => research(client.id)}>{running ? 'Researching…' : report ? 'Run research again' : 'Run research'}</Button>}
          {backend.canPrint && <Button kind="ghost" onClick={() => window.print()}>Print or PDF</Button>}
        </div>
      </div>
      {running && <p className="text-sm text-blue" aria-live="polite">{running}</p>}
      {d.usesSuggested && d.competitors.length > 0 && (
        <div className="rounded-xl bg-bluebg p-3 text-[13px] text-ink">
          These numbers use <b>suggested</b> competitors. Approve them on the client's Competitors tab so they count in the ranking.{' '}
          <button className="text-blue font-medium" onClick={() => go(`client-${slug(client.id)}`)}>Review competitors</button>
        </div>
      )}
      {report?.source === 'ai-estimate' && (
        <div className="rounded-xl bg-redbg p-3 text-[13px] text-ink">
          <b className="text-red">AI estimates, not live data.</b> Each count links to a page where you can check it. Verified counts replace estimates once an AM confirms them.
        </div>
      )}
      {!report ? (
        <Empty title="No research yet" body="Run the research agent to find competitors, compare activity and write the audit." action={mayRun && <Button kind="primary" onClick={() => research(client.id)}>Run research</Button>} />
      ) : (
        <>
          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'full', label: 'Full report' },
              { id: 'summary', label: 'Executive summary' },
              { id: 'audit', label: 'Competitor audit' },
              { id: 'actions', label: 'Action plan', count: report.actions.length },
              { id: 'roadmap', label: '12-week roadmap' },
            ]}
          />
          {tab === 'full' && (
            <div className="space-y-8">
              <SummaryTab client={client} report={report} d={d} />
              <div className="pt-2 border-t border-line">
                <h2 className="text-[18px] font-medium text-ink mb-4">Competitor benchmark & platform audit</h2>
                <AuditTab report={report} d={d} clientName={client.name} />
              </div>
              <div className="pt-2 border-t border-line">
                <h2 className="text-[18px] font-medium text-ink mb-4">Prioritized action plan</h2>
                <ActionsTab report={report} />
              </div>
              <div className="pt-2 border-t border-line">
                <h2 className="text-[18px] font-medium text-ink mb-4">12-week growth & upsell roadmap</h2>
                <RoadmapTab report={report} />
              </div>
            </div>
          )}
          {tab === 'summary' && <SummaryTab client={client} report={report} d={d} />}
          {tab === 'audit' && <AuditTab report={report} d={d} clientName={client.name} />}
          {tab === 'actions' && <ActionsTab report={report} />}
          {tab === 'roadmap' && <RoadmapTab report={report} />}
        </>
      )}
    </div>
  );
}

function SummaryTab({ client, report, d }: { client: Client; report: ResearchReport; d: ReportData }) {
  const { state, all } = useApp();
  const open = useOpenPitch();
  const openPitch = (serviceId: string) => {
    const o = all.find((x) => x.clientId === d.clientId && x.serviceId === serviceId);
    if (o) open(o);
  };
  const retainer = clientRetainer(client, state.clientServices);
  const activeServices = state.clientServices.filter((cs) => cs.clientId === client.id);
  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-line">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-blue">Executive Audit Brief</div>
            <div className="text-sm text-ink2 mt-0.5">
              AM: <b className="text-ink font-medium">{amName(state, client.amId)}</b> · {INDUSTRY_LABEL[client.industry] ?? client.industry}
              {client.onboardingDate ? ` · Onboarded ${fmtDate(client.onboardingDate)}` : ''}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeServices.map((cs) => (
              <Chip key={cs.id} tone="blue">
                {svcName(state, cs.serviceId)}{cs.scopeDetails ? ` (${cs.scopeDetails})` : ''}
              </Chip>
            ))}
          </div>
        </div>
        <p className="text-[15px] text-ink leading-relaxed">{report.overview}</p>
        {client.performanceNotes && (
          <div className="mt-3 rounded-lg bg-surface border border-line p-3 text-[13px] text-ink">
            <span className="font-medium text-ink2">Latest tracker performance: </span>{client.performanceNotes}
          </div>
        )}
        {(client.trackerMetrics?.length ?? 0) > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {client.trackerMetrics!.map((m, i) => (
              <span key={i} className="rounded-lg bg-surface border border-line px-3 py-1.5 text-xs">
                <span className="text-ink2">{m.label}: </span>
                <b className="text-ink font-medium">{m.value}</b>
              </span>
            ))}
          </div>
        )}
      </Card>
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat label="Current retainer" value={inr(retainer)} sub="/ mo" />
        <Stat label="Competitors tracked" value={d.kpis.competitors} sub="in benchmark" />
        <Stat label="Platforms 30%+ behind" value={d.kpis.platformsBehind} sub="high-gap channels" />
        <Stat label="Biggest gap" value={<span className="text-[15px]">{d.kpis.biggestGap}</span>} />
        <Stat label="Top 3 upsells" value={inr(d.kpis.potentialMonthly)} sub="/ mo potential" />
        <Stat label="Annualized upsell" value={inr(d.kpis.potentialMonthly * 12)} sub="12-mo impact" />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="text-sm font-medium text-ink mb-2.5">Key strategic insights</div>
          <ul className="space-y-2 text-[13px] text-ink list-disc pl-5 leading-relaxed">{report.insights.map((i, k) => <li key={k}>{i}</li>)}</ul>
        </Card>
        <Card className="p-5">
          <div className="text-sm font-medium text-ink mb-3">Client vs competitor median</div>
          <PlatformChart d={d} limit={8} />
        </Card>
      </div>
      {report.competitorNotes.length > 0 && (
        <Card className="p-5">
          <div className="text-sm font-medium text-ink mb-3">Competitor strengths & weaknesses</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {report.competitorNotes.map((n, k) => (
              <div key={k} className="rounded-xl border border-line bg-surface p-3.5">
                <div className="text-sm font-medium text-ink mb-1.5">{n.name}</div>
                <div className="text-xs text-ink"><span className="font-medium text-green">Strengths:</span> {n.strengths}</div>
                <div className="text-xs text-ink2 mt-1.5"><span className="font-medium text-red">Weaknesses:</span> {n.weaknesses}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <div>
        <h2 className="text-[15px] text-ink mb-2">Services the client lacks</h2>
        {d.lacking.length === 0 ? <Empty title="No upsell found yet" body="Add competitors or counts, then run research again." /> : (
          <Table head={['Service', 'Platform', 'Score', 'Revenue / month', 'Why']}>
            {d.lacking.map((l) => (
              <tr key={l.serviceId} className="hover:bg-hover cursor-pointer" title="Open a pitch" onClick={() => openPitch(l.serviceId)}>
                <td className="text-ink whitespace-nowrap">{l.name}</td>
                <td className="whitespace-nowrap">{l.platform}</td>
                <td className="min-w-[110px]"><div className="flex items-center gap-2"><Bar value={l.score / 100} /><span className="num w-7 text-right">{l.score}</span></div></td>
                <td className="num whitespace-nowrap">{inr(l.revenueMonthly)}</td>
                <td className="text-ink2 min-w-[240px]">{l.reason}</td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </div>
  );
}

function AuditTab({ report, d, clientName }: { report: ResearchReport; d: ReportData; clientName: string }) {
  const used = [...new Set(d.platforms.filter((p) => p.median !== null || p.client !== null).map((p) => p.platform))] as Platform[];
  const who = [{ id: '__client', name: `${clientName} (client)`, counts: d.clientCounts, status: 'client' }, ...d.competitors];
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[15px] text-ink mb-1">Monthly activity by competitor</h2>
        <p className="text-xs text-ink2 mb-2">Each number links to its source. <span className="text-red">*</span> = estimated (search-based or AI), not verified.</p>
        <Table head={['Who', ...used.map((p) => PLATFORM_LABEL[p])]}>
          {who.map((w) => (
            <tr key={w.id}>
              <td className={`whitespace-nowrap ${w.id === '__client' ? 'text-blue font-medium' : 'text-ink'}`}>
                {w.name} {w.status === 'suggested' && <Chip>suggested</Chip>}
              </td>
              {used.map((p) => {
                const c = w.counts[p];
                return (
                  <td key={p} className="num">
                    {c ? <SafeLink href={c.url}>{round(c.count, 1)}</SafeLink> : <span className="text-ink2">–</span>}
                    {c?.quality === 'estimated' && <span className="text-red">*</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </Table>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card className="p-4">
          <div className="text-sm font-medium text-ink mb-3">Gap by platform</div>
          <PlatformChart d={d} />
        </Card>
        <div>
          <h2 className="text-[15px] text-ink mb-2">Competitor notes</h2>
          {report.competitorNotes.length === 0 ? <Empty title="No notes" /> : (
            <Table head={['Competitor', 'Strengths', 'Weaknesses']}>
              {report.competitorNotes.map((n, k) => (
                <tr key={k}><td className="text-ink whitespace-nowrap">{n.name}</td><td>{n.strengths}</td><td className="text-ink2">{n.weaknesses}</td></tr>
              ))}
            </Table>
          )}
        </div>
      </div>
      <Table head={['Platform', 'Client', 'Median', 'Gap', 'Gap score', 'Data']}>
        {d.platforms.filter((p) => p.median !== null || p.client !== null).map((p) => (
          <tr key={p.platform}>
            <td className="text-ink whitespace-nowrap">{p.label}{p.bought && <span className="text-xs text-ink2"> · bought</span>}</td>
            <td className="num">{p.client === null ? '–' : round(p.client, 1)}</td>
            <td className="num">{p.median === null ? '–' : round(p.median, 1)}</td>
            <td className="num">{p.gap === null ? '–' : round(p.gap, 1)}</td>
            <td className="min-w-[120px]">{p.gapScore === null ? '–' : <div className="flex items-center gap-2"><Bar value={p.gapScore} tone={p.gapScore >= 0.5 ? 'red' : 'blue'} /><span className="num w-9 text-right">{p.gapScore.toFixed(2)}</span></div>}</td>
            <td>{p.quality === 'verified' ? <Chip tone="blue">verified</Chip> : p.quality ? <Chip tone="red">{p.quality}</Chip> : <Chip>no data</Chip>}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function ActionsTab({ report }: { report: ResearchReport }) {
  const { state } = useApp();
  return (
    <Table head={['Priority', 'What to do', 'Platform to target', 'Service', 'Why']}>
      {report.actions.map((a, k) => (
        <tr key={k}>
          <td><Chip tone={a.priority === 'High' ? 'red' : a.priority === 'Medium' ? 'blue' : 'grey'}>{a.priority}</Chip></td>
          <td className="text-ink min-w-[200px]">{a.action}</td>
          <td className="whitespace-nowrap">{a.platform ? PLATFORM_LABEL[a.platform] : '–'}</td>
          <td className="whitespace-nowrap">{a.serviceId ? svcName(state, a.serviceId) : '–'}</td>
          <td className="text-ink2 min-w-[240px]">{a.why}</td>
        </tr>
      ))}
    </Table>
  );
}

function RoadmapTab({ report }: { report: ResearchReport }) {
  const weeks = Math.max(12, ...report.roadmap.map((r) => r.endWeek));
  return (
    <div className="space-y-5">
      <Card className="p-4 scroll">
        <div className="min-w-[560px]">
          <div className="grid gap-1" style={{ gridTemplateColumns: `160px repeat(${weeks}, minmax(0, 1fr))` }}>
            <div />
            {Array.from({ length: weeks }, (_, i) => <div key={i} className="text-[11px] text-ink2 text-center">W{i + 1}</div>)}
            {report.roadmap.map((r, k) => (
              <React.Fragment key={k}>
                <div className="text-[13px] text-ink truncate pr-2 self-center" title={r.phase}>{r.phase}</div>
                <div className="h-7 rounded bg-blue/90 text-white dark:text-[#202124] text-[11px] px-2 flex items-center truncate" style={{ gridColumn: `${r.startWeek + 1} / ${r.endWeek + 2}` }} title={r.milestone}>
                  {r.milestone}
                </div>
                {r.endWeek < weeks && <div style={{ gridColumn: `${r.endWeek + 2} / ${weeks + 2}` }} />}
              </React.Fragment>
            ))}
          </div>
        </div>
      </Card>
      <Table head={['Phase', 'Weeks', 'Milestone', 'Deliverables', 'KPI']}>
        {report.roadmap.map((r, k) => (
          <tr key={k}>
            <td className="text-ink whitespace-nowrap">{r.phase}</td>
            <td className="num whitespace-nowrap">{r.startWeek}–{r.endWeek}</td>
            <td>{r.milestone}</td>
            <td className="text-ink2">{r.deliverables}</td>
            <td>{r.kpi}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
