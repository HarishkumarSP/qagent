# QAgent: Agentic QA (Flyerssoft Hackathon, Problem 3)

> Context for Claude Code. Read this before any task. Hackathon build window: **2:00–6:00 PM IST**, demo after 6 PM.
> Goal: a **working** prototype that meets the Must-have stories **US-01 → US-08** in a live demo. A working end-to-end flow beats extra features.

## 1. Product
QAgent is an AI QA team. You give it an app URL, test login and requirements. It **explores the app like a user**, maps the journeys, writes **positive, negative and edge-case scenarios**, generates **reusable Playwright UI and API tests** (they run with plain `npx playwright test`, no AI), runs them with full evidence, **classifies every failure** (backend / frontend / script / environment / test data) with a root cause and a confidence level, and raises **Jira tickets** (or drafts) with that evidence.

Reference docs in `docs/`:
- `docs/QA_MUST_HAVE_CHECKLIST.md`: acceptance criteria for each story (the source of truth for "done")
- `docs/agentic-qa-flow.svg`: the flow chart
- `docs/coworker-notes.md`: explorer loop design (LLM + accessibility snapshot)
- `target-app/`: the demo app we test against, with planted bugs

Where `docs/coworker-notes.md` disagrees with this file, **this file wins**. In particular: Node/TypeScript, not Python, and Supabase, not SQLite or JSON files. Its explorer loop idea (LLM + accessibility snapshot + tool calls + step budget) and Jira dry-run mode **are adopted**.

## 2. Architecture (do not add services)
```
web/  React + TS + Vite ──supabase-js──►  Supabase (Postgres · Realtime · Storage · Vault · Auth)
                                               ▲
runner/  Node + TS (local process) ──service-role key──┘
  polls `jobs` → orchestrator → agents → Playwright + Claude API + Jira REST + simple-git
  writes generated tests to  runner/generated-tests/<project-slug>/
target-app/  School Onboarding demo (node server.js, port 4000, logs/app.log)
```
- **No custom web backend.** The web app talks only to Supabase. All heavy work happens in the **runner**, because Playwright needs a real browser and Edge Functions can't run one.
- Web → runner communication: **insert a row in `jobs`**. Runner → web: **rows in `agent_events` (Realtime)** plus result tables.
- Monorepo with npm workspaces: `web`, `runner`, `shared` (types + zod schemas used by both).

## 3. Stack and packages
| Part | Use |
|---|---|
| web | vite, react, typescript, tailwindcss, shadcn/ui, @supabase/supabase-js, react-router-dom, @tanstack/react-query, reactflow (app map), recharts, sonner (toasts), prism-react-renderer or react-syntax-highlighter (code) |
| runner | typescript, tsx, @supabase/supabase-js, @anthropic-ai/sdk, playwright, @playwright/test, zod, simple-git, dotenv, p-limit |
| shared | zod |
| LLM | **Provider-neutral**: the user picks provider, model and key on the AI model page (`llm_configs` + Vault, migration 002). Agents only use `llmJson` / `llmToolLoop` from `runner/src/llm.ts`; provider code lives in `runner/src/llm/` (Claude SDK, or one OpenAI-compatible client for OpenAI, xAI, Groq, Gemini, OpenRouter and custom servers). With nothing selected: `ANTHROPIC_API_KEY` + `LLM_MODEL` (default `claude-sonnet-5-5`). For Claude code use the Claude API skill for SDK details: tool use, structured JSON, prompt caching on the system prompt and requirements. |

## 4. Environment (`.env`, never committed; keep `.env.example` up to date)
```
SUPABASE_URL= SUPABASE_ANON_KEY= SUPABASE_SERVICE_ROLE_KEY=
VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY=
ANTHROPIC_API_KEY= LLM_MODEL=claude-sonnet-5-5
TARGET_APP_LOG_PATH=../target-app/logs/app.log
TEST_SECOND_USER= TEST_SECOND_PASSWORD=
JIRA_BASE_URL= JIRA_EMAIL= JIRA_API_TOKEN= JIRA_PROJECT_KEY= JIRA_DRY_RUN=true
GIT_COMMIT_ENABLED=true
```

