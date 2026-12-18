// What the planner and the generator tell the model about the app. Everything comes from saved data.
import { AppMap, hasLogin, Requirement, type Project } from "@qagent/shared";
import { db } from "./db";
import { maskSecrets } from "./mask";
import { getProjectPassword } from "./secrets";

const MAX_DOCUMENT = 60_000;

/** The document as a person reads it: no HTML comments, no known passwords. */
export function requirementsText(project: Project): string {
  return maskSecrets(project.requirements_md.replace(/<!--[\s\S]*?-->/g, "").trim()).slice(0, MAX_DOCUMENT);
}

export async function loadExploration(project: Project): Promise<{ map: AppMap; mapVersion: string; requirements: Requirement[] }> {
  if (hasLogin(project)) await getProjectPassword(project.id); // registers the password, so it is masked in the document
  const { data: row, error } = await db.from("app_maps").select("*").eq("project_id", project.id).maybeSingle();
  if (error) throw new Error(`load app map: ${error.message}`);
  if (!row) throw new Error("There is no app map yet. Run the exploration first");
  const { data, error: e } = await db.from("requirements").select("*").eq("project_id", project.id).order("code");
  if (e) throw new Error(`load requirements: ${e.message}`);
  return { map: AppMap.parse({ ...row, apiCalls: row.api_calls }), mapVersion: row.updated_at as string, requirements: Requirement.array().parse(data) };
}

export function describeApp(project: Project, map: AppMap, requirements: Requirement[]): string {
  return [
    hasLogin(project) ? "" : "<login>None. The app is a public website: every test runs without signing in, and there is no test user.</login>",
    `<requirements_document>\n${requirementsText(project)}\n</requirements_document>`,
    `<requirements>\n${JSON.stringify(requirements.map(({ code, title, expected_behaviour, found, notes }) => ({ code, title, expected_behaviour, seen_while_exploring: found, exploration_notes: notes })), null, 1)}\n</requirements>`,
    `<app_map>\n${JSON.stringify(map, null, 1)}\n</app_map>`,
  ].filter(Boolean).join("\n\n");
}
