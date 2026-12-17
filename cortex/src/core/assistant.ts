// Role-scoped Cortex AI Assistant: builds grounded context from filtered state
// and provides both an LLM prompt and a deterministic live-data fallback for Demo Mode.
import { filterStateFor } from './access';
import { rankClients } from './engine';
import type { AppState, SessionUser } from './types';
import { clientRetainer, fmtDate, inr, monthKey, totalRetainer } from './util';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export function assistantScopeLabel(user: SessionUser): string {
  if (user.role === 'Admin') return 'Admin Executive Assistant · All AMs, Revenue & Clients';
  if (user.role === 'Lead') return 'Team Lead Assistant · Your Team’s Clients & AMs';
  if (user.role === 'BD') return 'BD Assistant · All Clients & Upsell Pipeline';
  return `Personal AM Assistant · ${user.name}’s Clients Only`;
}

export function buildAssistantContext(fullState: AppState, user: SessionUser, now: Date = new Date()): string {
  const scoped = filterStateFor(fullState, user);
  const month = monthKey(now);
  const { cards } = rankClients(scoped, month, now);
  const cardByClient = new Map(cards.map((c) => [c.client.id, c]));
  const amMap = new Map(scoped.ams.map((a) => [a.id, a.name]));
  const svcMap = new Map(scoped.services.map((s) => [s.id, s.name]));

  const currentRetainerTotal = totalRetainer(scoped.clients, scoped.clientServices);
  const upsellMonthlyTotal = cards.reduce((s, c) => s + (c.best?.expectedRevenueMonthly ?? 0), 0);
  const weightedTotal = cards.reduce((s, c) => s + (c.best?.priority ?? 0), 0);
  const totalHours = scoped.clients.reduce((s, c) => s + (c.hoursPerMonth || 0), 0);
  const atRisk = scoped.clients.filter((c) => c.status === 'at_risk');

  const lines: string[] = [
    `USER: ${user.name} (${user.role})`,
    `SCOPE: ${assistantScopeLabel(user)}`,
    `MONTH: ${month}`,
    `PORTFOLIO SUMMARY: ${scoped.clients.length} clients | Current monthly retainer: ${inr(currentRetainerTotal)}/mo | Upsell potential: ${inr(upsellMonthlyTotal)}/mo | Weighted pipeline: ${inr(weightedTotal)}/mo | Total AM hours: ${totalHours} h/mo | At-risk clients: ${atRisk.length}`,
  ];

  // Per-AM breakdown for Admin / Lead / BD
  if (user.role !== 'AM') {
    const amIds = [...new Set(scoped.clients.map((c) => c.amId))];
    lines.push('\nAM BREAKDOWN:');
    for (const amId of amIds) {
      const amClients = scoped.clients.filter((c) => c.amId === amId);
      const rev = totalRetainer(amClients, scoped.clientServices);
      const hrs = amClients.reduce((s, c) => s + (c.hoursPerMonth || 0), 0);
      const riskCount = amClients.filter((c) => c.status === 'at_risk').length;
      lines.push(`- ${amMap.get(amId) ?? amId}: ${amClients.length} clients, ${inr(rev)}/mo retainer, ${hrs} h/mo, ${riskCount} at risk`);
    }
  }

  lines.push('\nCLIENTS:');
  for (const c of scoped.clients) {
    const ret = clientRetainer(c, scoped.clientServices);
    const svcs = scoped.clientServices
      .filter((cs) => cs.clientId === c.id)
      .map((cs) => `${svcMap.get(cs.serviceId) ?? cs.serviceId} (${cs.deliveredMonthly}/${cs.monthlyUnits} units${cs.monthlyFee ? `, ${inr(cs.monthlyFee)}/mo` : ''}${cs.renewalDate ? `, renews ${cs.renewalDate}` : ''})`);
    const card = cardByClient.get(c.id);
    const best = card?.best;
    const recentMoms = scoped.moms
      .filter((m) => m.clientId === c.id)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 3);
    const openComplaints = scoped.insights.filter((i) => i.clientId === c.id && i.type === 'complaint' && !i.resolved);
    const metrics = (c.trackerMetrics ?? []).map((m) => `${m.label}: ${m.value}`).join('; ');

    lines.push(
      `\n[${c.name}] AM: ${amMap.get(c.amId) ?? 'Unassigned'} | Status: ${c.status} | Country: ${c.country || 'unset'} | Hours: ${c.hoursPerMonth}h/mo | Onboarding: ${c.onboardingDate ?? 'unset'} | Current Retainer: ${inr(ret)}/mo | Delivery Score: ${c.readiness.deliveryPerformance !== null ? Math.round(c.readiness.deliveryPerformance * 100) + '%' : 'unset'} | Relationship: ${c.readiness.relationship ?? 'unknown'}`,
    );
    lines.push(`  Services: ${svcs.length ? svcs.join('; ') : 'None recorded'}`);
    if (c.performanceNotes) lines.push(`  Performance insights: ${c.performanceNotes}`);
    if (metrics) lines.push(`  Tracker KPIs: ${metrics}`);
    if (best) {
      lines.push(`  Best upsell: #${card.rank} ${svcMap.get(best.serviceId) ?? best.serviceId} (score ${best.opportunityScore}/100, +${inr(best.expectedRevenueMonthly)}/mo, chance ${Math.round(best.chanceOfYes * 100)}%)`);
    }
    if (openComplaints.length) {
      lines.push(`  Open complaints: ${openComplaints.map((x) => `"${x.quote}" (${x.date})`).join('; ')}`);
    }
    if (recentMoms.length) {
      lines.push(`  Recent MOMs: ${recentMoms.map((m) => `${m.date} "${m.title}": ${m.text.slice(0, 220).replace(/\s+/g, ' ')}`).join(' | ')}`);
    }
  }

  if (scoped.pitches.length) {
    lines.push('\nPITCHES:');
    for (const p of scoped.pitches.slice(0, 15)) {
      const cName = scoped.clients.find((c) => c.id === p.clientId)?.name ?? p.clientId;
      lines.push(`- ${cName} · ${svcMap.get(p.serviceId) ?? p.serviceId}: ${p.status}${p.outcomeReason ? ` (${p.outcomeReason})` : ''}`);
    }
  }

  return lines.join('\n');
}

