import { route } from '@/server/http';
import { HttpError, loadFor } from '@/server/service';
import { filterStateFor } from '@/core/access';
import { buildAuditWorkbook } from '@/ui/excel';
export const dynamic = 'force-dynamic';
/** The client's audit as an Excel file (Summary, Audit, Action plan, Roadmap & timeline). */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const { state, user } = await loadFor();
  const s = filterStateFor(state, user);
  const report = s.reports.find((r) => r.clientId === id);
  const client = s.clients.find((c) => c.id === id);
  if (!report || !client) throw new HttpError(404, 'No report for this client');
  const buf = await buildAuditWorkbook(s, report, new Date());
  return new Response(buf, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${client.name.replace(/[^\w .-]/g, '')} audit.xlsx"`,
    },
  });
});
