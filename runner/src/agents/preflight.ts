// Preflight (US-01 AC2): is the URL reachable, and do the stored credentials log in?
// Reports WHICH step failed. Sets projects.status = 'ready' | 'preflight_failed'.
import { chromium } from "playwright";
import { hasLogin, type Project } from "@qagent/shared";
import type { Emit } from "../events";
import { OPEN_PAGE, submitLogin } from "../login";
import { getProjectPassword } from "../secrets";
import { setProjectStatus } from "../projects";
import { maskString } from "../mask";
import { onStop, stopSignal } from "../stop";

const AGENT = "preflight";
export type PreflightResult = { ok: true } | { ok: false; step: "reachability" | "credentials" | "login"; reason: string };

export async function runPreflight(project: Project, emit: Emit): Promise<PreflightResult> {
  await setProjectStatus(project.id, "checking");
  const result = await check(project, emit);
  await setProjectStatus(project.id, result.ok ? "ready" : "preflight_failed");
  if (result.ok) await emit(AGENT, "success", "Preflight passed: exploration can start");
  else await emit(AGENT, "error", `Preflight failed at "${result.step}": ${result.reason}`, { step: result.step });
  return result;
}

async function check(project: Project, emit: Emit): Promise<PreflightResult> {
  // 1. reachability
  await emit(AGENT, "info", `Checking ${project.base_url}`);
  try {
    const res = await fetch(project.base_url, { signal: AbortSignal.any([AbortSignal.timeout(10_000), stopSignal()]) });
    if (res.status >= 500) return { ok: false, step: "reachability", reason: `URL unreachable: HTTP ${res.status}` };
    await emit(AGENT, "success", `URL reachable (HTTP ${res.status})`);
  } catch (e) {
    const cause = (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).message;
    return { ok: false, step: "reachability", reason: `URL unreachable: ${cause}` };
  }

  if (!hasLogin(project)) {
    await emit(AGENT, "info", "No login for this project: it is tested as a public site");
    return { ok: true };
  }

  // 2. credentials from Vault
  const password = await getProjectPassword(project.id);
  if (!password) return { ok: false, step: "credentials", reason: "No password stored for this project" };

  // 3. real browser login
  await emit(AGENT, "info", `Logging in at ${project.login_url} as ${project.login_user}`);
  const browser = await chromium.launch();
  onStop(() => browser.close().catch(() => {}));
  try {
    const page = await browser.newPage();
    await page.goto(project.login_url, OPEN_PAGE);
    const login = await submitLogin(page, project, password);
    if (!login.ok) return { ok: false, step: "login", reason: login.reason };
    await emit(AGENT, "success", `Login OK: landed on ${login.landedOn}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, step: "login", reason: `Login page error: ${maskString((e as Error).message.split("\n")[0])}` };
  } finally {
    await browser.close();
  }
}
