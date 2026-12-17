// Routes a claimed job to its agent and records the outcome on the job row.
import type { Job } from "@qagent/shared";
import { createEmitter } from "./events";
import { finishJob, queueJob } from "./jobs";
import { loadProject } from "./projects";
import { runPreflight } from "./agents/preflight";
import { runReader } from "./agents/reader";
import { runExplorer } from "./agents/explorer";
import { maskString } from "./mask";

export async function handleJob(job: Job) {
  const emit = createEmitter(job.project_id, job.id);
  try {
    const project = await loadProject(job.project_id);
    await emit("orchestrator", "info", `Job "${job.type}" started`);

    switch (job.type) {
      case "preflight": {
        const r = await runPreflight(project, emit);
        await finishJob(job.id, r.ok ? "done" : "failed", r.ok ? undefined : `${r.step}: ${r.reason}`);
        return;
      }
      case "explore": {
        const requirements = await runReader(project, emit);
        await runExplorer(project, requirements, emit);
        await finishJob(job.id, "done");
        await queueJob(project.id, "plan");
        return;
      }
      default:
        throw new Error(`Job type "${job.type}" is not implemented yet`);
    }
  } catch (e) {
    const msg = maskString(e instanceof Error ? e.message : String(e));
    await emit("orchestrator", "error", `Job "${job.type}" failed: ${msg}`);
    await finishJob(job.id, "failed", msg);
  }
}