## 5. Data model (Supabase, `supabase/migrations/001_init.sql`)
| Table | Columns (key ones) |
|---|---|
| projects | id uuid, name, slug, base_url, login_url, login_user, secret_id uuid (Vault), requirements_md, allowed_paths text[], blocked_words text[], jira_auto_create bool, status, created_at |
| jobs | id, project_id, type (`preflight`·`explore`·`plan`·`generate`·`run`·`send_ticket`), payload jsonb, status (`queued`·`running`·`done`·`failed`), error, created_at, started_at, finished_at |
| agent_events | id, project_id, job_id, agent, level (`info`·`warn`·`error`·`success`), message, data jsonb, created_at. **Realtime enabled.** |
| requirements | id, project_id, code (R1…), title, expected_behaviour, found bool, notes |
| app_maps | project_id (pk), screens jsonb, journeys jsonb, api_calls jsonb, updated_at |
| scenarios | id, project_id, requirement_code, journey, type (`positive`·`negative`·`edge`), title, steps jsonb, expected, test_data jsonb, status (`draft`·`approved`·`rejected`), review_comment |
| scripts | id, project_id, scenario_id, kind (`ui`·`api`), file_path, code, branch |
| runs | id, project_id, status, started_at, finished_at, summary jsonb {passed, failed, total} |
| results | id, run_id, scenario_id, kind (`ui`·`api`), status (`passed`·`failed`·`skipped`), duration_ms, error_message, correlation_id, evidence jsonb {screenshot, video, trace, har, console} (Storage paths) |
| failures | id, result_id, run_id, scenario_id, category (`backend_defect`·`frontend_defect`·`script_issue`·`environment_issue`·`test_data_issue`), explanation, confidence numeric, evidence_quotes jsonb, needs_review bool |
| tickets | id, failure_id, fingerprint, jira_key, status (`draft`·`created`·`commented`), payload jsonb |

- Storage bucket `evidence` (private): `evidence/<run_id>/<result_id>/<file>`.
- Credentials: `create_project_secret(secret text) returns uuid` (security definer → `vault.create_secret`). The runner reads them via `get_project_secret(project_id)`, which **only the service role** may execute. **Passwords never go in a table column, a log, an event or a prompt.**
- Auth: Supabase email+password with one demo QA user. RLS: `authenticated` users get full access to all tables (single-team prototype).

## 6. Agent pipeline (runner)
`preflight → reader → explorer → planner → [human approval in UI] → generator → executor → analyst → reporter`
- **Preflight (US-01 AC2):** GET base_url, then log in with Playwright using the stored credentials. On failure, report *which* part failed.
- **Requirements Reader:** LLM turns `requirements_md` into rows in `requirements` (R1…).
- **Explorer (US-02):** log in **with code** (not the LLM), then an **LLM tool loop** (`click`, `fill`, `select`, `upload`, `goto`, `back`, `done`) driven by Playwright `ariaSnapshot()` of the page, plus the URL and the latest API calls. Step budget 40, visited-state set, 3-minute cap. Record screens, forms and fields, and API calls (`page.on('response')` for `/api/`: method, path, status, request/response shape). Every action goes through `guard()` (allowed paths, blocked words; never submit outside scope). At the end, the LLM names the journeys (e.g. *Login → Schools → Add School → Upload Students*) and marks requirements `found=false` if they were not reached.
- **Planner (US-03):** LLM(requirements + app map) → zod-validated scenarios, at least one positive, negative and edge per journey, each with `requirement_code`. Retry once on schema failure.
- **Generator (US-04/05):** handwritten base files (`playwright.config.ts`, `fixtures.ts`, `global-setup.ts` for login → storageState, credentials from env) plus LLM-written `pages/*.page.ts`, `tests/ui/*.spec.ts`, `tests/api/*.api.spec.ts`, `data/*.json`. Locator priority: `getByRole` > `getByLabel` > `getByTestId` > text. **No CSS/XPath.** Validate with `tsc --noEmit`, then run once. **Only** locator/compile errors trigger a regenerate (max 1); assertion failures caused by app behaviour are kept, because they are real findings. Commit to branch `qagent/<run-id>` when `GIT_COMMIT_ENABLED`.
- **Executor (US-06):** `npx playwright test --reporter=json` in the project folder (child process). Config: `trace:'on'`, `video:'retain-on-failure'`, `screenshot:'only-on-failure'`, HAR per test, console captured by fixture. Each test sets a unique `x-correlation-id` header (fixture) and stores it in an annotation. **Mask** passwords, tokens, cookies and `Authorization` headers, emails and student names before upload.
- **Analyst (US-07):** **rules first**, then the LLM explains:

