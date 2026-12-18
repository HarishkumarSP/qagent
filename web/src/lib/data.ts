// Project data for the result tabs: one query per table, refreshed by Realtime and while a job is active.
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { AppMap, Failure, Requirement, Result, Run, Scenario, Script, Ticket, type Job, type JobType } from "@qagent/shared";
import { keys } from "./api";
import { sb } from "./supabase";

type Response = { data: unknown; error: { message: string } | null };
const rows = (res: Response): unknown => {
  if (res.error) throw new Error(res.error.message);
  return res.data;
};

export const isActiveJob = (j: Job) => j.status === "queued" || j.status === "running";

const dataKey = (projectId: string, table: string): QueryKey => ["data", projectId, table];

/** Invalidates this project's data on Realtime changes and polls while a job is active (not every table is on Realtime). */
export function useProjectRefresh(projectId: string, jobs: Job[] | undefined) {
  const qc = useQueryClient();
  const active = jobs?.some(isActiveJob) ?? false;
  useEffect(() => {
    const refresh = () => void qc.invalidateQueries({ queryKey: ["data", projectId] });
    const channel = sb().channel(`data-${projectId}`);
    for (const table of ["scenarios", "results", "failures", "tickets"])
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    channel.subscribe();
    return () => void sb().removeChannel(channel);
  }, [projectId, qc]);
  useEffect(() => {
    const refresh = () => void qc.invalidateQueries({ queryKey: ["data", projectId] });
    refresh(); // also once when the last job ends
    if (!active) return;
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [active, projectId, qc]);
}

export const useRequirements = (id: string) =>
  useQuery({
    queryKey: dataKey(id, "requirements"),
    queryFn: async () =>
      Requirement.array()
        .parse(rows(await sb().from("requirements").select("*").eq("project_id", id)))
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
  });

export const useAppMap = (id: string) =>
  useQuery({
    queryKey: dataKey(id, "app_maps"),
    queryFn: async () => {
      const row = rows(await sb().from("app_maps").select("*").eq("project_id", id).maybeSingle()) as { api_calls: unknown } | null;
      return row ? AppMap.parse({ ...row, apiCalls: row.api_calls }) : null;
    },
  });

export const useScenarios = (id: string) =>
  useQuery({
    queryKey: dataKey(id, "scenarios"),
    queryFn: async () => Scenario.array().parse(rows(await sb().from("scenarios").select("*").eq("project_id", id).order("requirement_code").order("title"))),
  });

export const useScripts = (id: string) =>
  useQuery({
    queryKey: dataKey(id, "scripts"),
    queryFn: async () => Script.array().parse(rows(await sb().from("scripts").select("*").eq("project_id", id).order("file_path"))),
  });

export const useRuns = (id: string) =>
  useQuery({
    queryKey: dataKey(id, "runs"),
    queryFn: async () => Run.array().parse(rows(await sb().from("runs").select("*").eq("project_id", id).order("started_at", { ascending: false }).limit(30))),
  });

export const useResults = (id: string, runId: string | undefined) =>
  useQuery({
    queryKey: [...dataKey(id, "results"), runId],
    enabled: Boolean(runId),
    queryFn: async () => Result.array().parse(rows(await sb().from("results").select("*").eq("run_id", runId!).order("created_at"))),
  });

export const useFailures = (id: string, runId: string | undefined) =>
  useQuery({
    queryKey: [...dataKey(id, "failures"), runId],
    enabled: Boolean(runId),
    queryFn: async () => Failure.array().parse(rows(await sb().from("failures").select("*").eq("run_id", runId!).order("created_at"))),
  });

const TicketRow = Ticket.extend({ failures: Failure });
export const useTickets = (id: string) =>
  useQuery({
    queryKey: dataKey(id, "tickets"),
    queryFn: async () =>
      TicketRow.array().parse(
        rows(await sb().from("tickets").select("*, failures!inner(*, runs!inner(project_id))").eq("failures.runs.project_id", id).order("created_at", { ascending: false })),
      ),
  });

export function useUpdateScenarios(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: Partial<Scenario> }) => {
      rows(await sb().from("scenarios").update(patch).in("id", ids).select("id"));
      // Tests of a changed scenario are out of date: they are written again.
      if (patch.steps || patch.expected) rows(await sb().from("scripts").delete().in("scenario_id", ids).select("id"));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data", projectId] }),
  });
}

/** Queues a job with a payload and returns its id. */
export function useQueueJob(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ type, payload = {} }: { type: JobType; payload?: Record<string, unknown> }) =>
      rows(await sb().from("jobs").insert({ project_id: projectId, type, payload }).select("id").single()) as { id: string },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.jobs(projectId) }),
  });
}

/** Evidence files are private: each one is opened through a short-lived signed URL. */
export async function signedUrl(path: string, download = false, seconds = 3600): Promise<string> {
  const { data, error } = await sb().storage.from("evidence").createSignedUrl(path, seconds, { download });
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function evidenceJson<T>(path: string): Promise<T> {
  const { data, error } = await sb().storage.from("evidence").download(path);
  if (error) throw new Error(error.message);
  return JSON.parse(await data.text()) as T;
}
