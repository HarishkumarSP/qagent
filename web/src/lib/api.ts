// All data access for the web app: supabase-js only (no custom backend).
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AgentEvent, Job, Project, type JobType, type NewProjectInput } from "@qagent/shared";
import { sb } from "./supabase";

export const keys = {
  projects: ["projects"] as const,
  project: (id: string) => ["project", id] as const,
  jobs: (id: string) => ["jobs", id] as const,
  events: (id: string) => ["events", id] as const,
};

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export function useProjects() {
  return useQuery({
    queryKey: keys.projects,
    queryFn: async () =>
      Project.array().parse(unwrap(await sb().from("projects").select("*").order("created_at", { ascending: false }))),
  });
}

export function useProject(id: string) {
  return useQuery({
    queryKey: keys.project(id),
    queryFn: async () => Project.parse(unwrap(await sb().from("projects").select("*").eq("id", id).single())),
    // poll while the runner is working on it (projects is not on the Realtime publication)
    refetchInterval: (q) => (q.state.data?.status === "checking" ? 1500 : false),
  });
}

export function useJobs(projectId: string) {
  const qc = useQueryClient();
  // Realtime: any change to this project's jobs refreshes jobs + project status.
  useEffect(() => {
    const channel = sb()
      .channel(`jobs-${projectId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `project_id=eq.${projectId}` }, () => {
        qc.invalidateQueries({ queryKey: keys.jobs(projectId) });
        qc.invalidateQueries({ queryKey: keys.project(projectId) });
      })
      .subscribe();
    return () => {
      sb().removeChannel(channel);
    };
  }, [projectId, qc]);
  return useQuery({
    queryKey: keys.jobs(projectId),
    queryFn: async () =>
      Job.array().parse(
        unwrap(await sb().from("jobs").select("*").eq("project_id", projectId).order("created_at", { ascending: false }).limit(20)),
      ),
  });
}

export function useEnqueueJob(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (type: JobType) =>
      unwrap(await sb().from("jobs").insert({ project_id: projectId, type }).select("id").single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.jobs(projectId) }),
  });
}

/** Ends a queued or running job. The runner sees the change within 2 s and cancels the work; this also works when the runner is down. */
export function useStopJob(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: string) => {
      unwrap(
        await sb().from("jobs").update({ status: "failed", error: "Stopped by the user", finished_at: new Date().toISOString() })
          .eq("id", jobId).in("status", ["queued", "running"]).select("id"),
      );
      unwrap(await sb().from("projects").update({ status: "new" }).eq("id", projectId).eq("status", "checking").select("id"));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.jobs(projectId) });
      void qc.invalidateQueries({ queryKey: keys.project(projectId) });
    },
  });
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "project";

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewProjectInput) => {
      // 1. password -> Vault. Only the secret's uuid comes back. A public site has no password.
      const secretId = input.needs_login ? (unwrap(await sb().rpc("create_project_secret", { secret: input.password })) as string) : null;
      // 2. project row (no password column exists). An empty login URL means "no login".
      const { password: _omit, needs_login, ...rest } = input;
      const fields = needs_login ? rest : { ...rest, login_url: "", login_user: "" };
      const base = slugify(input.name);
      for (let attempt = 0; attempt < 3; attempt++) {
        const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
        const res = await sb().from("projects").insert({ ...fields, slug, secret_id: secretId }).select("*").single();
        if (!res.error) return Project.parse(res.data);
        if (res.error.code !== "23505") throw new Error(res.error.message); // retry only on duplicate slug
      }
      throw new Error("Could not create a unique project slug");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });
}

/** Initial load of the last 300 events, then live INSERTs via Realtime. */
export function useLiveEvents(projectId: string, onEvent: (e: AgentEvent) => void) {
  useEffect(() => {
    const channel = sb()
      .channel(`events-${projectId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "agent_events", filter: `project_id=eq.${projectId}` },
        (payload) => {
          const parsed = AgentEvent.safeParse(payload.new);
          if (parsed.success) onEvent(parsed.data);
        },
      )
      .subscribe();
    return () => {
      sb().removeChannel(channel);
    };
  }, [projectId, onEvent]);

  return useQuery({
    queryKey: keys.events(projectId),
    queryFn: async () =>
      AgentEvent.array()
        .parse(
          unwrap(await sb().from("agent_events").select("*").eq("project_id", projectId).order("created_at", { ascending: false }).limit(300)),
        )
        .reverse(),
    staleTime: Infinity,
  });
}
