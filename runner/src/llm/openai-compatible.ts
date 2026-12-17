// OpenAI, Grok (xAI), Groq, Gemini, OpenRouter and local servers: all speak the OpenAI chat completions API.
import { setTimeout as sleep } from "node:timers/promises";
import { stopSignal, throwIfStopped } from "../stop";
import { LlmError, providerError, type Chat, type ChatRequest, type JsonReply, type LlmClient, type Turn, type Usage } from "./types";

const TIMEOUT_MS = 5 * 60_000;
const MAX_TRIES = 4;
const MAX_WAIT_S = 60;

interface Choice {
  finish_reason: string | null;
  message: { content: string | null; refusal?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] };
}
interface Completion {
  choices?: Choice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null };
}

class HttpError extends LlmError {
  constructor(
    label: string,
    public status: number,
    public body: string,
  ) {
    super(providerError(label, `${status} ${errorText(body)}`).message);
  }
}

export function openAiCompatibleClient(label: string, baseUrl: string, model: string, apiKey?: string): LlmClient {
  const base = baseUrl.replace(/\/+$/, "");

  async function request<T>(path: string, body?: object): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      throwIfStopped();
      let res: Response;
      let text: string;
      try {
        res = await fetch(`${base}${path}`, {
          method: body ? "POST" : "GET",
          headers: { "content-type": "application/json", ...(apiKey && { authorization: `Bearer ${apiKey}` }) },
          body: body && JSON.stringify(body),
          redirect: "error", // never carry the key to another address
          signal: AbortSignal.any([stopSignal(), AbortSignal.timeout(TIMEOUT_MS)]),
        });
        text = await res.text();
      } catch (e) {
        throwIfStopped();
        const cause = (e as { cause?: { code?: string; message?: string } }).cause;
        throw providerError(label, `could not reach ${base}: ${cause?.code ?? cause?.message ?? (e as Error).message}`);
      }
      if (res.ok) {
        try {
          return JSON.parse(text) as T;
        } catch {
          throw providerError(label, `${base} did not answer with JSON. Check the address.`);
        }
      }
      // Rate limits and server errors pass; an empty account or a daily limit does not.
      const waitS = Number(res.headers.get("retry-after")) || 2 ** attempt;
      const temporary = (res.status === 429 && !/insufficient_quota|billing|credit/i.test(text)) || res.status >= 500 || /tool_use_failed/.test(text);
      if (!temporary || attempt === MAX_TRIES || waitS > MAX_WAIT_S) throw new HttpError(label, res.status, text);
      await sleep(waitS * 1000, undefined, { signal: stopSignal() }).catch(() => {}); // the loop then sees the stop
    }
  }

  async function complete(body: object): Promise<{ choice: Choice; usage: Usage }> {
    const c = await request<Completion>("/chat/completions", { model, ...body });
    const choice = c.choices?.[0];
    if (!choice?.message) throw providerError(label, "the answer was empty");
    const cached = c.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    return {
      choice,
      usage: {
        input_tokens: (c.usage?.prompt_tokens ?? 0) - cached,
        output_tokens: c.usage?.completion_tokens ?? 0,
        cache_read_input_tokens: cached,
        cache_creation_input_tokens: 0,
      },
    };
  }

  return {
    label,
    model,
    async json(req) {
      // The schema is also in the prompt, because not every model enforces response_format.
      const system = `${req.system}\n\nAnswer with one JSON object only, no other text. It must match this JSON Schema:\n${JSON.stringify(req.schema)}`;
      const messages = [{ role: "system", content: system }, { role: "user", content: req.user }];
      const formats = [{ type: "json_schema", json_schema: { name: "answer", strict: true, schema: req.schema } }, { type: "json_object" }, undefined];
      for (const response_format of formats) {
        try {
          const { choice, usage } = await complete({ messages, ...(response_format && { response_format }) });
          return { text: stripFence(choice.message.content ?? ""), stop: stopOf(choice), usage };
        } catch (e) {
          // 400/422 about the format: this model does not support it, so try the simpler one.
          const unsupported = e instanceof HttpError && [400, 422].includes(e.status) && /response_format|json|schema/i.test(e.body);
          if (!unsupported || !response_format) throw e;
        }
      }
      throw providerError(label, "no supported JSON format");
    },
    chat(req: ChatRequest): Chat {
      const messages: object[] = [{ role: "system", content: req.system }, { role: "user", content: req.firstUserMessage }];
      const tools = req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
      return {
        async send(results): Promise<Turn> {
          for (const r of results ?? []) messages.push({ role: "tool", tool_call_id: r.id, content: r.isError && !/^error/i.test(r.content) ? `Error: ${r.content}` : r.content });
          const { choice, usage } = await complete({ messages, tools });
          const { content, tool_calls = [] } = choice.message;
          // tool_calls go back unchanged: Gemini keeps a required signature inside them.
          messages.push({ role: "assistant", content: content ?? "", ...(tool_calls?.length && { tool_calls }) });
          return {
            text: content ?? "",
            calls: (tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) })),
            stop: stopOf(choice),
            usage,
          };
        },
      };
    },
    async listModels() {
      const { data } = await request<{ data?: { id: string }[] }>("/models");
      return (data ?? []).map((m) => m.id.replace(/^models\//, "")).sort();
    },
  };
}

function stopOf(c: Choice): JsonReply["stop"] {
  if (c.message.refusal || c.finish_reason === "content_filter") return "refusal";
  return c.finish_reason === "length" ? "max_tokens" : "ok";
}

/** Invalid arguments become undefined: the tool then answers with a validation error and the model tries again. */
function parseArgs(args: string): unknown {
  try {
    return JSON.parse(args || "{}");
  } catch {
    return undefined;
  }
}

const stripFence = (s: string) => s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");

function errorText(body: string): string {
  try {
    const parsed = JSON.parse(body);
    const e = (Array.isArray(parsed) ? parsed[0] : parsed)?.error;
    return String((typeof e === "string" ? e : e?.message) ?? body).slice(0, 400);
  } catch {
    return body.slice(0, 200) || "no details";
  }
}
