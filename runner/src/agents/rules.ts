// Failure rules (US-07, CLAUDE.md §6): pure functions, no AI. They decide the category from hard signals.
import type { FailureCategory } from "@qagent/shared";

export interface ApiRequest {
  method: string;
  url: string;
  status: number;
  body?: string;
}
export interface Signals {
  kind: "ui" | "api";
  error: string;
  siblingStatus: "passed" | "failed" | "skipped" | null; // the other kind (UI/API) of the same scenario
  requests: ApiRequest[]; // API calls made by this test
  consoleErrors: string[];
  serverLog: string[]; // raw log lines of this test
  snapshot: string; // accessibility snapshot at the moment of failure
}
export interface RuleVerdict {
  category: FailureCategory;
  confidence: number;
  explanation: string;
  quotes: string[];
}

const first = (s: string, max = 300) => s.split("\n").find((l) => l.trim())?.trim().slice(0, max) ?? "";
const show = (r: ApiRequest) => `${r.method} ${r.url} → ${r.status}${r.body ? ` ${r.body.slice(0, 200)}` : ""}`;

/** Error lines from the log: message plus the first stack frames. */
export function logErrors(lines: string[]): { message: string; quotes: string[] }[] {
  return lines.flatMap((line) => {
    try {
      const j = JSON.parse(line) as { level?: string; message?: string; stack?: string };
      if (j.level !== "error") return [];
      const frames = (j.stack ?? "").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("at ")).slice(0, 3);
      return [{ message: j.message ?? line, quotes: [j.message ?? line, ...frames] }];
    } catch {
      return /\b(error|exception|fatal)\b/i.test(line) ? [{ message: line.slice(0, 300), quotes: [line.slice(0, 500)] }] : [];
    }
  });
}

