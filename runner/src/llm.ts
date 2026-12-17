// Claude helpers for the agents.
//  - llmJson(): one call -> zod-validated JSON (structured outputs), retry once with the validation error.
//  - llmToolLoop(): manual tool-use loop (Explorer) with a step budget.
// Model comes from LLM_MODEL (default claude-sonnet-5-5). System prompts are cached.
// Refusals fall back server-side ("default" routing). Token usage is reported through emit().
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import "./env";
import type { Emit } from "./events";
import { stopSignal } from "./stop";

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Credentials: ANTHROPIC_API_KEY from the root .env (or an `ant auth login` profile).
  client ??= new Anthropic();
  return client;
}

export const llmModel = () => process.env.LLM_MODEL?.trim() || "claude-sonnet-5-5";

type Usage = Anthropic.Beta.BetaUsage;
function usageData(usage: Usage) {
  return {
    model: llmModel(),
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
    cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
  };
}

const cachedSystem = (system: string): Anthropic.Beta.BetaTextBlockParam[] => [
  { type: "text", text: system, cache_control: { type: "ephemeral" } },
];

export class LlmError extends Error {}

export interface LlmOptions {
  emit?: Emit;
  agent?: string;
  maxTokens?: number;
  effort?: "low" | "medium" | "high"; // omitted = model default (high on Sonnet 5.5)
}

/** One structured-output call. Returns data validated by `schema`; retries once with the validation error. */
export async function llmJson<S extends z.ZodType>(
  schema: S,
  system: string,
  user: string,
  opts: LlmOptions = {},
): Promise<z.infer<S>> {
  const agent = opts.agent ?? "llm";
  let prompt = user;
  let lastError = "";

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await getClient().beta.messages.parse({
        model: llmModel(),
        max_tokens: opts.maxTokens ?? 16000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        system: cachedSystem(system),
        messages: [{ role: "user", content: prompt }],
        output_config: { format: betaZodOutputFormat(schema), ...(opts.effort && { effort: opts.effort }) },
      }, { signal: stopSignal() });
      await opts.emit?.(agent, "info", `LLM call ${attempt} (${res.usage.output_tokens} output tokens)`, {
        usage: usageData(res.usage),
      });

      if (res.stop_reason === "refusal") throw new LlmError("The model declined this request");
      if (res.stop_reason === "max_tokens") lastError = "the answer was cut off at max_tokens; be more concise";
      else {
        const checked = schema.safeParse(res.parsed_output);
        if (checked.success) return checked.data;
        lastError = checked.error.message;
      }
    } catch (e) {
      // API errors (auth, rate limit, server) are not fixed by re-prompting: surface them.
      if (e instanceof Anthropic.APIError || e instanceof LlmError) throw e;
      lastError = e instanceof Error ? e.message : String(e);
    }
    await opts.emit?.(agent, "warn", `LLM output failed validation (attempt ${attempt}): ${lastError.slice(0, 300)}`);
    prompt = `${user}\n\nYour previous answer was invalid: ${lastError}\nReturn JSON that matches the schema exactly.`;
  }
  throw new LlmError(`LLM output invalid after retry: ${lastError}`);
}

export type ToolOutcome = { content: string; isError?: boolean; stop?: boolean };

export interface ToolLoopOptions extends LlmOptions {
  system: string;
  tools: Anthropic.Beta.BetaTool[];
  firstUserMessage: string;
  maxSteps: number;
  deadlineMs?: number; // absolute time (Date.now()) to stop
  onToolCall: (name: string, input: unknown) => Promise<ToolOutcome>;
}

export interface ToolLoopResult {
  steps: number;
  stoppedBy: "done" | "end_turn" | "step_budget" | "deadline" | "max_tokens" | "refusal";
  finalText: string;
}

/** Manual tool-use loop: call the model, run its tool calls, send all results back, repeat. */
export async function llmToolLoop(opts: ToolLoopOptions): Promise<ToolLoopResult> {
  const agent = opts.agent ?? "llm";
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.firstUserMessage }];
  let steps = 0;
  let finalText = "";
  let llmCalls = 0;
  const usage = { model: llmModel(), input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  // One usage event for the whole loop keeps the live log readable.
  const finish = async (stoppedBy: ToolLoopResult["stoppedBy"]): Promise<ToolLoopResult> => {
    await opts.emit?.(agent, "info", `LLM loop: ${llmCalls} calls, ${usage.output_tokens} output tokens`, { usage });
    return { steps, stoppedBy, finalText };
  };

  while (true) {
    if (opts.deadlineMs && Date.now() > opts.deadlineMs) return finish("deadline");
    const res = await getClient().beta.messages.create({
      model: llmModel(),
      max_tokens: opts.maxTokens ?? 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      cache_control: { type: "ephemeral" }, // caches the growing conversation prefix
      system: cachedSystem(opts.system),
      tools: opts.tools,
      ...(opts.effort && { output_config: { effort: opts.effort } }),
      messages,
    }, { signal: stopSignal() });
    llmCalls++;
    const u = usageData(res.usage);
    usage.input_tokens += u.input_tokens;
    usage.output_tokens += u.output_tokens;
    usage.cache_read_input_tokens += u.cache_read_input_tokens;
    usage.cache_creation_input_tokens += u.cache_creation_input_tokens;

    finalText = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    messages.push({ role: "assistant", content: res.content });

    if (res.stop_reason === "refusal") return finish("refusal");
    if (res.stop_reason === "max_tokens") return finish("max_tokens");
    if (res.stop_reason === "pause_turn") continue;

    const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (calls.length === 0) return finish("end_turn");

    // Run every call of this turn, then return ALL results in one user message.
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    let stop = false;
    for (const call of calls) {
      steps++;
      let outcome: ToolOutcome;
      try {
        outcome = await opts.onToolCall(call.name, call.input);
      } catch (e) {
        outcome = { content: `Error: ${e instanceof Error ? e.message : String(e)}`, isError: true };
      }
      results.push({ type: "tool_result", tool_use_id: call.id, content: outcome.content, is_error: outcome.isError });
      if (outcome.stop) stop = true;
    }
    messages.push({ role: "user", content: results });

    if (stop) return finish("done");
    if (steps >= opts.maxSteps) return finish("step_budget");
  }
}
