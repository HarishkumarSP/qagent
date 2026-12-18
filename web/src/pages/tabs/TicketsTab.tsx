import { useEffect, useRef, useState, type ReactNode } from "react";
import { ClipboardCopy, ExternalLink, Loader2, Send, Ticket as TicketIcon } from "lucide-react";
import { toast } from "sonner";
import type { Job } from "@qagent/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CategoryBadge, Pill } from "@/components/Pills";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { isActiveJob, signedUrl, useQueueJob, useTickets } from "@/lib/data";
import { cn } from "@/lib/utils";
import { qaSummary } from "@/lib/qa-summary";

export function TicketsTab({ projectId, jobs }: { projectId: string; jobs?: Job[] }) {
  const { data: tickets, isLoading, error, refetch } = useTickets(projectId);
  const queue = useQueueJob(projectId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const waiting = useRef<string | null>(null); // the send job whose result we still have to report

  useEffect(() => {
    const job = jobs?.find((j) => j.id === waiting.current);
    if (!job || isActiveJob(job)) return;
    waiting.current = null;
    if (job.status === "failed") return void toast.error(job.error ?? "The ticket could not be sent");
    void refetch().then(({ data }) => {
      const t = data?.find((x) => x.id === job.payload.ticketId);
      if (t?.jira_key && !t.payload.dry_run) toast.success(t.status === "commented" ? `Comment added to ${t.jira_key}` : `Created ${t.jira_key}`);
      else toast.warning("Dry run: the ticket was not sent. Set JIRA_DRY_RUN=false to send tickets.");
    });
  }, [jobs, refetch]);

  if (isLoading) return <LoadingRows rows={3} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!tickets?.length) return <EmptyState icon={TicketIcon} title="No tickets yet" hint="A draft is written for every backend or frontend defect found in a run." />;

  const t = tickets.find((x) => x.id === selectedId) ?? tickets[0];
  const p = t.payload;
  const sending = jobs?.some((j) => j.type === "send_ticket" && isActiveJob(j)) ?? false;

  async function send() {
    try {
      waiting.current = (await queue.mutateAsync({ type: "send_ticket", payload: { ticketId: t.id } })).id;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not queue the ticket");
    }
  }
  async function copyForQa() {
    try {
      // Evidence is private: the copied links are signed for 7 days, so the reader needs no QAgent login.
      const links = await Promise.all(p.evidence_links.map(async (path) => ({ name: path.split("/").pop() ?? path, url: await signedUrl(path, false, 7 * 24 * 3600) })));
      await navigator.clipboard.writeText(qaSummary(t, links));
      toast.success("Copied: paste it in chat, email or your bug tracker");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not copy");
    }
  }
  const openFile = (path: string) => signedUrl(path).then((u) => void window.open(u, "_blank", "noopener"), (e: Error) => void toast.error(e.message));

  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
      <nav className="space-y-1" aria-label="Tickets">
        {tickets.map((x) => (
          <button key={x.id} onClick={() => setSelectedId(x.id)} aria-current={x.id === t.id} className={cn("w-full space-y-2 rounded-lg border border-border p-3 text-left text-sm hover:bg-muted/40", x.id === t.id && "bg-muted")}>
            <span className="flex gap-2"><Pill value={x.status} /><Pill value={x.payload.severity} />{x.jira_key && <span className="font-mono text-xs leading-5">{x.jira_key}</span>}</span>
            <span className="block">{x.payload.title.replace("[QAgent] ", "")}</span>
          </button>
        ))}
      </nav>
      <article className="min-w-0 space-y-5 rounded-lg border border-border p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <h2 className="font-medium">{p.title}</h2>
            <div className="flex flex-wrap gap-2"><Pill value={p.severity} /><CategoryBadge value={t.failures.category} />{p.dry_run && <Badge variant="outline">Dry run</Badge>}</div>
          </div>
          <Button variant="outline" onClick={copyForQa} title="Copy a plain summary: what is wrong, why, how to reproduce, what to do next">
            <ClipboardCopy className="size-4" /> Copy for QA
          </Button>
          {p.jira_url && <Button variant="outline" asChild><a href={p.jira_url} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /> {t.jira_key}</a></Button>}
          {t.status === "draft" && (
            <Button onClick={send} disabled={sending || queue.isPending}>{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {sending ? "Sending…" : "Approve & send"}</Button>
          )}
        </div>
        <Field title="Steps to reproduce"><ol className="list-inside list-decimal space-y-1">{p.steps.map((s, i) => <li key={i}>{s}</li>)}</ol></Field>
        <Field title="Expected">{p.expected}</Field>
        <Field title="Actual"><span className="break-words whitespace-pre-wrap">{p.actual}</span></Field>
        <Field title="Root cause">{p.root_cause}</Field>
        <Field title="Log excerpt"><pre className="max-h-60 overflow-auto rounded-md bg-black/40 p-3 text-xs whitespace-pre-wrap">{p.log_excerpt}</pre></Field>
        <Field title="Evidence">
          <div className="flex flex-wrap gap-2">
            {p.evidence_links.map((path) => <Button key={path} size="sm" variant="outline" onClick={() => openFile(path)}>{path.split("/").pop()}</Button>)}
            {!p.evidence_links.length && "No files"}
          </div>
        </Field>
      </article>
    </div>
  );
}

const Field = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="text-sm"><h3 className="mb-1 text-xs font-medium text-muted-foreground">{title}</h3>{children}</section>
);
