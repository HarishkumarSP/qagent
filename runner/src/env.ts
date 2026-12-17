// Loads the ROOT .env once. Import this before reading process.env anywhere in the runner.
import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const rootEnvPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env");
config({ path: rootEnvPath, quiet: true });

export function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing env var ${name} (set it in the root .env)`);
  return v;
}