export function assistantPrompt(fullState: AppState, user: SessionUser, question: string, history: ChatTurn[] = [], now: Date = new Date()): string {
  const ctx = buildAssistantContext(fullState, user, now);
  const hist = history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`)
    .join('\n');
  return [
    'You are Cortex AI, an internal agency account-management and executive reporting assistant.',
    'Answer strictly from the DATA block below. Never invent numbers, clients, or MOM quotes.',
    user.role === 'AM'
      ? `You are acting as ${user.name}'s personal assistant. You ONLY have access to ${user.name}'s assigned clients. If asked about another AM or unassigned client, politely explain you can only view ${user.name}'s clients.`
      : 'You are answering for leadership/management across all visible AMs and clients. Be concise, concrete, and structured with INR figures, client names, and actionable takeaways.',
    '',
    '<DATA>',
    ctx,
    '</DATA>',
    hist ? `\n<RECENT_CHAT>\n${hist}\n</RECENT_CHAT>` : '',
    `\nUser question: ${question}`,
  ].join('\n');
}

/** Deterministic live-data answerer used when no LLM API key is configured (Demo Mode). */
export function answerLocally(fullState: AppState, user: SessionUser, question: string, now: Date = new Date()): string {
  const scoped = filterStateFor(fullState, user);
  const q = question.toLowerCase().trim();
  const month = monthKey(now);
  const { cards } = rankClients(scoped, month, now);
  const amMap = new Map(scoped.ams.map((a) => [a.id, a.name]));
  const svcMap = new Map(scoped.services.map((s) => [s.id, s.name]));

  if (!scoped.clients.length) {
    return 'There are no clients in your current workspace yet. Add a client on the Clients page to start tracking retainers, performance insights, and upsell opportunities.';
  }

  // 1. Check if asking about a specific client by name
  const matchedClient = scoped.clients.find((c) => {
    const name = c.name.toLowerCase();
    const firstWord = name.split(/\s+/)[0];
    return q.includes(name) || (firstWord.length >= 4 && q.includes(firstWord));
  });
  if (matchedClient && !/(all clients|every client|summary|monthly|total revenue|portfolio|best client|which client)/.test(q)) {
    const ret = clientRetainer(matchedClient, scoped.clientServices);
    const svcs = scoped.clientServices.filter((cs) => cs.clientId === matchedClient.id);
    const card = cards.find((c) => c.client.id === matchedClient.id);
    const moms = scoped.moms.filter((m) => m.clientId === matchedClient.id).sort((a, b) => b.date.localeCompare(a.date));
    const complaints = scoped.insights.filter((i) => i.clientId === matchedClient.id && i.type === 'complaint' && !i.resolved);
    const out: string[] = [
      `**${matchedClient.name}** (${matchedClient.status === 'at_risk' ? 'At risk' : matchedClient.status}) — managed by **${amMap.get(matchedClient.amId) ?? 'Unassigned'}**`,
      `• **Current retainer:** ${inr(ret)}/month (${matchedClient.hoursPerMonth} h/mo${matchedClient.onboardingDate ? `, onboarded ${fmtDate(matchedClient.onboardingDate)}` : ''})`,
      `• **Active services:** ${svcs.length ? svcs.map((s) => `${svcMap.get(s.serviceId) ?? s.serviceId} (${s.deliveredMonthly}/${s.monthlyUnits} units${s.monthlyFee ? `, ${inr(s.monthlyFee)}/mo` : ''})`).join(', ') : 'None recorded'}`,
    ];
    if (matchedClient.performanceNotes) out.push(`• **Performance insights:** ${matchedClient.performanceNotes}`);
    if (matchedClient.trackerMetrics?.length) {
      out.push(`• **Tracker KPIs:** ${matchedClient.trackerMetrics.map((m) => `${m.label}: ${m.value}`).join(' · ')}`);
    }
    if (card?.best) {
      out.push(`• **Top upsell opportunity:** ${svcMap.get(card.best.serviceId) ?? card.best.serviceId} (Rank #${card.rank}, score ${card.best.opportunityScore}/100, +${inr(card.best.expectedRevenueMonthly)}/mo)`);
    }
    if (complaints.length) {
      out.push(`• **Open complaints:** ${complaints.map((c) => `"${c.quote}" (${fmtDate(c.date)})`).join('; ')}`);
    }
    if (moms[0]) {
      out.push(`• **Latest MOM (${fmtDate(moms[0].date)} — ${moms[0].title}):** ${moms[0].text.slice(0, 200)}${moms[0].text.length > 200 ? '…' : ''}`);
    }
    return out.join('\n');
  }

  const currentRev = totalRetainer(scoped.clients, scoped.clientServices);
  const upsellPotential = cards.reduce((s, c) => s + (c.best?.expectedRevenueMonthly ?? 0), 0);
  const weighted = cards.reduce((s, c) => s + (c.best?.priority ?? 0), 0);
  const rankedByPerf = [...scoped.clients].sort((a, b) => {
    const sa = (a.readiness.deliveryPerformance ?? 0.5) * 100 + (a.status === 'active' ? 10 : -30) + clientRetainer(a, scoped.clientServices) / 100000;
    const sb = (b.readiness.deliveryPerformance ?? 0.5) * 100 + (b.status === 'active' ? 10 : -30) + clientRetainer(b, scoped.clientServices) / 100000;
    return sb - sa;
  });

  // 2. Best performing client
  if (/best|top perform|highest perform|strongest/.test(q)) {
    const top = rankedByPerf.slice(0, 3);
    const lines = [
      `Top performing clients (${user.role === 'AM' ? 'your portfolio' : 'across all AMs'}):`,
      ...top.map((c, idx) => {
        const perf = c.readiness.deliveryPerformance !== null ? `${Math.round(c.readiness.deliveryPerformance * 100)}% delivery` : 'delivery not scored';
        const ret = clientRetainer(c, scoped.clientServices);
        return `${idx + 1}. **${c.name}** (${amMap.get(c.amId) ?? 'Unassigned'}) — ${inr(ret)}/mo, ${perf}, relationship: ${c.readiness.relationship ?? 'unknown'}.${c.performanceNotes ? ` ${c.performanceNotes}` : ''}`;
      }),
    ];
    return lines.join('\n');
  }

  // 3. At-risk / complaints / issues
  if (/risk|complaint|issue|problem|slip|churn|attention/.test(q)) {
    const atRisk = scoped.clients.filter((c) => c.status === 'at_risk' || c.readiness.relationship === 'strained');
    const openComplaints = scoped.insights.filter((i) => i.type === 'complaint' && !i.resolved);
    if (!atRisk.length && !openComplaints.length) {
      return 'Good news — no clients are currently flagged as at risk and there are no unresolved complaints in MOMs.';
    }
    const lines = ['**Clients needing immediate attention:**'];
    for (const c of atRisk) {
      lines.push(`• **${c.name}** (${amMap.get(c.amId) ?? 'Unassigned'}) — ${inr(clientRetainer(c, scoped.clientServices))}/mo at risk · delivery ${c.readiness.deliveryPerformance !== null ? Math.round(c.readiness.deliveryPerformance * 100) + '%' : 'unset'}.${c.performanceNotes ? ` ${c.performanceNotes}` : ''}`);
    }
    if (openComplaints.length) {
      lines.push('\n**Unresolved MOM complaints:**');
      for (const comp of openComplaints.slice(0, 5)) {
        const cn = scoped.clients.find((c) => c.id === comp.clientId)?.name ?? comp.clientId;
        lines.push(`• ${cn} (${fmtDate(comp.date)}): "${comp.quote}"`);
      }
    }
    return lines.join('\n');
  }

  // 4. Revenue / retainer / charges
  if (/revenue|retainer|billing|charge|money|income|earn|mrr/.test(q) && !/summary|executive|report|overview/.test(q)) {
    const byClient = [...scoped.clients]
      .map((c) => ({ c, rev: clientRetainer(c, scoped.clientServices) }))
      .sort((a, b) => b.rev - a.rev);
    const lines = [
      `**Monthly Revenue Breakdown (${month}):**`,
      `• **Current recurring retainer:** ${inr(currentRev)} / month (${inr(currentRev * 12)} / year)`,
      `• **Best upsell potential:** +${inr(upsellPotential)} / month`,
      `• **Weighted upsell pipeline:** +${inr(weighted)} / month`,
      '',
      '**By client:**',
      ...byClient.map(({ c, rev }) => `• ${c.name} (${amMap.get(c.amId) ?? 'Unassigned'}): ${inr(rev)}/mo`),
    ];
    return lines.join('\n');
  }

  // 5. AM breakdown / bandwidth
  if (/am |account manager|bandwidth|hours|team/.test(q) && user.role !== 'AM') {
    const amIds = [...new Set(scoped.clients.map((c) => c.amId))];
    const lines = ['**Account Manager Summary:**'];
    for (const amId of amIds) {
      const list = scoped.clients.filter((c) => c.amId === amId);
      const rev = totalRetainer(list, scoped.clientServices);
      const hrs = list.reduce((s, c) => s + (c.hoursPerMonth || 0), 0);
      const risk = list.filter((c) => c.status === 'at_risk').length;
      lines.push(`• **${amMap.get(amId) ?? amId}:** ${list.length} clients · ${inr(rev)}/mo retainer · ${hrs} h/mo${risk ? ` · ${risk} at risk` : ''}`);
    }
    return lines.join('\n');
  }

  // 6. Upsell / pitch priority
  if (/upsell|pitch|approach|priority|rank/.test(q)) {
    const topCards = cards.filter((c) => c.best).slice(0, 4);
    const lines = [
      `**Top Upsell Priorities (${month}):**`,
      ...topCards.map(
        (c) =>
          `${c.rank}. **${c.client.name}** → **${svcMap.get(c.best!.serviceId) ?? c.best!.serviceId}** (+${inr(c.best!.expectedRevenueMonthly)}/mo, score ${c.best!.opportunityScore}/100, ${Math.round(c.best!.chanceOfYes * 100)}% chance)`,
      ),
    ];
    return lines.join('\n');
  }

  // 7. Default: Monthly Executive / Portfolio Summary
  const topPerf = rankedByPerf[0];
  const topUpsell = cards.find((c) => c.best);
  const atRisk = scoped.clients.filter((c) => c.status === 'at_risk');
  const recentMoms = [...scoped.moms].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const lines = [
    `**Monthly Summary (${month}) — ${user.role === 'AM' ? `${user.name}’s Clients` : 'All Accounts'}**`,
    `• **Current Monthly Retainer:** ${inr(currentRev)}/mo across ${scoped.clients.length} clients (${scoped.clients.reduce((s, c) => s + (c.hoursPerMonth || 0), 0)} AM hrs/mo)`,
    `• **Upsell Pipeline:** +${inr(upsellPotential)}/mo potential (+${inr(weighted)}/mo weighted)`,
    topPerf ? `• **Top Performer:** ${topPerf.name} (${inr(clientRetainer(topPerf, scoped.clientServices))}/mo${topPerf.performanceNotes ? ` — ${topPerf.performanceNotes}` : ''})` : '',
    topUpsell?.best ? `• **#1 Upsell Opportunity:** ${topUpsell.client.name} — ${svcMap.get(topUpsell.best.serviceId) ?? topUpsell.best.serviceId} (+${inr(topUpsell.best.expectedRevenueMonthly)}/mo)` : '',
    `• **At-Risk Accounts:** ${atRisk.length ? atRisk.map((c) => `${c.name} (${inr(clientRetainer(c, scoped.clientServices))}/mo)`).join(', ') : 'None'}`,
    recentMoms.length ? `\n**Recent MOM Highlights:**\n${recentMoms.map((m) => `• ${scoped.clients.find((c) => c.id === m.clientId)?.name ?? ''} (${fmtDate(m.date)}): ${m.title}`).join('\n')}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}
