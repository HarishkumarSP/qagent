// Shared zod schemas + inferred types for QAgent (CLAUDE.md §5).
// Web and runner both import from "@qagent/shared"; do not redefine these elsewhere.
import { z } from "zod";

// ---------- enums (string literals exactly as CLAUDE.md §5) ----------
export const JobType = z.enum(["preflight", "explore", "plan", "generate", "run", "send_ticket"]);
export const JobStatus = z.enum(["queued", "running", "done", "failed"]);
export const EventLevel = z.enum(["info", "warn", "error", "success"]);
export const ScenarioType = z.enum(["positive", "negative", "edge"]);
export const ScenarioStatus = z.enum(["draft", "approved", "rejected"]);
export const ScriptKind = z.enum(["ui", "api"]);
export const ResultStatus = z.enum(["passed", "failed", "skipped"]);
export const FailureCategory = z.enum([
  "backend_defect",
  "frontend_defect",
  "script_issue",
  "environment_issue",
  "test_data_issue",
]);
export const TicketStatus = z.enum(["draft", "created", "commented"]);

export type JobType = z.infer<typeof JobType>;
export type JobStatus = z.infer<typeof JobStatus>;
export type EventLevel = z.infer<typeof EventLevel>;
export type ScenarioType = z.infer<typeof ScenarioType>;
export type ScenarioStatus = z.infer<typeof ScenarioStatus>;
export type ScriptKind = z.infer<typeof ScriptKind>;
export type ResultStatus = z.infer<typeof ResultStatus>;
export type FailureCategory = z.infer<typeof FailureCategory>;
export type TicketStatus = z.infer<typeof TicketStatus>;

const id = z.string().uuid();
const ts = z.string(); // ISO timestamp as returned by Supabase
const json = z.record(z.string(), z.unknown());

// ---------- App map (stored in app_maps jsonb columns) ----------
export const FormField = z.object({
  label: z.string(),
  type: z.string(),
  required: z.boolean(),
});
export const Form = z.object({ fields: z.array(FormField) });
export const Screen = z.object({
  id: z.string(),
  url: z.string(),
  path: z.string(),
  title: z.string(),
  forms: z.array(Form),
});
export const Journey = z.object({
  name: z.string(),
  steps: z.array(z.string()),
});
export const ApiCall = z.object({
  method: z.string(),
  path: z.string(),
  statuses: z.array(z.number().int()),
  requestKeys: z.array(z.string()),
  responseKeys: z.array(z.string()),
  seenOn: z.array(z.string()).default([]), // screen paths the call was made from
});
export const AppMap = z.object({
  screens: z.array(Screen),
  journeys: z.array(Journey),
  apiCalls: z.array(ApiCall),
});
export type FormField = z.infer<typeof FormField>;
export type Form = z.infer<typeof Form>;
export type Screen = z.infer<typeof Screen>;
export type Journey = z.infer<typeof Journey>;
export type ApiCall = z.infer<typeof ApiCall>;
export type AppMap = z.infer<typeof AppMap>;

// ---------- tables ----------
export const Project = z.object({
  id,
  name: z.string(),
  slug: z.string(),
  base_url: z.string().url(),
  login_url: z.string(), // "" = the site needs no login
  login_user: z.string(),
  secret_id: id.nullable(), // Vault reference; never the password itself
  requirements_md: z.string(),
  allowed_paths: z.array(z.string()),
  blocked_words: z.array(z.string()),
  jira_auto_create: z.boolean(),
  status: z.string(),
  created_at: ts,
});
export type Project = z.infer<typeof Project>;

/** A project without a login URL tests a public site: no sign-in anywhere. */
export const hasLogin = (p: Pick<Project, "login_url">) => p.login_url.trim().length > 0;

export const Job = z.object({
  id,
  project_id: id,
  type: JobType,
  payload: json,
  status: JobStatus,
  error: z.string().nullable(),
  created_at: ts,
  started_at: ts.nullable(),
  finished_at: ts.nullable(),
});
export type Job = z.infer<typeof Job>;

