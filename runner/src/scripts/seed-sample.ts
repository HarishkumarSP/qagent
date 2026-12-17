// Creates a "[SAMPLE]" project with HAND-WRITTEN map, scenarios and tests for target-app, so the pages and the
// run -> analyse -> ticket pipeline can be used without AI. It is not output of the agents.
// Usage: DEMO_TEST_PASSWORD=<target-app admin password> pnpm seed:sample
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { requireEnv } from "../env";
import { RUNNER_DIR } from "../workspace";

const base = process.env.DEMO_BASE_URL ?? "http://localhost:4000";
const dir = path.join(RUNNER_DIR, "sample");
const must = <T>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
};

const secretId = must(await db.rpc("create_project_secret", { secret: requireEnv("DEMO_TEST_PASSWORD") }));
must(await db.from("projects").delete().eq("slug", "sample-school").select("id"));
const project = must(
  await db.from("projects").insert({
    name: "[SAMPLE] School Onboarding", slug: "sample-school", base_url: base, login_url: `${base}/login`, login_user: "admin@school.test",
    secret_id: secretId, requirements_md: readFileSync(path.join(RUNNER_DIR, "../target-app/requirements.md"), "utf8"),
  }).select("id").single(),
);
const project_id = project.id as string;

const reqs: [string, string, boolean][] = [
  ["R1", "Sign in", true], ["R2", "Roles", false], ["R3", "View schools", true], ["R4", "Onboard a school", true], ["R5", "Unique school names", true],
  ["R6", "Upload students", true], ["R7", "CSV validation", true], ["R8", "Duplicate students", true], ["R9", "Bulk export of students to PDF", false],
];
must(await db.from("requirements").insert(reqs.map(([code, title, found]) => ({ project_id, code, title, found, notes: found ? "Sample note: seen in the app." : "Sample note: not seen in the app." }))).select("id"));

const field = (label: string, type = "text") => ({ label, type, required: false });
const screen = (id: string, p: string, title: string, ...fields: ReturnType<typeof field>[]) => ({ id, url: base + p, path: p, title, forms: fields.length ? [{ fields }] : [] });
const call = (method: string, p: string, statuses: number[], requestKeys: string[], responseKeys: string[], seenOn: string) => ({ method, path: p, statuses, requestKeys, responseKeys, seenOn: [seenOn] });
must(await db.from("app_maps").insert({
  project_id,
  screens: [
    screen("s1", "/login", "Login", field("Email", "email"), field("Password", "password")), screen("s2", "/", "Dashboard"), screen("s3", "/schools", "Schools"),
    screen("s4", "/schools/new", "Add School", field("School name"), field("School code"), field("Contact email", "email"), field("City")),
    screen("s5", "/schools/:id", "School Details"), screen("s6", "/schools/:id/upload", "Upload Students", field("Student CSV file", "file")),
  ],
  journeys: [
    { name: "Onboard a school and its students", steps: ["Login", "Schools", "Add School", "School Details", "Upload Students"] },
    { name: "Browse schools", steps: ["Login", "Dashboard", "Schools", "School Details"] },
  ],
  api_calls: [
    call("POST", "/api/login", [200], ["email", "password"], ["ok", "role"], "/login"),
    call("POST", "/api/schools", [201, 400], ["name", "code", "email", "city"], ["id", "name", "error", "errors"], "/schools/new"),
    call("POST", "/api/schools/:id/students", [200, 400, 415, 500], ["filename", "size", "csv"], ["imported", "duplicates", "invalid", "error"], "/schools/:id/upload"),
  ],
}).select("project_id"));

const A = "Onboard a school and its students";
const open = ["Sign in as an administrator", "Open a school and choose Upload students"];
const scenarios: [string, string, string, string, string, string[], string][] = [
  ["add-school", "R4", A, "positive", "Onboard a new school", ["Sign in as an administrator", "Open Add school", "Fill in name, code, contact email and city", "Click Create school"], "The new school's page opens"],
  ["school-fields-required", "R4", A, "negative", "Required school fields are validated", ["Sign in as an administrator", "Open Add school", "Click Create school without filling anything in"], "Each field shows a message and nothing is saved"],
  ["list-schools", "R3", "Browse schools", "positive", "Schools are listed with their details", ["Sign in", "Open Schools"], "The list shows name, code, city and number of students"],
  ["upload-valid", "R6", A, "positive", "Import a valid student CSV", [...open, "Choose a CSV with 2 students", "Click Upload"], "The page says that 2 students were imported"],
  ["upload-missing-column", "R7", A, "negative", "A CSV without the grade column is rejected", [...open, "Choose a CSV without a grade column", "Click Upload"], "An error names the missing column"],
  ["upload-not-csv", "R7", A, "negative", "A file that is not a CSV is rejected", [...open, "Choose a .txt file", "Click Upload"], "An error says only .csv files are accepted"],
  ["upload-duplicates", "R8", A, "edge", "Duplicate students are reported and valid rows imported", [...open, "Choose a CSV in which one student_id appears twice", "Click Upload"], "The duplicate is reported and the 2 valid rows are imported"],
];
const ids = new Map(scenarios.map(([key]) => [key, randomUUID()]));
must(await db.from("scenarios").insert(scenarios.map(([key, requirement_code, journey, type, title, steps, expected]) => ({ id: ids.get(key), project_id, requirement_code, journey, type, title, steps, expected, status: "approved" }))).select("id"));

const files = (readdirSync(dir, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, "/")).filter((f) => /\.(ts|json)$/.test(f));
must(await db.from("scripts").insert(files.map((f) => ({
  project_id, file_path: f, code: readFileSync(path.join(dir, f), "utf8"), kind: f.includes("/api/") ? "api" : "ui",
  scenario_id: ids.get(path.basename(f).replace(/(\.api)?\.spec\.ts$/, "")) ?? null,
}))).select("id"));
console.log(`Sample project ready: ${project_id} (${scenarios.length} scenarios, ${files.length} files)`);
