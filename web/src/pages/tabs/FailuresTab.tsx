import { useState } from "react";
import { CircleCheck, Eye, FlaskConical } from "lucide-react";
import type { Failure, FailureCategory, Result } from "@qagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EvidenceDrawer } from "@/components/EvidenceDrawer";
import { CATEGORY, CategoryBadge, Pill } from "@/components/Pills";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { useFailures, useResults, useRuns, useScenarios } from "@/lib/data";
import { cn } from "@/lib/utils";

type Filter = "all" | "review" | FailureCategory;

export function FailuresTab({ projectId }: { projectId: string }) {
  const runs = useRuns(projectId);
  const [runId, setRunId] = useState<string | null>(null);
  const run = runs.data?.find((r) => r.id === runId) ?? runs.data?.[0];
  const { data: failures, isLoading, error, refetch } = useFailures(projectId, run?.id);
  const { data: results = [] } = useResults(projectId, run?.id);
  const { data: scenarios = [] } = useScenarios(projectId);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<{ result: Result; title: string } | null>(null);

  if (runs.isLoading || isLoading) return <LoadingRows rows={3} />;
  if (runs.error || error) return <ErrorState error={runs.error ?? error} onRetry={() => refetch()} />;
  if (!run) return <EmptyState icon={FlaskConical} title="No test runs yet" hint="Failures are analysed after each run." />;

  const all = failures ?? [];
  const matches = (f: Failure, k: Filter) => k === "all" || (k === "review" ? f.needs_review : f.category === k);
  const filters: [Filter, string][] = [["all", "All"], ["review", "Needs review"], ...(Object.entries(CATEGORY) as [FailureCategory, { label: string }][]).map(([k, v]) => [k, v.label] as [Filter, string])];
  const shown = all.filter((f) => matches(f, filter));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Test run" value={run.id} onChange={(e) => setRunId(e.target.value)} className="h-8 rounded-md border border-border bg-background px-2 text-sm">
          {runs.data!.map((r, i) => <option key={r.id} value={r.id}>{r.started_at ? new Date(r.started_at).toLocaleString() : r.id}{i === 0 ? " (latest)" : ""}</option>)}
        </select>
        {filters.filter(([k]) => k === "all" || all.some((f) => matches(f, k))).map(([k, label]) => (
          <Button key={k} size="sm" variant={filter === k ? "secondary" : "ghost"} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label} ({all.filter((f) => matches(f, k)).length})
          </Button>
        ))}
      </div>

      {all.length === 0 && (
        run.status === "done"
          ? <EmptyState icon={CircleCheck} title="No failures in this run" hint="Every test passed." />
          : <EmptyState icon={FlaskConical} title={run.status === "failed" ? "This run did not finish" : "Analysis in progress"} hint="The Live log shows the details." />
      )}
      {shown.map((f) => {
        const result = results.find((r) => r.id === f.result_id);
        const other = results.find((r) => r.scenario_id === f.scenario_id && r.id !== f.result_id && r.kind !== result?.kind);
        const title = scenarios.find((s) => s.id === f.scenario_id)?.title ?? "Scenario no longer exists";
        return (
          <article key={f.id} className="space-y-4 rounded-lg border border-border p-5">
            <div className="flex flex-wrap items-center gap-3">
              <CategoryBadge value={f.category} />
              {f.needs_review && <Badge variant="outline" className="border-amber-500/40 bg-amber-500/15 text-amber-300">Needs review</Badge>}
              <h2 className="min-w-0 flex-1 font-medium">{title}</h2>
              <Confidence value={f.confidence} />
            </div>
            <p className="max-w-3xl text-sm">{f.explanation}</p>
            {f.evidence_quotes.length > 0 && (
              <pre className="max-h-64 overflow-auto rounded-md bg-black/40 p-3 text-xs leading-5 whitespace-pre-wrap">
                {f.evidence_quotes.map((q, i) => <div key={i} className={cn(/^at /.test(q) ? "pl-4 text-muted-foreground" : /error|→ [45]\d\d/i.test(q) ? "text-red-300" : "")}>{q}</div>)}
              </pre>
            )}
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {result && <span className="flex items-center gap-2">{result.kind.toUpperCase()} <Pill value={result.status} /></span>}
              {other && <span className="flex items-center gap-2">{other.kind.toUpperCase()} <Pill value={other.status} /></span>}
              {result && <Button size="sm" variant="outline" onClick={() => setOpen({ result, title })}><Eye className="size-3.5" /> View evidence</Button>}
            </div>
          </article>
        );
      })}
      <EvidenceDrawer result={open?.result ?? null} title={open?.title ?? ""} onClose={() => setOpen(null)} />
    </div>
  );
}

function Confidence({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground" role="meter" aria-label="Confidence" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      Confidence
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
        <span className={cn("block h-full", pct >= 80 ? "bg-emerald-400" : pct >= 60 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${pct}%` }} />
      </span>
      {pct}%
    </div>
  );
}