export const AgentEvent = z.object({
  id,
  project_id: id,
  job_id: id.nullable(),
  agent: z.string(),
  level: EventLevel,
  message: z.string(),
  data: json.nullable(),
  created_at: ts,
});
export type AgentEvent = z.infer<typeof AgentEvent>;

export const Requirement = z.object({
  id,
  project_id: id,
  code: z.string(), // R1, R2, ...
  title: z.string(),
  expected_behaviour: z.string(),
  found: z.boolean().nullable(),
  notes: z.string().nullable(),
});
export type Requirement = z.infer<typeof Requirement>;

// Row shape: jsonb columns use snake_case column names (api_calls).
export const AppMapRow = z.object({
  project_id: id,
  screens: z.array(Screen),
  journeys: z.array(Journey),
  api_calls: z.array(ApiCall),
  updated_at: ts,
});
export type AppMapRow = z.infer<typeof AppMapRow>;

export const ScenarioStep = z.string();
export const Scenario = z.object({
  id,
  project_id: id,
  requirement_code: z.string(),
  journey: z.string(),
  type: ScenarioType,
  title: z.string(),
  steps: z.array(ScenarioStep),
  expected: z.string(),
  test_data: json,
  status: ScenarioStatus,
  review_comment: z.string().nullable(),
});
export type Scenario = z.infer<typeof Scenario>;

export const Script = z.object({
  id,
  project_id: id,
  scenario_id: id.nullable(),
  kind: ScriptKind,
  file_path: z.string(),
  code: z.string(),
  branch: z.string().nullable(),
});
export type Script = z.infer<typeof Script>;

export const RunSummary = z.object({
  passed: z.number().int(),
  failed: z.number().int(),
  total: z.number().int(),
});
export type RunSummary = z.infer<typeof RunSummary>;

export const Run = z.object({
  id,
  project_id: id,
  status: z.string(),
  started_at: ts.nullable(),
  finished_at: ts.nullable(),
  summary: RunSummary.nullable(),
});
export type Run = z.infer<typeof Run>;

export const Evidence = z.object({
  screenshot: z.string().optional(),
  video: z.string().optional(),
  trace: z.string().optional(),
  har: z.string().optional(),
  console: z.string().optional(),
  api: z.string().optional(), // API tests: request, response and timing of every call
}); // paths inside the "evidence" bucket: <run_id>/<result_id>/<file>
export type Evidence = z.infer<typeof Evidence>;

export const Result = z.object({
  id,
  run_id: id,
  scenario_id: id.nullable(),
  kind: ScriptKind,
  status: ResultStatus,
  duration_ms: z.number().int().nullable(),
  error_message: z.string().nullable(),
  correlation_id: z.string().nullable(),
  evidence: Evidence,
});
export type Result = z.infer<typeof Result>;

export const Failure = z.object({
  id,
  result_id: id,
  run_id: id,
  scenario_id: id.nullable(),
  category: FailureCategory,
  explanation: z.string(),
  confidence: z.number().min(0).max(1),
  evidence_quotes: z.array(z.string()),
  needs_review: z.boolean(),
});
export type Failure = z.infer<typeof Failure>;

