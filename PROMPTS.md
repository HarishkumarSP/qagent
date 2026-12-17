# QAgent: Claude Code task prompts (Must-haves US-01 → US-08)

## How to use these
1. Create the repo folder, copy in everything from this kickoff pack (`CLAUDE.md`, `docs/`, `target-app/`), `git init`, commit.
2. Open Claude Code **in the repo root**. `CLAUDE.md` loads automatically, so each prompt can stay short.
3. Do **one task per session**. When a task is done and verified: commit → `/clear` → paste the next prompt.
4. For the bigger tasks (marked 🧠), press **Shift+Tab to switch to plan mode** first, check the plan, then let it build.
5. Keep `node target-app/server.js` running in a separate terminal the whole time.
6. If a task overruns its time box by more than 15 minutes, ask Claude to **cut scope to the acceptance criteria** and move on.

## Split (dependency graph)
```
T0 Bootstrap ─► T1 Supabase ─┬─► R1 Runner core+preflight ─► R2 Explorer 🧠 ─► R3 Planner ─► R4 Generator 🧠 ─► R5 Executor 🧠 ─► R6 Analyst 🧠 ─► R7 Reporter
                             └─► W1 Projects+Live log ─► W2 App map ─► W3 Scenarios ─► W4 Scripts ─► W5 Runs ─► W6 Failures ─► W7 Tickets
                                                                                                                               └─► F1 Demo hardening + README
```
- **Solo:** go top to bottom in this order: T0, T1, R1, W1, R2, W2, R3, W3, R4, W4, R5, W5, R6, W6, R7, W7, F1.
- **2+ people:** after T0+T1 (everyone together, ~30 min), **Person A takes the R-track** and **Person B the W-track**, each on their own branch (`git worktree add ../qagent-web -b web`). Merge to `main` at every checkpoint. They only share `shared/src/schemas.ts`; make changes there in small, early commits.
- **Person C (if you have one):** owns `target-app/`, the Jira sandbox, the README, the pitch deck and demo rehearsal, and takes R7 + W7.

| Checkpoint | Must be true |
|---|---|
| **3:00** | T0, T1, R1, W1: project saved, preflight result shows live in the UI |
| **3:45** | R2, W2: app map shows Login → Schools → Add School → Upload Students; R9 "not found" |
| **4:30** | R3, R4, W3, W4: approved scenarios become 5+ tests that run with `npx playwright test` |
| **5:15** | R5, R6, W5, W6: both planted failures classified correctly with evidence |
| **5:40** | R7, W7, F1: ticket/draft created; freeze; README; backup video |

---

## T0: Bootstrap the monorepo (2:00–2:15)
```
Read CLAUDE.md. Task T0: bootstrap the monorepo. Build nothing beyond this.

Create npm workspaces: web/ (Vite React TS + Tailwind + shadcn/ui init, react-router-dom, @tanstack/react-query, sonner, @supabase/supabase-js),
runner/ (TS run with tsx; deps: @supabase/supabase-js, @anthropic-ai/sdk, playwright, @playwright/test, zod, simple-git, dotenv, p-limit),
shared/ (zod; export from src/schemas.ts; consumed by web and runner as a workspace package).
Root scripts: "dev:web", "dev:runner" (tsx watch runner/src/index.ts), "typecheck" (all workspaces).
Add .env.example exactly as in CLAUDE.md §4, plus .gitignore (.env, node_modules, runner/generated-tests/**/test-results, logs).
In shared/src/schemas.ts define zod schemas + inferred types for every table in CLAUDE.md §5 and for: AppMap {screens[], journeys[], apiCalls[]}, Scenario, AnalystVerdict, TicketPayload.
Web: a placeholder dark SaaS layout (sidebar "QAgent", main area) and a Supabase client from VITE_ env.
Runner: src/index.ts that loads .env and prints "runner ready".
Done when: `npm install` works, `npm run typecheck` passes, web dev server shows the layout, runner prints ready. Install Playwright chromium.
```

