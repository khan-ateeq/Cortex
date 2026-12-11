// Builds the audit workbook: Summary, Audit, Action plan, Roadmap & timeline.
// Charts in Excel are in-cell data bars and a filled-cell timeline (they open in Excel, Google Sheets and Numbers).
import type { AppState, ResearchReport } from '../core/types';
import { reportData, sourceLabel } from '../core/report';
import { inr, PLATFORM_LABEL, round } from '../core/util';

const BLUE = 'FF1A73E8';
const RED = 'FFD93025';
const GREY = 'FF5F6368';
const LINE = 'FFDADCE0';
const HEAD_BG = 'FFE8F0FE';

export async function buildAuditWorkbook(state: AppState, report: ResearchReport, now: Date): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const client = state.clients.find((c) => c.id === report.clientId)!;
  const d = reportData(state, report.clientId, now);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Cortex';
  wb.created = now;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type WS = any;
  const title = (ws: WS, text: string, sub: string) => {
    ws.addRow([text]).font = { size: 16, bold: true, color: { argb: 'FF202124' } };
    ws.addRow([sub]).font = { size: 10, color: { argb: GREY } };
    ws.addRow([]);
  };
  const section = (ws: WS, text: string) => {
    ws.addRow([]);
    ws.addRow([text]).font = { size: 12, bold: true, color: { argb: BLUE } };
  };
  const header = (ws: WS, cells: string[]) => {
    const r = ws.addRow(cells);
    r.eachCell((c: WS) => {
      c.font = { bold: true, color: { argb: 'FF202124' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD_BG } };
      c.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      c.alignment = { vertical: 'middle', wrapText: true };
    });
    return r.number;
  };
  const rows = (ws: WS, data: (string | number | null)[][]) => {
    const first = ws.rowCount + 1;
    for (const r of data) {
      const row = ws.addRow(r.map((x) => (x === null ? '–' : x)));
      row.eachCell((c: WS) => {
        c.border = { bottom: { style: 'hair', color: { argb: LINE } } };
        c.alignment = { vertical: 'top', wrapText: true };
      });
    }
    return { first, last: ws.rowCount };
  };
  const dataBar = (ws: WS, col: string, first: number, last: number, argb = BLUE) => {
    if (last < first) return;
    ws.addConditionalFormatting({ ref: `${col}${first}:${col}${last}`, rules: [{ type: 'dataBar', priority: 1, cfvo: [{ type: 'num', value: 0 }, { type: 'max' }], color: { argb }, gradient: false } as never] });
  };
  const sub = `${client.name} · ${client.country || 'country not set'} · ${sourceLabel(report.source)} · generated ${now.toLocaleDateString('en-IN')}`;

  /* ---- Summary ---- */
  const s = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  s.columns = [{ width: 34 }, { width: 22 }, { width: 22 }, { width: 18 }, { width: 60 }];
  title(s, `${client.name}: competitor audit`, sub);
  section(s, 'Overview');
  const ov = s.addRow([report.overview]);
  s.mergeCells(`A${ov.number}:E${ov.number}`);
  ov.alignment = { wrapText: true, vertical: 'top' };
  ov.height = Math.max(20, Math.ceil(report.overview.length / 105) * 16 + 4);
  section(s, 'Key numbers');
  header(s, ['Measure', 'Value']);
  rows(s, [
    ['Competitors tracked', d.kpis.competitors],
    ['Platforms where the client is 30%+ behind', d.kpis.platformsBehind],
    ['Biggest gap', d.kpis.biggestGap],
    ['Best upsell', d.kpis.bestUpsell],
    ['Potential revenue, top 3 upsells (INR / month)', inr(d.kpis.potentialMonthly)],
  ]);
  section(s, 'Insights');
  for (const i of report.insights) {
    const r = s.addRow([`•  ${i}`]);
    s.mergeCells(`A${r.number}:E${r.number}`);
    r.alignment = { wrapText: true, vertical: 'top' };
    r.height = Math.max(16, Math.ceil(i.length / 105) * 16);
  }
  section(s, 'Client vs competitor median, per platform (monthly)');
  header(s, ['Platform', 'Client', 'Competitor median', 'Gap', 'Unit']);
  const plat = d.platforms.filter((p) => p.median !== null || p.client !== null);
  const pr = rows(s, plat.map((p) => [p.label, p.client === null ? null : round(p.client, 1), p.median === null ? null : round(p.median, 1), p.gap === null ? null : round(p.gap, 1), p.unit]));
  dataBar(s, 'B', pr.first, pr.last, BLUE);
  dataBar(s, 'C', pr.first, pr.last, GREY);
  dataBar(s, 'D', pr.first, pr.last, RED);
  section(s, 'Services the client lacks (ranked)');
  header(s, ['Service', 'Platform', 'Score / 100', 'INR / month', 'Why']);
  const lr = rows(s, d.lacking.map((l) => [l.name, l.platform, l.score, Math.round(l.revenueMonthly), l.reason]));
  dataBar(s, 'C', lr.first, lr.last);
  for (let r = lr.first; r <= lr.last; r++) s.getCell(`D${r}`).numFmt = '"₹"#,##0';

  /* ---- Audit ---- */
  const a = wb.addWorksheet('Audit', { views: [{ showGridLines: false }] });
  const used = [...new Set(plat.map((p) => p.platform))];
  a.columns = [{ width: 28 }, ...used.map(() => ({ width: 15 })), { width: 12 }];
  title(a, 'Competitor audit', `${sub}${d.usesSuggested ? ' · based on suggested competitors (not yet approved)' : ''}`);
  section(a, 'Monthly activity by competitor (* = estimated)');
  header(a, ['Who', ...used.map((p) => PLATFORM_LABEL[p])]);
  const who = [
    { name: `${client.name} (client)`, counts: d.clientCounts },
    ...d.competitors.map((c) => ({ name: `${c.name}${c.status === 'suggested' ? ' (suggested)' : ''}`, counts: c.counts })),
  ];
  const mr = rows(a, who.map((w) => [w.name, ...used.map((p) => (w.counts[p] ? `${round(w.counts[p]!.count, 1)}${w.counts[p]!.quality === 'estimated' ? '*' : ''}` : null))]));
  a.getRow(mr.first).font = { bold: true, color: { argb: BLUE } };
  section(a, 'Gap by platform');
  header(a, ['Platform', 'Client', 'Median', 'Gap', 'Gap score', 'Data quality']);
  const gr = rows(a, plat.map((p) => [p.label, p.client === null ? null : round(p.client, 1), p.median === null ? null : round(p.median, 1), p.gap === null ? null : round(p.gap, 1), p.gapScore === null ? null : round(p.gapScore, 2), p.quality ?? 'no data']));
  dataBar(a, 'E', gr.first, gr.last, RED);
  section(a, 'Competitor notes');
  header(a, ['Competitor', 'Strengths', 'Weaknesses']);
  rows(a, report.competitorNotes.map((n) => [n.name, n.strengths, n.weaknesses]));
  section(a, 'Sources (open to verify each count)');
  header(a, ['Who', 'Platform', 'Count', 'Quality', 'Source URL']);
  const src: (string | number)[][] = [];
  for (const w of who) for (const p of used) { const c = w.counts[p]; if (c) src.push([w.name, PLATFORM_LABEL[p], round(c.count, 1), c.quality, c.url]); }
  const sr = rows(a, src);
  for (let r = sr.first; r <= sr.last; r++) {
    const cell = a.getCell(`E${r}`);
    const url = String(cell.value);
    if (/^https:\/\//.test(url)) cell.value = { text: url, hyperlink: url };
    cell.font = { color: { argb: BLUE }, underline: true };
  }

  /* ---- Action plan ---- */
  const p = wb.addWorksheet('Action plan', { views: [{ showGridLines: false }] });
  p.columns = [{ width: 11 }, { width: 46 }, { width: 18 }, { width: 26 }, { width: 60 }];
  title(p, 'Action plan', sub);
  header(p, ['Priority', 'What to do', 'Platform to target', 'Service', 'Why']);
  const ar = rows(p, report.actions.map((x) => [x.priority, x.action, x.platform ? PLATFORM_LABEL[x.platform] : null, x.serviceId ? state.services.find((s2) => s2.id === x.serviceId)?.name ?? x.serviceId : null, x.why]));
  for (let r = ar.first; r <= ar.last; r++) {
    const c = p.getCell(`A${r}`);
    c.font = { bold: true, color: { argb: c.value === 'High' ? RED : c.value === 'Medium' ? BLUE : GREY } };
  }

  /* ---- Roadmap & timeline ---- */
  const t = wb.addWorksheet('Roadmap & timeline', { views: [{ showGridLines: false }] });
  const weeks = Math.max(12, ...report.roadmap.map((r) => r.endWeek));
  t.columns = [{ width: 22 }, { width: 10 }, { width: 30 }, { width: 40 }, { width: 24 }, ...Array.from({ length: weeks }, () => ({ width: 4.5 }))];
  title(t, 'Roadmap & timeline', sub);
  header(t, ['Phase', 'Weeks', 'Milestone', 'Deliverables', 'KPI', ...Array.from({ length: weeks }, (_, i) => `W${i + 1}`)]);
  const tr = rows(t, report.roadmap.map((r) => [r.phase, `${r.startWeek}–${r.endWeek}`, r.milestone, r.deliverables, r.kpi, ...Array.from({ length: weeks }, () => '')]));
  report.roadmap.forEach((r, k) => {
    for (let w = r.startWeek; w <= r.endWeek; w++) {
      const cell = t.getRow(tr.first + k).getCell(5 + w);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } };
    }
  });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
