import { FolderKanban } from "lucide-react";
import type { Project } from "@qagent/shared";

// Placeholder until W1. Typed with the shared schema to prove the workspace link.
const projects: Project[] = [];

export function ProjectsPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
      {projects.length === 0 && (
        <div className="mt-8 flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-20 text-center">
          <FolderKanban className="size-10 text-muted-foreground" />
          <p className="mt-4 font-medium">No projects yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Projects you create will appear here.</p>
        </div>
      )}
    </div>
  );
}
