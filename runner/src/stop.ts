// Stop button: the web app marks a running job as failed; the runner notices and cancels the work.
// The runner handles one job at a time, so one module-level controller is enough.
import { db } from "./db";

const CHECK_MS = 1500;
export const STOPPED = "Stopped by the user";

let controller = new AbortController();

/** Pass to anything that accepts an AbortSignal (LLM calls, fetch). */
export const stopSignal = () => controller.signal;
export const isStopped = () => controller.signal.aborted;
export function throwIfStopped() {
  if (isStopped()) throw new Error(STOPPED);
}
/** Runs `fn` (close a browser, kill a process) as soon as the current job is stopped. */
export function onStop(fn: () => unknown) {
  if (isStopped()) void fn();
  else controller.signal.addEventListener("abort", () => void fn(), { once: true });
}

/** Watches the job row while the job runs. Call the returned function when the job ends. */
export function watchForStop(jobId: string): () => void {
  const current = (controller = new AbortController());
  const timer = setInterval(async () => {
    const { data, error } = await db.from("jobs").select("status").eq("id", jobId).maybeSingle();
    if (!error && data?.status !== "running" && current === controller) current.abort();
  }, CHECK_MS);
  return () => {
    clearInterval(timer);
    controller = new AbortController();
  };
}
