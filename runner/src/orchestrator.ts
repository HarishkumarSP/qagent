// Routes a claimed job to its agent and records the outcome on the job row.
import type { Job } from "@qagent/shared";
import { createEmitter } from "./events";
import { finishJob, queueJob, readableError } from "./jobs";
import { loadProject, setProjectStatus } from "./projects";
import { isStopped, throwIfStopped, watchForStop } from "./stop";
import { runPreflight } from "./agents/preflight";
import { runReader } from "./agents/reader";
import { runExplorer } from "./agents/explorer";
import { runPlanner } from "./agents/planner";
import { runGenerator } from "./agents/generator";
import { runTests } from "./agents/executor";
import { sendTicket } from "./agents/reporter";
import { maskString } from "./mask";

export async function handleJob(job: Job) {
  const emit = createEmitter(job.project_id, job.id);
  const endWatch = watchForStop(job.id);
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
        throwIfStopped();
        await finishJob(job.id, "done");
        await queueJob(project.id, "plan");
        return;
      }
      case "plan": {
        await runPlanner(project, typeof job.payload.scenarioId === "string" ? job.payload.scenarioId : undefined, emit);
        await finishJob(job.id, "done");
        return;
      }
      case "generate": {
        await runGenerator(project, emit);
        await finishJob(job.id, "done");
        return;
      }
      case "run": {
        await runTests(project, emit);
        await finishJob(job.id, "done");
        return;
      }
      case "send_ticket": {
        await sendTicket(project, String(job.payload.ticketId ?? ""), emit);
        await finishJob(job.id, "done");
        return;
      }
      default:
        throw new Error(`Job type "${job.type}" is not implemented yet`);
    }
  } catch (e) {
    if (isStopped()) {
      endWatch();
      if (job.type === "preflight") await setProjectStatus(job.project_id, "new");
      await emit("orchestrator", "warn", `Job "${job.type}" was stopped by the user`);
      return;
    }
    const msg = readableError(maskString(e instanceof Error ? e.message : String(e)));
    await emit("orchestrator", "error", `Job "${job.type}" failed: ${msg}`);
    await finishJob(job.id, "failed", msg);
  } finally {
    endWatch();
  }
}
