// The generated Playwright project on disk: runner/generated-tests/<slug>/
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Project, Script } from "@qagent/shared";

export const RUNNER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATES = path.join(RUNNER_DIR, "templates");

export const projectDir = (p: Pick<Project, "slug">) => path.join(RUNNER_DIR, "generated-tests", p.slug);

/** Writes the base files and the saved scripts, so a run also works on a fresh checkout. */
export function writeWorkspace(project: Pick<Project, "slug">, scripts: Pick<Script, "file_path" | "code">[]): string {
  const dir = projectDir(project);
  mkdirSync(dir, { recursive: true });
  // Tests of removed scenarios must not run any more.
  for (const old of ["tests", "pages", "data"]) rmSync(path.join(dir, old), { recursive: true, force: true });
  for (const f of readdirSync(TEMPLATES)) copyFileSync(path.join(TEMPLATES, f), path.join(dir, f === "gitignore" ? ".gitignore" : f));
  for (const s of scripts) {
    const target = path.resolve(dir, s.file_path);
    if (!target.startsWith(dir + path.sep)) throw new Error(`script path escapes the project folder: ${s.file_path}`);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, s.code);
  }
  return dir;
}

export const readableFile = (p: string | undefined) => (p && existsSync(p) ? p : undefined);
