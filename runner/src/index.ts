// QAgent runner: checks env, then polls `jobs` and runs agents until stopped (Ctrl+C).
import { rootEnvPath } from "./env";

const REQUIRED = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
const OPTIONAL = ["ANTHROPIC_API_KEY", "LLM_MODEL", "TARGET_APP_LOG_PATH", "TEST_SECOND_USER", "TEST_SECOND_PASSWORD", "JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN", "JIRA_PROJECT_KEY", "JIRA_DRY_RUN", "GIT_COMMIT_ENABLED"];

// Print variable NAMES only, never values.
const isSet = (k: string) => Boolean(process.env[k]?.trim());
console.log(`[runner] env file: ${rootEnvPath}`);
console.log(`[runner] present: ${[...REQUIRED, ...OPTIONAL].filter(isSet).join(", ") || "(none)"}`);
const missing = REQUIRED.filter((k) => !isSet(k));
if (missing.length) {
  console.error(`[runner] required MISSING: ${missing.join(", ")}`);
  process.exit(1);
}

// Keys must never show up in events, even inside an error message.
const { registerSecret } = await import("./mask");
for (const k of ["SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "JIRA_API_TOKEN", "TEST_SECOND_PASSWORD"]) registerSecret(process.env[k]?.trim());

const { failStaleJobs, pollLoop } = await import("./jobs");
const { handleJob } = await import("./orchestrator");
const { checkQueuedConfigs, requeueStaleChecks } = await import("./llm/config");

let stopping = false;
process.on("SIGINT", () => {
  console.log("[runner] stopping after the current job…");
  stopping = true;
});

await failStaleJobs();
await requeueStaleChecks();
console.log("QAgent runner ready: polling jobs every 2 s");
await pollLoop(handleJob, checkQueuedConfigs, () => stopping);
