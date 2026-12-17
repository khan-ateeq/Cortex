export const DAY_MS = 86_400_000;

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

export const round = (x: number, dp = 2) => {
  const f = 10 ** dp;
  return Math.round(x * f) / f;
};

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** Whole days from a to b (b - a). Dates may be ISO strings or Date objects. */
export function daysBetween(a: string | Date, b: string | Date): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / DAY_MS;
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

export function monthKey(d: Date): string {
  return d.toISOString().slice(0, 7);
}

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7);
}

export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return d.toISOString().slice(0, 7);
}

export function inr(n: number): string {
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return 'unknown';
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function uid(prefix = 'id'): string {
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${r}`;
}

export const n2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '–');

export const PLATFORM_LABEL: Record<string, string> = {
  reddit: 'Reddit',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  x: 'X',
  instagram: 'Instagram',
  press: 'Press',
  guest_posts: 'Guest posts',
  reviews: 'Review platforms',
  ai_answers: 'AI answers',
  maps: 'Google Maps',
  web: 'Web listicles',
};

export const INDUSTRY_LABEL: Record<string, string> = {
  finance: 'Finance',
  baby_products: 'Baby products',
  edtech: 'EdTech',
  industrial: 'Industrial manufacturing',
  health: 'Health',
};

/** Current monthly retainer (INR) for one client: sums per-service monthlyFee when entered, else falls back to client.monthlyRetainer. */
export function clientRetainer(
  client: { id: string; monthlyRetainer?: number },
  clientServices: { clientId: string; monthlyFee?: number }[],
): number {
  const fromServices = clientServices
    .filter((cs) => cs.clientId === client.id && typeof cs.monthlyFee === 'number' && cs.monthlyFee > 0)
    .reduce((sum, cs) => sum + (cs.monthlyFee ?? 0), 0);
  if (fromServices > 0) return fromServices;
  return client.monthlyRetainer && client.monthlyRetainer > 0 ? client.monthlyRetainer : 0;
}

/** Total monthly retainer (INR) across a list of clients. */
export function totalRetainer(
  clients: { id: string; monthlyRetainer?: number }[],
  clientServices: { clientId: string; monthlyFee?: number }[],
): number {
  return clients.reduce((sum, c) => sum + clientRetainer(c, clientServices), 0);
}
