import { useState } from "react";
import { Check, ChevronDown, ClipboardList, Pencil, RefreshCw, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import type { Job, Requirement, Scenario } from "@qagent/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Panel, Table } from "@/components/Panel";
import { Pill } from "@/components/Pills";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { isActiveJob, useAppMap, useQueueJob, useRequirements, useScenarios, useScripts, useUpdateScenarios } from "@/lib/data";
import { cn } from "@/lib/utils";

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

export function ScenariosTab({ projectId, jobs }: { projectId: string; jobs?: Job[] }) {
  const { data: scenarios, isLoading, error, refetch } = useScenarios(projectId);
  const { data: requirements = [] } = useRequirements(projectId);
  const { data: scripts = [] } = useScripts(projectId);
  const { data: map } = useAppMap(projectId);
  const update = useUpdateScenarios(projectId);
  const queue = useQueueJob(projectId);

  if (isLoading) return <LoadingRows rows={4} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const planning = jobs?.some((j) => j.type === "plan" && isActiveJob(j)) ?? false;
  const start = (type: "generate" | "plan", payload?: Record<string, unknown>) =>
    queue.mutateAsync({ type, payload }).then(
      () => void toast.success(type === "generate" ? "Test generation queued" : "Scenario writing queued"),
      (e) => void toast.error(message(e)),
    );
  if (!scenarios?.length)
    return (
      <EmptyState
        icon={ClipboardList}
        title={planning ? "Writing scenarios…" : "No scenarios yet"}
        hint={map ? "They are written from the saved app map and your requirements. The app is not explored again." : "Explore the app first. Scenarios are then written from the app map and your requirements."}
        action={map && <Button disabled={planning || queue.isPending} onClick={() => start("plan")}><Sparkles className="size-4" /> {planning ? "Writing…" : "Write scenarios"}</Button>}
      />
    );

  const by = (s: Scenario["status"]) => scenarios.filter((x) => x.status === s);
  const approved = by("approved");
  const drafts = by("draft");
  const withoutTests = approved.filter((s) => !scripts.some((f) => f.scenario_id === s.id));
  const journeys = [...new Set(scenarios.map((s) => s.journey))];
  const generating = jobs?.some((j) => j.type === "generate" && isActiveJob(j)) ?? false;

  const save = (ids: string[], patch: Partial<Scenario>) => update.mutateAsync({ ids, patch }).catch((e) => void toast.error(message(e)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {drafts.length} to review · {approved.length} approved · {by("rejected").length} rejected
        </p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!drafts.length || update.isPending} onClick={() => save(drafts.map((s) => s.id), { status: "approved", review_comment: null })}>
            <Check className="size-4" /> Approve all
          </Button>
          <Button disabled={!withoutTests.length || generating || queue.isPending} title={approved.length && !withoutTests.length ? "Every approved scenario has tests" : undefined} onClick={() => start("generate")}>
            <Sparkles className="size-4" /> {generating ? "Generating…" : `Generate tests (${withoutTests.length})`}
          </Button>
        </div>
      </div>

      {journeys.map((j) => (
        <Panel key={j} title={j}>
          <ul className="divide-y divide-border">
            {scenarios.filter((s) => s.journey === j).map((s) => (
              <ScenarioRow key={s.id} scenario={s} onSave={(patch) => save([s.id], patch)} onRegenerate={() => start("plan", { scenarioId: s.id })} />
            ))}
          </ul>
        </Panel>
      ))}

      <Coverage requirements={requirements} scenarios={scenarios} />
      <Panel title="Will be generated" hint="Approved scenarios that have no tests yet. Finished tests are kept, so you can stop and continue at any time.">
        {withoutTests.length ? (
          <ul className="list-inside list-disc space-y-1 text-sm">{withoutTests.map((s) => <li key={s.id}>{s.title}</li>)}</ul>
        ) : (
          <p className="text-sm text-muted-foreground">{approved.length ? "Every approved scenario has tests." : "Approve at least one scenario."}</p>
        )}
      </Panel>
    </div>
  );
}

function ScenarioRow({ scenario: s, onSave, onRegenerate }: { scenario: Scenario; onSave: (p: Partial<Scenario>) => Promise<unknown>; onRegenerate: () => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | "reject">("view");
  const [steps, setSteps] = useState("");
  const [expected, setExpected] = useState("");
  const [comment, setComment] = useState("");

  const edit = () => {
    setSteps(s.steps.join("\n"));
    setExpected(s.expected);
    setMode("edit");
  };
  const saveEdit = async () => {
    // An edited scenario needs a fresh review.
    await onSave({ steps: steps.split("\n").map((x) => x.trim()).filter(Boolean), expected: expected.trim(), status: "draft" });
    setMode("view");
  };
  const reject = async () => {
    await onSave({ status: "rejected", review_comment: comment.trim() });
    setMode("view");
  };

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} />
          <Pill value={s.type} />
          <Badge variant="outline" className="font-mono">{s.requirement_code}</Badge>
          <span className="truncate text-sm">{s.title}</span>
        </button>
        <Pill value={s.status} />
        {s.status !== "approved" && (
          <Button size="sm" variant="outline" onClick={() => onSave({ status: "approved", review_comment: null })}><Check className="size-3.5" /> Approve</Button>
        )}
        {s.status !== "rejected" && (
          <Button size="sm" variant="ghost" onClick={() => { setComment(""); setMode("reject"); setOpen(true); }}><X className="size-3.5" /> Reject</Button>
        )}
      </div>
      {open && (
        <div className="mt-3 space-y-3 pl-7 text-sm">
          {mode === "edit" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`steps-${s.id}`}>Steps (one per line)</Label>
                <Textarea id={`steps-${s.id}`} rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`expected-${s.id}`}>Expected result</Label>
                <Textarea id={`expected-${s.id}`} rows={2} value={expected} onChange={(e) => setExpected(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button size="sm" disabled={!steps.trim() || !expected.trim()} onClick={saveEdit}>Save</Button>
                <Button size="sm" variant="ghost" onClick={() => setMode("view")}>Cancel</Button>
              </div>
            </>
          ) : (
            <>
              <ol className="list-inside list-decimal space-y-1">{s.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
              <p><span className="text-muted-foreground">Expected:</span> {s.expected}</p>
              {Object.keys(s.test_data).length > 0 && <pre className="overflow-auto rounded-md bg-muted/40 p-2 text-xs">{JSON.stringify(s.test_data, null, 2)}</pre>}
              {mode === "view" && <Button size="sm" variant="ghost" onClick={edit}><Pencil className="size-3.5" /> Edit</Button>}
            </>
          )}
          {mode === "reject" && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <Label htmlFor={`comment-${s.id}`}>Why is it rejected?</Label>
              <Textarea id={`comment-${s.id}`} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="For example: use a file with 3 duplicate rows" />
              <div className="flex gap-2">
                <Button size="sm" variant="destructive" disabled={!comment.trim()} onClick={reject}>Reject</Button>
                <Button size="sm" variant="ghost" onClick={() => setMode("view")}>Cancel</Button>
              </div>
            </div>
          )}
          {s.status === "rejected" && mode === "view" && (
            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
              <span>Comment: {s.review_comment}</span>
              <Button size="sm" variant="outline" onClick={onRegenerate}><RefreshCw className="size-3.5" /> Regenerate</Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Coverage({ requirements, scenarios }: { requirements: Requirement[]; scenarios: Scenario[] }) {
  if (!requirements.length) return null;
  const count = (code: string, type: Scenario["type"]) => scenarios.filter((s) => s.requirement_code === code && s.status === "approved" && s.type === type).length;
  const covered = requirements.filter((r) => scenarios.some((s) => s.requirement_code === r.code && s.status === "approved")).length;
  return (
    <Panel title="Coverage" hint={`${covered} of ${requirements.length} requirements have an approved scenario`}>
      <Table
        head={["Requirement", "Positive", "Negative", "Edge", "Covered"]}
        rows={requirements.map((r) => {
          const n = (["positive", "negative", "edge"] as const).map((t) => count(r.code, t));
          return [
            <span key="r"><span className="font-mono text-xs">{r.code}</span> {r.title}{r.found === false && <Badge variant="outline" className="ml-2 border-amber-500/40 text-amber-300">Not found in app</Badge>}</span>,
            ...n.map((x) => x || "–"),
            n.some(Boolean) ? <span key="c" className="text-emerald-400">✓ Yes</span> : <span key="c" className="text-red-400">✗ No</span>,
          ];
        })}
      />
    </Panel>
  );
}
