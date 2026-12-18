// guard(): every click and navigation by an agent goes through here (US-01 AC3).
import type { Project } from "@qagent/shared";

export type GuardResult = { ok: true } | { ok: false; reason: string };
type GuardProject = Pick<Project, "base_url" | "login_url" | "allowed_paths" | "blocked_words">;

/** Matches "/schools", "/schools/*" (prefix) or exact "/". */
function pathAllowed(pathname: string, allowed: string[]): boolean {
  if (allowed.length === 0) return true; // no list = whole app (same origin only)
  return allowed.some((raw) => {
    const p = raw.trim();
    if (!p) return false;
    if (p === "*" || p === "/*") return true;
    if (p.endsWith("*")) return pathname.startsWith(p.slice(0, -1));
    return pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`);
  });
}

export function isAllowed(url: string | null, actionText: string | null, project: GuardProject): GuardResult {
  const text = (actionText ?? "").toLowerCase();
  const blocked = project.blocked_words.find((w) => w.trim() && text.includes(w.trim().toLowerCase()));
  if (blocked) return { ok: false, reason: `action "${actionText}" contains blocked word "${blocked}"` };

  if (url) {
    let target: URL;
    try {
      target = new URL(url, project.base_url);
    } catch {
      return { ok: false, reason: `invalid URL "${url}"` };
    }
    const login = project.login_url.trim() ? new URL(project.login_url) : null; // no login URL = public site
    const origins = new Set([new URL(project.base_url).origin, login?.origin]);
    if (!origins.has(target.origin)) return { ok: false, reason: `${target.origin} is outside the project's origin` };
    const loginPath = login?.pathname;
    if (target.pathname !== loginPath && !pathAllowed(target.pathname, project.allowed_paths))
      return { ok: false, reason: `path ${target.pathname} is not in allowed paths` };
  }
  return { ok: true };
}

/** Throwing variant for agent tool handlers. */
export function guard(url: string | null, actionText: string | null, project: GuardProject): void {
  const r = isAllowed(url, actionText, project);
  if (!r.ok) throw new GuardError(r.reason);
}

export class GuardError extends Error {}
