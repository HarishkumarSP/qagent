import { useState } from "react";
import { FlaskConical, Loader2 } from "lucide-react";
import type { Result, Run } from "@qagent/shared";
import { EvidenceDrawer } from "@/components/EvidenceDrawer";
import { Panel, Table } from "@/components/Panel";
import { Pill } from "@/components/Pills";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { useResults, useRuns, useScenarios } from "@/lib/data";
import { cn } from "@/lib/utils";

export function duration(run: Run): string {
  if (!run.started_at || !run.finished_at) return "in progress";
  return `${Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000)} s`;
}

export function RunsTab({ projectId }: { projectId: string }) {
  const { data: runs, isLoading, error, refetch } = useRuns(projectId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (isLoading) return <LoadingRows rows={4} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!runs?.length) return <EmptyState icon={FlaskConical} title="No test runs yet" hint="Click Run tests on the Scripts tab." />;
  const selected = runs.find((r) => r.id === selectedId) ?? runs[0];

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <nav className="max-h-[40rem] space-y-1 overflow-auto" aria-label="Test runs">
        {runs.map((r) => (
          <button key={r.id} onClick={() => setSelectedId(r.id)} aria-current={r.id === selected.id}
            className={cn("w-full space-y-1 rounded-lg border border-border p-3 text-left text-sm hover:bg-muted/40", r.id === selected.id && "bg-muted")}>
            <span className="flex items-center justify-between gap-2">
              {r.started_at ? new Date(r.started_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : "Run"}
              {r.status !== "done" && <Pill value={r.status} />}
            </span>
            <span className="block text-xs text-muted-foreground">
              {r.summary ? `${r.summary.passed} passed, ${r.summary.failed} failed` : "Running tests"} · {duration(r)}
            </span>
          </button>
        ))}
      </nav>
      <RunDetail projectId={projectId} run={selected} />
    </div>
  );
}

function RunDetail({ projectId, run }: { projectId: string; run: Run }) {
  const { data: results, isLoading, error, refetch } = useResults(projectId, run.id);
  const { data: scenarios = [] } = useScenarios(projectId);
  const [open, setOpen] = useState<{ result: Result; title: string } | null>(null);
  if (isLoading) return <LoadingRows rows={5} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  const ids = [...new Set((results ?? []).map((r) => r.scenario_id))];
  const title = (id: string | null) => scenarios.find((s) => s.id === id)?.title ?? "Scenario no longer exists";
  const cell = (id: string | null, kind: Result["kind"]) => {
    const found = results!.filter((r) => r.scenario_id === id && r.kind === kind);
    if (!found.length) return <span className="text-xs text-muted-foreground">No test</span>;
    return found.map((r) => (
      <button key={r.id} onClick={() => setOpen({ result: r, title: title(id) })} className="mr-2 inline-flex items-center gap-2 rounded-md hover:underline" aria-label={`${kind.toUpperCase()} ${r.status}: ${title(id)}`}>
        <Pill value={r.status} /> <span className="text-xs text-muted-foreground">{((r.duration_ms ?? 0) / 1000).toFixed(1)} s</span>
      </button>
    ));
  };

  return (
    <Panel title="Results by scenario" hint="Click a result to see its evidence.">
      {ids.length ? (
        <Table head={["Scenario", "UI test", "API test"]} rows={ids.map((id) => [title(id), cell(id, "ui"), cell(id, "api")])} />
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {run.status === "running" ? <><Loader2 className="size-4 animate-spin" /> Tests are running. Follow them in the Live log.</> : "This run has no results. The Live log shows why."}
        </p>
      )}
      <EvidenceDrawer result={open?.result ?? null} title={open?.title ?? ""} onClose={() => setOpen(null)} />
    </Panel>
  );
}
