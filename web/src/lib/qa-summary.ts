// "Copy for QA": a ticket as plain text a QA engineer can read in a chat or a bug tracker.
// Built from saved data only: no AI call.
import type { Failure, FailureCategory, Ticket } from "@qagent/shared";

const KIND: Record<FailureCategory, string> = {
  backend_defect: "Backend defect (the server or API is wrong)",
  frontend_defect: "Frontend defect (the screen behaves wrongly)",
  script_issue: "Test script issue (the app is probably fine, the test needs fixing)",
  environment_issue: "Environment issue (the site was down or too slow)",
  test_data_issue: "Test data issue (the data the test needed was missing or wrong)",
};

const NEXT: Record<FailureCategory, string[]> = {
  backend_defect: [
    "Follow the steps by hand and confirm the error.",
    "Check the server log at that time, or search it for the correlation id in the evidence.",
    "If it happens again, send this ticket to the backend team with the evidence attached.",
  ],
  frontend_defect: [
    "Follow the steps by hand in a browser and compare with the expected result.",
    "Check that the expected result really is in the requirement. If it is not, the test asked too much: mark it as a test issue instead.",
    "If the screen is wrong, send this ticket to the frontend team with the screenshot and video.",
  ],
  script_issue: [
    "Open the screenshot: check whether the button or field the test looked for is still there under another name.",
    "Update the test (or the page object) to the new label, then run it again.",
    "If the element is really missing, raise it as a frontend defect instead.",
  ],
  environment_issue: [
    "Check that the site opens in a browser now.",
    "Run the test again. If it passes, no bug needs raising.",
    "If the site keeps failing, tell the team that runs the environment.",
  ],
  test_data_issue: [
    "Check the record or account the test needed: does it exist and is it in the right state?",
    "Fix or reset the test data, then run the test again.",
  ],
};

/** Playwright's message without the code frame and call log: what went wrong, in a few lines. */
export function shortActual(actual: string): string {
  const lines: string[] = [];
  for (const line of actual.replace(/\x1b\[[0-9;]*m/g, "").split("\n")) {
    if (/^\s*>?\s*\d+\s*\|/.test(line) || /^\s*Call log:/.test(line) || /^\s+at /.test(line)) break;
    lines.push(line.trimEnd());
  }
  const text = lines.join("\n").replace(/\n{2,}/g, "\n").trim() || actual.trim().slice(0, 500);
  // "Expected: true / Received: false" means nothing to a reader: say it in words.
  if (/^Expected: (true|false)\s*\nReceived: (true|false)\s*$/m.test(text) && /^Error: expect\(/.test(text))
    return "The app did not do what is expected above (the check came out false). WHY below explains what was seen.";
  return text.replace(/^Error: expect\(.*\n/, "");
}

export function qaSummary(t: Ticket & { failures: Failure }, links: { name: string; url: string }[]): string {
  const p = t.payload;
  const f = t.failures;
  const sure = Math.round(f.confidence * 100);
  const out = [
    `BUG: ${p.title.replace(/^\[QAgent\]\s*/, "")}`,
    `Severity: ${p.severity}  |  Type: ${KIND[f.category]}  |  QAgent is ${sure}% sure${t.jira_key ? `  |  Jira: ${t.jira_key}` : ""}`,
    ...(f.needs_review ? ["NOTE: QAgent is not sure about this one. Confirm it by hand before raising it."] : []),
    "",
    "WHAT IS WRONG",
    `Should happen: ${p.expected}`,
    `Happened instead: ${shortActual(p.actual)}`,
    "",
    "WHY (likely cause)",
    p.root_cause || f.explanation,
    "",
    "HOW TO REPRODUCE",
    ...p.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    "WHAT TO DO NEXT",
    ...NEXT[f.category].map((s, i) => `${i + 1}. ${s}`),
  ];
  if (links.length) out.push("", "EVIDENCE (links work for 7 days)", ...links.map((l) => `- ${l.name}: ${l.url}`));
  const log = p.log_excerpt.trim();
  if (log && !/^no matching/i.test(log)) out.push("", "QUOTED LOG AND ERROR LINES", ...log.split("\n").slice(0, 12));
  return out.join("\n");
}
