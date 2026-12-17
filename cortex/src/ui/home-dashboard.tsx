'use client';
import React, { useMemo, useState } from 'react';
import { useApp, amName, slug, svcName } from './app-context';
import { Bar, Button, Card, Chip, Empty, SectionTitle, Select, Stat, Table } from './kit';
import { useOpenPitch } from './dashboard';
import { clientRetainer, daysBetween, fmtDate, inr, totalRetainer } from '../core/util';

function buildClientWeeklyShare(
  client: ReturnType<typeof useApp>['state']['clients'][number],
  state: ReturnType<typeof useApp>['state'],
): string {
  const svcs = state.clientServices.filter((cs) => cs.clientId === client.id);
  const moms = state.moms.filter((m) => m.clientId === client.id).sort((a, b) => b.date.localeCompare(a.date));
  const lines: string[] = [
    `Weekly Progress Update — ${client.name}`,
    '',
    '1. Active Scope & Delivery:',
    ...(svcs.length
      ? svcs.map(
          (cs) =>
            `• ${svcName(state, cs.serviceId)}: ${cs.deliveredMonthly}/${cs.monthlyUnits} delivered this month${cs.scopeDetails ? ` (${cs.scopeDetails})` : ''}`,
        )
      : ['• Scope details being finalized']),
  ];
  if (client.trackerMetrics?.length) {
    lines.push('', '2. Key Performance Metrics:');
    for (const m of client.trackerMetrics.slice(0, 5)) lines.push(`• ${m.label}: ${m.value}${m.period ? ` (${m.period})` : ''}`);
  }
  if (client.performanceNotes) {
    lines.push('', '3. Highlights & Insights:', `• ${client.performanceNotes}`);
  }
  if (moms[0]) {
    lines.push('', `4. Latest Discussion (${fmtDate(moms[0].date)} — ${moms[0].title}):`, `• ${moms[0].text.slice(0, 220)}${moms[0].text.length > 220 ? '…' : ''}`);
  }
  lines.push('', '5. Focus for Next Week:', '• Continue scheduled deliverables and review performance milestones on our next sync.');
  return lines.join('\n');
}