| Signal | Category |
|---|---|
| UI fails **and** API fails with 5xx, or a log `level:error` with the same correlation id | backend_defect |
| API passes, UI fails with wrong data or console errors | frontend_defect |
| Locator not found / strict-mode violation / timeout waiting for an element, while the app's API is healthy | script_issue |
| ECONNREFUSED, DNS, 502/503/504, navigation timeout | environment_issue |
| 401 expired session, "already exists" on setup, missing seed data | test_data_issue |

  It quotes log lines and the stack trace (from `TARGET_APP_LOG_PATH`, matched by correlation id, falling back to ±5 s). It returns `{category, explanation, confidence, evidence_quotes}`. **confidence < 0.6 → needs_review = true.**
- **Reporter (US-08):** only for backend or frontend defects. Fingerprint = sha1(scenario_id + category + normalised error). Search Jira by label `qagent-<fingerprint>`: if an open issue matches, add a comment; otherwise create one. If `jira_auto_create=false`, save a draft and wait for "Approve & send" (job `send_ticket`). `JIRA_DRY_RUN=true` saves the payload only.

## 7. Web app pages
Login → Projects list → **Project page** with tabs: Overview (status, "Check connection", "Start exploration") · Live log (Realtime) · App map (React Flow + requirements found / not found) · Scenarios (approve / edit / reject, coverage) · Scripts (code viewer, branch) · Runs (results, UI and API side by side) · Failures (category badge, confidence bar, explanation, quoted logs, evidence viewer) · Tickets (drafts, approve & send, Jira links).
Style: modern SaaS dark sidebar layout; every async state has loading, empty, error and success states.

## 8. Demo target (`target-app/`)
`node server.js` → http://localhost:4000. Admin `admin@school.test` / Teacher `teacher@school.test`; passwords are in target-app/README.md (test data only, enter them in the project form, never hardcode).
Planted: **duplicate student_id CSV → 500 + stack trace in logs/app.log** (backend defect). **`BREAK_UI=1` renames "Create school" → "Save school"** (script issue). **R9 PDF export not built** (requirement not found). `BUG_DUPLICATES=0` = fixed build. `POST /api/reset` = reset data.

## 9. Definition of done (from the problem statement)
1. US-01…US-08 meet their acceptance criteria live.
2. The agent finds the school onboarding workflow **without being told the steps**.
3. **At least 5 generated scenarios run as Playwright scripts from the CLI without the agent.**
4. The planted backend bug is classified `backend_defect`, and the broken selector `script_issue`.
5. A Jira ticket or draft is created with steps, evidence and root cause.
6. A README covers architecture, setup and how to onboard a new app.

## 10. Rules for Claude Code in this repo
- Build **only the task you are given**. Don't start nice-to-haves (US-09 regression compare, US-10 parallel view, US-11 healer, US-12 approvals) unless told to.
- Keep the app runnable after every task. Finish with: typecheck passes, the feature verified by hand, and a short summary of what works and what doesn't.
- Shared types live in `shared/src/schemas.ts` (zod). Don't redefine them in web or runner.
- Prefer simple code over abstractions: no DI frameworks, no queues, no extra services.
- Never log secrets. All runner logging goes through `emit(agent, level, message, data)`, which masks secrets.
- Only run against `target-app` or staging URLs. Never production.
- Update §11 below when a task completes.

