import { hasLogin, type Project } from "@qagent/shared";
import { db } from "./db";
import { registerSecret } from "./mask";

/** Reads the project's login password from Vault (service role only) and registers it for masking. */
export async function getProjectPassword(projectId: string): Promise<string | null> {
  const { data, error } = await db.rpc("get_project_secret", { p_project_id: projectId });
  if (error) throw new Error(`Could not read project secret: ${error.message}`);
  const password = typeof data === "string" && data.length > 0 ? data : null;
  registerSecret(password);
  return password;
}

/** The password the project signs in with, or null for a public site (no login). */
export async function loginPassword(project: Project): Promise<string | null> {
  if (!hasLogin(project)) return null;
  const password = await getProjectPassword(project.id);
  if (!password) throw new Error("No password stored for this project");
  return password;
}
