import { route } from '@/server/http';
import { loadFor } from '@/server/service';
import { filterStateFor } from '@/core/access';
import { rankClients } from '@/core/engine';
import { monthKey } from '@/core/util';
export const dynamic = 'force-dynamic';
/** Ranked client cards (one per client, never a bare score). ?month=YYYY-MM sets the planning month. */
export const GET = route(async (req) => {
  const { state, user } = await loadFor();
  const s = filterStateFor(state, user);
  const now = new Date();
  const month = new URL(req.url).searchParams.get('month') ?? monthKey(now);
  const { cards } = rankClients(s, month, now);
  return {
    month,
    configVersion: s.config.version,
    clients: cards.map((c) => ({
      rank: c.best ? c.rank : null,
      previousRank: c.previousRank,
      client: { id: c.client.id, name: c.client.name, amId: c.client.amId, country: c.client.country, demo: c.client.demo },
      summary: s.reports.find((r) => r.clientId === c.client.id)?.overview ?? null,
      recommended: c.best && {
        serviceId: c.best.serviceId,
        opportunityScore: c.best.opportunityScore,
        areas: c.best.areas,
        confidence: c.best.confidence,
        evidence: c.best.evidence,
        revenueMonthly: c.best.expectedRevenueMonthly,
        revenueAnnual: c.best.expectedRevenueAnnual,
        extraUnits: c.best.parts.units,
        missingInfo: c.best.missingInfo,
        suggestedPitch: c.best.suggestedPitch,
        math: c.best.math,
      },
      otherOpportunities: c.others.map((o) => ({ serviceId: o.serviceId, opportunityScore: o.opportunityScore, revenueMonthly: o.expectedRevenueMonthly })),
    })),
  };
});
