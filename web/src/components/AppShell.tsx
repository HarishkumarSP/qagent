import { NavLink, Outlet } from "react-router-dom";
import { Bot, FolderKanban, LogOut, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { sb } from "@/lib/supabase";
import { EnvWarning } from "./EnvWarning";

const nav = [
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/ai-model", label: "AI model", icon: Sparkles },
];

export function AppShell() {
  const { session } = useAuth();
  return (
    <div className="flex h-screen bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="flex h-14 items-center gap-2 px-5 font-semibold tracking-tight">
          <Bot className="size-5 text-primary" />
          QAgent
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 py-2">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  isActive && "bg-sidebar-accent text-sidebar-accent-foreground",
                )
              }
            >
              <Icon className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <p className="truncate px-2 text-xs text-muted-foreground" title={session?.user.email}>
            {session?.user.email}
          </p>
          <button
            onClick={() => sb().auth.signOut()}
            className="mt-2 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col overflow-auto">
        <EnvWarning />
        <Outlet />
      </main>
    </div>
  );
}
