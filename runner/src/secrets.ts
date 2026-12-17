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
