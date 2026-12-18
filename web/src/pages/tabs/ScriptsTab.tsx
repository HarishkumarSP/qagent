import { useState } from "react";
import { Highlight, themes } from "prism-react-renderer";
import { Copy, FileCode2, GitBranch, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import type { Job, Project, Script } from "@qagent/shared";
import { hasLogin } from "@qagent/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/Panel";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { isActiveJob, useQueueJob, useScenarios, useScripts } from "@/lib/data";
import { cn } from "@/lib/utils";

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => void toast.success("Copied"), () => void toast.error("Could not copy"));

export function ScriptsTab({ project, jobs, onRun }: { project: Project; jobs?: Job[]; onRun: () => void }) {
  const { data: scripts, isLoading, error, refetch } = useScripts(project.id);
  const { data: scenarios = [] } = useScenarios(project.id);
  const queue = useQueueJob(project.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (isLoading) return <LoadingRows rows={4} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!scripts?.length) return <EmptyState icon={FileCode2} title="No tests yet" hint="Approve scenarios, then click Generate tests on the Scenarios tab." />;

  const groups: { title: string; files: Script[] }[] = scenarios
    .map((s) => ({ title: s.title, files: scripts.filter((f) => f.scenario_id === s.id) }))
    .filter((g) => g.files.length);
  const grouped = new Set(groups.flatMap((g) => g.files));
  const shared = scripts.filter((f) => !grouped.has(f));
  if (shared.length) groups.push({ title: "Page objects and data", files: shared });

  const selected = scripts.find((s) => s.id === selectedId) ?? groups[0].files[0];
  const pair = selected.scenario_id ? scripts.filter((s) => s.scenario_id === selected.scenario_id) : [selected];
  const branch = scripts.find((s) => s.branch)?.branch;
  const running = jobs?.some((j) => j.type === "run" && isActiveJob(j)) ?? false;
  const login = hasLogin(project) ? `; $env:LOGIN_URL='${project.login_url}'; $env:TEST_USER='${project.login_user}'; $env:TEST_PASSWORD='<test password>'` : "";
  const command = `cd runner/generated-tests/${project.slug}\n$env:BASE_URL='${project.base_url}'${login}\nnpx playwright test`;

  async function run() {
    try {
      await queue.mutateAsync({ type: "run" });
      toast.success("Test run queued");
      onRun();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not queue the run");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          {scripts.length} files
          {branch && <Badge variant="outline" className="font-mono"><GitBranch className="size-3" /> {branch}</Badge>}
        </div>
        <Button onClick={run} disabled={running || queue.isPending}>
          {running ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} {running ? "Running…" : "Run tests"}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <nav className="max-h-[36rem] space-y-4 overflow-auto rounded-lg border border-border p-3" aria-label="Generated files">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="mb-1 px-2 text-xs text-muted-foreground">{g.title}</p>
              {g.files.map((f) => (
                <button key={f.id} onClick={() => setSelectedId(f.id)} aria-current={f.id === selected.id}
                  className={cn("block w-full truncate rounded-md px-2 py-1 text-left font-mono text-xs hover:bg-muted", f.id === selected.id && "bg-muted")} title={f.file_path}>
                  {f.file_path}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className={cn("grid min-w-0 gap-4", pair.length > 1 && "xl:grid-cols-2")}>
          {pair.map((f) => <CodeView key={f.id} script={f} />)}
        </div>
      </div>

      <Panel title="How to run without QAgent" hint="Plain Playwright in PowerShell, no AI involved. The README in the folder has the macOS and Linux version."
        action={<Button size="sm" variant="ghost" onClick={() => copy(command)}><Copy className="size-3.5" /> Copy</Button>}>
        <pre className="overflow-auto rounded-md bg-black/40 p-3 text-xs">{command}</pre>
      </Panel>
    </div>
  );
}

function CodeView({ script }: { script: Script }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border">
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <span className="truncate font-mono text-xs">{script.file_path}</span>
        <Button size="sm" variant="ghost" aria-label={`Copy ${script.file_path}`} onClick={() => copy(script.code)}><Copy className="size-3.5" /></Button>
      </div>
      <Highlight theme={themes.vsDark} code={script.code.trimEnd()} language={script.file_path.endsWith(".json") ? "json" : "tsx"}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre className="max-h-[33rem] overflow-auto p-3 text-xs leading-5">
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                <span className="mr-4 inline-block w-6 text-right text-muted-foreground/60 select-none">{i + 1}</span>
                {line.map((t, k) => <span key={k} {...getTokenProps({ token: t })} />)}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  );
}
