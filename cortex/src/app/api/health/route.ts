import { route } from '@/server/http';
import { env, modes } from '@/server/env';
import { getLLM } from '@/server/adapters/llm';
import { getStore } from '@/server/store';
export const dynamic = 'force-dynamic';
/** No secrets here: only which adapters are mock or live. */
export const GET = route(async () => ({ store: getStore().kind, auth: 'email+password', demoLogins: env.demoLogins, llm: getLLM().name, adapters: modes, webhook: !!env.momWebhookSecret, cron: !!env.cronSecret }));
