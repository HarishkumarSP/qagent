// Job queue on the `jobs` table: poll every 2 s, claim atomically, record status + timestamps.
import { Job, type JobType } from "@qagent/shared";
import { db } from "./db";

const POLL_MS = 2000;

/** Claim the oldest queued job. The status='queued' condition on the update makes the claim atomic. */
export async function claimNextJob(): Promise<Job | null> {
  const { data: next, error } = await db
    .from("jobs")
    .select("id")
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`poll jobs: ${error.message}`);
  if (!next) return null;

  const { data: claimed, error: claimErr } = await db
    .from("jobs")
    .update({ status: "running", started_at: new Date().toISOString() })
    .eq("id", next.id)
    .eq("status", "queued")
    .select()
    .maybeSingle();
  if (claimErr) throw new Error(`claim job: ${claimErr.message}`);
  return claimed ? Job.parse(claimed) : null; // null: someone else claimed it first
}

/** Playwright errors carry terminal colour codes and a call log: keep the readable first part. */
export const readableError = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "").split(/\s*Call log:/)[0].trim();

export async function finishJob(id: string, status: "done" | "failed", error?: string) {
  const { error: e } = await db
    .from("jobs")
    .update({ status, error: error ? readableError(error) : null, finished_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "running"); // keep the outcome of a job the user stopped
  if (e) console.error(`[jobs] could not finish job ${id}: ${e.message}`);
}

export async function queueJob(projectId: string, type: JobType) {
  const { error } = await db.from("jobs").insert({ project_id: projectId, type });
  if (error) throw new Error(`queue ${type} job: ${error.message}`);
}

/** Jobs left 'running' by a runner that crashed or was stopped can never finish: fail them on startup. */
export async function failStaleJobs() {
  const { data, error } = await db
    .from("jobs")
    .update({ status: "failed", error: "runner restarted while the job was running", finished_at: new Date().toISOString() })
    .eq("status", "running")
    .select("id");
  if (error) console.error(`[jobs] could not clean stale jobs: ${error.message}`);
  else if (data.length) console.warn(`[jobs] marked ${data.length} stale running job(s) as failed`);
  // Their project and run must not look busy for ever.
  await db.from("projects").update({ status: "new" }).eq("status", "checking");
  await db.from("runs").update({ status: "failed", finished_at: new Date().toISOString() }).in("status", ["running", "analysing"]);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Never throws: errors are logged and the loop keeps polling. */
export async function pollLoop(handle: (job: Job) => Promise<void>, whenIdle: () => Promise<void>, shouldStop: () => boolean) {
  while (!shouldStop()) {
    try {
      const job = await claimNextJob();
      if (job) {
        await handle(job);
        continue; // look for the next job immediately
      }
      await whenIdle();
    } catch (e) {
      console.error(`[jobs] poll error: ${e instanceof Error ? e.message : String(e)}`);
    }
    await sleep(POLL_MS);
  }
}
