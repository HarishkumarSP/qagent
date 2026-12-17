// Claude through the official SDK. System prompts are cached; refusals fall back server-side.
import Anthropic from "@anthropic-ai/sdk";
import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import { stopSignal } from "../stop";
import { providerError, type Chat, type ChatRequest, type Effort, type JsonReply, type LlmClient, type Turn, type Usage } from "./types";

// Other Claude models reject the fallbacks parameter.
const fallbacks = (model: string) =>
  /^claude-(fable-5|opus-5|sonnet-5-5)/.test(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {};
const supportsEffort = (model: string) => !/^claude-(haiku-4|sonnet-4-5|3)/.test(model);

const cachedSystem = (system: string): Anthropic.Beta.BetaTextBlockParam[] => [{ type: "text", text: system, cache_control: { type: "ephemeral" } }];
const usageOf = (u: Anthropic.Beta.BetaUsage): Usage => ({
  input_tokens: u.input_tokens,
  output_tokens: u.output_tokens,
  cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
  cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
});
const textOf = (content: Anthropic.Beta.BetaContentBlock[], separator: string) =>
  content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join(separator);
const stopOf = (r: string | null): JsonReply["stop"] => (r === "refusal" || r === "max_tokens" ? r : "ok");

/** apiKey undefined = the SDK's own lookup (ANTHROPIC_API_KEY in .env). */
export function anthropicClient(label: string, model: string, apiKey?: string): LlmClient {
  const sdk = apiKey ? new Anthropic({ apiKey, authToken: null }) : new Anthropic();
  const effort = (e?: Effort) => (e && supportsEffort(model) ? { effort: e } : {});
  async function call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      throw providerError(label, e instanceof Error ? e.message : String(e));
    }
  }

  return {
    label,
    model,
    async json(req) {
      const res = await call(() =>
        sdk.beta.messages.create(
          {
            model,
            max_tokens: req.maxTokens,
            ...fallbacks(model),
            system: cachedSystem(req.system),
            messages: [{ role: "user", content: req.user }],
            // The SDK helper removes schema keywords that Claude rejects; zod still checks them afterwards.
            output_config: { format: { type: "json_schema", schema: transformJSONSchema(req.schema) }, ...effort(req.effort) },
          },
          { signal: stopSignal() },
        ),
      );
      return { text: textOf(res.content, ""), stop: stopOf(res.stop_reason), usage: usageOf(res.usage) };
    },
    chat(req: ChatRequest): Chat {
      const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: req.firstUserMessage }];
      const tools = req.tools.map((t) => ({ ...t, strict: true }) as Anthropic.Beta.BetaTool);
      return {
        async send(results): Promise<Turn> {
          if (results?.length)
            messages.push({
              role: "user",
              content: results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.content, is_error: r.isError })),
            });
          const res = await call(() =>
            sdk.beta.messages.create(
              {
                model,
                max_tokens: req.maxTokens,
                ...fallbacks(model),
                cache_control: { type: "ephemeral" }, // caches the growing conversation prefix
                system: cachedSystem(req.system),
                tools,
                output_config: effort(req.effort),
                messages,
              },
              { signal: stopSignal() },
            ),
          );
          messages.push({ role: "assistant", content: res.content });
          return {
            text: textOf(res.content, "\n"),
            calls: res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, input: b.input })),
            stop: res.stop_reason === "pause_turn" ? "continue" : stopOf(res.stop_reason),
            usage: usageOf(res.usage),
          };
        },
      };
    },
    listModels: () =>
      call(async () => {
        const ids: string[] = [];
        for await (const m of sdk.models.list({}, { signal: stopSignal() })) ids.push(m.id);
        return ids;
      }),
  };
}
