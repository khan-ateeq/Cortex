import { makeSeed } from '../src/core/seed';
import { rankClients } from '../src/core/engine';
import { monthKey, inr } from '../src/core/util';
const now = new Date();
const s = makeSeed(now);
const m = monthKey(now);
const { cards, all } = rankClients(s, m, now);
for (const c of cards) {
  const b = c.best!;
  console.log(c.rank, c.client.name, '|', b?.serviceId, 'score', b?.opportunityScore, 'rev', b && inr(b.expectedRevenueMonthly), 'prio', b && Math.round(b.priority), b?.confidence, '| others', c.others.map(o=>`${o.serviceId}:${o.opportunityScore}:${Math.round(o.priority)}`).join(' '));
}
console.log(cards[0].best!.math.join('\n'));
console.log(cards[0].best!.missingInfo, cards[0].best!.suggestedPitch);
