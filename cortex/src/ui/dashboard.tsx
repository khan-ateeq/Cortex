'use client';
import React, { useEffect, useState } from 'react';
import { useApp, slug, amName, svcName } from './app-context';
import { Bar, Button, Card, Chip, Demo, Empty, SectionTitle, Select, Stat } from './kit';
import type { ClientCard, Opportunity } from '../core/types';
import { clientRetainer, fmtDate, inr, INDUSTRY_LABEL, n2, totalRetainer, uid } from '../core/util';
import { newPitch } from '../core/pitch';
import { ranksOf } from '../core/engine';

export function AreaBars({ o }: { o: Opportunity }) {
  const items: [string, number, string][] = [
    ['Service fit', o.areas.fit, 'Is the service relevant and not already bought in full? Below 0.3 the pair is removed.'],
    ['Need / gap', o.areas.need, 'Competitor gap plus problems raised in MOMs.'],
    ['Buying signals', o.areas.signals, 'Requests, questions and pricing questions in recent MOMs, decayed over time.'],
    ['Readiness', o.areas.readiness, 'Budget, decision-maker, timing and relationship.'],
  ];
  return (
    <div className="grid gap-x-4 gap-y-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))' }}>
      {items.map(([l, v, t]) => (
        <div key={l} title={t}>
          <div className="flex justify-between text-xs text-ink2 mb-1">
            <span>{l}</span>
            <span className="num text-ink">{n2(v)}</span>
          </div>
          <Bar value={v} tone={v < 0.35 ? 'red' : 'blue'} label={l} />
        </div>
      ))}
      <div title="Expected extra revenue a month if the client says yes">
        <div className="text-xs text-ink2">Commercial</div>
        <div className="num text-ink text-[13px] whitespace-nowrap">{inr(o.areas.commercial)} <span className="text-ink2 text-[11px]">/ mo</span></div>
      </div>
    </div>
  );
}

export function MathPanel({ o }: { o: Opportunity }) {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const rows = [
    {
      title: '1. Service fit',
      score: pct(o.areas.fit),
      tone: o.areas.fit >= 0.6 ? 'green' as const : o.areas.fit >= 0.35 ? 'blue' as const : 'red' as const,
      summary: o.areas.fit >= 0.7 ? 'Strong industry match with clear room to expand.' : 'Relevant for this industry and not yet saturated.',
    },
    {
      title: '2. Competitor gap & need',
      score: pct(o.areas.need),
      tone: o.areas.need >= 0.6 ? 'blue' as const : 'grey' as const,
      summary: o.areas.need >= 0.4 ? `Clear competitor gap or client pain point (${pct(o.areas.need)} need score).` : 'Need inferred from client notes & MOM pain points.',
    },
    {
      title: '3. Buying signals',
      score: pct(o.areas.signals),
      tone: o.areas.signals >= 0.5 ? 'green' as const : 'grey' as const,
      summary: o.areas.signals >= 0.4 ? 'Recent MOMs show active interest, questions, or requests.' : 'No strong recent MOM buying request logged yet.',
    },
    {
      title: '4. Client readiness',
      score: pct(o.areas.readiness),
      tone: o.areas.readiness >= 0.6 ? 'green' as const : o.areas.readiness >= 0.4 ? 'amber' as const : 'red' as const,
      summary: o.areas.readiness >= 0.6 ? 'Healthy delivery, relationship, and decision-maker access.' : 'Check budget, delivery health, or decision-maker before pitching.',
    },
  ];
  return (
    <details className="group w-full">
      <summary className="text-sm text-blue font-medium inline-flex items-center gap-1 h-8 cursor-pointer select-none">
        <span className="group-open:hidden">Show the math (simple)</span>
        <span className="hidden group-open:inline">Hide the math</span>
      </summary>
      <div className="mt-3 rounded-xl bg-surface border border-line p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
          <div className="text-xs font-medium text-ink2 uppercase tracking-wide">Simple score breakdown</div>
          <div className="text-xs text-ink">
            <span className="font-medium">{inr(o.expectedRevenueMonthly)}/mo</span>
            <span className="text-ink2"> × </span>
            <span className="font-medium">{o.opportunityScore}% chance</span>
            <span className="text-ink2"> = </span>
            <span className="font-medium text-blue">{inr(o.priority)} priority</span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {rows.map((r) => (
            <div key={r.title} className="rounded-lg bg-raised border border-line p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink">{r.title}</span>
                <Chip tone={r.tone}>{r.score}</Chip>
              </div>
              <p className="text-xs text-ink2 mt-1">{r.summary}</p>
            </div>
          ))}
        </div>
        {o.evidence.length > 0 && (
          <div className="pt-1">
            <div className="text-xs font-medium text-ink2 mb-1">Direct evidence used</div>
            <ul className="space-y-1 text-xs text-ink list-disc pl-4">
              {o.evidence.slice(0, 4).map((e, i) => (
                <li key={i}>{e.text}{e.date ? ` (${fmtDate(e.date)})` : ''}</li>
              ))}
            </ul>
          </div>
        )}
        <details className="pt-1">
          <summary className="text-[11px] text-ink2 hover:text-ink cursor-pointer">View full formula trace</summary>
          <pre className="mt-2 rounded-lg bg-raised border border-line p-2.5 text-[11px] leading-relaxed whitespace-pre-wrap font-mono text-ink2">{o.math.join('\n')}</pre>
        </details>
      </div>
    </details>
  );
}

