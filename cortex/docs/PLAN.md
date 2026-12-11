# Plan

v2 (Cortex) adds sign-up with Admin approval, the AM bandwidth tracker, the research agent with the 4-tab audit report and Excel export, and audit summaries on Ranking, Competitor review and Pitches. Hour limits are gone.

## Architecture

```
            ┌──────────── src/ui (React screens, shared) ────────────┐
 Browser →  │ Ranking · Clients · Competitor review · Planner ·      │
            │ Pitches · Admin                                        │
            └───────────────┬───────────────────────┬────────────────┘
                 ServerBackend (fetch)      ArtifactBackend (claude.ai db + Claude)
                            │
 Next.js API routes ── Zod validation ── role check (core/access) ── reducer (core/actions) ── Store
                            │                                                         │
                 Adapters (mock | live)                                Memory (demo) | Postgres (Drizzle)
   LLM: Gemini / Claude · Search: Serper · Reddit · YouTube · Google Places · AI answers · Social (off)
                            │
                 core/engine: gap → five areas → chance_of_yes → priority → ranking
                 core/planner: knapsack per AM · core/pitch: guard + sources · core/calibration
```

The engine is pure and deterministic: the same state and date always give the same ranking. Saved rankings store every input and the config version (`opportunity_snapshots`).

## Milestones

| # | Milestone | Status |
|---|---|---|
| M1 | Data model, seed, client hub with readiness, MOM import and AI extraction, roles | Done |
| M2 | Service catalogue, rate card CSV import, admin screens, config versioning | Done |
| M3 | Competitor researcher with source capture: mock adapters, then live Reddit, YouTube, Places and Serper | Done (live adapters untested without keys) |
| M4 | Five-area scoring, gap, ranking cards, confidence badge, missing info, unit tests | Done |
| M5 | AM bandwidth tracker (v2 replaces the hour planner) | Done |
| M6 | Pitch generator, benchmark chart, print/PDF | Done |
| M7 | Outcome tracking and calibration report | Done |
| M8 | LinkedIn, X and Instagram behind a feature flag | Flag in place; no provider wired (see ASSUMPTIONS #23) |

## Next for the team (12–16 Dec)

1. Real rate card (Darshika) → Admin → Import CSV.
2. Gemini key → AI extraction and pitch writing go live.
3. Reddit, YouTube and Places keys → live counts for 3 pilot clients.
4. Call Assistant sends MOMs to `POST /api/moms` with the shared secret.
5. Google sign-in for the team domain.
6. Pick 3–5 real pilot clients and compare the ranking with their AMs' judgement.
