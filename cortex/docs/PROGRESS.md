# Progress and what was verified

Last build: 11 Dec 2026 (v2, Cortex).

| Check | Result |
|---|---|
| Unit tests: gap, five areas, chance_of_yes, priority, ranking, pitch guard and status flow, config versioning, rate-card CSV, roles, calibration, signup and approval, password hashes never sent to browsers, AMs add only their own clients, audit report data and schema | 29 passing |
| Integration: seed → research agent (mock) → audit report → ranking stays stable → saved ranks; new client gets competitors, counts, report and Excel; DEMO passwords and signed sessions; MOM extraction; validation and role blocks | 5 passing |
| End to end (Playwright): DEMO AM logs in → ranking with audit summary → pitch with audit overview → reviewed → used → won → audit report → Excel downloads; new signup lands on "Waiting for approval" | 2 passing |
| `tsc --noEmit`, `next build` | Clean |
| Against Postgres 16: first real signup becomes Admin; AM signup is pending and cannot log in; wrong password rejected; Admin approves and an AM record is created; AM logs in, adds a client, runs research (32 counts + mock report); Excel route returns a valid 4-tab workbook; AM cannot approve; password hashes stored as scrypt and never returned | Verified with curl |
| Artifact: all screens render with no page errors; Excel opens with 4 tabs and data bars | Verified with headless Chromium and LibreOffice |

Not verified: live Reddit, YouTube, Places, Serper, Gemini and Claude adapters (no keys in the build environment).