export function ConfidenceChip({ c }: { c: Opportunity['confidence'] }) {
  return <Chip tone={c === 'high' ? 'blue' : c === 'low' ? 'red' : 'grey'} title="Based on how much input is missing">{c} confidence</Chip>;
}

function VerifyChecklist({ oppKey, clientId, items }: { oppKey: string; clientId: string; items: string[] }) {
  const { go } = useApp();
  const storageKey = `cortex.verify.${oppKey}`;
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) setChecked(JSON.parse(raw));
    } catch {}
  }, [storageKey]);
  const toggle = (item: string) => {
    setChecked((prev) => {
      const next = { ...prev, [item]: !prev[item] };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };
  const doneCount = items.filter((m) => checked[m]).length;
  if (!items.length) return <p className="text-[13px] text-ink2">All key client details are verified and ready to pitch.</p>;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink2">Verify before pitching ({doneCount}/{items.length} checked)</span>
        <button className="text-xs text-blue hover:underline" onClick={() => go(`client-${slug(clientId)}`)}>Update client details →</button>
      </div>
      <ul className="space-y-1.5 text-[13px]">
        {items.map((m) => {
          const isDone = !!checked[m];
          return (
            <li key={m}>
              <label className="flex items-start gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="mt-[3px] w-3.5 h-3.5 accent-[var(--blue)] cursor-pointer shrink-0"
                  checked={isDone}
                  onChange={() => toggle(m)}
                />
                <span className={isDone ? 'line-through text-ink2' : 'text-ink'}>{m}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RankMove({ card }: { card: ClientCard }) {
  if (card.previousRank === null) return null;
  const d = card.previousRank - card.rank;
  if (d === 0) return <span className="text-xs text-ink2">no change</span>;
  return <span className={`text-xs font-medium ${d > 0 ? 'text-blue' : 'text-red'}`}>{d > 0 ? `▲ ${d}` : `▼ ${-d}`}</span>;
}

export function useOpenPitch() {
  const { state, dispatch, go, now } = useApp();
  return async (o: Opportunity) => {
    const existing = state.pitches.find((p) => p.clientId === o.clientId && p.serviceId === o.serviceId && p.month === o.month);
    if (existing) return go(`pitch-${slug(existing.id)}`);
    const p = newPitch(state, o, now.toISOString(), uid('pi'));
    if (await dispatch({ type: 'pitch.create', pitch: p })) go(`pitch-${slug(p.id)}`);
  };
}

/** Audit-backed summary for a client: overview and top insights from the research report. */
export function ClientSummary({ clientId, compact }: { clientId: string; compact?: boolean }) {
  const { state, go, researching } = useApp();
  const r = state.reports.find((x) => x.clientId === clientId);
  if (researching[clientId]) return <p className="text-[13px] text-blue">{researching[clientId]}</p>;
  if (!r) return <p className="text-[13px] text-ink2">No research report yet. Run research from the client page.</p>;
  return (
    <div>
      <p className="text-[13px] text-ink">{r.overview}</p>
      {!compact && r.insights.length > 0 && (
        <ul className="mt-2 space-y-1 text-[13px] text-ink list-disc pl-5">
          {r.insights.slice(0, 3).map((i, k) => <li key={k}>{i}</li>)}
        </ul>
      )}
      <button className="text-[13px] text-blue font-medium mt-2" onClick={() => go(`report-${slug(clientId)}`)}>Open the full audit report →</button>
    </div>
  );
}

export function RankCard({ card }: { card: ClientCard }) {
  const { state, go } = useApp();
  const openPitch = useOpenPitch();
  const [more, setMore] = useState(false);
  const o = card.best;
  const c = card.client;
  const svc = o ? state.services.find((s) => s.id === o.serviceId) : null;
  const retainer = clientRetainer(c, state.clientServices);
  const activeServices = state.clientServices.filter((s) => s.clientId === c.id);
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 pb-3 border-b border-line">
        <div className="w-10 h-10 rounded-full bg-bluebg text-blue grid place-items-center text-base font-medium num shrink-0">#{card.rank}</div>
        <div className="flex-1 min-w-[220px]">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => go(`client-${slug(c.id)}`)} className="text-[17px] font-medium text-ink hover:text-blue text-left">
              {c.name}
            </button>
            {c.demo && <Demo />}
            <RankMove card={card} />
            {c.status === 'at_risk' ? <Chip tone="red">At risk</Chip> : <Chip tone="green">Active</Chip>}
          </div>
          <div className="text-xs text-ink2 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
            <span>{amName(state, c.amId)}</span>
            <span>· {INDUSTRY_LABEL[c.industry] ?? c.industry}</span>
            {retainer > 0 && <span>· Retainer <b className="text-ink font-medium">{inr(retainer)}/mo</b></span>}
            {activeServices.length > 0 && <span>· {activeServices.map((s) => svcName(state, s.serviceId)).join(', ')}</span>}
          </div>
        </div>
        {o && (
          <div className="flex items-center gap-2 flex-wrap">
            <ConfidenceChip c={o.confidence} />
          </div>
        )}
      </div>

      {!o ? (
        <p className="text-sm text-ink2 mt-3 sm:ml-14">No upsell passes the fit gate yet. Add competitors or MOMs to find one.</p>
      ) : (
        <div className="sm:ml-14 mt-4 space-y-4">
          <div className="rounded-xl bg-surface/70 border border-line p-3.5">
            <div className="text-xs font-medium text-ink2 mb-1">Client summary (from the audit)</div>
            <ClientSummary clientId={c.id} />
          </div>
          <div className="flex flex-wrap gap-x-10 gap-y-3 items-end">
            <div>
              <div className="text-xs text-ink2">Recommended service</div>
              <div className="text-[19px] text-ink">{svc?.name}</div>
            </div>
            <div>
              <div className="text-xs text-ink2">Opportunity score</div>
              <div className="text-ink num whitespace-nowrap">
                <span className="text-[28px] leading-none">{o.opportunityScore}</span>
                <span className="text-ink2"> / 100</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-ink2">Potential revenue</div>
              <div className="text-ink num whitespace-nowrap">
                <span className="text-[19px]">{inr(o.expectedRevenueMonthly)}</span>
                <span className="text-ink2 text-sm"> / mo · {inr(o.expectedRevenueAnnual)} / yr</span>
              </div>
              <div className="text-xs text-ink2">
                +{o.parts.units} {svc?.unit}
                {o.parts.unitsEstimated && ' (estimated)'}
                {svc?.pricePlaceholder && <span className="text-red"> · placeholder price</span>}
              </div>
            </div>
          </div>

          <AreaBars o={o} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-medium text-ink2 mb-1.5">Evidence and reason <span className="font-normal">· opens the audit report with its data and Excel download</span></div>
              <ul className="space-y-1.5 text-[13px]">
                {o.evidence.slice(0, 5).map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${e.kind === 'mom' ? 'bg-ink2' : 'bg-blue'}`} />
                    <span className="text-ink">
                      {e.kind === 'source' ? (
                        <button className="text-blue text-left hover:underline" onClick={() => go(`report-${slug(c.id)}`)}>{e.text}</button>
                      ) : (
                        e.text
                      )}
                      {e.kind === 'mom' && e.date && <span className="text-ink2"> · MOM {fmtDate(e.date)}</span>}
                      {e.quality === 'estimated' && <span className="text-red"> · estimated</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <VerifyChecklist oppKey={o.key} clientId={c.id} items={o.missingInfo} />
            </div>
          </div>

          <div className="rounded-lg bg-surface p-3">
            <div className="text-xs font-medium text-ink2 mb-1">Suggested pitch</div>
            <p className="text-[13px] text-ink">{o.suggestedPitch}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button kind="primary" onClick={() => openPitch(o)}>Open full pitch</Button>
            <Button onClick={() => go(`client-${slug(c.id)}`)}>Client page</Button>
            {card.others.length > 0 && (
              <Button kind="ghost" onClick={() => setMore(!more)} aria-expanded={more}>
                {more ? 'Hide' : `${card.others.length} more`} opportunities
              </Button>
            )}
            <div className="flex-1" />
            <MathPanel o={o} />
          </div>

          {more && (
            <div className="rounded-lg border border-line divide-y divide-line">
              {card.others.map((x) => (
                <div key={x.key} className="flex flex-wrap items-center gap-3 px-3 py-2 text-[13px]">
                  <span className="flex-1 min-w-[140px] text-ink">{svcName(state, x.serviceId)}</span>
                  <span className="num text-ink2 w-16">{x.opportunityScore} / 100</span>
                  <span className="num text-ink w-36 whitespace-nowrap">{inr(x.expectedRevenueMonthly)} / mo</span>
                  <ConfidenceChip c={x.confidence} />
                  <Button small kind="ghost" onClick={() => openPitch(x)}>Pitch</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function Dashboard() {
  const { cards, state, user, month, dispatch, toast, go } = useApp();
  const [am, setAm] = useState<string>('');
  const list = cards.filter((c) => !am || c.client.amId === am);
  const visibleClients = state.clients.filter((c) => !am || c.amId === am);
  const withBest = list.filter((c) => c.best);
  const retainerMonthly = totalRetainer(visibleClients, state.clientServices);
  const monthly = withBest.reduce((s, c) => s + c.best!.expectedRevenueMonthly, 0);
  const weighted = withBest.reduce((s, c) => s + c.best!.priority, 0);
  const atRiskCount = visibleClients.filter((c) => c.status === 'at_risk').length;
  const pending = state.users.filter((u) => u.status === 'pending').length;
  const monthLabel = new Date(month + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div>
      <SectionTitle
        title={`Client ranking, ${monthLabel}`}
        sub="Organized client-by-client ranking with simplified scoring math, direct audit evidence, and quick pitch actions."
        right={
          <>
            {user.role !== 'AM' && (
              <Select
                ariaLabel="Filter by account manager"
                value={am}
                options={[{ value: '', label: 'All account managers' }, ...state.ams.filter((a) => a.role === 'AM' || a.role === 'Lead').map((a) => ({ value: a.id, label: a.name }))]}
                onChange={(v) => setAm(v)}
              />
            )}
            <Button kind="primary" onClick={() => go('assistant-summary')}>
              Monthly AI summary
            </Button>
            <Button onClick={async () => { if (await dispatch({ type: 'ranks.snapshot', month, ranks: ranksOf(cards) })) toast('Ranks saved. Next month shows the movement.'); }}>
              Save this month's ranks
            </Button>
          </>
        }
      />
      {user.role === 'Admin' && pending > 0 && (
        <button onClick={() => go('admin-approvals')} className="w-full text-left mb-4 rounded-xl border border-line bg-bluebg px-4 py-3 text-sm text-ink">
          <b className="text-blue">{pending} signup {pending === 1 ? 'request' : 'requests'}</b> waiting for your approval. Review →
        </button>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        <Stat label="Current retainer" value={inr(retainerMonthly)} sub={`${visibleClients.length} clients · ${inr(retainerMonthly * 12)} / yr`} />
        <Stat label="Upsell potential" value={inr(monthly)} sub="a month, best upsell per client" />
        <Stat label="Weighted pipeline" value={inr(weighted)} sub="revenue × chance of yes" />
        <Stat label="Clients ranked" value={withBest.length} sub={atRiskCount ? `${atRiskCount} at risk` : 'all active healthy'} />
        <Stat label="Audits ready" value={`${state.reports.length} of ${state.clients.length}`} sub="clients with a research report" />
      </div>
      {list.length === 0 ? (
        <Empty title="No clients to show" body={state.clients.length ? 'Try another filter.' : 'Add a client on the Clients page. The research agent starts right away.'} action={<Button kind="primary" onClick={() => go('clients')}>Go to Clients</Button>} />
      ) : (
        <div className="space-y-4">{list.map((c) => <RankCard key={c.client.id} card={c} />)}</div>
      )}
    </div>
  );
}
