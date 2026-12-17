# QAgent: Must-have build checklist (US-01 → US-08)

The flow chart is in `agentic-qa-flow.html` (preview) and `agentic-qa-flow.excalidraw` (editable at excalidraw.com).
The stack is a **React web app + Supabase**, plus one small **Node runner** for the agents. The runner is required because Playwright needs a real browser, which Supabase Edge Functions can't run.

---

## Step 0: Foundation (2:00–2:30, everyone)

### Repo layout
```
qagent/
├─ web/          React + TS + Vite + Tailwind + shadcn/ui + React Flow (app map) + Recharts
├─ runner/       Node + TS: orchestrator + agents + Playwright + LLM client + Jira client
│  └─ generated-tests/   ← output of US-04/05 (a normal Playwright project, runs without AI)
├─ target-app/   School Onboarding demo app with planted bugs (only if organisers don't give one)
└─ supabase/     migrations.sql
```

### Supabase tables (one migration)
| Table | Key columns |
|---|---|
| `projects` | id, name, base_url, login_user, `secret_id` (Vault ref for password), requirements_md, allowed_paths[], blocked_words[], jira_auto_create bool |
| `jobs` | id, project_id, type (`preflight`/`explore`/`plan`/`generate`/`run`), status (`queued`/`running`/`done`/`failed`), error |
| `agent_events` | id, project_id, job_id, agent, level, message, created_at → **Realtime ON** |
| `requirements` | id, project_id, code (R1…), title, expected_behaviour, found bool |
| `app_maps` | project_id, screens jsonb, journeys jsonb, api_calls jsonb |
| `scenarios` | id, project_id, requirement_id, journey, type (positive/negative/edge), steps jsonb, expected, status (draft/approved/rejected) |
| `scripts` | id, scenario_id, kind (ui/api), file_path, code |
| `runs` / `results` | run: id, project_id, started_at; result: run_id, scenario_id, kind, status, duration, error, evidence jsonb (storage paths) |
| `failures` | result_id, category, explanation, confidence, evidence_quotes jsonb, needs_review bool |
| `tickets` | failure_id, fingerprint, jira_key, status (draft/created/commented) |

Storage bucket: `evidence/` (private).
Runner uses the **service-role key**. The web app uses the **anon key** with simple RLS (signed-in users only).

### Done when
The runner inserts an `agent_events` row and it appears live in the React page.

---

## US-01: Set up a project (3 pts)
| Layer | Build |
|---|---|
| React | "New project" form: URL, test username/password, requirements (paste Markdown or upload .md/.txt), allowed paths, blocked words, Jira auto-create toggle. Project page with a "Check connection" status. |
| Supabase | Insert `projects`. Store the password with `vault.create_secret()` through an RPC, so it's never in a plain column and never returned to the browser. |
| Runner | `preflight` job: open URL (HTTP status) → Playwright login → result written to `jobs`. |

**Done when (acceptance criteria):**
- ☐ AC1: Project saved; password encrypted and never logged (logger masks it).
- ☐ AC2: Bad URL or wrong password → UI shows *what* failed; exploration button stays disabled.
- ☐ AC3: Allowed paths and blocked words are enforced by one `guard()` function that every click and navigation goes through.

## US-02: Explore like a user (8 pts) ★ highest risk, start first
| Layer | Build |
|---|---|
| Runner | **Requirements Reader:** LLM turns the requirements text into a `requirements` list. **Explorer:** log in → BFS over same-origin links/menus/buttons (max 20 screens, 3-minute cap). For each screen, record URL, title, forms and fields (label, type, required). `page.on('request')` records API calls (method, path, status, body shape). Forms are filled with realistic data (LLM or faker) and submitted only if `guard()` allows. The LLM then groups screens into named journeys. |
| Supabase | `app_maps`, `requirements.found`, live `agent_events`. |
| React | Live log panel (Realtime). **App map** in React Flow (screens = nodes, journeys = coloured paths). "Not found" requirements list. |

**Done when:**
- ☐ AC1: The agent logs in by itself and records screens, fields and API calls.
- ☐ AC2: The map shows **Login → Schools → Add School → Upload Students** *without being told* (a Definition of Done item).
- ☐ AC3: Forms are filled with realistic data and submitted only within scope.
- ☐ AC4: Requirements that couldn't be reached are flagged "not found".

## US-03: Generate scenarios (5 pts)
| Layer | Build |
|---|---|
| Runner | Planner: LLM(requirements + app map) → JSON scenarios `{requirementId, journey, type, steps[], expected}`, validated against a JSON schema and retried once if invalid. |
| React | Scenario table grouped by journey. Each row shows a requirement tag, type badge, editable steps and expected result, plus Approve / Reject (with comment). A **coverage view** marks each requirement covered ✓ or not ✗. |

**Done when:**
- ☐ AC1: Every journey has positive, negative and edge scenarios. For school onboarding, expect cases like S1–S7.
- ☐ AC2: Each scenario shows its requirement.
- ☐ AC3: Only approved scenarios go to script generation.
- ☐ AC4: The coverage view works.

## US-04: Generate Playwright scripts (8 pts)
| Layer | Build |
|---|---|
| Runner | Generator: the LLM fills **our templates** rather than writing free-form code. Output: `pages/*.page.ts` (page objects), `data/*.json` (test data), `tests/*.spec.ts`. The prompt requires `getByRole` / `getByLabel` / `getByTestId` locators and bans CSS/XPath unless there is no alternative. Then run `npx tsc --noEmit`; if it fails, feed the error back and retry once. Commit to branch `qagent/<run-id>` with simple-git. |
| React | Code viewer per scenario (read-only, syntax highlighted) and a "Saved to branch …" badge. |

