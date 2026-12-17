// Activity providers: official APIs first, then search-result evidence. Each has a mock.
import type { Platform, Quality } from '../../core/types';
import { env, modes } from '../env';
import { cached, limit } from './cache';
import { getLLM } from './llm';
import type { KV } from '../store';

export interface CountResult {
  monthlyCount: number;
  windowDays: number;
  sourceUrl: string;
  quality: Quality;
  demo: boolean;
  note?: string;
}
export interface Entity {
  name: string;
  website: string;
  industry: string;
}
export interface ActivityProvider {
  name: string;
  platforms: Platform[];
  count(e: Entity, platform: Platform, kv: KV): Promise<CountResult | null>;
}
export interface SearchProvider {
  search(q: string): Promise<{ title: string; link: string; snippet: string }[]>;
}

const DAY = 86_400_000;
const enc = encodeURIComponent;

/* ---------------- mocks ---------------- */

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Math.abs(h);
}
const RANGE: Record<Platform, [number, number]> = {
  reddit: [10, 160], youtube: [0, 16], linkedin: [4, 24], x: [5, 60], instagram: [6, 32], press: [0, 4], guest_posts: [0, 6], reviews: [10, 120], ai_answers: [5, 32], maps: [8, 60], web: [0, 8],
};
const VERIFIED_MOCK = new Set<Platform>(['reddit', 'youtube', 'reviews', 'maps']);
export const mockProvider: ActivityProvider = {
  name: 'Mock research (DEMO)',
  platforms: Object.keys(RANGE) as Platform[],
  async count(e, platform) {
    const [lo, hi] = RANGE[platform];
    const n = lo + (hash(`${e.name}|${platform}`) % (hi - lo + 1));
    return {
      monthlyCount: n,
      windowDays: 90,
      sourceUrl: `https://example.com/demo/mock/${enc(e.name.toLowerCase().replace(/\s+/g, '-'))}/${platform}`,
      quality: VERIFIED_MOCK.has(platform) ? 'verified' : 'estimated',
      demo: true,
      note: 'DEMO fixture from the mock adapter',
    };
  },
};
export const mockSearch: SearchProvider = {
  async search(q) {
    return [1, 2, 3].map((i) => ({ title: `DEMO result ${i} for ${q}`, link: `https://example.com/demo/search/${i}`, snippet: 'DEMO snippet' }));
  },
};

/* ---------------- Reddit (official Data API, app-only OAuth) ---------------- */

let redditToken: { token: string; exp: number } | null = null;
async function redditAuth() {
  if (redditToken && redditToken.exp > Date.now() + 60_000) return redditToken.token;
  const r = await fetch('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${env.redditId}:${env.redditSecret}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'zehen-upsell/1.0' },
    body: 'grant_type=client_credentials',
  });
  if (!r.ok) throw new Error(`Reddit auth failed (${r.status})`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  redditToken = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}
const redditProvider: ActivityProvider = {
  name: 'Reddit Data API',
  platforms: ['reddit'],
  async count(e) {
    const q = `"${e.name}"`;
    const { value } = await cached('reddit', q, `https://www.reddit.com/search/?q=${enc(q)}&t=month`, async () => {
      await limit('reddit', 1100);
      const token = await redditAuth();
      const r = await fetch(`https://oauth.reddit.com/search?q=${enc(q)}&sort=new&t=month&limit=100&type=link`, { headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'zehen-upsell/1.0' } });
      if (!r.ok) throw new Error(`Reddit search failed (${r.status})`);
      const j = (await r.json()) as { data: { children: unknown[] } };
      return j.data.children.length;
    });
    return { monthlyCount: value, windowDays: 30, sourceUrl: `https://www.reddit.com/search/?q=${enc(q)}&t=month`, quality: 'verified', demo: false, note: value >= 100 ? 'Threads mentioning the brand in 30 days (100 or more)' : 'Threads mentioning the brand in 30 days' };
  },
};

/* ---------------- YouTube Data API v3 ---------------- */

const youtubeProvider: ActivityProvider = {
  name: 'YouTube Data API',
  platforms: ['youtube'],
  async count(e) {
    const key = env.youtubeKey!;
    const ch = await cached('youtube', `channel:${e.name}`, `https://www.youtube.com/results?search_query=${enc(e.name)}`, async () => {
      await limit('youtube', 300);
      const r = await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=1&q=${enc(e.name)}&key=${key}`);
      if (!r.ok) throw new Error(`YouTube channel search failed (${r.status})`);
      const j = (await r.json()) as { items?: { id: { channelId: string } }[] };
      return j.items?.[0]?.id.channelId ?? null;
    });
    if (!ch.value) return null; // unknown, not zero
    const after = new Date(Date.now() - 90 * DAY).toISOString();
    const vids = await cached('youtube', `videos:${ch.value}`, `https://www.youtube.com/channel/${ch.value}/videos`, async () => {
      await limit('youtube', 300);
      const r = await fetch(`https://www.googleapis.com/youtube/v3/search?part=id&type=video&channelId=${ch.value}&publishedAfter=${after}&maxResults=50&key=${key}`);
      if (!r.ok) throw new Error(`YouTube video search failed (${r.status})`);
      const j = (await r.json()) as { pageInfo?: { totalResults?: number }; items?: unknown[] };
      return j.pageInfo?.totalResults ?? j.items?.length ?? 0;
    });
    return { monthlyCount: Math.round((vids.value / 3) * 10) / 10, windowDays: 90, sourceUrl: `https://www.youtube.com/channel/${ch.value}/videos`, quality: 'verified', demo: false, note: 'Uploads in 90 days ÷ 3' };
  },
};

