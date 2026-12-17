// Checks on AI-written test code before it is saved or run. The code runs on this computer and its author
// has read pages of a foreign app, so it may only use the test helpers and the page under test.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { containsSecret } from "./mask";

const FORBIDDEN: [RegExp, string][] = [
  [/\.\s*locator\s*\(|\.\s*(?:\$\$?|\$eval|\$\$eval|frameLocator)\s*\(|xpath\s*=/i, "CSS and XPath locators are not allowed. Use getByRole, getByLabel, getByTestId or getByText"],
  [/\bprocess\s*[.[]|\bglobalThis\b|\brequire\b|\beval\b|\bFunction\s*\(|\bimport\s*\(|\bimport\.meta\b|\.constructor\b/, "only the helpers of fixtures.ts may be used: no process, require, eval or dynamic import"],
  [/['"`]DELETE['"`]|['"`][^'"`\n]*\/(?:reset|delete|destroy|purge|truncate|wipe)(?:[/?][^'"`\n]*)?['"`]/i, "a test must never delete or reset data of the app"],
  [/\b(?:goto|api|fetch)\s*\([^)]*['"`]https?:/i, "use paths such as '/items', never full addresses"],
  [/\bwaitForTimeout\s*\(/, "no fixed waits: use expect() on what should appear"],
  [/\btest\.only\b|\btest\.fixme\b/, "no test.only and no test.fixme"],
];

const IMPORTS = {
  page: /^(?:@playwright\/test|\.\.\/fixtures)$/,
  test: /^\.\.\/\.\.\/(?:fixtures|pages\/[a-z0-9-]+\.page|data\/[a-z0-9-]+\.json)$/,
};

export function checkCode(code: string, kind: keyof typeof IMPORTS): string[] {
  const problems = FORBIDDEN.filter(([re]) => re.test(code)).map(([, why]) => why);
  const imports = [...code.matchAll(/(?:\bfrom|\bimport)\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const bad = imports.filter((i) => !IMPORTS[kind].test(i));
  if (bad.length) problems.push(`these imports are not allowed: ${bad.join(", ")}`);
  if (containsSecret(code)) problems.push("the code contains a password. The session is already signed in");
  return problems;
}

/** Type-checks the whole test project. Returns the errors of the given files only. */
export async function typeErrors(dir: string, files: string[]): Promise<string[]> {
  const pkg = createRequire(import.meta.url).resolve("typescript/package.json");
  const bin = (JSON.parse(readFileSync(pkg, "utf8")) as { bin: Record<string, string> }).bin.tsc;
  const out = await new Promise<string>((resolve, reject) =>
    execFile(process.execPath, [path.join(path.dirname(pkg), bin), "--noEmit", "--pretty", "false", "-p", "."], { cwd: dir, maxBuffer: 10_000_000 }, (e, stdout, stderr) =>
      e && !/error TS\d+/.test(stdout) ? reject(new Error(`tsc did not run: ${(stderr || stdout || e.message).slice(0, 300)}`)) : resolve(stdout),
    ),
  );
  return out
    .replace(/\\/g, "/")
    .split(/\r?\n(?=\S)/)
    .filter((l) => files.some((f) => l.startsWith(`${f}(`)));
}
