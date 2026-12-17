// AI helpers for the agents, the same for every provider (see llm/).
//  - llmJson(): one call -> zod-validated JSON, retry once with the validation error.
//  - llmToolLoop(): tool-use loop (Explorer) with a step budget.
// The provider and model come from the AI model page, else from .env. Token usage is reported through emit().
import { z } from "zod";
import "./env";
import type { Emit } from "./events";
import { activeClient } from "./llm/config";
import { LlmError, type Effort, type Tool, type ToolResult, type Usage } from "./llm/types";

const MAX_TOKENS = 16000;

const tokens = (u: Usage) =>
  `${(u.input_tokens + u.cache_creation_input_tokens).toLocaleString("en")} tokens in, ${u.cache_read_input_tokens.toLocaleString("en")} from cache, ${u.output_tokens.toLocaleString("en")} out`;

export interface LlmOptions {
  emit?: Emit;
  agent?: string;
  maxTokens?: number; // Claude only
  effort?: Effort; // Claude only; omitted = model default
}

/** One call. Returns data validated by `schema`; retries once with the validation error. */
export async function llmJson<S extends z.ZodType>(schema: S, system: string, user: string, opts: LlmOptions = {}): Promise<z.infer<S>> {
  const agent = opts.agent ?? "llm";
  const client = await activeClient();
  const { $schema: _drop, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
  let prompt = user;
  let lastError = "";

  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await client.json({ system, user: prompt, schema: jsonSchema, effort: opts.effort, maxTokens: opts.maxTokens ?? MAX_TOKENS });
    await opts.emit?.(agent, "info", `${client.label} answered (${tokens(res.usage)})`, {
      usage: { model: client.model, ...res.usage },
    });

    if (res.stop === "refusal") throw new LlmError("The AI model declined this request");
    if (res.stop === "max_tokens") lastError = "the answer was cut off at the length limit; be more concise";
    else {
      try {
        const checked = schema.safeParse(JSON.parse(res.text));
        if (checked.success) return checked.data;
        lastError = checked.error.message;
      } catch (e) {
        lastError = `not valid JSON: ${(e as Error).message}`;
      }
    }
    await opts.emit?.(agent, "warn", `AI answer failed validation (attempt ${attempt}): ${lastError.slice(0, 300)}`);
    prompt = `${user}\n\nYour previous answer was invalid: ${lastError}\nReturn JSON that matches the schema exactly.`;
  }
  throw new LlmError(`AI answer invalid after retry: ${lastError}`);
}

export type ToolOutcome = { content: string; isError?: boolean; stop?: boolean };

export interface ToolLoopOptions extends LlmOptions {
  system: string;
  tools: Tool[];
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

/** Call the model, run its tool calls, send all results back, repeat. */
export async function llmToolLoop(opts: ToolLoopOptions): Promise<ToolLoopResult> {
  const agent = opts.agent ?? "llm";
  const client = await activeClient();
  const chat = client.chat({
    system: opts.system,
    tools: opts.tools,
    firstUserMessage: opts.firstUserMessage,
    effort: opts.effort,
    maxTokens: opts.maxTokens ?? MAX_TOKENS,
  });
  let steps = 0;
  let finalText = "";
  let llmCalls = 0;
  let results: ToolResult[] | undefined;
  const usage: Usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  // One usage event for the whole loop keeps the live log readable.
  const finish = async (stoppedBy: ToolLoopResult["stoppedBy"]): Promise<ToolLoopResult> => {
    await opts.emit?.(agent, "info", `${client.label}: ${llmCalls} calls (${tokens(usage)})`, { usage: { model: client.model, ...usage } });
    return { steps, stoppedBy, finalText };
  };

  while (true) {
    if (opts.deadlineMs && Date.now() > opts.deadlineMs) return finish("deadline");
    const turn = await chat.send(results);
    results = undefined;
    llmCalls++;
    for (const k of Object.keys(usage) as (keyof Usage)[]) usage[k] += turn.usage[k];
    finalText = turn.text;

    if (turn.stop === "refusal" || turn.stop === "max_tokens") return finish(turn.stop);
    if (turn.stop === "continue") continue;
    if (turn.calls.length === 0) return finish("end_turn");

    // Run every call of this turn, then return ALL results together.
    results = [];
    let stop = false;
    for (const call of turn.calls) {
      steps++;
      let outcome: ToolOutcome;
      try {
        outcome = await opts.onToolCall(call.name, call.input);
      } catch (e) {
        outcome = { content: `Error: ${e instanceof Error ? e.message : String(e)}`, isError: true };
      }
      results.push({ id: call.id, content: outcome.content, isError: outcome.isError });
      if (outcome.stop) stop = true;
    }

    if (stop) return finish("done");
    if (steps >= opts.maxSteps) return finish("step_budget");
  }
}
