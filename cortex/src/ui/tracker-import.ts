// Parse an uploaded .xlsx or .csv performance tracker into KPI metrics and a summary note.
import type { TrackerMetric } from '../core/types';

export interface ParsedTracker {
  metrics: TrackerMetric[];
  notes: string;
}

function parseCsvLines(text: string): string[][] {
  return text
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.split(',').map((c) => c.trim().replace(/^"|"$/g, '')));
}

function extractMetricsFromRows(rows: string[][], sheetName?: string): ParsedTracker {
  const clean = rows.map((r) => r.map((c) => (c ?? '').trim())).filter((r) => r.some(Boolean));
  if (!clean.length) return { metrics: [], notes: '' };

  const metrics: TrackerMetric[] = [];
  const head = clean[0].map((h) => h.toLowerCase());
  const metricCol = head.findIndex((h) => /metric|kpi|indicator|item|channel|deliverable|parameter/.test(h));
  const valueCol = head.findIndex((h) => /value|actual|result|current|achieved|count|score|revenue|traffic|leads/.test(h));
  const periodCol = head.findIndex((h) => /month|period|date|week|quarter/.test(h));

  if (metricCol >= 0 && valueCol >= 0) {
    for (const row of clean.slice(1)) {
      const label = row[metricCol];
      const value = row[valueCol];
      if (!label || !value) continue;
      metrics.push({ label: label.slice(0, 120), value: value.slice(0, 200), period: periodCol >= 0 && row[periodCol] ? row[periodCol].slice(0, 80) : sheetName });
      if (metrics.length >= 25) break;
    }
  } else if (clean.length >= 2 && clean[0].length >= 2) {
    // Fallback: treat first two non-empty columns as Label -> Value pairs (or header -> latest row)
    if (clean.length === 2) {
      for (let c = 0; c < clean[0].length && metrics.length < 20; c++) {
        if (clean[0][c] && clean[1][c]) metrics.push({ label: clean[0][c].slice(0, 120), value: clean[1][c].slice(0, 200), period: sheetName });
      }
    } else {
      for (const row of clean.slice(1)) {
        if (row[0] && row[1]) metrics.push({ label: row[0].slice(0, 120), value: row[1].slice(0, 200), period: row[2] || sheetName });
        if (metrics.length >= 25) break;
      }
    }
  }

  const notes = metrics.length
    ? `Imported ${metrics.length} metrics${sheetName ? ` from "${sheetName}"` : ''}: ${metrics
        .slice(0, 6)
        .map((m) => `${m.label}: ${m.value}`)
        .join(' · ')}.`
    : '';
  return { metrics, notes };
}

export async function parseTrackerFile(file: File): Promise<ParsedTracker> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text();
    return extractMetricsFromRows(parseCsvLines(text), file.name);
  }
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheet = wb.worksheets[0];
  if (!sheet) return { metrics: [], notes: '' };
  const rows: string[][] = [];
  sheet.eachRow((row) => {
    const vals: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const v = cell.value;
      const text =
        v === null || v === undefined
          ? ''
          : typeof v === 'object' && 'result' in v
            ? String(v.result ?? '')
            : typeof v === 'object' && 'text' in v
              ? String(v.text ?? '')
              : String(v);
      vals[colNumber - 1] = text.trim();
    });
    rows.push(vals);
  });
  return extractMetricsFromRows(rows, sheet.name);
}
