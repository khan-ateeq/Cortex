// Response cache (source_url, fetched_at, raw excerpt) and per-provider rate limiting.
// Kept in memory per server instance; the Postgres store also writes cached rows to api_cache.

const lastCall = new Map<string, number>();
/** Wait so that calls to one provider are at least minGapMs apart. */
export async function limit(provider: string, minGapMs: number) {
  const now = Date.now();
  const next = Math.max(now, (lastCall.get(provider) ?? 0) + minGapMs);
  lastCall.set(provider, next);
  if (next > now) await new Promise((r) => setTimeout(r, next - now));
}

export interface CachedResponse {
  provider: string;
  key: string;
  sourceUrl: string;
  fetchedAt: string;
  excerpt: string;
  value: unknown;
}

const mem = new Map<string, CachedResponse>();
const TTL_MS = 24 * 3600 * 1000;

export async function cached<T>(provider: string, key: string, sourceUrl: string, fetcher: () => Promise<T>): Promise<{ value: T; fetchedAt: string }> {
  const k = `${provider}:${key}`;
  const hit = mem.get(k);
  if (hit && Date.now() - new Date(hit.fetchedAt).getTime() < TTL_MS) return { value: hit.value as T, fetchedAt: hit.fetchedAt };
  const value = await fetcher();
  const fetchedAt = new Date().toISOString();
  mem.set(k, { provider, key, sourceUrl, fetchedAt, excerpt: JSON.stringify(value).slice(0, 500), value });
  return { value, fetchedAt };
}

export const cacheEntries = () => [...mem.values()];

/** Snapshots for velocity (reviews per month needs two readings over time). */
const snapshots = new Map<string, { at: string; total: number }[]>();
export function recordSnapshot(key: string, total: number, at: string) {
  const l = snapshots.get(key) ?? [];
  l.push({ at, total });
  snapshots.set(key, l.slice(-20));
  return l;
}
export const getSnapshots = (key: string) => snapshots.get(key) ?? [];
export const loadSnapshots = (key: string, l: { at: string; total: number }[]) => snapshots.set(key, l);
