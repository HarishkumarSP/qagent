// T1 check: proves the schema, Vault RPCs and permissions work against the real Supabase project.
// Creates a throwaway project, round-trips an agent_events row and a Vault secret, then deletes the project.
// Never prints secret values.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { AgentEvent } from "@qagent/shared";
import { requireEnv } from "../env";
import { db } from "../db";

let failed = false;
const ok = (msg: string) => console.log(`  ✔ ${msg}`);
const bad = (msg: string, err?: unknown) => {
  failed = true;
  console.error(`  ✘ ${msg}${err ? `: ${(err as { message?: string }).message ?? String(err)}` : ""}`);
};

async function main() {
  console.log("[db:check] connecting with the service role");
  const slug = `dbcheck-${randomUUID().slice(0, 8)}`;
  const testSecret = randomUUID(); // random value, only compared, never printed

  // 1. Vault: store a secret
  const { data: secretId, error: secErr } = await db.rpc("create_project_secret", { secret: testSecret });
  if (secErr || !secretId) return bad("create_project_secret", secErr ?? "no id returned");
  ok("create_project_secret returned a Vault id");

  // 2. project row
  const { data: project, error: projErr } = await db
    .from("projects")
    .insert({ name: "db:check", slug, base_url: "http://localhost:4000", login_url: "http://localhost:4000/login", login_user: "dbcheck@example.test", secret_id: secretId })
    .select()
    .single();
  if (projErr || !project) return bad("insert projects", projErr);
  ok(`inserted project ${slug}`);

  try {
    // 3. agent_events round trip
    const message = `db:check ${new Date().toISOString()}`;
    const { data: inserted, error: evErr } = await db
      .from("agent_events")
      .insert({ project_id: project.id, agent: "db-check", level: "success", message, data: { t1: true } })
      .select()
      .single();
    if (evErr || !inserted) bad("insert agent_events", evErr);
    else {
      const { data: readBack, error: readErr } = await db.from("agent_events").select("*").eq("id", inserted.id).single();
      if (readErr) bad("read agent_events", readErr);
      else {
        const parsed = AgentEvent.safeParse(readBack);
        if (!parsed.success) bad("agent_events row matches shared AgentEvent schema", parsed.error);
        else if (parsed.data.message !== message) bad("agent_events message round trip");
        else ok("agent_events row inserted, read back and validated with the shared schema");
      }
    }

    // 4. Vault read-back via service role
    const { data: secret, error: getErr } = await db.rpc("get_project_secret", { p_project_id: project.id });
    if (getErr) bad("get_project_secret (service role)", getErr);
    else if (secret !== testSecret) bad("get_project_secret returned a different value");
    else ok("get_project_secret (service role) returns the stored secret");

    // 5. anon must NOT be able to read secrets or tables
    const anon = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), { auth: { persistSession: false } });
    const { data: anonSecret, error: anonErr } = await anon.rpc("get_project_secret", { p_project_id: project.id });
    if (!anonErr && anonSecret) bad("anon could read a secret via get_project_secret");
    else ok("anon is denied get_project_secret");
    const { data: anonRows } = await anon.from("projects").select("id").eq("id", project.id);
    if (anonRows && anonRows.length > 0) bad("anon could read projects");
    else ok("anon cannot read projects");

    // 6. storage bucket exists
    const { data: bucket, error: bucketErr } = await db.storage.getBucket("evidence");
    if (bucketErr || !bucket) bad("storage bucket 'evidence'", bucketErr);
    else if (bucket.public) bad("bucket 'evidence' must be private");
    else ok("storage bucket 'evidence' exists and is private");
  } finally {
    const { error: delErr } = await db.from("projects").delete().eq("id", project.id);
    if (delErr) bad("cleanup (delete test project)", delErr);
    else ok("cleaned up test project (cascade)");
  }
}

main()
  .catch((e) => bad("unexpected error", e))
  .finally(() => {
    console.log(failed ? "[db:check] FAILED" : "[db:check] all checks passed");
    process.exitCode = failed ? 1 : 0;
  });
