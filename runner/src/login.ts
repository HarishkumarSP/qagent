// Deterministic browser login (code, not the LLM). Shared by preflight and the explorer.
import type { Locator, Page } from "playwright";
import type { Project } from "@qagent/shared";
import { maskString } from "./mask";

/**
 * How agents open a page. Public sites keep loading trackers and widgets long after the page is usable
 * (edenred.ae: HTML ready after ~20 s, "load" after ~40 s), so wait for the HTML only, with a generous limit.
 */
export const OPEN_PAGE = { waitUntil: "domcontentloaded", timeout: 60_000 } as const;

export type LoginResult = { ok: true; landedOn: string } | { ok: false; reason: string };

/** Fills and submits the login form on the page that is already open at login_url. */
export async function submitLogin(page: Page, project: Project, password: string): Promise<LoginResult> {
  try {
    const loginPath = new URL(page.url()).pathname;
    await fillFirst([page.getByLabel(/e-?mail|user ?name|login/i), page.locator("input[type=email]"), page.locator("input[type=text]")], project.login_user, "username");
    await fillFirst([page.getByLabel(/password/i), page.locator("input[type=password]")], password, "password");

    const submit = page.getByRole("button", { name: /sign in|log ?in|submit|continue/i }).first();
    if (await submit.count()) await submit.click();
    else await page.locator("input[type=password]").first().press("Enter");

    const alert = page.getByRole("alert").filter({ hasText: /\S/ }).first();
    const outcome = await Promise.race([
      page.waitForURL((u) => u.pathname !== loginPath, { timeout: 10_000 }).then(() => "left" as const),
      alert.waitFor({ timeout: 10_000 }).then(() => "alert" as const),
    ]).catch(() => "timeout" as const);

    if (outcome === "left") return { ok: true, landedOn: new URL(page.url()).pathname };
    if (outcome === "alert") return { ok: false, reason: `Login rejected: ${maskString((await alert.innerText()).trim())}` };
    return { ok: false, reason: "Login rejected: still on the login page after 10 s" };
  } catch (e) {
    return { ok: false, reason: `Login page error: ${maskString((e as Error).message.split("\n")[0])}` };
  }
}

async function fillFirst(candidates: Locator[], value: string, what: string) {
  for (const c of candidates) {
    if (await c.count()) return c.first().fill(value);
  }
  throw new Error(`could not find the ${what} field`);
}
