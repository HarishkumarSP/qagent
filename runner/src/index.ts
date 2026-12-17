// QAgent runner entry point (T0: env check only; job polling arrives in R1).
import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { JobType } from "@qagent/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootEnv = path.resolve(here, "../../.env");
config({ path: rootEnv, quiet: true });

const REQUIRED = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "LLM_MODEL", "TARGET_APP_LOG_PATH"];
const OPTIONAL = ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN", "JIRA_PROJECT_KEY", "JIRA_DRY_RUN", "GIT_COMMIT_ENABLED"];

// Print variable NAMES only, never values.
const isSet = (k: string) => Boolean(process.env[k]?.trim());
const missing = REQUIRED.filter((k) => !isSet(k));
console.log(`[runner] env file: ${rootEnv}`);
console.log(`[runner] required present: ${REQUIRED.filter(isSet).join(", ") || "(none)"}`);
if (missing.length) console.warn(`[runner] required MISSING: ${missing.join(", ")}`);
console.log(`[runner] optional present: ${OPTIONAL.filter(isSet).join(", ") || "(none)"}`);
console.log(`[runner] job types: ${JobType.options.join(", ")}`);
console.log("QAgent runner ready");
