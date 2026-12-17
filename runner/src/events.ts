// emit(): the ONLY way runner code logs. Masks secrets, prints to the console, inserts into agent_events (Realtime).
import type { EventLevel } from "@qagent/shared";
import { db } from "./db";
import { mask, maskString } from "./mask";

export type Emit = (agent: string, level: EventLevel, message: string, data?: Record<string, unknown>) => Promise<void>;

const COLORS: Record<EventLevel, string> = { info: "\x1b[36m", warn: "\x1b[33m", error: "\x1b[31m", success: "\x1b[32m" };

export function createEmitter(projectId: string, jobId: string | null): Emit {
  return async (agent, level, message, data) => {
    const safeMessage = maskString(message);
    const safeData = data ? mask(data) : null;
    console.log(`${COLORS[level]}[${agent}] ${level}\x1b[0m ${safeMessage}`);
    const { error } = await db
      .from("agent_events")
      .insert({ project_id: projectId, job_id: jobId, agent, level, message: safeMessage, data: safeData });
    if (error) console.error(`[events] failed to insert agent_event: ${error.message}`);
  };
}
