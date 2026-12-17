// Executor (US-06): runs the generated tests with plain Playwright, saves results and masked evidence,
// then hands every failure to the analyst.
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Script, type Evidence, type Project, type Result } from "@qagent/shared";
import { db } from "../db";
import type { Emit } from "../events";
import { uploadEvidence, type EvidenceKey } from "../evidence";
import { maskString } from "../mask";
import { getProjectPassword } from "../secrets";
import { onStop, throwIfStopped } from "../stop";
import { readableFile, writeWorkspace } from "../workspace";
import { analyseRun, type FailedTest } from "./analyst";

const AGENT = "executor";
const RUN_TIMEOUT_MS = 15 * 60_000;
const ATTACHMENT_KEYS: Record<string, EvidenceKey> = { screenshot: "screenshot", video: "video", trace: "trace", har: "har", console: "console", "api-calls": "api" };

// The parts of Playwright's JSON report that we read.
interface PwResult {
  status: string;
  duration: number;
  startTime: string;
  errors?: { message?: string }[];
  attachments: { name: string; path?: string }[];
}
export interface PwSpec {
  title: string;
  file: string;
  tests: { annotations: { type: string; description?: string }[]; results: PwResult[] }[];
}
export interface PwSuite {
  specs?: PwSpec[];
  suites?: PwSuite[];
}
export interface PwReport {
  suites: PwSuite[];
  errors: { message?: string }[];
}

const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");
export const specsOf = (s: PwSuite): PwSpec[] => [...(s.specs ?? []), ...(s.suites ?? []).flatMap(specsOf)];
export const joinErrors = (errors: { message?: string }[] = []) => maskString(stripAnsi(errors.map((e) => e.message ?? "").join("\n\n"))).slice(0, 4000);

export async function runTests(project: Project, emit: Emit) {
  const { data, error } = await db.from("scripts").select("*").eq("project_id", project.id);
  if (error) throw new Error(`load scripts: ${error.message}`);
  // Tests of a scenario that was rejected later do not run.
  const { data: rejected, error: rejErr } = await db.from("scenarios").select("id").eq("project_id", project.id).neq("status", "approved");
  if (rejErr) throw new Error(`load scenarios: ${rejErr.message}`);
  const scripts = Script.array().parse(data).filter((s) => !rejected.some((r) => r.id === s.scenario_id));
  const tests = scripts.filter((s) => s.file_path.endsWith(".spec.ts"));
  if (tests.length === 0) throw new Error("There are no generated tests to run yet");
  const password = await getProjectPassword(project.id);
  if (!password) throw new Error("No password stored for this project");

  const { data: run, error: runErr } = await db.from("runs").insert({ project_id: project.id, status: "running" }).select("id").single();
  if (runErr) throw new Error(`create run: ${runErr.message}`);
  const runId = run.id as string;
  try {
    const dir = writeWorkspace(project, scripts);
    await emit(AGENT, "info", `Running ${tests.length} test files with npx playwright test`, { run_id: runId });
    const report = await runPlaywright(dir, project, password, emit);
    const { rows, failed } = await saveResults(report, tests, runId, emit);

    const summary = { passed: rows.filter((r) => r.status === "passed").length, failed: failed.length, total: rows.length };
    await updateRun(runId, { summary, status: failed.length ? "analysing" : "done" });
    await emit(AGENT, failed.length ? "warn" : "success", `Run finished: ${summary.passed} passed, ${summary.failed} failed, ${summary.total} total`, summary);

    if (failed.length) await analyseRun(project, runId, rows, failed, emit);
    await updateRun(runId, { status: "done", finished_at: new Date().toISOString() });
  } catch (e) {
    await updateRun(runId, { status: "failed", finished_at: new Date().toISOString() }).catch(() => {});
    throw e;
  }
}

async function updateRun(id: string, patch: Record<string, unknown>) {
  const { error } = await db.from("runs").update(patch).eq("id", id);
  if (error) throw new Error(`update run: ${error.message}`);
}

/** The generated tests get only what they need: never QAgent's own keys. */
function childEnv(project: Project, password: string): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITE_)?SUPABASE_|^ANTHROPIC_|^JIRA_/.test(k)));
  return { ...env, BASE_URL: project.base_url, LOGIN_URL: project.login_url, TEST_USER: project.login_user, TEST_PASSWORD: password, NO_COLOR: "1" };
}

/** Playwright starts worker processes and browsers: on Windows a plain kill would leave them running. */
function killTree(child: ChildProcess) {
  if (process.platform === "win32" && child.pid) execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], () => {});
  else child.kill();
}