/* ---------------- Google Places API (New): review velocity ---------------- */

const reviewsProvider: ActivityProvider = {
  name: 'Google Places API',
  platforms: ['reviews', 'maps'],
  async count(e, _platform, kv) {
    const { value } = await cached('places', e.name, `https://www.google.com/maps/search/${enc(e.name)}`, async () => {
      await limit('places', 200);
      const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.placesKey!, 'X-Goog-FieldMask': 'places.id,places.displayName,places.userRatingCount,places.rating,places.googleMapsUri' },
        body: JSON.stringify({ textQuery: e.name }),
      });
      if (!r.ok) throw new Error(`Places search failed (${r.status})`);
      const j = (await r.json()) as { places?: { id: string; userRatingCount?: number; googleMapsUri?: string }[] };
      const p = j.places?.[0];
      return p ? { id: p.id, total: p.userRatingCount ?? 0, uri: p.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${p.id}` } : null;
    });
    if (!value) return null;
    const key = `snap:places:${value.id}`;
    const snaps = ((await kv.get(key)) as { at: string; total: number }[] | null) ?? [];
    const now = new Date().toISOString();
    const prev = [...snaps].reverse().find((s) => Date.now() - new Date(s.at).getTime() >= 7 * DAY);
    await kv.set(key, [...snaps, { at: now, total: value.total }].slice(-20));
    if (!prev) return null; // velocity needs two readings at least 7 days apart; never guess it
    const days = (Date.now() - new Date(prev.at).getTime()) / DAY;
    return { monthlyCount: Math.max(0, Math.round(((value.total - prev.total) / days) * 30)), windowDays: Math.round(days), sourceUrl: value.uri, quality: 'verified', demo: false, note: `New Google reviews per month (from ${prev.total} to ${value.total} over ${Math.round(days)} days)` };
  },
};

/* ---------------- Web search (Serper): press, guest posts, listicles ---------------- */

async function serper(q: string, tbs?: string) {
  await limit('serper', 400);
  const r = await fetch('https://google.serper.dev/search', { method: 'POST', headers: { 'X-API-KEY': env.searchKey!, 'Content-Type': 'application/json' }, body: JSON.stringify({ q, num: 20, ...(tbs ? { tbs } : {}) }) });
  if (!r.ok) throw new Error(`Search failed (${r.status})`);
  return ((await r.json()) as { organic?: { title: string; link: string; snippet: string }[] }).organic ?? [];
}
export const serperSearch: SearchProvider = { search: (q) => serper(q) };
const QUERY: Partial<Record<Platform, (n: string) => string>> = {
  press: (n) => `"${n}" press release`,
  guest_posts: (n) => `"${n}" guest post`,
  web: (n) => `"${n}" best top list`,
};
const searchProvider: ActivityProvider = {
  name: 'Web search (Serper)',
  platforms: ['press', 'guest_posts', 'web'],
  async count(e, platform) {
    const q = QUERY[platform]!(e.name);
    const url = `https://www.google.com/search?q=${enc(q)}&tbs=qdr:m3`;
    const { value } = await cached('serper', `${platform}:${q}`, url, async () => (await serper(q, 'qdr:m3')).length);
    return { monthlyCount: Math.round((value / 3) * 10) / 10, windowDays: 90, sourceUrl: url, quality: 'estimated', demo: false, note: `Search results in 90 days ÷ 3 (first 20 results only)` };
  },
};

/* ---------------- AI answer visibility (estimated, via the LLM) ---------------- */

const answersProvider: ActivityProvider = {
  name: 'AI answer visibility',
  platforms: ['ai_answers'],
  async count(e) {
    const llm = getLLM();
    if (llm.demo) return null;
    const qs = Array.from({ length: 10 }, (_, i) => [`best ${e.industry} brands in India`, `top ${e.industry} companies to try`, `which ${e.industry} brand should I choose`, `${e.industry} recommendations for beginners`, `most trusted ${e.industry} brands`][i % 5] + (i >= 5 ? ' in 2026' : ''));
    const { value } = await cached('answers', `${e.name}:${e.industry}`, 'https://ai.google.dev/', async () => {
      const text = await llm.complete(`Answer each question briefly, naming the brands you would recommend. One line per question.\n${qs.map((q, i) => `${i + 1}. ${q}`).join('\n')}`, { maxTokens: 1500 });
      const lines = text.split('\n');
      return lines.filter((l) => l.toLowerCase().includes(e.name.toLowerCase())).length;
    });
    return { monthlyCount: Math.min(50, value * 5), windowDays: 1, sourceUrl: 'https://ai.google.dev/', quality: 'estimated', demo: false, note: `Brand named in ${value} of 10 sample AI answers (${llm.name}), scaled to 50 tracked prompts` };
  },
};

