// Overview: tells the user where they are in the flow and which tab to open next.
import { ArrowRight } from "lucide-react";
import type { Job, Project } from "@qagent/shared";
import { Button } from "@/components/ui/button";
import { isActiveJob, useAppMap, useFailures, useRuns, useScenarios, useScripts, useTickets } from "@/lib/data";

/** Turns errors the user can fix into an instruction. */
export function friendlyError(error: string): string {
  if (/credit balance is too low|insufficient_quota|exceeded your current quota|insufficient credits/i.test(error))
    return "The AI provider account has no credits or quota left. Add credits there, or choose another provider on the AI model page, then start again.";
  if (/not implemented yet/.test(error)) return "This step is not built yet.";
  if (/runner restarted/.test(error)) return "It was interrupted because the runner restarted. Please run it again.";
  return error;
}

export function NextStep({ project, jobs = [], onOpen }: { project: Project; jobs?: Job[]; onOpen: (tab: string) => void }) {
  const id = project.id;
  const map = useAppMap(id);
  const scenarios = useScenarios(id);
  const scripts = useScripts(id);
  const runs = useRuns(id);
  const tickets = useTickets(id);
  const run = runs.data?.[0];
  const failures = useFailures(id, run?.id);
  if ([map, scenarios, scripts, runs, tickets].some((q) => q.isLoading) || failures.isLoading) return null;

  const active = jobs.find(isActiveJob);
  const drafts = scenarios.data?.filter((s) => s.status === "draft").length ?? 0;
  const ticketDrafts = tickets.data?.filter((t) => t.status === "draft").length ?? 0;

  let text: string;
  let go: [tab: string, label: string] | null = null;
  if (active) [text, go] = ["Work in progress. Follow each action as it happens.", ["log", "Open Live log"]];
  else if (run?.status === "done" && failures.data?.length)
    [text, go] = ticketDrafts
      ? [`${failures.data.length} tests failed. Read why under Failures, then approve ${ticketDrafts} ticket draft${ticketDrafts > 1 ? "s" : ""} under Tickets.`, ["failures", "Open Failures"]]
      : [`${failures.data.length} tests failed. Each failure has a cause and evidence.`, ["failures", "Open Failures"]];
  else if (run) [text, go] = ["Look at the latest test run.", ["runs", "Open Runs"]];
  else if (scripts.data?.length) [text, go] = ["The tests are ready to run.", ["scripts", "Open Scripts"]];
  else if (drafts) [text, go] = [`Review ${drafts} scenario${drafts > 1 ? "s" : ""}: approve, edit or reject.`, ["scenarios", "Open Scenarios"]];
  else if (scenarios.data?.length) [text, go] = ["Generate tests from the approved scenarios.", ["scenarios", "Open Scenarios"]];
  else if (map.data) [text, go] = ["The app map is saved. Write the scenarios from it: the app is not explored again.", ["scenarios", "Open Scenarios"]];
  else if (project.status === "ready") text = "Click Start exploration below. The agent then uses the app and draws the app map.";
  else text = "Click Check connection below.";

  return (
    <section aria-label="Next step" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-5 py-4">
      <div>
        <h2 className="text-xs text-muted-foreground">Next step</h2>
        <p className="mt-0.5 text-sm">{text}</p>
      </div>
      {go && <Button size="sm" onClick={() => onOpen(go[0])}>{go[1]} <ArrowRight className="size-3.5" /></Button>}
    </section>
  );
}
