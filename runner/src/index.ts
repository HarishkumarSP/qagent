// QAgent runner: checks env, then polls `jobs` and runs agents until stopped (Ctrl+C).
import { rootEnvPath } from "./env";

const REQUIRED = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "LLM_MODEL"];
const OPTIONAL = ["ANTHROPIC_API_KEY", "TARGET_APP_LOG_PATH", "TARGET_FIXTURES_PATH", "JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN", "JIRA_PROJECT_KEY", "JIRA_DRY_RUN", "GIT_COMMIT_ENABLED"];

// Print variable NAMES only, never values.
const isSet = (k: string) => Boolean(process.env[k]?.trim());
console.log(`[runner] env file: ${rootEnvPath}`);
console.log(`[runner] present: ${[...REQUIRED, ...OPTIONAL].filter(isSet).join(", ") || "(none)"}`);
const missing = REQUIRED.filter((k) => !isSet(k));
if (missing.length) {
  console.error(`[runner] required MISSING: ${missing.join(", ")}`);
  process.exit(1);
}
if (!isSet("ANTHROPIC_API_KEY")) console.warn("[runner] ANTHROPIC_API_KEY not set: preflight works, LLM agents will fail");

// Keys must never show up in events, even inside an error message.
const { registerSecret } = await import("./mask");
for (const k of ["SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "JIRA_API_TOKEN"]) registerSecret(process.env[k]?.trim());

const { failStaleJobs, pollLoop } = await import("./jobs");
const { handleJob } = await import("./orchestrator");

let stopping = false;
process.on("SIGINT", () => {
  console.log("[runner] stopping after the current job…");
  stopping = true;
});

await failStaleJobs();
console.log("QAgent runner ready: polling jobs every 2 s");
await pollLoop(handleJob, () => stopping);