## T1: Supabase schema, Vault, Realtime (2:15–2:35)
```
Read CLAUDE.md. Task T1: Supabase setup only.
Write supabase/migrations/001_init.sql implementing CLAUDE.md §5 exactly: all tables with FKs and sensible defaults, enums as text + check constraints,
RLS on every table with "authenticated full access", Realtime publication for agent_events, jobs, scenarios, results, failures, tickets,
storage bucket 'evidence' (private, authenticated read), and Vault RPCs create_project_secret(secret text) returns uuid (security definer, callable by authenticated)
and get_project_secret(p_project_id uuid) returns text (security definer, EXECUTE granted ONLY to service_role).
Give me the exact steps to apply it (Supabase SQL editor paste is fine) and to create one demo QA user.
Then add runner/src/db.ts (service-role client) and web/src/lib/supabase.ts (anon client + auth).
Done when: the SQL applies cleanly with no errors, and a test script `npm run -w runner db:check` inserts an agent_events row and reads it back.
```

## R1: Runner core + preflight, US-01 AC2/AC3 (2:35–3:00)
```
Read CLAUDE.md. Task R1: runner core + preflight job.
Build in runner/src:
- jobs.ts: poll `jobs` every 2s, atomically claim one queued job (update ... where status='queued' returning), set running/done/failed + timestamps, never crash the loop.
- events.ts: emit(projectId, jobId, agent, level, message, data?) → insert agent_events; masks passwords/tokens/cookies/Authorization/emails via mask.ts.
- llm.ts: one helper `llmJson<T>(schema: ZodSchema, system, user)` using @anthropic-ai/sdk with LLM_MODEL, prompt caching on the system prompt, parse + zod-validate, retry once with the validation error; also `llmTools()` for tool loops. Log token usage per call to agent_events data.
- guard.ts: isAllowed(url, actionText, project) enforcing allowed_paths and blocked_words.
- secrets.ts: getProjectPassword(projectId) via rpc get_project_secret.
- agents/preflight.ts: GET base_url (status), then Playwright login at login_url with login_user + password (fill by label Email/Password or first email/password inputs, click submit, wait for URL change); emit clear success or which step failed (unreachable / login rejected). Update projects.status = 'ready' | 'preflight_failed'.
- orchestrator.ts: route job.type → agent. After preflight succeeds, do nothing more yet.
Done when: inserting a preflight job for a project pointing at http://localhost:4000 shows events "URL reachable", "Login OK" and a wrong password shows "Login rejected".
```

## W1: Projects + live log, US-01 UI (2:35–3:00)
```
Read CLAUDE.md. Task W1: web app shell, auth and projects (US-01).
- Login page (Supabase email/password), protected routes.
- Projects list + "New project" form: name, base URL, login URL, test username, test password (sent ONLY through rpc create_project_secret; store returned secret_id), requirements (textarea + upload .md/.txt that fills the textarea), allowed paths (chips), blocked words (chips, default "Delete"), Jira auto-create toggle. zod validation with field errors.
- Project page with tabs per CLAUDE.md §7; only Overview and Live log functional now; others show an empty state "Available after exploration".
- Overview: status badge, "Check connection" (inserts preflight job), "Start exploration" button disabled unless status='ready'.
- Live log: Realtime subscription to agent_events for the project, newest at bottom, auto-scroll, colour by level, agent name chip, timestamp.
Done when: I can create the School Onboarding project, click Check connection, and watch preflight events stream live. Password never appears in network responses or UI.
```

## R2 🧠: Requirements Reader + Explorer, US-02 (3:00–3:45)
```
Read CLAUDE.md and docs/coworker-notes.md (explorer loop design). Task R2: job 'explore' = Requirements Reader then Explorer. Use plan mode first.
1) reader.ts: llmJson → [{code,title,expected_behaviour}] from requirements_md; replace rows in `requirements`.
2) explorer.ts:
 - Log in with code (reuse preflight login), keep the context (storageState) for later.
 - Network capture: page.on('response') for same-origin '/api/' → {method, path (ids normalised to :id), status, requestKeys, responseKeys}; dedupe.
 - LLM tool loop (llmTools): tools click{role,name}, fill{label,value}, select{label,value}, upload{label, fixture: one of target-app/fixtures/*}, goto{path}, back{}, done{summary}.
   Each turn send: URL, title, page.locator('body').ariaSnapshot() (truncate 6k chars), visited screens list, last 5 API calls, the requirements list, and the goal:
   "explore every feature in the requirements like a real user; fill forms with realistic test data; submit only within scope".
 - Every action passes guard() first; blocked → tell the model it is blocked. Tool errors go back to the model as tool_result text, not exceptions.
 - Budget: 40 steps or 3 minutes. Track screens by normalised URL+title; record forms/fields (label, type, required) per screen.
 - emit() one human-readable event per step ("Clicked 'Add school' → /schools/new").
 - At the end: llmJson → journeys [{name, steps:[screen names]}] and requirement coverage {code, found, notes}; save app_maps + requirements.found; emit summary.
 - Then auto-queue a 'plan' job.
Done when: against target-app it discovers Login → Schools → Add School → Upload Students without hints, records POST /api/schools and POST /api/schools/:id/students, and marks R9 (PDF export) found=false.
```

