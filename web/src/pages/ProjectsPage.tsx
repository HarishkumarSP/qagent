import { Link } from "react-router-dom";
import { FolderKanban, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { StatusBadge } from "@/components/StatusBadge";
import { useProjects } from "@/lib/api";

export function ProjectsPage() {
  const { data: projects, isLoading, error, refetch } = useProjects();
  const newButton = (
    <Button asChild>
      <Link to="/projects/new">
        <Plus className="size-4" /> New project
      </Link>
    </Button>
  );

  return (
    <div className="p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        {projects && projects.length > 0 && newButton}
      </div>
      <div className="mt-8">
        {isLoading && <LoadingRows />}
        {error && <ErrorState error={error} onRetry={() => refetch()} />}
        {projects?.length === 0 && (
          <EmptyState icon={FolderKanban} title="No projects yet" hint="Add the app you want QAgent to test: its URL, a test login and its requirements." action={newButton} />
        )}
        {projects && projects.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {projects.map((p) => (
              <li key={p.id}>
                <Link to={`/projects/${p.id}`} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-muted/40">
                  <div className="min-w-0">
                    <p className="font-medium">{p.name}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">{p.base_url}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
