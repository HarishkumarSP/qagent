import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type { Result } from "@qagent/shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table } from "@/components/Panel";
import { Pill } from "@/components/Pills";
import { evidenceJson, signedUrl } from "@/lib/data";
import { cn } from "@/lib/utils";

interface Har { log: { entries: { time: number; request: { method: string; url: string }; response: { status: number } }[] } }
interface ApiCall { method: string; path: string; status: number; ms: number; request: unknown; response: unknown }

export function EvidenceDrawer({ result, title, onClose }: { result: Result | null; title: string; onClose: () => void }) {
  return (
    <Sheet open={Boolean(result)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-3xl">
        {result && (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2"><Pill value={result.status} /> {title}</SheetTitle>
              <SheetDescription>{result.kind.toUpperCase()} test · {((result.duration_ms ?? 0) / 1000).toFixed(1)} s · correlation id {result.correlation_id ?? "none"}</SheetDescription>
            </SheetHeader>
            <Body result={result} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Body({ result: r }: { result: Result }) {
  const e = r.evidence;
  const none = Object.values(e).every((v) => !v);
  async function downloadTrace() {
    try {
      window.location.href = await signedUrl(e.trace!, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open the trace");
    }
  }
  return (
    <div className="space-y-6 px-4 pb-8">
      {r.error_message && <Block title="Error"><pre className="max-h-60 overflow-auto rounded-md bg-black/40 p-3 text-xs whitespace-pre-wrap">{r.error_message}</pre></Block>}
      {none && <p className="text-sm text-muted-foreground">{r.status === "passed" ? "Evidence is uploaded for failed tests only." : "No evidence: this test never started."}</p>}
      {e.screenshot && <Block title="Screenshot"><Media path={e.screenshot} kind="image" /></Block>}
      {e.video && <Block title="Video"><Media path={e.video} kind="video" /></Block>}
      {e.console && (
        <Block title="Console">
          <JsonFile<{ type: string; text: string }[]> path={e.console}>
            {(lines) => lines.length ? <ul className="space-y-1 font-mono text-xs">{lines.map((l, i) => <li key={i} className={cn("break-words", /error/.test(l.type) && "text-red-300")}>[{l.type}] {l.text}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nothing was written to the console.</p>}
          </JsonFile>
        </Block>
      )}
      {e.har && (
        <Block title="Network">
          <JsonFile<Har> path={e.har}>
            {(har) => <Table mono head={["Method", "URL", "Status", "Time"]} rows={har.log.entries.map((x) => [x.request.method, <span key="u" className="break-all">{x.request.url}</span>, <Status key="s" code={x.response.status} />, `${Math.round(x.time)} ms`])} />}
          </JsonFile>
        </Block>
      )}
      {e.api && (
        <Block title="API calls made by the test">
          <JsonFile<ApiCall[]> path={e.api}>
            {(calls) => (
              <ul className="space-y-3">
                {calls.map((c, i) => (
                  <li key={i} className="space-y-1 font-mono text-xs">
                    <p>{c.method} {c.path} <Status code={c.status} /> · {c.ms} ms</p>
                    <pre className="max-h-40 overflow-auto rounded-md bg-black/40 p-2 whitespace-pre-wrap">{`Request: ${JSON.stringify(c.request, null, 2)}\nResponse: ${JSON.stringify(c.response, null, 2)}`}</pre>
                  </li>
                ))}
              </ul>
            )}
          </JsonFile>
        </Block>
      )}
      {e.trace && (
        <Block title="Trace">
          <Button size="sm" variant="outline" onClick={downloadTrace}><Download className="size-3.5" /> Download trace</Button>
          <p className="mt-2 text-xs text-muted-foreground">Open it with <code>npx playwright show-trace trace.zip</code> or at trace.playwright.dev.</p>
        </Block>
      )}
    </div>
  );
}

const Status = ({ code }: { code: number }) => <span className={code >= 400 ? "text-red-300" : "text-emerald-300"}>{code}</span>;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3 className="mb-2 text-sm font-medium">{title}</h3>{children}</section>;
}

const LoadError = ({ error }: { error: unknown }) => <p className="text-sm text-destructive">Could not load this file: {error instanceof Error ? error.message : String(error)}</p>;

function Media({ path, kind }: { path: string; kind: "image" | "video" }) {
  const { data, error } = useQuery({ queryKey: ["signed", path], queryFn: () => signedUrl(path), staleTime: 30 * 60_000 });
  if (error) return <LoadError error={error} />;
  if (!data) return <Skeleton className="aspect-video w-full" />;
  return kind === "image" ? <img src={data} alt="The page when the test failed" className="w-full rounded-md border border-border" /> : <video src={data} controls className="w-full rounded-md border border-border" />;
}

function JsonFile<T>({ path, children }: { path: string; children: (data: T) => ReactNode }) {
  const { data, error } = useQuery({ queryKey: ["file", path], queryFn: () => evidenceJson<T>(path), staleTime: Infinity });
  if (error) return <LoadError error={error} />;
  if (!data) return <Skeleton className="h-16 w-full" />;
  return <>{children(data)}</>;
}
