'use client';
import React, { useState } from 'react';
import { useApp, slug, fromSlug, clientName, svcName } from './app-context';
import { areaCls, Button, Card, Chip, Demo, Empty, SafeLink, SectionTitle, Select, Table, useReason } from './kit';
import { AreaBars, ConfidenceChip } from './dashboard';
import { pitchContext, pitchView, PITCH_FLOW, type BenchmarkRow } from '../core/pitch';
import { reportData, sourceLabel } from '../core/report';
import { pitchPrompt } from '../core/prompts';
import type { AppState, PitchDraft, PitchStatus } from '../core/types';
import { fmtDate, inr, n2, round } from '../core/util';

const STATUS_LABEL: Record<PitchStatus, string> = { draft: 'Draft', reviewed: 'AM reviewed', used: 'Used', won: 'Won', lost: 'Lost' };

export function PitchesList() {
  const { state, go } = useApp();
  const [f, setF] = useState<PitchStatus | ''>('');
  const list = state.pitches.filter((p) => !f || p.status === f).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <div>
      <SectionTitle
        title="Pitches"
        sub="Draft > AM reviewed > Used > Won or Lost. The tool never sends anything to a client."
        right={<Select ariaLabel="Filter by status" value={f} options={[{ value: '', label: 'All statuses' }, ...(Object.keys(STATUS_LABEL) as PitchStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))]} onChange={setF} />}
      />
      {list.length === 0 ? (
        <Empty title="No pitches yet" body="Open a pitch from a ranking card on the Ranking page." action={<Button onClick={() => go('dashboard')}>Go to ranking</Button>} />
      ) : (
        <Table head={['Client', 'Service', 'Status', 'Predicted chance', 'Outcome reason', 'Updated']}>
          {list.map((p) => (
            <tr key={p.id} className="hover:bg-hover cursor-pointer" onClick={() => go(`pitch-${slug(p.id)}`)}>
              <td className="text-ink min-w-[220px]">
                {clientName(state, p.clientId)}
                <div className="text-xs text-ink2 line-clamp-2 max-w-[360px]">{state.reports.find((r) => r.clientId === p.clientId)?.overview ?? ''}</div>
              </td>
              <td className="whitespace-nowrap">{svcName(state, p.serviceId)}</td>
              <td><Chip tone={p.status === 'won' ? 'blue' : p.status === 'lost' ? 'red' : 'grey'}>{STATUS_LABEL[p.status]}</Chip></td>
              <td className="num">{Math.round(p.predictedChance * 100)}%</td>
              <td className="text-ink2 max-w-[260px] truncate">{p.outcomeReason ?? '–'}</td>
              <td className="whitespace-nowrap">{fmtDate(p.updatedAt)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

export function BenchmarkChart({ rows, unit, platform, expected }: { rows: BenchmarkRow[]; unit: string; platform: string; expected: number | null }) {
  const max = Math.max(1, ...rows.map((r) => r.count), expected ?? 0);
  return (
    <figure className="m-0">
      <figcaption className="text-[13px] text-ink mb-2">
        {platform}: {unit}, monthly average over 90 days
      </figcaption>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.name} className="grid grid-cols-[minmax(90px,170px)_1fr_auto] items-center gap-3">
            <span className={`text-[13px] truncate ${r.isClient ? 'text-blue font-medium' : 'text-ink'}`}>{r.name}</span>
            <div className="relative h-5 rounded bg-track/60">
              <div className={`h-full rounded ${r.isClient ? 'bg-blue' : 'bg-ink2/70'} ${r.quality === 'estimated' ? 'outline outline-2 outline-red outline-offset-[-2px] bg-transparent' : ''}`} style={{ width: `${(r.count / max) * 100}%` }} />
              {expected !== null && <div className="absolute top-[-3px] bottom-[-3px] w-px bg-ink" style={{ left: `${(expected / max) * 100}%` }} aria-hidden="true" />}
            </div>
            <span className="num text-[13px] text-ink w-14 text-right whitespace-nowrap">{round(r.count, 1)}{r.quality === 'estimated' && <span className="text-red">*</span>}</span>
          </div>
        ))}
      </div>
      <p className="text-xs text-ink2 mt-2">
        {expected !== null && <>The vertical line is the competitor median ({round(expected, 1)}). </>}
        {rows.some((r) => r.quality === 'estimated') && <span className="text-red">* estimated, approved by the AM. </span>}
      </p>
    </figure>
  );
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

function exportHtml(state: AppState, p: PitchDraft, rows: BenchmarkRow[], sources: { n: number; label: string; href?: string }[]) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(clientName(state, p.clientId))} · ${esc(svcName(state, p.serviceId))}</title>
<style>body{font:15px/1.55 Roboto,Arial,sans-serif;color:#202124;max-width:760px;margin:40px auto;padding:0 20px}h1{font-weight:400}pre{white-space:pre-wrap;font:inherit}.r{display:grid;grid-template-columns:160px 1fr 60px;gap:10px;align-items:center;margin:6px 0}.b{height:16px;background:#5f6368;border-radius:3px}.c .b{background:#1a73e8}small{color:#5f6368}</style></head><body>
<h1>${esc(clientName(state, p.clientId))}: ${esc(svcName(state, p.serviceId))}</h1><small>Draft for AM review · ${esc(STATUS_LABEL[p.status])} · ${esc(p.month)}</small>
<pre>${esc(p.body)}</pre><h3>Benchmark</h3>${rows.map((r) => `<div class="r${r.isClient ? ' c' : ''}"><span>${esc(r.name)}</span><div class="b" style="width:${(r.count / max) * 100}%"></div><span>${round(r.count, 1)}</span></div>`).join('')}
<h3>Sources</h3><ol>${sources.map((s) => `<li>${esc(s.label)}${s.href && /^https:\/\//.test(s.href) ? ` <a href="${esc(s.href)}">${esc(s.href)}</a>` : ''}</li>`).join('')}</ol></body></html>`;
}

/** Audit-backed overview: why this client, why this service, what to do. */
function PitchOverview({ clientId, serviceId }: { clientId: string; serviceId: string }) {
  const { state, now, go } = useApp();
  const report = state.reports.find((r) => r.clientId === clientId);
  const d = reportData(state, clientId, now);
  const svc = state.services.find((x) => x.id === serviceId)!;
  const row = d.platforms.find((x) => x.serviceId === serviceId);
  const steps = report?.actions.filter((a) => a.serviceId === serviceId || a.platform === svc.platform) ?? [];
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="text-sm font-medium text-ink flex-1">Client overview from the audit</span>
        {report && <Chip tone={report.source === 'ai-estimate' ? 'red' : 'outline'}>{sourceLabel(report.source)}</Chip>}
        <Button small kind="ghost" onClick={() => go(`report-${slug(clientId)}`)}>Full audit report</Button>
      </div>
      {!report ? <p className="text-[13px] text-ink2">No audit yet. Run research on the client page.</p> : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-2">
            <p className="text-[14px] text-ink leading-relaxed">{report.overview}</p>
            <ul className="space-y-1 text-[13px] text-ink list-disc pl-5">{report.insights.slice(0, 3).map((i, k) => <li key={k}>{i}</li>)}</ul>
          </div>
          <div className="space-y-3">
            {row && row.median !== null && (
              <div>
                <div className="text-xs text-ink2">{row.label}: client vs competitor median</div>
                <div className="text-[20px] text-ink num">{round(row.client ?? 0, 1)} <span className="text-ink2 text-sm">vs</span> {round(row.median, 1)}</div>
                <div className="text-xs text-ink2">{svc.unit}{row.gapScore !== null && row.gapScore > 0 && <span className="text-red"> · {Math.round(row.gapScore * 100)}% behind</span>}</div>
              </div>
            )}
            {steps.length > 0 && (
              <div>
                <div className="text-xs text-ink2 mb-1">Action plan for this service</div>
                <ul className="space-y-1 text-[13px] text-ink">{steps.slice(0, 3).map((a, k) => <li key={k}><Chip tone={a.priority === 'High' ? 'red' : 'grey'}>{a.priority}</Chip> {a.action}</li>)}</ul>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

export function PitchEditor({ s }: { s: string }) {
  const { state, all, dispatch, can, backend, toast, go } = useApp();
  const { ask, node } = useReason();
  const [busy, setBusy] = useState(false);
  const id = fromSlug(s, state.pitches.map((p) => p.id));
  const p = state.pitches.find((x) => x.id === id);
  if (!p) return <Empty title="Pitch not found" action={<Button onClick={() => go('pitches')}>All pitches</Button>} />;
  const o = all.find((x) => x.clientId === p.clientId && x.serviceId === p.serviceId);
  const client = state.clients.find((c) => c.id === p.clientId)!;
  const svc = state.services.find((x) => x.id === p.serviceId)!;
  if (!o) return <Empty title="This opportunity can no longer be scored" body="The service or client may have changed." />;
  const view = pitchView(state, o, p.approvedEstimates);
  const editable = can({ type: 'pitch.update', id: p.id, patch: {} }) && (p.status === 'draft' || p.status === 'reviewed');

  const move = async (to: PitchStatus) => {
    let reason: string | undefined;
    if (to === 'won' || to === 'lost') {
      const r = await ask(to === 'won' ? 'What made the client say yes?' : 'Why did the client say no?');
      if (!r) return;
      reason = r;
    }
    if (await dispatch({ type: 'pitch.status', id: p.id, status: to, reason })) toast(`Marked ${STATUS_LABEL[to]}`);
  };
  const rewrite = async () => {
    if (!backend.ai) return;
    setBusy(true);
    try {
      const text = await backend.ai.draftPitch({ pitchId: p.id, prompt: pitchPrompt({ context: pitchContext(state, o, view) }) });
      if (text.trim()) await dispatch({ type: 'pitch.update', id: p.id, patch: { body: text.trim(), aiWritten: true } });
    } catch (e) {
      toast(`AI rewrite failed: ${e instanceof Error ? e.message : 'error'}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${p.body}\n\nSources:\n${view.sources.map((x) => `${x.n}. ${x.label}${x.href ? ` ${x.href}` : ''}`).join('\n')}`);
      toast('Pitch copied');
    } catch {
      toast('Copy is blocked here. Select the text and copy it.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {node}
      <button className="text-sm text-blue no-print" onClick={() => go('pitches')}>← Pitches</button>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[240px]">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] text-ink font-normal">{client.name}: {svc.name}</h1>
            {client.demo && <Demo />}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-1 text-sm text-ink2">
            <Chip tone={p.status === 'won' ? 'blue' : p.status === 'lost' ? 'red' : 'grey'}>{STATUS_LABEL[p.status]}</Chip>
            <span>Score {o.opportunityScore} / 100</span>
            <ConfidenceChip c={o.confidence} />
            <span>{inr(o.expectedRevenueMonthly)} / month</span>
            {p.aiWritten && <Chip tone="outline">AI draft, edited by AM</Chip>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          {can({ type: 'pitch.status', id: p.id, status: 'reviewed' }) &&
            PITCH_FLOW[p.status].map((to) => (
              <Button key={to} kind={to === 'lost' || to === 'draft' ? 'secondary' : 'primary'} onClick={() => move(to)}>
                {to === 'reviewed' ? 'Mark AM reviewed' : to === 'draft' ? 'Back to draft' : to === 'used' ? 'Mark used with client' : `Mark ${STATUS_LABEL[to].toLowerCase()}`}
              </Button>
            ))}
        </div>
      </div>
      {p.outcomeReason && <p className="text-sm text-ink">Outcome reason: {p.outcomeReason}</p>}

      {view.hiddenEstimated > 0 && (
        <div className="rounded-xl border border-red/40 bg-redbg p-3 text-[13px] text-ink flex flex-wrap items-center gap-3 no-print">
          <span className="flex-1 min-w-[220px]">
            <b className="text-red">{view.hiddenEstimated} estimated numbers are hidden</b> from this pitch. Verify them in Competitor review, or approve estimates for this pitch only.
          </span>
          {editable && <Button small kind="danger" onClick={() => dispatch({ type: 'pitch.update', id: p.id, patch: { approvedEstimates: true } })}>Approve estimates for this pitch</Button>}
        </div>
      )}
      {p.approvedEstimates && view.benchmark.some((r) => r.quality === 'estimated') && (
        <p className="text-xs text-red">Estimated numbers approved by the AM for this pitch. {editable && <button className="text-blue" onClick={() => dispatch({ type: 'pitch.update', id: p.id, patch: { approvedEstimates: false } })}>Withdraw approval</button>}</p>
      )}

      <PitchOverview clientId={p.clientId} serviceId={p.serviceId} />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-5">
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2 no-print">
            <span className="text-sm font-medium text-ink flex-1">Pitch text</span>
            {editable && backend.ai && <Button small disabled={busy} onClick={rewrite}>{busy ? 'Writing…' : `Rewrite with AI (${backend.ai.label})`}</Button>}
            <Button small kind="ghost" onClick={copy}>Copy</Button>
            {backend.saveFile && <Button small kind="ghost" onClick={() => backend.saveFile!(`${client.name} ${svc.name} pitch.html`.replace(/[^\w .-]/g, ''), exportHtml(state, p, view.benchmark, view.sources), 'text/html').then(() => toast('Download started')).catch(() => toast('Download was declined', 'error'))}>Download</Button>}
            {backend.canPrint && <Button small kind="ghost" onClick={() => window.print()}>Print or PDF</Button>}
          </div>
          <textarea
            key={p.updatedAt}
            className={`${areaCls} w-full font-sans leading-relaxed`}
            rows={16}
            disabled={!editable}
            defaultValue={p.body}
            aria-label="Pitch text"
            onBlur={(e) => e.target.value !== p.body && dispatch({ type: 'pitch.update', id: p.id, patch: { body: e.target.value } })}
          />
          {view.quotes.length > 0 && (
            <div>
              <div className="text-xs font-medium text-ink2 mb-1">What the client said</div>
              <ul className="space-y-1 text-[13px] text-ink">
                {view.quotes.map((q, i) => <li key={i}>“{q.quote}” <span className="text-ink2">· MOM {fmtDate(q.date)}</span></li>)}
              </ul>
            </div>
          )}
        </Card>
        <div className="space-y-5">
          <Card className="p-4">
            <div className="text-sm font-medium text-ink mb-3">Benchmark</div>
            {view.benchmark.length ? <BenchmarkChart rows={view.benchmark} unit={view.unit} platform={view.platform} expected={view.benchmark.length > 1 ? o.gap.expected : null} /> : <p className="text-[13px] text-ink2">No verified numbers to show yet.</p>}
          </Card>
          <Card className="p-4">
            <div className="text-sm font-medium text-ink mb-2">Sources</div>
            {view.sources.length ? (
              <ol className="list-decimal pl-5 space-y-1 text-[13px]">
                {view.sources.map((x) => <li key={x.n}><SafeLink href={x.href}>{x.label}</SafeLink></li>)}
              </ol>
            ) : <p className="text-[13px] text-ink2">No sources.</p>}
          </Card>
          <Card className="p-4 space-y-3">
            <div className="text-sm font-medium text-ink">Score at creation: {Math.round(p.predictedChance * 100)}% chance of yes</div>
            <AreaBars o={o} />
            <p className="text-xs text-ink2">Live score now: {o.opportunityScore} / 100 (fit {n2(o.areas.fit)}). Outcomes feed the calibration report in Admin.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
