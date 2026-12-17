// Small Jira Cloud REST v3 client.
import { requireEnv } from "./env";

/** Safe default: nothing is sent unless JIRA_DRY_RUN is explicitly "false". */
export const jiraDryRun = () => process.env.JIRA_DRY_RUN?.trim().toLowerCase() !== "false";

const site = () => requireEnv("JIRA_BASE_URL").replace(/\/+$/, "");
export const browseUrl = (key: string) => `${site()}/browse/${key}`;

async function jira<T>(path: string, body: { json: unknown } | { form: FormData }): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Basic ${Buffer.from(`${requireEnv("JIRA_EMAIL")}:${requireEnv("JIRA_API_TOKEN")}`).toString("base64")}`,
    Accept: "application/json",
  };
  if ("json" in body) headers["Content-Type"] = "application/json";
  else headers["X-Atlassian-Token"] = "no-check"; // required for attachments
  const res = await fetch(`${site()}/rest/api/3${path}`, {
    method: "POST",
    headers,
    body: "json" in body ? JSON.stringify(body.json) : body.form,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Jira ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

// ---- Atlassian Document Format ----
type Node = Record<string, unknown>;
const text = (t: string) => ({ type: "text", text: t || "-" });
export const para = (t: string): Node => ({ type: "paragraph", content: [text(t)] });
export const heading = (t: string): Node => ({ type: "heading", attrs: { level: 3 }, content: [text(t)] });
export const code = (t: string): Node => ({ type: "codeBlock", content: [text(t)] });
export const ordered = (items: string[]): Node => ({
  type: "orderedList",
  content: (items.length ? items : ["-"]).map((i) => ({ type: "listItem", content: [para(i)] })),
});
const doc = (content: Node[]) => ({ type: "doc", version: 1, content });

export async function findOpenIssue(label: string): Promise<string | null> {
  const jql = `project = "${requireEnv("JIRA_PROJECT_KEY")}" AND labels = "${label}" AND statusCategory != Done`;
  const r = await jira<{ issues: { key: string }[] }>("/search/jql", { json: { jql, fields: ["summary"], maxResults: 1 } });
  return r.issues[0]?.key ?? null;
}

export async function createIssue(summary: string, labels: string[], content: Node[]): Promise<string> {
  const fields = {
    project: { key: requireEnv("JIRA_PROJECT_KEY") },
    issuetype: { name: "Bug" },
    summary: summary.replace(/\s+/g, " ").slice(0, 250),
    labels,
    description: doc(content),
  };
  return (await jira<{ key: string }>("/issue", { json: { fields } })).key;
}

export const addComment = (key: string, content: Node[]) => jira(`/issue/${key}/comment`, { json: { body: doc(content) } });

export async function attach(key: string, name: string, file: Blob) {
  const form = new FormData();
  form.append("file", file, name);
  await jira(`/issue/${key}/attachments`, { form });
}
