// Saves the generated tests on a branch of this repository WITHOUT switching branches:
// the files of the person working here, their index and their current branch stay as they are.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

function git(cwd: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile("git", args, { cwd, env: { ...process.env, ...env } }, (e, stdout, stderr) => (e ? reject(new Error(stderr.trim() || e.message)) : resolve(stdout.trim()))),
  );
}

/** Commits `files` (relative to dir) on top of HEAD and points the new branch at that commit. */
export async function commitToBranch(dir: string, files: string[], branch: string, message: string) {
  const index = path.join(tmpdir(), `qagent-index-${randomUUID()}`);
  const env = { GIT_INDEX_FILE: index };
  try {
    const head = await git(dir, ["rev-parse", "HEAD"]);
    await git(dir, ["read-tree", head], env);
    // -f: the tests of the sample project are ignored on purpose in normal commits.
    for (let i = 0; i < files.length; i += 50) await git(dir, ["add", "-f", "--", ...files.slice(i, i + 50)], env);
    const tree = await git(dir, ["write-tree"], env);
    const commit = await git(dir, ["commit-tree", tree, "-p", head, "-m", message]);
    await git(dir, ["update-ref", `refs/heads/${branch}`, commit]);
  } finally {
    rmSync(index, { force: true });
  }
}
