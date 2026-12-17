// AI provider settings. The key is write-only: it goes to Vault through an RPC and never comes back.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LlmConfig } from "@qagent/shared";
import { sb } from "./supabase";

const KEY = ["llm-configs"];
export const isChecking = (c: LlmConfig) => c.check_status === "queued" || c.check_status === "running";

export function useLlmConfigs() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await sb().from("llm_configs").select("*");
      if (error?.code === "PGRST205") throw new Error("The database needs an update. Run supabase/migrations/002_llm_configs.sql in the Supabase SQL editor, then retry.");
      if (error) throw new Error(error.message);
      return LlmConfig.array().parse(data);
    },
    refetchInterval: (q) => (q.state.data?.some(isChecking) ? 1500 : false), // the runner is testing
  });
}

export function useLlmAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args: Record<string, unknown> }) => {
      const { error } = await sb().rpc(fn, args);
      if (error) throw new Error(error.message);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
