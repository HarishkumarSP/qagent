// Small Jira Cloud REST v3 client.
import { requireEnv } from "./env";

/** Safe default: nothing is sent unless JIRA_DRY_RUN is explicitly "false". */
export const jiraDryRun = () => process.env.JIRA_DRY_RUN?.trim().toLowerCase() !== "false";

const site = () => requireEnv("JIRA_BASE_URL").replace(/\/+$/, "");
export const browseUrl = (key: string) => `${site()}/browse/${key}`;

async function jira<T>(path: string, body?: { json: unknown } | { form: FormData }): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Basic ${Buffer.from(`${requireEnv("JIRA_EMAIL")}:${requireEnv("JIRA_API_TOKEN")}`).toString("base64")}`,
    Accept: "application/json",
  };
  if (body && "json" in body) headers["Content-Type"] = "application/json";
  else if (body) headers["X-Atlassian-Token"] = "no-check"; // required for attachments
  const res = await fetch(`${site()}/rest/api/3${path}`, {
    method: body ? "POST" : "GET",
    headers,
    body: body && ("json" in body ? JSON.stringify(body.json) : body.form),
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

interface IssueType {
  id: string;
  name: string;
  subtask: boolean;
  hierarchyLevel?: number; // 0 = standard issue, 1 = epic
}

/** Not every project has a Bug type: use the closest one it offers. */
export async function pickIssueType(): Promise<IssueType> {
  const project = requireEnv("JIRA_PROJECT_KEY");
  const { issueTypes } = await jira<{ issueTypes: IssueType[] }>(`/issue/createmeta/${encodeURIComponent(project)}/issuetypes`);
  const usable = issueTypes.filter((t) => !t.subtask && (t.hierarchyLevel ?? 0) === 0);
  const named = (name: string) => usable.find((t) => t.name.toLowerCase() === name);
  const type = named("bug") ?? named("defect") ?? named("task") ?? usable[0];
  if (!type) throw new Error(`Jira project ${project} has no issue type that can be created with this account`);
  return type;
}

export async function createIssue(summary: string, labels: string[], content: Node[]): Promise<{ key: string; type: string }> {
  const type = await pickIssueType();
  const fields = {
    project: { key: requireEnv("JIRA_PROJECT_KEY") },
    issuetype: { id: type.id },
    summary: summary.replace(/\s+/g, " ").slice(0, 250),
    labels,
    description: doc(content),
  };
  const { key } = await jira<{ key: string }>("/issue", { json: { fields } });
  return { key, type: type.name };
}

export const addComment = (key: string, content: Node[]) => jira(`/issue/${key}/comment`, { json: { body: doc(content) } });

export async function attach(key: string, name: string, file: Blob) {
  const form = new FormData();
  form.append("file", file, name);
  await jira(`/issue/${key}/attachments`, { form });
}