## W2: App map view, US-02 UI (3:00–3:45)
```
Read CLAUDE.md. Task W2: App map tab.
- Load app_maps for the project (Realtime refresh). Render with reactflow: screens as nodes (title + path + form count), edges from journeys, each journey a distinct colour, legend to toggle journeys; auto-layout left→right (dagre).
- Side panel on node click: fields table and API calls seen on that screen.
- "Requirements" panel: each requirement with ✓ found / ⚠ not found + notes.
- "API calls" table: method, path, statuses seen.
- Empty/loading/error states. Overview tab gets a mini progress stepper: Preflight → Explore → Plan → Review → Generate → Run → Analyse → Report (derived from jobs).
Done when: after an exploration the map shows the school onboarding journey and R9 flagged not found. Seed a fake app_maps row to develop before R2 is merged.
```

## R3: Scenario Planner, US-03 (3:45–4:05)
```
Read CLAUDE.md. Task R3: job 'plan'.
planner.ts: llmJson(ScenarioList) from requirements + app_map. Rules for the prompt: for EACH journey at least one positive, one negative and one edge scenario; each has requirement_code, title, concrete steps (in user language referencing real labels from the map), expected result, test_data (use target-app/fixtures file names for uploads); cover validation, duplicates, file type/size, and role access (non-admin) where requirements imply them. Insert as status 'draft' (replace previous drafts). emit counts per type.
For a rejected scenario with review_comment, a 'plan' job with payload {scenarioId} regenerates only that scenario using the comment.
Done when: for target-app it produces scenarios equivalent to S1–S7 from the problem statement, each linked to R-codes.
```

## W3: Scenario review + coverage, US-03 UI (3:45–4:05)
```
Read CLAUDE.md. Task W3: Scenarios tab.
- Grouped by journey; each row: type badge (positive/negative/edge), requirement chip, title, expandable steps + expected (editable inline), Approve / Reject (reject requires a comment; then offer "Regenerate" which queues plan job with scenarioId).
- Bulk "Approve all", counters (draft/approved/rejected).
- Coverage view: matrix requirements × (approved scenario count) with ✓ / ✗, not-found requirements highlighted.
- "Generate tests" button enabled when ≥1 approved; inserts 'generate' job.
Done when: approving/rejecting persists, coverage updates live, only approved scenarios are listed under "Will be generated".
```