**Done when:**
- ☐ AC1: Page object pattern used, with data separate from steps.
- ☐ AC2: **`npx playwright test` passes for at least 5 scenarios in a plain terminal with no AI** (a Definition of Done item, so rehearse it).
- ☐ AC3: Stable locators preferred.
- ☐ AC4: Committed to a branch.

## US-05: Generate and run API tests (5 pts)
| Layer | Build |
|---|---|
| Runner | For each scenario, use the API calls recorded by the Explorer to generate `tests/api/*.spec.ts` with Playwright `request`: checks for status code, response shape (keys and types) and key values. Request, response and timing are saved on failure. |
| React | API result shown next to the UI result for the same scenario. |

**Done when:**
- ☐ AC1: API tests are generated from recorded calls (e.g. `POST /api/schools`).
- ☐ AC3: Failed calls keep request, response and timing.
- ☐ AC2 (OpenAPI): only if time allows. Say so honestly if we skip it.

## US-06: Capture evidence (3 pts)
| Layer | Build |
|---|---|
| Runner | `playwright.config.ts`: `trace:'on'`, `video:'retain-on-failure'`, `screenshot:'only-on-failure'`; a context with `recordHar`; collect `page.on('console')`. Add an `x-correlation-id` header on every request through `extraHTTPHeaders`. After the run, **mask** before upload with regex for passwords, `Authorization`/token headers, emails and student names. Then upload to `evidence/` and save the paths in `results.evidence`. |
| React | Failure detail page: screenshot, video player, console log, HAR request list, "Download trace" button. |

**Done when:**
- ☐ AC1: A failed test has HAR, console, screenshot, video and trace attached.
- ☐ AC2: Tokens, passwords and personal fields are masked.

## US-07: Analyse failures (8 pts) ★ the "wow" moment
| Layer | Build |
|---|---|
| Runner | **Rules first, LLM second.** The rules use the spec's classification table. If the API test also fails, or there's a 5xx and a server log error, it's a backend defect. If the API passes but the UI fails, or there are console errors, it's a frontend defect. A selector or timeout where the app is OK on a re-check is a script issue. 502/503, DNS or timeout errors are environment issues. "Already exists" or an expired login is a test data issue. Then read the **server log** lines with the same correlation id or a ±5 s window. The LLM writes a plain-language explanation, quotes the log or stack trace, and gives a confidence score. **Confidence < 0.6 → `needs_review`.** |
| React | Failure card: category badge, confidence bar, explanation, quoted log lines, UI and API results side by side. A "Needs review" filter. |

**Done when:**
- ☐ AC1: UI, API, network and logs are compared for the same time window.
- ☐ AC2: Category, explanation and confidence are shown.
- ☐ AC3: Server log lines and the stack trace are quoted.
- ☐ AC4: Low confidence shows "needs review".
- ☐ Definition of Done: the **planted backend bug → backend defect**, and the **renamed button → script issue**.

## US-08: Raise Jira bugs (3 pts)
| Layer | Build |
|---|---|
| Runner | For backend or frontend defects, build a ticket with title, steps to reproduce, expected, actual, root cause, severity and attachments. Fingerprint = hash(scenario + category + error signature), stored as a Jira label. JQL search on the label: if an open match exists, add a comment; otherwise create a new issue. If auto-create is off, save it to `tickets` as a draft. |
| React | Tickets page: drafts with an "Approve & send" button, and created tickets with a link to the Jira key. |

**Done when:**
- ☐ AC1: The ticket has every field plus the evidence.
- ☐ AC2: A repeat failure adds a comment instead of a duplicate.
- ☐ AC3: With auto-create off, drafts wait for approval.
- If Jira access isn't ready by 4:30, drafts in Supabase still meet the Definition of Done ("ticket *or draft*").

---

## Target app (only if organisers don't provide one), about 45 minutes, Dev D
A small Express server plus static HTML. It has a login, **Schools** list, **Add School** form (name, code, email, all required) and **Upload Students** (CSV: student_id, name, grade).
- **Planted backend bug:** duplicate `student_id` in the CSV → `500`, and a stack trace written to `logs/app.log` with the correlation id.
- **Planted selector break:** env flag `BREAK_UI=1` renames the "Add School" button's test id or label.
- Non-admin user → 403 page (for scenario S7).

## Build order and owners
| Time | Dev A (runner) | Dev B (AI prompts) | Dev C (React) | Dev D |
|---|---|---|---|---|
| 2:00–2:30 | runner skeleton, job polling, events | LLM client + JSON schema helper | Vite app, Supabase client, live log | migration SQL, target app start |
| 2:30–3:30 | preflight + Explorer | Reader + Planner prompts | Project form, app map | target app + bugs |
| 3:30–4:30 | Executor + evidence upload | Generator templates + API tests | scenarios review, coverage, code viewer | Jira client, git commit |
| 4:30–5:15 | Analyst rules + log reader | Analyst explanation + confidence | results + failure detail + tickets page | Healer (nice to have), README |
| 5:15–5:40 | **Freeze**: full demo dry run, fix bugs | | | record backup video |
| 5:40–6:00 | rehearse the 7-minute demo script | | | |

**Checkpoints:**
- **3:30:** the app map shows the school journey.
- **4:30:** 5 scenarios pass from the CLI.
- **5:15:** both planted failures are classified correctly, and a ticket or draft exists.

**If behind, cut in this order:** OpenAPI (US-05 AC2) → video → git commit → LLM journey naming (fall back to URL paths) → Jira API (keep drafts). **Never cut US-07.**
