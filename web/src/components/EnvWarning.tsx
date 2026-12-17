import { TriangleAlert } from "lucide-react";
import { missingSupabaseEnv } from "@/lib/supabase";

export function EnvWarning() {
  if (missingSupabaseEnv.length === 0) return null;
  return (
    <div role="alert" className="flex items-start gap-3 border-b border-amber-500/30 bg-amber-500/10 px-6 py-3 text-sm text-amber-200">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <p>
        Supabase is not configured. Set <code className="font-mono">{missingSupabaseEnv.join(", ")}</code> in the
        root <code className="font-mono">.env</code> and restart <code className="font-mono">pnpm dev:web</code>.
      </p>
    </div>
  );
}