export const TicketPayload = z.object({
  title: z.string(),
  steps: z.array(z.string()),
  expected: z.string(),
  actual: z.string(),
  root_cause: z.string(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  evidence_links: z.array(z.string()),
  log_excerpt: z.string(),
  jira_url: z.string().optional(), // set once sent
  dry_run: z.boolean().optional(), // JIRA_DRY_RUN was on when this draft was saved
});
export type TicketPayload = z.infer<typeof TicketPayload>;

export const Ticket = z.object({
  id,
  failure_id: id,
  fingerprint: z.string(),
  jira_key: z.string().nullable(),
  status: TicketStatus,
  payload: TicketPayload,
});
export type Ticket = z.infer<typeof Ticket>;

// ---------- LLM outputs ----------
// What the Planner LLM returns per scenario (no ids/status; the runner adds those).
export const ScenarioDraft = z.object({
  requirement_code: z.string(),
  journey: z.string(),
  type: ScenarioType,
  title: z.string(),
  steps: z.array(z.string()).min(1),
  expected: z.string(),
  test_data: json.default({}),
});
export type ScenarioDraft = z.infer<typeof ScenarioDraft>;
export const ScenarioDraftList = z.object({ scenarios: z.array(ScenarioDraft) });
export type ScenarioDraftList = z.infer<typeof ScenarioDraftList>;

export const AnalystVerdict = z.object({
  category: FailureCategory,
  explanation: z.string(),
  confidence: z.number().min(0).max(1),
  evidence_quotes: z.array(z.string()),
});
export type AnalystVerdict = z.infer<typeof AnalystVerdict>;

// ---------- forms ----------
const httpUrl = z
  .string()
  .trim()
  .url("Enter a full URL, e.g. http://localhost:4000")
  .refine((u) => /^https?:\/\//i.test(u), "URL must start with http:// or https://");

/** "New project" form (US-01). The password goes ONLY to rpc create_project_secret, never to a table. */
export const NewProjectInput = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
    base_url: httpUrl,
    needs_login: z.boolean(),
    login_url: z.string().trim(),
    login_user: z.string().trim(),
    password: z.string(),
    requirements_md: z.string().trim().min(10, "Write what to test, or paste the requirements (at least a few words)"),
    allowed_paths: z.array(z.string().trim().regex(/^\//, "Paths must start with /")),
    blocked_words: z.array(z.string().trim().min(1)),
    jira_auto_create: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (!v.needs_login) return; // public site: the login fields are ignored
    const url = httpUrl.safeParse(v.login_url);
    if (!url.success) ctx.addIssue({ code: "custom", path: ["login_url"], message: url.error.issues[0].message });
    if (!v.login_user) ctx.addIssue({ code: "custom", path: ["login_user"], message: "Test username is required" });
    if (!v.password) ctx.addIssue({ code: "custom", path: ["password"], message: "Test password is required" });
  });
export type NewProjectInput = z.infer<typeof NewProjectInput>;

/** Project statuses written by the runner (projects.status is free text in the DB). */
export const PROJECT_STATUS_LABELS: Record<string, string> = {
  new: "Not checked",
  checking: "Checking…",
  ready: "Ready",
  preflight_failed: "Connection failed",
};

// ---------- AI provider settings ----------
export const LlmProvider = z.enum(["anthropic", "openai", "xai", "groq", "gemini", "openrouter", "custom"]);
export type LlmProvider = z.infer<typeof LlmProvider>;
export const LlmConfig = z.object({
  provider: LlmProvider,
  model: z.string(),
  base_url: z.string().nullable(), // only for custom
  has_key: z.boolean(), // the key itself is in Vault
  is_active: z.boolean(),
  models: z.array(z.string()),
  check_status: z.enum(["idle", "queued", "running", "ok", "failed"]),
  check_message: z.string().nullable(),
  updated_at: ts,
});
export type LlmConfig = z.infer<typeof LlmConfig>;

/** baseUrl: the provider's OpenAI-compatible API. Claude uses its own SDK; custom uses llm_configs.base_url. */
export const LLM_PROVIDERS: Record<LlmProvider, { label: string; baseUrl: string | null; keysUrl: string | null }> = {
  anthropic: { label: "Claude (Anthropic)", baseUrl: null, keysUrl: "https://platform.claude.com/settings/keys" },
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", keysUrl: "https://platform.openai.com/api-keys" },
  xai: { label: "Grok (xAI)", baseUrl: "https://api.x.ai/v1", keysUrl: "https://console.x.ai" },
  groq: { label: "Groq", baseUrl: "https://api.groq.com/openai/v1", keysUrl: "https://console.groq.com/keys" },
  gemini: { label: "Gemini (Google)", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keysUrl: "https://aistudio.google.com/apikey" },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keysUrl: "https://openrouter.ai/keys" },
  custom: { label: "Custom (OpenAI-compatible)", baseUrl: null, keysUrl: null },
};