## 11. Progress
| Task | Status | Notes |
|---|---|---|
| T0 Bootstrap | ✅ | **pnpm** workspaces (not npm): web (Vite 8 + React 19 + Tailwind v4 + shadcn nova, dark shell), runner (tsx, env check), shared (zod schemas for all §5 tables). `pnpm typecheck` passes; Playwright chromium installed; web + runner read the root `.env`. |
| T1 Supabase | ✅ | `supabase/migrations/001_init.sql` applied (tables, RLS authenticated-only, Realtime, private `evidence` bucket, Vault RPCs). `runner/src/db.ts` service-role client; `pnpm db:check` passes (event round trip, Vault round trip, anon denied). |
| R1 Runner core + preflight | ✅ | Job loop (2 s poll, atomic claim, stale jobs failed on start), `emit()` with masking, `guard()`, Vault secret read, `llm.ts` (structured JSON + tool loop, cached system prompt, refusal fallback; untested until ANTHROPIC_API_KEY is set). Preflight verified: good login → ready; wrong password → "Login rejected: Invalid email or password"; down URL → "URL unreachable: ECONNREFUSED". Root package.json no longer `type: module` (it broke target-app). |
| W1 Projects + live log | ✅ | Login, protected routes, projects list, New project form (password goes only to Vault RPC), project page tabs, Overview (Check connection / Start exploration gated on `ready`), Realtime live log. Verified in a browser with good and bad passwords. `explore` jobs fail with "not implemented yet" until R2. |
| R2 Reader + Explorer | ✅ | Run with real Claude on an outside app (Springfield School Portal): 22 steps, 4 screens, 2 journeys. A failed exploration resumes from `runner/.cache/explore-<project>.json`; unchanged requirements are not read again. The agent now writes its own upload files; that part has only run with scripted replies. The target-app bug where the Add school form never sent `name` is fixed (restart target-app to pick it up). |
| R3 Planner | ✅ | Works from the saved map ("Write scenarios"), so a retry never explores again. Real Claude: 13 scenarios for Springfield. Rewriting a rejected scenario was checked with scripted replies only. |
| R4 Generator | ✅ | Page objects once per map, then one AI call per scenario, saved at once, so a retry writes only what is missing. Checks: `code-check.ts`, tsc, one trial run, max 1 correction. Commits to `qagent/<slug>-<id>` without switching branch. Real Claude: 13 of 13 Springfield scenarios. Teacher tests are skipped without `TEST_SECOND_USER` / `TEST_SECOND_PASSWORD`. |
| R5 Executor | ✅ | `run` job → Playwright child process → masked evidence uploaded. Verified with the hand-written sample (`pnpm seed:sample`, needs `DEMO_TEST_PASSWORD`): 13 tests, 10 pass, 3 fail as expected. Screenshots, videos and trace page snapshots are not pixel-masked. API tests use the cookie session only. |
| R6 Analyst | ✅ | Rules verified: duplicate CSV → backend_defect, `BREAK_UI=1` → script_issue, app down → environment_issue. Real Claude explained 5 Springfield failures, 2 flagged for review. |
| R7 Reporter | 🟡 | Drafts, de-duplication, create and comment verified against a local Jira stand-in. Real Jira untested. |
| Stop button | ✅ | Every tab shows the active job with **Stop**. The web app marks the job `failed` ("Stopped by the user"); `runner/src/stop.ts` sees it within 1.5 s and closes the browser, kills the Playwright process tree or aborts the LLM call. Verified for preflight, explore (hanging LLM stand-in) and run. |
| AI model page | 🟡 | Choose provider, model and key at `/ai-model`. **Needs `supabase/migrations/002_llm_configs.sql` applied by hand**; without it the runner uses the `.env` key. Save and test is handled by the runner between jobs (`llm_configs.check_status`, not a `jobs` row, because it belongs to no project). Verified: SQL in a local Postgres with a stand-in Vault, a full exploration over a scripted OpenAI-style server, the page in a browser with mocked data, and that all provider addresses answer. Real use so far is the `.env` Claude key only; no other provider has been tried with a real key. |
| W2–W7 Result tabs | ✅ | App map, Scenarios, Scripts, Runs, Failures, Tickets, plus Overview stepper and KPIs. Verified in a browser with the sample project. Write scenarios, Generate and Run were used for real on Springfield. |
| Optional login + instructions | ✅ | "The app needs a login" switch on New project. Off = public site: `login_url` and `login_user` are saved as `""` (no migration needed), no Vault secret; preflight only checks the URL, the explorer starts at the base URL, generated tests need only `BASE_URL`. The requirements box also takes plain instructions ("Test the search: …"); the reader turns each asked check into R1, R2, … and keeps the given steps. Checked without AI: form validation, guard, preflight on a temporary project, one generated test run without login. A full exploration of a public site with a real model is not done yet. |

The sample project's scenarios and tests are hand-written, so it does not count for §9.3. The Springfield project does: 13 generated scenarios, 25 test files, run with `npx playwright test` (17 passed, 5 failed, 3 skipped).
