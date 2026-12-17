// Environment settings. Everything is optional: with no env vars the app runs in demo mode.
export type Mode = 'mock' | 'live';

const modeOf = (name: string, needs: (string | undefined)[], fallback: Mode = 'mock'): Mode => {
  const v = (process.env[`ADAPTER_MODE_${name}`] ?? '').toLowerCase();
  if (v === 'live') return 'live';
  if (v === 'mock') return 'mock';
  return needs.every(Boolean) ? 'live' : fallback;
};

export const env = {
  databaseUrl:
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.SUPABASE_DB_URL,
  allowedDomain: process.env.ALLOWED_EMAIL_DOMAIN, // e.g. opositive.io: only these emails may sign up
  admins: (process.env.ROLE_ADMINS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean), // approved as Admin on signup
  masterAdminEmail: (process.env.MASTER_ADMIN_EMAIL ?? 'admin@cortex.zehen.ai').trim().toLowerCase(),
  masterAdminPassword: process.env.MASTER_ADMIN_PASSWORD ?? 'Cortex@Admin2026',
  masterAdminName: process.env.MASTER_ADMIN_NAME ?? 'Master Admin',
  seedDemo: process.env.SEED_DEMO !== 'false',
  demoLogins: process.env.DEMO_LOGINS === 'true', // Off by default; use Master Admin or approved accounts
  momWebhookSecret: process.env.MOM_WEBHOOK_SECRET,
  cronSecret: process.env.CRON_SECRET,
  llmProvider: (process.env.LLM_PROVIDER ?? 'gemini') as 'gemini' | 'claude',
  geminiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  anthropicKey: process.env.ANTHROPIC_API_KEY,
  anthropicModel: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
  searchKey: process.env.SEARCH_API_KEY,
  redditId: process.env.REDDIT_CLIENT_ID,
  redditSecret: process.env.REDDIT_CLIENT_SECRET,
  youtubeKey: process.env.YOUTUBE_API_KEY,
  placesKey: process.env.GOOGLE_PLACES_API_KEY,
  socialKey: process.env.SOCIAL_PROVIDER_KEY,
};

export const modes = {
  llm: modeOf('LLM', [env.llmProvider === 'claude' ? env.anthropicKey : env.geminiKey]),
  search: modeOf('SEARCH', [env.searchKey]),
  reddit: modeOf('REDDIT', [env.redditId, env.redditSecret]),
  youtube: modeOf('YOUTUBE', [env.youtubeKey]),
  reviews: modeOf('REVIEWS', [env.placesKey]),
  answers: modeOf('ANSWERS', [env.geminiKey ?? env.anthropicKey]),
  // LinkedIn, X and Instagram competitor data has no dependable official route: off unless switched on.
  social: (process.env.ADAPTER_MODE_SOCIAL ?? 'off').toLowerCase() as Mode | 'off',
};
