// Overview: pipeline stepper and headline numbers of the latest run.
import { Check, CircleAlert, Loader2 } from "lucide-react";
import type { Job, JobType, Project } from "@qagent/shared";
import { isActiveJob, useFailures, useRuns, useScenarios, useTickets } from "@/lib/data";
import { cn } from "@/lib/utils";

type State = "todo" | "active" | "done" | "failed";

export function Pipeline({ project, jobs = [], onOpen }: { project: Project; jobs?: Job[]; onOpen: (tab: string) => void }) {
  const { data: scenarios = [] } = useScenarios(project.id);
  const { data: runs = [] } = useRuns(project.id);
  const { data: tickets = [] } = useTickets(project.id);
  const run = runs[0];

  const fromJob = (type: JobType): State => {
    const job = jobs.find((j) => j.type === type); // newest first
    return !job ? "todo" : isActiveJob(job) ? "active" : job.status === "done" ? "done" : "failed";
  };
  const review: State = !scenarios.length ? "todo" : scenarios.some((s) => s.status === "draft") ? "active" : "done";
  const afterRun: State = !run ? "todo" : run.status === "analysing" ? "active" : run.status === "done" ? "done" : "todo";
  const steps: [name: string, state: State, tab: string][] = [
    ["Preflight", fromJob("preflight"), "log"],
    ["Explore", fromJob("explore"), "map"],
    ["Plan", fromJob("plan"), "scenarios"],
    ["Review", review, "scenarios"],
    ["Generate", fromJob("generate"), "scripts"],
    ["Run", run?.status === "analysing" ? "done" : fromJob("run"), "runs"],
    ["Analyse", afterRun, "failures"],
    ["Report", tickets.length ? "done" : "todo", "tickets"],
  ];

  return (
    <ol className="flex flex-wrap gap-x-2 gap-y-3 rounded-lg border border-border p-4" aria-label="Pipeline">
      {steps.map(([name, state, tab], i) => (
        <li key={name} className="flex items-center gap-2 text-sm">
          <button onClick={() => onOpen(tab)} aria-label={`${name}: ${state}`} className="flex items-center gap-2 rounded-md hover:underline">
          <span className={cn("flex size-6 items-center justify-center rounded-full border text-xs",
            state === "done" && "border-emerald-500/50 bg-emerald-500/15 text-emerald-300", state === "active" && "border-sky-500/50 bg-sky-500/15 text-sky-300",
            state === "failed" && "border-red-500/50 bg-red-500/15 text-red-300", state === "todo" && "border-border text-muted-foreground")}>
            {state === "done" ? <Check className="size-3.5" /> : state === "failed" ? <CircleAlert className="size-3.5" /> : state === "active" && name !== "Review" ? <Loader2 className="size-3.5 animate-spin" /> : i + 1}
          </span>
          <span className={state === "todo" ? "text-muted-foreground" : ""}>{name}</span>
          </button>
          {i < steps.length - 1 && <span className="h-px w-4 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

export function Kpis({ projectId }: { projectId: string }) {
  const { data: runs = [] } = useRuns(projectId);
  const run = runs.find((r) => r.summary);
  const { data: failures = [] } = useFailures(projectId, run?.id);
  if (!run?.summary) return null;
  const count = (...c: string[]) => failures.filter((f) => c.includes(f.category)).length;
  const tiles: [string, string | number][] = [
    ["Tests run", run.summary.total],
    ["Pass rate", run.summary.total ? `${Math.round((run.summary.passed / run.summary.total) * 100)}%` : "–"],
    ["Failed on a defect", count("backend_defect", "frontend_defect")],
    ["Script issues", count("script_issue")],
    ["Needs review", failures.filter((f) => f.needs_review).length],
  ];
  return (
    <section aria-label="Latest run">
      <h2 className="mb-2 text-sm text-muted-foreground">Latest run</h2>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end rounded-lg border border-border p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
