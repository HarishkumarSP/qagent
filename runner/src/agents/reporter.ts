// Reporter (US-08): one ticket per defect. A repeat of the same defect updates it instead of adding another.
import { createHash } from "node:crypto";
import { Ticket, type Failure, type Project, type Result, type Scenario, type TicketPayload } from "@qagent/shared";
import { db } from "../db";
import type { Emit } from "../events";
import { addComment, attach, browseUrl, code, createIssue, findOpenIssue, heading, jiraDryRun, ordered, para } from "../jira";
import type { Signals } from "./rules";

const AGENT = "reporter";
export interface Defect {
  project: Project;
  runId: string;
  result: Result;
  failure: Failure;
  scenario: Scenario | null;
  title: string;
  signals: Signals;
}

/**
 * The failing request if there is one, so the UI and API tests of one bug share a ticket. Otherwise the error text
 * without quoted values and numbers, because tests use fresh data in every run.
 */
function errorSignature(d: Defect): string {
  const r = d.signals.requests.find((x) => x.status >= 500) ?? d.signals.requests.find((x) => x.status >= 400);
  const raw = r ? `${r.method} ${r.url} ${r.status}` : (d.result.error_message ?? "").split("\n").slice(0, 3).join(" ");
  return raw.toLowerCase().replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/(["'`]).*?\1/g, "#").replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
}

function buildPayload(d: Defect): TicketPayload {
  const serverError = d.signals.requests.find((r) => r.status >= 500);
  const cause = serverError
    ? `${serverError.method} ${serverError.url} returns ${serverError.status}`
    : d.failure.category === "frontend_defect" ? "wrong screen behaviour" : "wrong API result";
  return {
    title: `[QAgent] ${d.title} – ${cause}`,
    steps: d.scenario?.steps ?? [`Run the test "${d.title}"`],
    expected: d.scenario?.expected ?? "The test passes",
    actual: serverError
      ? `${serverError.method} ${serverError.url} answered HTTP ${serverError.status}: ${serverError.body ?? ""}`
      : (d.result.error_message ?? "").slice(0, 600),
    root_cause: d.failure.explanation,
    severity: serverError ? "high" : "medium",
    evidence_links: Object.values(d.result.evidence).filter((p): p is string => Boolean(p)),
    log_excerpt: d.failure.evidence_quotes.join("\n"),
    dry_run: jiraDryRun(),
  };
}

export async function reportDefect(d: Defect, emit: Emit) {
  const fingerprint = createHash("sha1").update(`${d.result.scenario_id ?? d.title}|${d.failure.category}|${errorSignature(d)}`).digest("hex");
  const payload = buildPayload(d);

  const { data: existing, error: findErr } = await db
    .from("tickets")
    .select("*, failures!inner(run_id, runs!inner(project_id))")
    .eq("fingerprint", fingerprint)
    .eq("failures.runs.project_id", d.project.id)
    .limit(1)
    .maybeSingle();
  if (findErr) throw new Error(`find ticket: ${findErr.message}`);

  if (existing) {
    const ticket = Ticket.parse(existing);
    if (existing.failures.run_id === d.runId) {
      // The UI and API tests of one scenario hit the same bug: one ticket with the evidence of both.
      const links = [...new Set([...ticket.payload.evidence_links, ...payload.evidence_links])];
      await save(ticket.id, { payload: { ...ticket.payload, evidence_links: links } });
      await emit(AGENT, "info", "Same defect as another test in this run: evidence added to its ticket");
      return;
    }
    await save(ticket.id, { failure_id: d.failure.id, payload: { ...payload, jira_url: ticket.payload.jira_url } });
    if (ticket.jira_key && !jiraDryRun()) await sendQuietly(ticket.id, d.runId, emit); // a person approved it before: comment
    else await emit(AGENT, "info", "Seen again: updated the existing ticket draft, no duplicate created");
    return;
  }

  const { data: created, error } = await db.from("tickets").insert({ failure_id: d.failure.id, fingerprint, status: "draft", payload }).select("id").single();
  if (error) throw new Error(`save ticket: ${error.message}`);
  await emit(AGENT, "success", `Ticket draft: ${payload.title}`, { ticket_id: created.id });
  if (d.project.jira_auto_create && !jiraDryRun()) await sendQuietly(created.id, d.runId, emit);
}

async function save(id: string, patch: Partial<Ticket>) {
  const { error } = await db.from("tickets").update(patch).eq("id", id);
  if (error) throw new Error(`update ticket: ${error.message}`);
}

/** Job 'send_ticket': a person approved the draft. */
export async function sendTicket(project: Project, ticketId: string, emit: Emit) {
  const { data, error } = await db
    .from("tickets")
    .select("id, failures!inner(run_id, runs!inner(project_id))")
    .eq("id", ticketId)
    .eq("failures.runs.project_id", project.id)
    .maybeSingle();
  if (error || !data) throw new Error(`Ticket not found in this project${error ? `: ${error.message}` : ""}`);
  if (jiraDryRun()) {
    await emit(AGENT, "warn", "Dry run: nothing was sent to Jira. Set JIRA_DRY_RUN=false and the other JIRA_ settings to send tickets.");
    return;
  }
  await send(ticketId, (data.failures as unknown as { run_id: string }).run_id, emit);
}

/** During a run, a Jira problem must not stop the analysis of the other failures. */
async function sendQuietly(ticketId: string, runId: string, emit: Emit) {
  await send(ticketId, runId, emit).catch((e: Error) => emit(AGENT, "error", `Could not send the ticket, the draft is kept: ${e.message}`));
}

/** Comments on the open Jira issue with this fingerprint, or creates one. */
async function send(ticketId: string, runId: string, emit: Emit) {
  const { data } = await db.from("tickets").select("*").eq("id", ticketId).single();
  const t = Ticket.parse(data);
  const p = t.payload;
  const label = `qagent-${t.fingerprint}`;

  const open = await findOpenIssue(label);
  if (open) {
    await addComment(open, [para(`Seen again in QAgent run ${runId}.`), para(p.root_cause), code(p.log_excerpt)]);
    await save(t.id, { status: "commented", jira_key: open, payload: { ...p, jira_url: browseUrl(open), dry_run: false } });
    await emit(AGENT, "success", `Commented on ${open} instead of creating a duplicate`);
    return;
  }

  const { key, type } = await createIssue(p.title, ["qagent", label], [
    heading("Steps to reproduce"), ordered(p.steps),
    heading("Expected"), para(p.expected),
    heading("Actual"), para(p.actual),
    heading("Root cause"), para(p.root_cause),
    heading("Severity"), para(p.severity),
    heading("Log excerpt"), code(p.log_excerpt),
  ]);
  // Save the key first: a failed attachment must not lead to a second issue.
  await save(t.id, { status: "created", jira_key: key, payload: { ...p, jira_url: browseUrl(key), dry_run: false } });
  await emit(AGENT, "success", `Created ${key} (${type})`);
  for (const path of p.evidence_links) {
    const { data: file } = await db.storage.from("evidence").download(path);
    if (file) await attach(key, path.split("/").pop()!, file).catch((e: Error) => emit(AGENT, "warn", `Attachment failed: ${e.message}`));
  }
}
