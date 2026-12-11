# Cortex

Upsell tool by Team Zehen (Team 10), AI Forge 2.0, problem statement **2.3: Expansion-Opportunity Ranking via Usage-Gap Modeling**.

Cortex keeps every client's project information in one place and **finds, proves and ranks upsell opportunities** for account managers.

- **Sign up and approval:** a login screen comes first. New people "sign up as" AM, BD, Lead or Admin; an Admin approves each request before it can log in.
- **AM bandwidth tracker (Admin):** every AM's clients, the country each client is in, the services each takes and the hours a month the AM spends on each. AMs add their own clients.
- **Research agent:** adding a client starts it. It finds competitors, counts their activity per platform, finds the services the client lacks and writes a 4-tab **audit report** (Summary, Audit, Action plan, Roadmap & timeline), downloadable as **Excel**. Evidence links open this report.
- **Scoring:** usage gap (`expected` = competitor median, `actual` = what we deliver or measure), then five areas: fit (gate), need, buying signals from MOMs, readiness, commercial. `chance_of_yes = fit × (0.30 need + 0.35 signals + 0.35 readiness)`, `priority = expected revenue × chance_of_yes`.
- **Ranking, Competitor review and Pitches:** each shows the client's audit summary with the evidence. Pitches follow Draft > AM reviewed > Used > Won/Lost. Estimated numbers stay hidden until the AM approves them.
- **Calibration:** predicted chance against real outcomes, with suggested weights.

Every number has a source and capture date, every score shows its arithmetic, and nothing is sent to a client.

## Run it

```bash
npm install
npm run dev            # http://localhost:3000, demo mode. Log in with a DEMO account (password demo1234)
npm test               # 34 unit + integration tests
npm run test:e2e       # end-to-end tests (npx playwright install chromium first; needs a build)
```

With Postgres: `docker compose up`, or set `DATABASE_URL`. Migrations run on the first request; an empty database gets the DEMO data unless `SEED_DEMO=false`. `npm run seed` resets it.

## Deploy to Vercel

1. Import the GitHub repo in Vercel (framework: Next.js). It deploys in demo mode with no env vars.
2. Add a Postgres database (Vercel Marketplace: Neon, or Supabase) and set `DATABASE_URL`.
3. Set `AUTH_SECRET` (`openssl rand -base64 32`). For real use also set `DEMO_LOGINS=false`, `ROLE_ADMINS=<your email>` and `ALLOWED_EMAIL_DOMAIN`.
4. Add API keys as you get them (`.env.example`). Each data source switches from mock to live on its own.

The weekly research refresh is a Vercel Cron job (`vercel.json`). Set `CRON_SECRET` to turn it on.

## Who can do what

| Role | Can |
|---|---|
| AM | See and work their own clients: add clients (country, services, hours), MOMs, competitors, research, pitches |
| Lead | Everything an AM can, for their team's AMs; sees the bandwidth tracker |
| BD | Read-only summaries (MOM text hidden) |
| Admin | Everything, plus approve signups, change roles, rate card, weights, data reset |

## API

| Route | Purpose |
|---|---|
| `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout` | Accounts and sessions (scrypt hashes, signed httpOnly cookie) |
| `GET /api/state` | The signed-in user's data (filtered by role), or the login screen's info |
| `POST /api/actions` | Any change, validated with Zod, role-checked, audited (includes `user.decide` for approvals) |
| `POST /api/clients/:id/research` | Research agent: competitors, counts, fit, written audit |
| `GET /api/clients/:id/report.xlsx` | The audit as an Excel file |
| `POST /api/moms` | Call Assistant webhook. Header `x-zehen-secret`. Body `{ clientId \| clientName, text, date?, title?, externalId? }` |
| `GET /api/clients`, `GET /api/clients/:id`, `GET /api/opportunities` | Read APIs |
| `POST /api/pitches`, `PATCH /api/pitches/:id` | Create a pitch; change text, estimate approval or status |
| `POST /api/ranks/snapshot` | Save this month's ranks and every score input |
| `GET/PUT /api/admin/config` | Weights and fit matrix (versioned) |
| `GET /api/cron/refresh` | Weekly research refresh |
| `GET /api/health` | Which adapters are mock or live (no secrets) |

## Data sources: mock or live

Set `ADAPTER_MODE_<NAME>=mock|live` for `LLM`, `SEARCH`, `REDDIT`, `YOUTUBE`, `REVIEWS`, `ANSWERS`, `SOCIAL`. Unset means live when the key exists. LinkedIn, X and Instagram (`SOCIAL`) are off by default: there is no dependable official route for competitor data there.

## Code map

```
config/          services.json, weights.json, fit.json (seed config, editable in Admin)
src/core/        engine, report builder, reducer, roles, prompts, DEMO seed (no I/O)
src/ui/          every screen, plus the Excel builder (shared by the web app and the claude.ai artifact)
src/server/      store (memory/Postgres), sessions, adapters (AI + research), service layer
src/app/         Next.js pages and API routes
artifact/        single-file build for the claude.ai artifact (npm run build:artifact)
drizzle/         SQL migrations
tests/           unit, integration and e2e tests
docs/            ASSUMPTIONS.md, PLAN.md, PROGRESS.md
```
