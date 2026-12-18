import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Compass, Loader2, PlugZap, ScrollText } from "lucide-react";
import { toast } from "sonner";
import type { AgentEvent, EventLevel, Job, Project } from "@qagent/shared";
import { hasLogin } from "@qagent/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { StatusBadge } from "@/components/StatusBadge";
import { Kpis, Pipeline } from "@/components/Pipeline";
import { JobBar } from "@/components/JobBar";
import { friendlyError, NextStep } from "@/components/NextStep";
import { isActiveJob, useAppMap, useProjectRefresh } from "@/lib/data";
import { AppMapTab } from "./tabs/AppMapTab";
import { ScenariosTab } from "./tabs/ScenariosTab";
import { ScriptsTab } from "./tabs/ScriptsTab";
import { RunsTab } from "./tabs/RunsTab";
import { FailuresTab } from "./tabs/FailuresTab";
import { TicketsTab } from "./tabs/TicketsTab";
import { useEnqueueJob, useJobs, useLiveEvents, useProject } from "@/lib/api";
import { cn } from "@/lib/utils";

export function ProjectPage() {
  const { id = "" } = useParams();
  const { data: project, isLoading, error, refetch } = useProject(id);
  // Lives here, not in a tab: the Realtime subscription must survive tab switches.
  const { data: jobs, error: jobsError } = useJobs(id);
  useProjectRefresh(id, jobs);
  const [tab, setTab] = useState("overview");
  const activeJob = jobs?.filter(isActiveJob).at(-1); // oldest first: that is the one being worked on
  // A saved "checking" is only true while a check is active, for example not after the runner was closed.
  const checking = jobs?.some((j) => j.type === "preflight" && isActiveJob(j)) ?? false;
  const status = checking ? "checking" : project?.status === "checking" && jobs ? "new" : project?.status;

  return (
    <div className="flex min-h-0 flex-1 flex-col p-8">
      <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Projects
      </Link>
      {isLoading && <div className="mt-6"><LoadingRows rows={2} /></div>}
      {error && <div className="mt-6"><ErrorState error={error} onRetry={() => refetch()} /></div>}
      {project && (
        <>
          <div className="mt-3 flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
            <StatusBadge status={status ?? project.status} />
          </div>
          <p className="mt-1 font-mono text-xs text-muted-foreground">{project.base_url}</p>

          {activeJob && <JobBar key={activeJob.id} projectId={project.id} job={activeJob} onShowLog={() => setTab("log")} />}
          <Tabs value={tab} onValueChange={setTab} className="mt-6 flex min-h-0 flex-1 flex-col">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="log">Live log</TabsTrigger>
              <TabsTrigger value="map">App map</TabsTrigger>
              <TabsTrigger value="scenarios">Scenarios</TabsTrigger>
              <TabsTrigger value="scripts">Scripts</TabsTrigger>
              <TabsTrigger value="runs">Runs</TabsTrigger>
              <TabsTrigger value="failures">Failures</TabsTrigger>
              <TabsTrigger value="tickets">Tickets</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="mt-6">
              <Overview project={project} jobs={jobs} jobsError={jobsError} checking={checking} onOpen={setTab} />
            </TabsContent>
            <TabsContent value="log" className="mt-6 flex min-h-0 flex-1 flex-col">
              <LiveLog projectId={project.id} />
            </TabsContent>
            <TabsContent value="map" className="mt-6"><AppMapTab projectId={project.id} /></TabsContent>
            <TabsContent value="scenarios" className="mt-6"><ScenariosTab projectId={project.id} jobs={jobs} /></TabsContent>
            <TabsContent value="scripts" className="mt-6"><ScriptsTab project={project} jobs={jobs} onRun={() => setTab("runs")} /></TabsContent>
            <TabsContent value="runs" className="mt-6"><RunsTab projectId={project.id} /></TabsContent>
            <TabsContent value="failures" className="mt-6"><FailuresTab projectId={project.id} /></TabsContent>
            <TabsContent value="tickets" className="mt-6"><TicketsTab projectId={project.id} jobs={jobs} /></TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

const JOB_NAME: Record<Job["type"], string> = {
  preflight: "Connection check", explore: "Exploration", plan: "Scenario writing", generate: "Test generation", run: "Test run", send_ticket: "Ticket",
};

function Overview({ project, jobs, jobsError, checking, onOpen }: { project: Project; jobs?: Job[]; jobsError: Error | null; checking: boolean; onOpen: (tab: string) => void }) {
  const enqueue = useEnqueueJob(project.id);
  const { data: map } = useAppMap(project.id);
  const exploring = jobs?.some((j) => j.type === "explore" && isActiveJob(j)) ?? false;
  const last = jobs?.[0];

  async function run(type: "preflight" | "explore") {
    if (type === "explore" && map && !window.confirm("The app map is saved already. Exploring again uses AI credits and replaces the map and the scenario drafts. Continue?")) return;
    try {
      await enqueue.mutateAsync(type);
      toast.success(type === "preflight" ? "Connection check queued" : "Exploration queued");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not queue the job");
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <Pipeline project={project} jobs={jobs} onOpen={onOpen} />
      {jobs && <NextStep project={project} jobs={jobs} onOpen={onOpen} />}
      <Kpis projectId={project.id} />
      <div className="rounded-lg border border-border p-5">
        <h2 className="font-medium">Connection</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Checks that <span className="font-mono">{project.base_url}</span> is reachable{hasLogin(project) ? " and that the test login works" : ""}.
        </p>

        {last?.status === "failed" && last.error && (
          <p role="alert" className="mt-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
            <span className="font-medium">{JOB_NAME[last.type]}:</span> {friendlyError(last.error)}
          </p>
        )}
        {project.status === "ready" && !checking && (
          <p className="mt-4 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
            {hasLogin(project) ? "URL reachable and login OK." : "URL reachable (no login needed)."} Exploration can start.
          </p>
        )}
        {jobsError && <div className="mt-4"><ErrorState error={jobsError} /></div>}

        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => run("preflight")} disabled={checking || enqueue.isPending}>
            {checking ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
            {checking ? "Checking…" : "Check connection"}
          </Button>
          <Button
            onClick={() => run("explore")}
            disabled={project.status !== "ready" || exploring || enqueue.isPending}
            title={project.status !== "ready" ? "Run Check connection first" : undefined}
          >
            {exploring ? <Loader2 className="size-4 animate-spin" /> : <Compass className="size-4" />}
            {exploring ? "Exploring…" : map ? "Explore again" : "Start exploration"}
          </Button>
        </div>
      </div>

      <dl className="grid grid-cols-[10rem_1fr] gap-y-2 rounded-lg border border-border p-5 text-sm">
        <dt className="text-muted-foreground">Site</dt>
        <dd className="font-mono text-xs">{project.base_url}</dd>
        {hasLogin(project) ? (
          <>
            <dt className="text-muted-foreground">Login URL</dt>
            <dd className="font-mono text-xs">{project.login_url}</dd>
            <dt className="text-muted-foreground">Test user</dt>
            <dd className="font-mono text-xs">{project.login_user}</dd>
            <dt className="text-muted-foreground">Password</dt>
            <dd className="text-xs text-muted-foreground">{project.secret_id ? "Stored in Vault" : "Missing"}</dd>
          </>
        ) : (
          <>
            <dt className="text-muted-foreground">Login</dt>
            <dd className="text-xs">None: public site, tested without signing in</dd>
          </>
        )}
        <dt className="text-muted-foreground">Allowed paths</dt>
        <dd className="font-mono text-xs">{project.allowed_paths.join(", ") || "whole app"}</dd>
        <dt className="text-muted-foreground">Blocked words</dt>
        <dd className="font-mono text-xs">{project.blocked_words.join(", ") || "none"}</dd>
        <dt className="text-muted-foreground">Jira</dt>
        <dd className="text-xs">{project.jira_auto_create ? "Create tickets automatically" : "Drafts for approval"}</dd>
      </dl>
    </div>
  );
}

const LEVEL_STYLE: Record<EventLevel, string> = {
  info: "text-sky-300",
  warn: "text-amber-300",
  error: "text-red-400",
  success: "text-emerald-400",
};

function LiveLog({ projectId }: { projectId: string }) {
  const [live, setLive] = useState<AgentEvent[]>([]);
  const onEvent = useCallback((e: AgentEvent) => setLive((prev) => [...prev, e]), []);
  const { data: initial, isLoading, error, refetch } = useLiveEvents(projectId, onEvent);
  const bottomRef = useRef<HTMLDivElement>(null);

  const seen = new Set<string>();
  const events = [...(initial ?? []), ...live].filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [events.length]);

  if (isLoading) return <LoadingRows rows={4} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (events.length === 0)
    return <EmptyState icon={ScrollText} title="No activity yet" hint="Agent events appear here live, for example after Check connection." />;

  return (
    <div className="min-h-[20rem] flex-1 overflow-auto rounded-lg border border-border bg-black/40 p-3 font-mono text-xs" role="log" aria-live="polite">
      {events.map((e) => (
        <div key={e.id} className="flex items-start gap-3 py-1">
          <time className="shrink-0 text-muted-foreground" dateTime={e.created_at}>
            {new Date(e.created_at).toLocaleTimeString()}
          </time>
          <Badge variant="outline" className="shrink-0 font-mono text-[10px]">{e.agent}</Badge>
          <span className={cn("w-14 shrink-0 uppercase", LEVEL_STYLE[e.level])}>{e.level}</span>
          <span className="break-words whitespace-pre-wrap">{e.message}</span>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
