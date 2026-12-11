# Assumptions and decisions

## Changes in v2 (Cortex, 11 Dec)

| # | Decision | Why |
|---|---|---|
| A | Renamed to Cortex. | Team decision. |
| B | Login is email + password (scrypt hash, signed httpOnly cookie, 7 days). Google sign-in removed. Roles: AM, BD, Lead, Admin. | Team decision. |
| C | Every signup is pending until an Admin approves it. Emails in `ROLE_ADMINS` are approved as Admin at once; with `ROLE_ADMINS` empty, the first real account becomes Admin. | Somebody has to approve the first Admin. |
| D | Approving an AM or Lead creates their AM record, so they can add clients right away. | AMs add their own clients. |
| E | All hour limits, the planner and "fits this month" are removed. Hours exist only as the AM's hours a month per client, shown in the Admin bandwidth tracker. | Team decision. Note: statement 2.3 mentions AM bandwidth constraints; Cortex now reports bandwidth instead of limiting by it. |
| F | Adding a client starts the research agent. Competitors it finds are "suggested". The audit report uses them for an indicative view until the AM approves them; the ranking uses approved competitors only. | The tool suggests, the AM approves. |
| G | The audit report stores only the written parts (overview, insights, notes, action plan, roadmap). Every number in it is computed live from stored counts. | Numbers can't drift from their sources. |
| H | "Services the client lacks" lists only services with a measured gap or something the client said. | No upsell without evidence. |
| I | Evidence links open the in-app report; Excel is a download from there. Excel charts are in-cell data bars and a filled-cell timeline (ExcelJS writes no native charts). | Opens in Excel, Google Sheets and Numbers. |
| J | In the claude.ai artifact, login is the viewer's claude.ai account; signups and approvals are separate collections so a person can't approve themselves; only the artifact owner and its Editors can approve. The research agent there uses Claude's knowledge (no live web) and marks every count estimated, with a link to check it. | Limits of the artifact sandbox. |
| K | DEMO accounts log in with `demo1234` while `DEMO_LOGINS` is on. Turn it off for real use. | Easy demos, safe production. |

## v1 decisions

Build prompt v1.0, section 2 (B1–B11) was unanswered at build time, so the defaults below apply. Change them in `config/*.json` or in Admin.

## Product

| # | Decision | Why / where to change |
|---|---|---|
| 1 | Visual style is light, Google-like (white, greys, black, blue for actions, red for gaps, risk and estimates), not the Aham37 dark theme in the prompt. | The team lead asked for this on 10 Dec. Theme tokens are in `src/ui/styles.css`. Dark mode follows the system. |
| 2 | Unit prices are PLACEHOLDERS (INR per unit per month), flagged in the UI. | B2 unanswered. Import the real rate card in Admin as a CSV with `service_id,unit_price`. |
| 3 | `actual` = the larger of what we deliver (Services tab) and the client's own measured activity. | The prompt says "delivered by us". Using the larger stops a client who is already active being shown a false gap. |
| 4 | Benchmark = median of approved competitors. Low confidence below 2 verified counts. | B3 default. |
| 5 | When there is no benchmark, quantity = half of `max_extra_units`, marked "estimated", and confidence is low. | Revenue can't be 0 for MOM-only needs. It is labelled and listed under missing information. |
| 6 | Full scope = already bought and the gap is 0. Fit is then 0, so the fit gate removes the pair. | "Not already bought at full scope". |
| 7 | When the AI fit check hasn't run, fit = rule score only, and "AI fit check not run" is listed. | Never invent a judgement. |
| 8 | MOM problem score = sum of the confidence of `problem` and `goal` insights in 120 days, capped at 1. | The prompt gives no formula. |
| 9 | Signals use the insight weights as given and are not multiplied by confidence. | As written in the prompt. |
| 10 | An open complaint means a complaint in the last 90 days that hasn't been marked resolved. AMs can mark complaints resolved in the MOMs tab. | Needed for "unresolved complaint". |
| 11 | "Unclear" budget or decision-maker scores 0.5 and is also listed under "Verify before pitching". | Darshika's notes: tell the AM what to verify. |
| 12 | Confidence: high = nothing missing, medium = 1–2 items, low = 3 or more (placeholder price not counted). | Badge must reflect missing input. |
| 13 | If need + signals + readiness weights don't add up to 1, they are normalised, and the maths panel says so. | Keeps the score between 0 and 100. |
| 14–15 | (Planner rules: removed in v2.) | |
| 16 | Contacts and AM capacity history are not separate tables in v1. AM hours are the current month's figure. Outcomes live on the pitch (status + reason). | Hackathon scope. |
| 17 | Hard rules such as "never pitch within 30 days of a complaint" are not enforced. The complaint lowers readiness and appears as evidence. | B4 unanswered. |

## Research and data

| # | Decision | Why |
|---|---|---|
| 18 | Reddit counts threads that mention the brand in the last 30 days (`t=month`, up to 100), via the official Data API. Quality: verified. | Reddit search has no 90-day window. |
| 19 | YouTube counts channel uploads in 90 days ÷ 3. The channel is found by name search. No channel found = unknown, not 0. | Never turn missing data into a zero. |
| 20 | Review velocity (Scrub, Footfall+) needs two Places readings at least 7 days apart. The first refresh stores a snapshot and adds no count. | Places gives totals, not monthly counts. Never guess velocity. |
| 21 | Press, guest posts and listicles are counted from search results (Serper, 90 days, first 20 results ÷ 3). Quality: estimated. | Search-based numbers stay out of pitches until verified or approved. |
| 22 | AI-answer visibility: the brand's share of 10 sample AI answers, scaled to the 50-prompt unit. Quality: estimated. | Swap in Radar37 when it has an API. |
| 23 | LinkedIn, X and Instagram are off by default. | Terms-of-service and cost risk (prompt section 3). |
| 24 | An AM-entered count is "verified" only when the AM ticks "I opened this page myself". A source URL is always required. | Principle 2: directly opened page = verified. |
| 25 | In mock mode, a refresh re-captures existing DEMO counts instead of replacing them. | Keeps the demo ranking stable. |
| 26 | The external response cache is in memory per instance (24 h). Review snapshots go to `kv_store` in Postgres. | Serverless-friendly. |

## Tech

| # | Decision | Why |
|---|---|---|
| 27 | Background jobs use Vercel Cron, not pg-boss. Docker runs the same route on any scheduler. | pg-boss needs an always-running worker, and Vercel doesn't provide one. |
| 28 | Default LLM is Gemini (free tier). Claude is available with `LLM_PROVIDER=claude`. | Chosen by the team lead. Both sit behind the `LLMProvider` interface. |
| 29 | Each entity table keeps key columns plus the full record as `jsonb`. | One shape shared by the reducer, the API and the artifact. Saved rankings and every score input go to `opportunity_snapshots`. |
| 30 | The benchmark chart is built with HTML bars, not Recharts. | Lighter, accessible, prints well, and works in the artifact. |
| 31 | PDF export uses the browser's print-to-PDF, with a print stylesheet. The artifact offers Copy and Download instead (printing is blocked there). | No server-side PDF dependency. |
| 32 | All writes on one server instance are serialised. Postgres writes run in a transaction. | Simple and safe at this scale. |
| 33 | (Role switch replaced by DEMO accounts in v2.) | |