## R4 🧠: Script Generator, Playwright UI + API tests, US-04/US-05 (4:05–4:30)
```
Read CLAUDE.md. Task R4: job 'generate'. Use plan mode first.
Project folder: runner/generated-tests/<slug>/ (a standalone Playwright project with its own package.json + tsconfig).
Handwritten (NOT by LLM), from templates in runner/templates/:
 - playwright.config.ts (baseURL from env BASE_URL, trace on, video retain-on-failure, screenshot only-on-failure, retries 0, reporter json+html, globalSetup)
 - global-setup.ts (logs in with TEST_USER/TEST_PASSWORD env → storageState.json)
 - fixtures.ts: extends test with (a) unique x-correlation-id per test via page.setExtraHTTPHeaders + test.info().annotations, (b) console messages collected and attached, (c) HAR recording per test via context option.
 - api-fixtures.ts: request context logged in (POST /api/login), same correlation-id header.
LLM-generated per approved scenario: pages/<Screen>.page.ts (page objects; locator priority getByRole > getByLabel > getByTestId; never CSS/XPath), tests/ui/<id>.spec.ts, tests/api/<id>.api.spec.ts (status, response keys/types, key values, from app_map.apiCalls), data/<id>.json. Give the model one complete example file of each kind in the prompt.
Validation: tsc --noEmit then run each new test once. If it fails with a compile error or locator/timeout-before-any-API-call → regenerate that file once with the error. If it fails on an assertion about app behaviour → KEEP IT (real finding).
Save to `scripts` table; commit to branch qagent/<timestamp> with simple-git if GIT_COMMIT_ENABLED. Write a README.md in the folder: "npm i && BASE_URL=... TEST_USER=... TEST_PASSWORD=... npx playwright test".
Done when: ≥5 scenarios produce tests that run with plain `npx playwright test` in that folder with no AI involved, and the duplicate-CSV tests fail (UI + API) because of the planted bug.
```

## W4: Scripts viewer, US-04 UI (4:05–4:30)
```
Read CLAUDE.md. Task W4: Scripts tab.
List generated files grouped by scenario (UI + API side by side), syntax-highlighted read-only viewer, copy button, branch badge, and a "How to run without QAgent" card showing the CLI command. "Run tests" button inserts a 'run' job.
Done when: files appear live as the generate job writes them.
```

## R5 🧠: Executor + evidence, US-06 (4:30–4:55)
```
Read CLAUDE.md. Task R5: job 'run'. Use plan mode first.
- Create runs row; spawn `npx playwright test --reporter=json` in the generated folder with BASE_URL/TEST_USER/TEST_PASSWORD env; stream progress lines to emit().
- Parse the JSON report: per test → results row (scenario_id from file name, kind ui|api, status, duration, error message, correlation_id from annotation).
- Evidence: for failures upload screenshot, video, trace.zip, HAR, console log to Storage evidence/<run>/<result>/ ; BEFORE upload run mask.ts over text files (HAR, console, logs): passwords, tokens, cookies, Authorization, emails, student names (values of `name` fields in CSV payloads).
- runs.summary {total, passed, failed}; then auto-queue analysis for each failed result (call analyst directly in-process is fine).
Done when: a run produces results rows, failed ones have all 5 evidence files in Storage, and masked HAR contains no password or cookie values.
```

## W5: Runs + results, US-06 UI (4:30–4:55)
```
Read CLAUDE.md. Task W5: Runs tab.
Runs list (status, totals, duration, started). Run detail: table per scenario with UI result and API result side by side (pass/fail pills), click → evidence drawer: screenshot, video player, console log, HAR request list (method, url, status), "Download trace" (signed URL; mention trace.playwright.dev).
Live updates while running. Empty/loading/error states.
Done when: I can open a failed UI test and see its screenshot, video and console log.
```

## R6 🧠: Analyst / root cause, US-07 (4:55–5:15)
```
Read CLAUDE.md. Task R6: analyst.ts, called for every failed result.
1) Gather evidence: UI result + API result for the same scenario, failing requests from the HAR (method, url, status, body excerpt), console errors, error message, and log lines from TARGET_APP_LOG_PATH matching the correlation id (fallback: ±5s of the failure).
2) Rules first (CLAUDE.md §6 table) → preliminary category + rule_confidence. Special check for script_issue: if the error is locator-not-found/timeout, re-open the page and test whether an element with a similar role/name exists (e.g. button "Save school" vs "Create school") — if yes, script_issue with high confidence.
3) llmJson(AnalystVerdict): give rules result + evidence; ask for category, plain-language explanation for a QA engineer, confidence 0–1, evidence_quotes (exact log lines/stack frames/requests). If LLM disagrees with rules, lower confidence.
4) needs_review = confidence < 0.6. Save failures row; emit "Backend defect (0.92): CSV import throws UNIQUE constraint..."
5) If category is backend/frontend defect → call reporter (R7) when it exists; until then just emit.
Done when: duplicate-CSV failure → backend_defect quoting the stack trace from app.log; after restarting target-app with BREAK_UI=1 and rerunning, the add-school test → script_issue.
```