/* ---------------- Gemini Web-Grounded Live Research fallback ---------------- */

const geminiSearch: SearchProvider = {
  async search(q) {
    const llm = getLLM();
    if (llm.demo) return mockSearch.search(q);
    try {
      const text = await llm.complete(
        `Search the web for: ${q}\nReturn a JSON array of up to 6 real web results: [{"title": "...", "link": "https://...", "snippet": "..."}]. Only include real URLs found in search results.`,
        { maxTokens: 1200, webSearch: true },
      );
      const match = text.match(/\[[\s\S]*\]/);
      if (!match) return [];
      const parsed = JSON.parse(match[0]) as { title?: string; link?: string; snippet?: string }[];
      return parsed
        .filter((x) => x.title && x.link && /^https:\/\//.test(x.link))
        .map((x) => ({ title: String(x.title), link: String(x.link), snippet: String(x.snippet ?? '') }));
    } catch {
      return [];
    }
  },
};

const geminiWebProvider: ActivityProvider = {
  name: 'Gemini Live Web Research',
  platforms: ['reddit', 'youtube', 'reviews', 'maps', 'press', 'guest_posts', 'web'],
  async count(e, platform) {
    const llm = getLLM();
    if (llm.demo) return null;
    const fallbackUrl =
      platform === 'reddit'
        ? `https://www.reddit.com/search/?q=${enc(e.name)}`
        : platform === 'youtube'
          ? `https://www.youtube.com/results?search_query=${enc(e.name)}`
          : `https://www.google.com/search?q=${enc(`"${e.name}" ${platform}`)}`;
    const { value } = await cached('gemini_web', `${platform}:${e.name}`, fallbackUrl, async () => {
      const text = await llm.complete(
        `Using live web search, estimate the monthly activity count for the brand "${e.name}" (${e.website || e.industry}) on platform "${platform}".
Return ONLY a JSON object: {"monthlyCount": <number >= 0>, "sourceUrl": "<best real https:// URL found>", "note": "<brief 1-sentence evidence>"}`,
        { maxTokens: 400, webSearch: true },
      );
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) return { monthlyCount: 0, sourceUrl: fallbackUrl, note: 'Live web research returned no structured count' };
      const parsed = JSON.parse(match[0]) as { monthlyCount?: number; sourceUrl?: string; note?: string };
      return {
        monthlyCount: Math.max(0, Math.round(Number(parsed.monthlyCount) || 0)),
        sourceUrl: parsed.sourceUrl && /^https:\/\//.test(parsed.sourceUrl) ? parsed.sourceUrl : fallbackUrl,
        note: parsed.note ? `${parsed.note} (via Gemini Web Search)` : 'Estimated via Gemini Live Web Search',
      };
    });
    return {
      monthlyCount: value.monthlyCount,
      windowDays: 30,
      sourceUrl: value.sourceUrl,
      quality: 'estimated',
      demo: false,
      note: value.note,
    };
  },
};

/* ---------------- registry ---------------- */

export function providerFor(platform: Platform): ActivityProvider | null {
  const hasLiveGemini = modes.llm === 'live' && env.llmProvider === 'gemini' && !!env.geminiKey;
  const pick = (mode: string, live: ActivityProvider) => (mode === 'live' ? live : hasLiveGemini ? geminiWebProvider : mockProvider);
  switch (platform) {
    case 'reddit':
      return pick(modes.reddit, redditProvider);
    case 'youtube':
      return pick(modes.youtube, youtubeProvider);
    case 'reviews':
    case 'maps':
      return pick(modes.reviews, reviewsProvider);
    case 'press':
    case 'guest_posts':
    case 'web':
      return pick(modes.search, searchProvider);
    case 'ai_answers':
      return pick(modes.answers, answersProvider);
    case 'linkedin':
    case 'x':
    case 'instagram':
      // SocialProvider: no dependable official route for competitor data. Off by default;
      // 'mock' returns DEMO fixtures, 'live' needs a third-party provider wired here.
      return modes.social === 'mock' ? mockProvider : null;
  }
}

export function searchFor(): SearchProvider {
  if (modes.search === 'live') return serperSearch;
  if (modes.llm === 'live' && env.llmProvider === 'gemini' && !!env.geminiKey) return geminiSearch;
  return mockSearch;
}

export function researchMode(): 'live' | 'mock' {
  const hasLiveGemini = modes.llm === 'live' && env.llmProvider === 'gemini' && !!env.geminiKey;
  return hasLiveGemini || [modes.reddit, modes.youtube, modes.reviews, modes.search].some((m) => m === 'live') ? 'live' : 'mock';
}