export function HomeDashboard() {
  const { state, user, cards, go, now, toast } = useApp();
  const openPitch = useOpenPitch();
  const isAdmin = user.role === 'Admin';
  const [selectedClientId, setSelectedClientId] = useState(state.clients[0]?.id ?? '');

  const totalRet = totalRetainer(state.clients, state.clientServices);
  const withBest = cards.filter((c) => c.best);
  const upsellMonthly = withBest.reduce((s, c) => s + c.best!.expectedRevenueMonthly, 0);
  const weightedMonthly = withBest.reduce((s, c) => s + c.best!.priority, 0);
  const allWins = useMemo(
    () => state.clients.flatMap((c) => (c.upsellWins ?? []).map((w) => ({ ...w, clientName: c.name, clientId: c.id }))),
    [state.clients],
  );
  const totalWinValue = allWins.reduce((s, w) => s + w.monthlyValue, 0);

  // Concerns across visible clients
  const atRiskClients = state.clients.filter((c) => c.status === 'at_risk' || c.readiness.relationship === 'strained');
  const underScope = state.clientServices.filter((cs) => cs.deliveredMonthly < cs.monthlyUnits);
  const openComplaints = state.insights.filter((i) => i.type === 'complaint' && !i.resolved);
  const upcomingRenewals = state.clientServices.filter((cs) => {
    if (!cs.renewalDate) return false;
    const d = daysBetween(now, cs.renewalDate);
    return d >= 0 && d <= 35;
  });

  // Positive highlights
  const strongClients = state.clients.filter(
    (c) => c.status === 'active' && (c.readiness.deliveryPerformance ?? 0) >= 0.8,
  );

  // AM Leaderboard (for Admin)
  const amStats = useMemo(() => {
    const ams = state.ams.filter((a) => a.role === 'AM' || a.role === 'Lead');
    return ams
      .map((a) => {
        const list = state.clients.filter((c) => c.amId === a.id);
        const retainer = totalRetainer(list, state.clientServices);
        const hours = list.reduce((s, c) => s + (c.hoursPerMonth || 0), 0);
        const wins = allWins.filter((w) => w.amId === a.id);
        const winValue = wins.reduce((s, w) => s + w.monthlyValue, 0);
        const riskCount = list.filter((c) => c.status === 'at_risk').length;
        const perfs = list.map((c) => c.readiness.deliveryPerformance).filter((v): v is number => v !== null);
        const avgDelivery = perfs.length ? perfs.reduce((x, y) => x + y, 0) / perfs.length : 0.7;
        const score = Math.round(avgDelivery * 60 + Math.min(25, wins.length * 10 + winValue / 10000) + Math.max(0, 15 - riskCount * 10));
        return { am: a, clients: list.length, retainer, hours, upsellCount: wins.length, winValue, riskCount, avgDelivery, score };
      })
      .filter((r) => r.clients > 0 || r.am.role === 'AM')
      .sort((a, b) => b.score - a.score);
  }, [state.ams, state.clients, state.clientServices, allWins]);

  const topPerformingAm = amStats[0] ?? null;
  const topUpsellAm = [...amStats].sort((a, b) => b.winValue - a.winValue || b.upsellCount - a.upsellCount)[0] ?? null;

  const activeClient = state.clients.find((c) => c.id === selectedClientId) ?? state.clients[0] ?? null;
  const weeklyShareText = useMemo(
    () => (activeClient ? buildClientWeeklyShare(activeClient, state) : ''),
    [activeClient, state],
  );

  if (isAdmin) {
    return (
      <div className="space-y-6">
        <SectionTitle
          title="Executive Dashboard"
          sub={`Organization-wide client health, recurring retainers, AM performance, and upsell momentum · ${fmtDate(now.toISOString())}`}
          right={
            <>
              <Button kind="primary" onClick={() => go('assistant-summary')}>Ask Cortex AI for CEO Brief</Button>
              <Button onClick={() => go('upseller')}>Open UpSeller</Button>
            </>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Total clients" value={state.clients.length} sub={`${atRiskClients.length} at risk · ${state.clients.length - atRiskClients.length} healthy`} />
          <Stat label="Monthly retainer" value={inr(totalRet)} sub={`${inr(totalRet * 12)} / year recurring`} />
          <Stat label="Upsells closed" value={allWins.length} sub={totalWinValue > 0 ? `+${inr(totalWinValue)} / mo added` : 'Record wins on Clients page'} />
          <Stat label="Upsell pipeline" value={inr(upsellMonthly)} sub={`Weighted: ${inr(weightedMonthly)} / mo`} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="p-5 border-l-4 border-l-[var(--blue)]">
            <div className="text-xs font-medium uppercase tracking-wide text-blue mb-1">Top Performing AM</div>
            {topPerformingAm ? (
              <>
                <div className="text-[20px] text-ink font-medium">{topPerformingAm.am.name}</div>
                <p className="text-sm text-ink2 mt-1">
                  {topPerformingAm.clients} clients · {inr(topPerformingAm.retainer)}/mo managed · {Math.round(topPerformingAm.avgDelivery * 100)}% avg delivery · {topPerformingAm.riskCount} at risk
                </p>
              </>
            ) : (
              <p className="text-sm text-ink2">No AM data yet.</p>
            )}
          </Card>
          <Card className="p-5 border-l-4 border-l-[var(--green)]">
            <div className="text-xs font-medium uppercase tracking-wide text-green mb-1">AM with Most Upsells</div>
            {topUpsellAm ? (
              <>
                <div className="text-[20px] text-ink font-medium">{topUpsellAm.am.name}</div>
                <p className="text-sm text-ink2 mt-1">
                  {topUpsellAm.upsellCount} upsell {topUpsellAm.upsellCount === 1 ? 'win' : 'wins'} · +{inr(topUpsellAm.winValue)}/mo added to agency retainer
                </p>
              </>
            ) : (
              <p className="text-sm text-ink2">No upsell wins recorded yet.</p>
            )}
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-medium text-ink">Concerning this week / month</h2>
              <Chip tone={atRiskClients.length + openComplaints.length + underScope.length > 0 ? 'red' : 'green'}>
                {atRiskClients.length + openComplaints.length + underScope.length} items
              </Chip>
            </div>
            {atRiskClients.length === 0 && openComplaints.length === 0 && underScope.length === 0 ? (
              <p className="text-sm text-ink2">No major red flags right now — delivery and client health look steady.</p>
            ) : (
              <ul className="space-y-2.5 text-[13px]">
                {atRiskClients.map((c) => (
                  <li key={c.id} className="rounded-xl bg-redbg/60 border border-red/20 p-3 flex items-start justify-between gap-3">
                    <div>
                      <button className="font-medium text-ink hover:text-blue" onClick={() => go(`client-${slug(c.id)}`)}>{c.name}</button>
                      <span className="text-xs text-ink2 ml-2">({amName(state, c.amId)})</span>
                      <p className="text-xs text-ink2 mt-0.5">{c.performanceNotes || c.summary}</p>
                    </div>
                    <Chip tone="red">{inr(clientRetainer(c, state.clientServices))}/mo</Chip>
                  </li>
                ))}
                {underScope.slice(0, 4).map((cs) => {
                  const c = state.clients.find((x) => x.id === cs.clientId);
                  return (
                    <li key={cs.id} className="rounded-xl bg-amberbg/60 border border-amber/20 p-3 flex items-center justify-between gap-2">
                      <div>
                        <button className="font-medium text-ink hover:text-blue" onClick={() => c && go(`client-${slug(c.id)}`)}>{c?.name}</button>
                        <span className="text-xs text-ink2 ml-2">{svcName(state, cs.serviceId)} under-delivered ({cs.deliveredMonthly}/{cs.monthlyUnits})</span>
                      </div>
                      <Chip tone="amber">Under scope</Chip>
                    </li>
                  );
                })}
                {openComplaints.slice(0, 3).map((comp) => {
                  const c = state.clients.find((x) => x.id === comp.clientId);
                  return (
                    <li key={comp.id} className="text-ink2 pl-3 border-l-2 border-red">
                      <strong className="text-ink">{c?.name}</strong> ({fmtDate(comp.date)}): “{comp.quote}”
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-medium text-ink">Good things & momentum</h2>
              <Chip tone="green">{allWins.length + strongClients.length} highlights</Chip>
            </div>
            <ul className="space-y-2.5 text-[13px]">
              {allWins.slice(0, 4).map((w) => (
                <li key={w.id} className="rounded-xl bg-greenbg/60 border border-green/20 p-3 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-ink">Upsell closed: {w.clientName} · {w.serviceName}</div>
                    <div className="text-xs text-ink2 mt-0.5">Closed by {amName(state, w.amId)} on {fmtDate(w.date)}{w.note ? ` · ${w.note}` : ''}</div>
                  </div>
                  <Chip tone="green">+{inr(w.monthlyValue)}/mo</Chip>
                </li>
              ))}
              {strongClients.slice(0, 4).map((c) => (
                <li key={c.id} className="rounded-xl bg-surface border border-line p-3">
                  <div className="flex items-center justify-between gap-2">
                    <button className="font-medium text-ink hover:text-blue" onClick={() => go(`client-${slug(c.id)}`)}>{c.name}</button>
                    <Chip tone="blue">{Math.round((c.readiness.deliveryPerformance ?? 0) * 100)}% delivery</Chip>
                  </div>
                  {c.performanceNotes && <p className="text-xs text-ink2 mt-1">{c.performanceNotes}</p>}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[16px] font-medium text-ink">AM Performance & Portfolio Breakdown</h2>
            <Button small kind="ghost" onClick={() => go('admin')}>Open AM Bandwidth →</Button>
          </div>
          <Table head={['Account Manager', 'Clients', 'Retainer Managed', 'Hours / mo', 'Upsells Done', 'Upsell Value Added', 'Avg Delivery', 'Health']}>
            {amStats.map((r) => (
              <tr key={r.am.id}>
                <td className="text-ink font-medium">{r.am.name} <span className="text-xs text-ink2 font-normal">({r.am.role})</span></td>
                <td className="num">{r.clients}</td>
                <td className="num text-ink">{inr(r.retainer)}</td>
                <td className="num">{r.hours} h</td>
                <td className="num">{r.upsellCount}</td>
                <td className="num text-green">{r.winValue > 0 ? `+${inr(r.winValue)}/mo` : '–'}</td>
                <td className="min-w-[110px]">
                  <div className="flex items-center gap-2">
                    <Bar value={r.avgDelivery} tone={r.avgDelivery < 0.6 ? 'red' : 'blue'} />
                    <span className="num text-xs">{Math.round(r.avgDelivery * 100)}%</span>
                  </div>
                </td>
                <td>{r.riskCount > 0 ? <Chip tone="red">{r.riskCount} at risk</Chip> : <Chip tone="green">Healthy</Chip>}</td>
              </tr>
            ))}
          </Table>
        </section>
      </div>
    );
  }

  // AM / Lead / BD Dashboard
  return (
    <div className="space-y-6">
      <SectionTitle
        title={`Welcome back, ${user.name.split(' ')[0]}`}
        sub={`Your daily workspace — what to do today, SEP & delivery alerts, upsell potential, and client-ready weekly review · ${fmtDate(now.toISOString())}`}
        right={
          <>
            <Button kind="primary" onClick={() => go('upseller')}>Open UpSeller</Button>
            <Button onClick={() => go('assistant')}>Ask Cortex AI</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Your clients" value={state.clients.length} sub={`${atRiskClients.length} needing attention`} />
        <Stat label="Monthly retainer" value={inr(totalRet)} sub="active recurring billing" />
        <Stat label="Potential upsell" value={inr(upsellMonthly)} sub={`Weighted: ${inr(weightedMonthly)} / mo`} />
        <Stat label="Upsells closed" value={allWins.length} sub={totalWinValue > 0 ? `+${inr(totalWinValue)} / mo won` : 'Mark wins on Clients'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-medium text-ink">Today’s update & SEP alerts</h2>
            <Chip tone={atRiskClients.length + underScope.length + openComplaints.length > 0 ? 'amber' : 'green'}>
              {atRiskClients.length + underScope.length + openComplaints.length + upcomingRenewals.length} actions
            </Chip>
          </div>
          <ul className="space-y-2.5 text-[13px]">
            {atRiskClients.map((c) => (
              <li key={`r-${c.id}`} className="rounded-xl bg-redbg/60 border border-red/20 p-3">
                <div className="flex items-center justify-between gap-2">
                  <button className="font-medium text-ink hover:text-blue" onClick={() => go(`client-${slug(c.id)}`)}>Check in on {c.name}</button>
                  <Chip tone="red">At risk</Chip>
                </div>
                <p className="text-xs text-ink2 mt-1">{c.performanceNotes || c.summary}</p>
              </li>
            ))}
            {underScope.map((cs) => {
              const c = state.clients.find((x) => x.id === cs.clientId);
              return (
                <li key={`u-${cs.id}`} className="rounded-xl bg-amberbg/60 border border-amber/20 p-3 flex items-center justify-between gap-2">
                  <div>
                    <button className="font-medium text-ink hover:text-blue" onClick={() => c && go(`client-${slug(c.id)}`)}>{c?.name}</button>
                    <span className="text-xs text-ink2 block">SEP / Delivery gap: {svcName(state, cs.serviceId)} at {cs.deliveredMonthly}/{cs.monthlyUnits} units</span>
                  </div>
                  <Chip tone="amber">Catch up</Chip>
                </li>
              );
            })}
            {upcomingRenewals.map((cs) => {
              const c = state.clients.find((x) => x.id === cs.clientId);
              return (
                <li key={`ren-${cs.id}`} className="rounded-xl bg-bluebg/60 border border-blue/20 p-3 flex items-center justify-between gap-2">
                  <div>
                    <button className="font-medium text-ink hover:text-blue" onClick={() => c && go(`client-${slug(c.id)}`)}>{c?.name}</button>
                    <span className="text-xs text-ink2 block">{svcName(state, cs.serviceId)} renews on {fmtDate(cs.renewalDate)} — prime upsell window</span>
                  </div>
                  <Chip tone="blue">Renewal</Chip>
                </li>
              );
            })}
            {atRiskClients.length === 0 && underScope.length === 0 && upcomingRenewals.length === 0 && (
              <li className="text-ink2">All deliveries are on track today. Focus on pitching your top ranked upsell opportunities below.</li>
            )}
          </ul>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-medium text-ink">Top ranking & competitor insights</h2>
            <Button small kind="ghost" onClick={() => go('ranking')}>Full Ranking →</Button>
          </div>
          {withBest.length === 0 ? (
            <Empty title="No ranked opportunities yet" body="Add a client and run research to see competitor insights." />
          ) : (
            <div className="space-y-2.5">
              {withBest.slice(0, 3).map((card) => (
                <div key={card.client.id} className="rounded-xl border border-line bg-surface p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Chip tone="blue">#{card.rank}</Chip>
                      <button className="font-medium text-ink hover:text-blue truncate" onClick={() => go(`client-${slug(card.client.id)}`)}>{card.client.name}</button>
                    </div>
                    <span className="num text-sm font-medium text-ink whitespace-nowrap">+{inr(card.best!.expectedRevenueMonthly)}/mo</span>
                  </div>
                  <div className="text-xs text-ink2">
                    Recommend <strong className="text-ink">{svcName(state, card.best!.serviceId)}</strong> (score {card.best!.opportunityScore}/100)
                    {card.best!.evidence[0] ? ` · ${card.best!.evidence[0].text}` : ''}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button small kind="ghost" onClick={() => openPitch(card.best!)}>Draft pitch</Button>
                    <Button small kind="ghost" onClick={() => go(`report-${slug(card.client.id)}`)}>Audit report</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-medium text-ink">Weekly review summary (share with client)</h2>
            <p className="text-xs text-ink2">Auto-compiled from scope delivery, tracker KPIs, and latest MOMs — copy and send directly to the client.</p>
          </div>
          <div className="flex items-center gap-2">
            {state.clients.length > 0 && (
              <Select
                ariaLabel="Choose client for weekly summary"
                value={activeClient?.id ?? ''}
                options={state.clients.map((c) => ({ value: c.id, label: c.name }))}
                onChange={(v) => v && setSelectedClientId(v)}
              />
            )}
            <Button
              kind="primary"
              disabled={!weeklyShareText}
              onClick={async () => {
                await navigator.clipboard?.writeText(weeklyShareText);
                toast('Weekly summary copied — ready to share with client.');
              }}
            >
              Copy for client
            </Button>
          </div>
        </div>
        {weeklyShareText ? (
          <pre className="rounded-xl bg-surface border border-line p-4 text-[13px] text-ink whitespace-pre-wrap font-sans leading-relaxed">
            {weeklyShareText}
          </pre>
        ) : (
          <Empty title="No client selected" body="Add a client to generate a shareable weekly review." />
        )}
      </Card>
    </div>
  );
}