export async function runPlaywright(dir: string, project: Project, password: string, emit: Emit, files: string[] = []): Promise<PwReport> {
  const reportFile = path.join(dir, "test-results", "report.json");
  rmSync(reportFile, { force: true });
  const cli = createRequire(path.join(dir, "package.json")).resolve("@playwright/test/cli");
  const child = spawn(process.execPath, [cli, "test", ...files], { cwd: dir, env: childEnv(project, password) });
  onStop(() => killTree(child));
  let tail = "";
  let buffer = "";
  const progress: Promise<void>[] = [];
  child.stdout.on("data", (chunk: Buffer) => {
    buffer += stripAnsi(chunk.toString());
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const l of lines) {
      tail = `${tail}${l}\n`.slice(-2000);
      const m = l.match(/^\s*(ok|x|✓|✘)\s+\d+\s+(.*)$/);
      if (!m) continue;
      const passed = m[1] === "ok" || m[1] === "✓";
      progress.push(emit(AGENT, passed ? "success" : "error", `${passed ? "Passed" : "Failed"}: ${m[2].trim()}`).catch(() => {})); // emit throws once the job is stopped
    }
  });
  child.stderr.on("data", (c: Buffer) => (tail = (tail + stripAnsi(c.toString())).slice(-2000)));
  const timer = setTimeout(() => killTree(child), RUN_TIMEOUT_MS);
  await new Promise<void>((resolve, reject) => child.on("close", () => resolve()).on("error", reject));
  clearTimeout(timer);
  await Promise.all(progress);
  throwIfStopped();
  if (!existsSync(reportFile)) throw new Error(`Playwright produced no report: ${maskString(tail.trim().slice(-500))}`);
  return JSON.parse(readFileSync(reportFile, "utf8")) as PwReport;
}

async function saveResults(report: PwReport, tests: Script[], runId: string, emit: Emit): Promise<{ rows: Result[]; failed: FailedTest[] }> {
  const byFile = new Map(tests.map((t) => [t.file_path, t]));
  const rows: Result[] = [];
  const failed: FailedTest[] = [];
  const ran = new Set<string>();
  const save = async (row: Result) => {
    const { error } = await db.from("results").insert(row);
    if (error) throw new Error(`save result: ${error.message}`);
    rows.push(row);
  };

  for (const spec of report.suites.flatMap(specsOf)) {
    const filePath = `tests/${spec.file.replace(/\\/g, "/")}`;
    const script = byFile.get(filePath);
    const last = spec.tests[0]?.results.at(-1);
    if (!script || !last) continue;
    ran.add(filePath);
    const status: Result["status"] = last.status === "passed" || last.status === "skipped" ? last.status : "failed";
    const id = randomUUID();
    const files: FailedTest["files"] = {};
    for (const a of last.attachments) if (readableFile(a.path)) files[a.name] = a.path;

    const row: Result = {
      id,
      run_id: runId,
      scenario_id: script.scenario_id,
      kind: script.kind,
      status,
      duration_ms: Math.round(last.duration),
      error_message: joinErrors(last.errors) || null,
      correlation_id: spec.tests[0].annotations.find((a) => a.type === "correlation-id")?.description ?? null,
      evidence: status === "failed" ? await saveEvidence(files, runId, id, emit) : {},
    };
    await save(row);
    if (status === "failed") failed.push({ result: row, title: spec.title, startedAt: last.startTime, files });
  }

  // Global errors (login failed, app down, a file that does not compile) mean some tests never ran.
  const globalError = joinErrors(report.errors) || "The test did not run";
  for (const t of tests.filter((x) => !ran.has(x.file_path))) {
    const row: Result = {
      id: randomUUID(), run_id: runId, scenario_id: t.scenario_id, kind: t.kind, status: "failed",
      duration_ms: 0, error_message: globalError, correlation_id: null, evidence: {},
    };
    await save(row);
    failed.push({ result: row, title: t.file_path, startedAt: new Date().toISOString(), files: {} });
  }
  return { rows, failed };
}

async function saveEvidence(files: FailedTest["files"], runId: string, resultId: string, emit: Emit): Promise<Evidence> {
  const evidence: Evidence = {};
  for (const [name, key] of Object.entries(ATTACHMENT_KEYS)) {
    const file = files[name];
    if (!file) continue;
    try {
      evidence[key] = await uploadEvidence(key, file, runId, resultId);
    } catch (e) {
      await emit(AGENT, "warn", `Evidence not saved: ${(e as Error).message}`);
    }
  }
  return evidence;
}