## W6: Failures view, US-07 UI (4:55–5:15)
```
Read CLAUDE.md. Task W6: Failures tab.
Cards per failure: category badge (colour per category), confidence bar, "Needs review" flag, explanation, evidence quotes in a monospace block (log lines/stack trace highlighted), UI vs API result summary, link to evidence drawer. Filters by category + needs review. Overview tab gets KPI tiles: tests run, pass rate, defects found, script issues, needs review.
Done when: both planted failures render with the right category and quotes.
```

## R7: Reporter / Jira, US-08 (5:15–5:30)
```
Read CLAUDE.md. Task R7: reporter.ts + job 'send_ticket'.
For backend/frontend defects: build TicketPayload (title "[QAgent] <scenario title> – <short cause>", steps to reproduce from scenario steps, expected, actual, root cause explanation, severity (backend 500 = High), evidence links (signed URLs), log excerpt). fingerprint = sha1(scenario_id + category + normalised error).
If JIRA_DRY_RUN=true → tickets row status 'draft' with payload only.
Else: JQL search labels = "qagent-<fp>" AND statusCategory != Done → if found add comment "Seen again in run X" (status 'commented') else create issue (type Bug, labels qagent + fp, description in Atlassian Document Format) and attach screenshot + trace; save jira_key.
If project.jira_auto_create=false → save as 'draft'; job 'send_ticket' {ticketId} sends it.
Done when: one draft/ticket exists for the duplicate-CSV bug, and a second run adds a comment instead of a duplicate (or, in dry-run, reuses the same fingerprint row).
```

## W7: Tickets view, US-08 UI (5:15–5:30)
```
Read CLAUDE.md. Task W7: Tickets tab.
List tickets: status pill (draft/created/commented), title, severity, linked failure, Jira key link (JIRA_BASE_URL/browse/KEY). Draft detail shows the full payload as it will appear in Jira; "Approve & send" inserts send_ticket job; toast on result.
Done when: I can open the draft for the duplicate-CSV bug and send it (or see dry-run state).
```

## F1: Demo hardening + README (5:30–5:40, then FREEZE)
```
Read CLAUDE.md. Task F1: demo readiness, no new features.
- Overview: one "Run full pipeline" button that queues preflight → explore → (auto plan) and shows the stepper; demo seed script `npm run seed:demo` that creates the School Onboarding project (reads password from .env DEMO_TEST_PASSWORD, never hardcoded) and resets target-app via POST /api/reset.
- Fix any console errors; every page has loading/empty/error states.
- Root README.md: what QAgent is, architecture diagram (docs/agentic-qa-flow.svg), setup (Supabase SQL, .env, npm run dev:web / dev:runner, target-app), how to onboard a new application (config only), how to run generated tests without QAgent, known limitations.
- Walk through the 7-minute demo script in the problem statement and list anything that fails.
Done when: a clean machine can follow the README; the demo script runs end to end twice.
```

---

## Later: Nice-to-haves (only after F1 passes)
| Story | Prompt starter |
|---|---|
| US-09 Regression compare | "Task N1: add run comparison: new failures, fixed, still failing, flaky (retries=1, pass-on-retry = flaky). Demo: restart target-app with BUG_DUPLICATES=0 and rerun." |
| US-11 Self-heal | "Task N2: for script_issue failures, healer.ts proposes a new locator from the current aria snapshot, patches the page object, reruns, commits to branch qagent/heal-<id> and records a diff shown in the Failures card." |
| US-10 Parallel UI+API view | Already partly covered by W5; add a 'likely frontend/backend' hint row. |
| US-12 Approval checkpoints | "Task N3: approval mode toggle; pause before generate/ticket/heal; reject comments feed the next attempt." |
| US-05 AC2 OpenAPI | "Task N4: accept an OpenAPI file; validate API responses against it." |

## Prompts for when things go wrong
- **Stuck or looping:** "Stop. Summarise what's failing in 3 lines, then propose the smallest change that meets the acceptance criterion."
- **Running behind:** "We have N minutes. Cut this task to only what the 'Done when' line needs; stub the rest with clear TODOs."
- **Before every commit:** "Run typecheck, list what you verified by hand and what you did not."
