// Progress of an exploration, saved on disk after every action. A stopped or failed job then continues
// where it ended, so AI credits are not spent twice on the same work.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ApiCall, Project, Screen } from "@qagent/shared";
import { RUNNER_DIR } from "./workspace";

export interface Recording {
  screens: [string, Screen][];
  apiCalls: [string, ApiCall][];
  trail: string[]; // what the agent did, in words
  finished: boolean; // the app was explored; only the conclusion is missing
  summary: string;
}
interface Progress {
  key: string;
  requirementsRead?: boolean;
  recording?: Recording;
}

const file = (p: Project) => path.join(RUNNER_DIR, ".cache", `explore-${p.id}.json`);
// Other requirements or another app make the saved work useless.
const keyOf = (p: Project) => createHash("sha1").update(`${p.base_url}\n${p.requirements_md}`).digest("hex");

export function loadProgress(project: Project): Progress {
  const key = keyOf(project);
  try {
    const saved = JSON.parse(readFileSync(file(project), "utf8")) as Progress;
    if (saved.key === key) return saved;
  } catch {
    // nothing saved yet
  }
  return { key };
}

export function saveProgress(project: Project, patch: Partial<Omit<Progress, "key">>) {
  mkdirSync(path.dirname(file(project)), { recursive: true });
  writeFileSync(file(project), JSON.stringify({ ...loadProgress(project), ...patch }));
}
