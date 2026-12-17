import { PROJECT_STATUS_LABELS } from "@qagent/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  ready: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  checking: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  preflight_failed: "border-red-500/40 bg-red-500/15 text-red-300",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium", TONE[status] ?? "text-muted-foreground")}>
      {PROJECT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
