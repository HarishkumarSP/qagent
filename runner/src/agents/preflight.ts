// Preflight (US-01 AC2): is the URL reachable, and do the stored credentials log in?
// Reports WHICH step failed. Sets projects.status = 'ready' | 'preflight_failed'.
import { chromium, type Page } from "playwright";
import type { Project } from "@qagent/shared";
import type { Emit } from "../events";
import { getProjectPassword } from "../secrets";
import { setProjectStatus } from "../projects";
import { maskString } from "../mask";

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
    const res = await fetch(project.base_url, { signal: AbortSignal.timeout(10_000) });
    if (res.status >= 500) return { ok: false, step: "reachability", reason: `URL unreachable: HTTP ${res.status}` };
    await emit(AGENT, "success", `URL reachable (HTTP ${res.status})`);
  } catch (e) {
    const cause = (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).message;
    return { ok: false, step: "reachability", reason: `URL unreachable: ${cause}` };
  }

  // 2. credentials from Vault
  const password = await getProjectPassword(project.id);
  if (!password) return { ok: false, step: "credentials", reason: "No password stored for this project" };

  // 3. real browser login
  await emit(AGENT, "info", `Logging in at ${project.login_url} as ${project.login_user}`);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(project.login_url, { timeout: 15_000 });
    const loginPath = new URL(page.url()).pathname;

    await fillFirst(page, [() => page.getByLabel(/e-?mail|user ?name|login/i), () => page.locator("input[type=email]"), () => page.locator("input[type=text]")], project.login_user, "username");
    await fillFirst(page, [() => page.getByLabel(/password/i), () => page.locator("input[type=password]")], password, "password");

    const submit = page.getByRole("button", { name: /sign in|log ?in|submit|continue/i }).first();
    if (await submit.count()) await submit.click();
    else await page.locator("input[type=password]").first().press("Enter");

    const outcome = await Promise.race([
      page.waitForURL((u) => u.pathname !== loginPath, { timeout: 10_000 }).then(() => "left" as const),
      page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor({ timeout: 10_000 }).then(() => "alert" as const),
    ]).catch(() => "timeout" as const);

    if (outcome === "left") {
      await emit(AGENT, "success", `Login OK: landed on ${new URL(page.url()).pathname}`);
      return { ok: true };
    }
    if (outcome === "alert") {
      const text = maskString((await page.getByRole("alert").filter({ hasText: /\S/ }).first().innerText()).trim());
      return { ok: false, step: "login", reason: `Login rejected: ${text}` };
    }
    return { ok: false, step: "login", reason: "Login rejected: still on the login page after 10 s" };
  } catch (e) {
    return { ok: false, step: "login", reason: `Login page error: ${maskString((e as Error).message.split("\n")[0])}` };
  } finally {
    await browser.close();
  }
}

async function fillFirst(page: Page, candidates: (() => ReturnType<Page["locator"]>)[], value: string, what: string) {
  for (const make of candidates) {
    const loc = make().first();
    if (await loc.count()) {
      await loc.fill(value);
      return;
    }
  }
  throw new Error(`could not find the ${what} field`);
}
