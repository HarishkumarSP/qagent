// Shown above every tab while a job is active: what is running, for how long, and a Stop button.
import { useEffect, useState } from "react";
import { Loader2, Square } from "lucide-react";
import { toast } from "sonner";
import type { Job, JobType } from "@qagent/shared";
import { Button } from "@/components/ui/button";
import { useStopJob } from "@/lib/api";

const LABEL: Record<JobType, string> = {
  preflight: "Checking the connection",
  explore: "Exploring the app",
  plan: "Writing scenarios",
  generate: "Writing tests",
  run: "Running the tests",
  send_ticket: "Sending the ticket",
};
const NO_RUNNER_AFTER_S = 15; // the runner polls every 2 s

export function JobBar({ projectId, job, onShowLog }: { projectId: string; job: Job; onShowLog: () => void }) {
  const stop = useStopJob(projectId);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - Date.parse(job.started_at ?? job.created_at)) / 1000));
  const queued = job.status === "queued";

  async function onStop() {
    try {
      await stop.mutateAsync(job.id);
      toast.success("Stopped. You can start again.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not stop the job");
    }
  }

  return (
    <div role="status" className="mt-5 flex flex-wrap items-center gap-3 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm">
      <Loader2 className="size-4 animate-spin text-sky-300" />
      <span className="min-w-0 flex-1">
        {queued ? `Waiting to start: ${LABEL[job.type].toLowerCase()}` : LABEL[job.type]}
        <span className="ml-2 text-muted-foreground tabular-nums" aria-hidden>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
        {queued && seconds > NO_RUNNER_AFTER_S && <span className="block text-amber-300">Nothing has picked this up. Check that the runner is started (pnpm dev:runner) and not busy with another project.</span>}
      </span>
      <Button size="sm" variant="ghost" onClick={onShowLog}>Live log</Button>
      {/* A ticket is sent in a moment, and stopping half way could leave it in Jira unrecorded. */}
      {(job.type !== "send_ticket" || queued) && (
        <Button size="sm" variant="outline" onClick={onStop} disabled={stop.isPending}><Square className="size-3.5" /> Stop</Button>
      )}
    </div>
  );
}