/** When an element was not found, looks for one that was probably renamed. */
export function findRenamed(error: string, snapshot: string): { wanted: string; found: string } | null {
  const byRole = error.match(/getByRole\(\s*['"](\w+)['"]\s*,\s*\{[^}]*?name:\s*(?:['"]([^'"]+)['"]|\/([^/]+)\/)/);
  const byLabel = error.match(/getByLabel\(\s*['"]([^'"]+)['"]/);
  const wanted = byRole?.[2] ?? byRole?.[3] ?? byLabel?.[1];
  if (!wanted) return null;
  const role = byRole?.[1] ?? "(?:textbox|combobox|checkbox|button)";
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  const want = words(wanted);
  const names = [...snapshot.matchAll(new RegExp(`- ${role} "([^"]+)"`, "g"))].map((x) => x[1]);
  if (names.includes(wanted)) return null; // it is there, so it was not renamed
  const best = names
    .map((n) => ({ n, score: [...words(n)].filter((w) => want.has(w)).length / Math.max(want.size, 1) }))
    .sort((a, b) => b.score - a.score)[0];
  return best && best.score >= 0.5 ? { wanted, found: best.n } : null;
}

export function classify(s: Signals): RuleVerdict {
  const err = s.error;
  const isGateway = (r: ApiRequest) => [502, 503, 504].includes(r.status);
  const gateway = s.requests.filter(isGateway);
  const serverErrors = s.requests.filter((r) => r.status >= 500 && !isGateway(r));
  const logs = logErrors(s.serverLog);

  if (gateway.length || /ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|net::ERR_(CONNECTION|NAME|INTERNET|ADDRESS)|page\.goto: Timeout/.test(err))
    return {
      category: "environment_issue",
      confidence: 0.9,
      quotes: [...gateway.map(show), first(err)],
      explanation: "The app or its network could not be reached, so this says nothing about the feature itself. Check that the app is running, then run the tests again.",
    };

  if (serverErrors.length || logs.length) {
    const req = serverErrors[0];
    const bothSignals = serverErrors.length > 0 && logs.length > 0;
    const bothFail = s.siblingStatus === "failed";
    return {
      category: "backend_defect",
      confidence: bothSignals ? (bothFail ? 0.97 : 0.93) : 0.82,
      quotes: [...serverErrors.slice(0, 2).map(show), ...logs.slice(0, 2).flatMap((l) => l.quotes)],
      explanation: [
        `The server failed while handling ${req ? `${req.method} ${req.url} (HTTP ${req.status})` : "this test's request"}.`,
        logs[0] ? `Its log shows: ${logs[0].message}.` : "No matching server log line was available.",
        bothFail ? `The ${s.kind === "ui" ? "API" : "UI"} test of the same scenario fails too, so the problem is behind the screen.` : "",
      ].join(" ").trim(),
    };
  }

  const expired = s.requests.find((r) => r.status === 401);
  if (/Login failed: still on the login page/.test(err) || (expired && !/expect\(/.test(err)))
    return {
      category: "test_data_issue",
      confidence: 0.75,
      quotes: expired ? [show(expired)] : [first(err)],
      explanation: "The test was not signed in: the test login was rejected or the session had expired. Check the test user and password.",
    };

  // An ACTION that cannot find its element is a script problem. A missing expected RESULT is app behaviour.
  const actionFailed = /(locator|page)\.(click|fill|check|uncheck|selectOption|setInputFiles|press|hover|type|tap): /.test(err) || /strict mode violation/.test(err);
  if (actionFailed) {
    const renamed = findRenamed(err, s.snapshot);
    if (renamed)
      return {
        category: "script_issue",
        confidence: 0.93,
        quotes: [`the test expects: "${renamed.wanted}"`, `the page shows: "${renamed.found}"`, first(err)],
        explanation: `The test looks for "${renamed.wanted}", but the page now shows "${renamed.found}". The label changed and the app's API showed no errors, so the test's locator needs updating.`,
      };
    return {
      category: "script_issue",
      confidence: 0.65,
      quotes: [first(err)],
      explanation: "The test could not find or use an element, while the app's API showed no errors. The test's locator is probably out of date.",
    };
  }

  const conflict = s.requests.find((r) => r.status === 409 || (r.status >= 400 && /already exists/i.test(r.body ?? "")));
  if (conflict)
    return {
      category: "test_data_issue",
      confidence: 0.7,
      quotes: [show(conflict)],
      explanation: "The app refused the test's data because it already exists, probably left over from an earlier run. Use unique data or reset the app's data.",
    };

  if (s.kind === "ui" && s.siblingStatus === "passed") {
    const rejected = s.requests.find((r) => r.status >= 400);
    return {
      category: "frontend_defect",
      confidence: rejected || s.consoleErrors.length ? 0.85 : 0.75,
      quotes: [...(rejected ? [show(rejected)] : []), ...s.consoleErrors.slice(0, 2), first(err)],
      explanation: [
        "The API test of this scenario passes but the screen does not behave as expected, so the problem is in the frontend.",
        rejected ? `The page's own request was rejected (${rejected.method} ${rejected.url}, HTTP ${rejected.status}), so it probably sent wrong or incomplete data.` : "",
      ].join(" ").trim(),
    };
  }
  if (s.kind === "ui" && s.consoleErrors.length)
    return {
      category: "frontend_defect",
      confidence: 0.7,
      quotes: s.consoleErrors.slice(0, 3),
      explanation: "The page reported JavaScript errors while the test ran, and the server showed none.",
    };
  if (s.kind === "api")
    return {
      category: "backend_defect",
      confidence: s.siblingStatus === "failed" ? 0.7 : 0.55,
      quotes: [...s.requests.slice(-1).map(show), first(err)],
      explanation: "The API answered without crashing, but not with what the requirement expects.",
    };
  return {
    category: "frontend_defect",
    confidence: 0.4,
    quotes: [first(err)],
    explanation: "The screen did not show the expected result, and no other signal points to a cause. A person should look at this one.",
  };
}
