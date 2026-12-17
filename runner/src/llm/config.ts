// Which AI provider to use: the active row of llm_configs, else ANTHROPIC_API_KEY + LLM_MODEL from .env.
import { LLM_PROVIDERS, LlmConfig } from "@qagent/shared";
import { db } from "../db";
import { maskString, registerSecret } from "../mask";
import { anthropicClient } from "./anthropic";
import { openAiCompatibleClient } from "./openai-compatible";
import { LlmError, type LlmClient } from "./types";

// PostgREST / Postgres codes for "table does not exist": migration 002 was not applied yet.
const tableMissing = (e: { code?: string }) => e.code === "PGRST205" || e.code === "42P01";

/** Read before every AI task, so a change in the web app works without a restart. */
export async function activeClient(): Promise<LlmClient> {
  const { data, error } = await db.from("llm_configs").select("*").eq("is_active", true).maybeSingle();
  if (error && !tableMissing(error)) throw new Error(`load AI settings: ${error.message}`);
  if (data) return clientFor(LlmConfig.parse(data));
  if (!process.env.ANTHROPIC_API_KEY?.trim()) throw new LlmError("No AI provider is set up. Choose one on the AI model page.");
  return anthropicClient(LLM_PROVIDERS.anthropic.label, process.env.LLM_MODEL?.trim() || "claude-sonnet-5-5");
}

async function clientFor(c: LlmConfig): Promise<LlmClient> {
  const { label, baseUrl } = LLM_PROVIDERS[c.provider];
  let key: string | undefined;
  if (c.has_key) {
    const { data, error } = await db.rpc("get_llm_key", { p_provider: c.provider });
    if (error) throw new Error(`read the AI key: ${error.message}`);
    key = (data as string | null) ?? undefined;
    registerSecret(key);
  }
  if (!key && c.provider !== "custom") throw new LlmError(`No API key is saved for ${label}`);
  if (c.provider === "anthropic") return anthropicClient(label, c.model, key);
  const url = c.provider === "custom" ? c.base_url : baseUrl;
  if (!url) throw new LlmError("The custom provider needs a server address");
  return openAiCompatibleClient(label, url, c.model, key);
}

/** Handles "Save and test" from the AI model page. */
export async function checkQueuedConfigs() {
  const { data, error } = await db.from("llm_configs").update({ check_status: "running" }).eq("check_status", "queued").select("*");
  if (error) {
    if (tableMissing(error)) return;
    throw new Error(`check AI settings: ${error.message}`);
  }
  for (const row of data) {
    const c = LlmConfig.parse(row);
    const result = await check(c);
    console.log(`[llm] ${c.provider} ${c.model}: ${result.check_status}: ${result.check_message}`);
    // Only if it was not saved again in the meantime.
    const { error: e } = await db.from("llm_configs").update(result).eq("provider", c.provider).eq("check_status", "running");
    if (e) console.error(`[llm] could not save the check: ${e.message}`);
  }
}

/** A check cut off by a restart starts again. */
export async function requeueStaleChecks() {
  await db.from("llm_configs").update({ check_status: "queued" }).eq("check_status", "running");
}

/** Proves the key, the model, its tool use and its JSON answers with two tiny calls. */
async function check(c: LlmConfig): Promise<Pick<LlmConfig, "models" | "check_status" | "check_message">> {
  let models: string[] = [];
  const failed = (message: string) => ({ models, check_status: "failed" as const, check_message: maskString(message).slice(0, 500) });
  try {
    const client = await clientFor(c);
    let listError = "";
    models = await client.listModels().catch((e: Error) => {
      listError = e.message;
      return [];
    });
    if (!c.model) return listError ? failed(listError) : { models, check_status: "idle", check_message: "Connected. Now choose a model and test again." };

    const turn = await client
      .chat({
        system: "You are testing a connection. Use the tool.",
        tools: [
          {
            name: "report",
            description: "Report that the connection works.",
            input_schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false },
          },
        ],
        firstUserMessage: "Call the report tool with ok=true.",
        effort: "low",
        maxTokens: 2000,
      })
      .send();
    if (!turn.calls.some((x) => x.name === "report")) return failed(`${c.model} answered but did not use the tool. Exploring an app needs a model with tool use.`);

    const reply = await client.json({
      system: "You are testing a connection.",
      user: 'Set "status" to "ready".',
      schema: { type: "object", properties: { status: { type: "string" } }, required: ["status"], additionalProperties: false },
      effort: "low",
      maxTokens: 2000,
    });
    if (!hasStatus(reply.text)) return failed(`${c.model} answered but not with valid JSON, which QAgent needs.`);
    return { models, check_status: "ok", check_message: `${c.model} works. Tool use and JSON answers were tested.` };
  } catch (e) {
    return failed(e instanceof Error ? e.message : String(e));
  }
}

function hasStatus(text: string): boolean {
  try {
    return typeof JSON.parse(text).status === "string";
  } catch {
    return false;
  }
}
