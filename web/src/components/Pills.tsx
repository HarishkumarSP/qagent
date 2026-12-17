import type { FailureCategory, Result, ScenarioType } from "@qagent/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const GREEN = "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
const RED = "border-red-500/40 bg-red-500/15 text-red-300";
const AMBER = "border-amber-500/40 bg-amber-500/15 text-amber-300";
const SKY = "border-sky-500/40 bg-sky-500/15 text-sky-300";
const PURPLE = "border-purple-500/40 bg-purple-500/15 text-purple-300";
const GREY = "text-muted-foreground";

const TONES: Record<string, string> = {
  passed: GREEN, failed: RED, skipped: GREY,
  positive: GREEN, negative: RED, edge: PURPLE,
  approved: GREEN, rejected: RED, draft: AMBER,
  created: GREEN, commented: SKY,
  high: RED, critical: RED, medium: AMBER, low: GREY,
  running: SKY, analysing: SKY, done: GREEN,
};

export function Pill({ value, className }: { value: Result["status"] | ScenarioType | string; className?: string }) {
  return <Badge variant="outline" className={cn("capitalize", TONES[value] ?? GREY, className)}>{value}</Badge>;
}

export const CATEGORY: Record<FailureCategory, { label: string; tone: string }> = {
  backend_defect: { label: "Backend defect", tone: RED },
  frontend_defect: { label: "Frontend defect", tone: PURPLE },
  script_issue: { label: "Script issue", tone: SKY },
  environment_issue: { label: "Environment issue", tone: AMBER },
  test_data_issue: { label: "Test data issue", tone: "border-teal-500/40 bg-teal-500/15 text-teal-300" },
};

export const CategoryBadge = ({ value }: { value: FailureCategory }) => (
  <Badge variant="outline" className={CATEGORY[value].tone}>{CATEGORY[value].label}</Badge>
);
