import { NavLink, Outlet } from "react-router-dom";
import { Bot, FolderKanban } from "lucide-react";
import { cn } from "@/lib/utils";
import { EnvWarning } from "./EnvWarning";

const nav = [{ to: "/projects", label: "Projects", icon: FolderKanban }];

export function AppShell() {
  return (
    <div className="flex h-screen bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="flex h-14 items-center gap-2 px-5 font-semibold tracking-tight">
          <Bot className="size-5 text-primary" />
          QAgent
        </div>
        <nav className="flex flex-col gap-1 px-3 py-2">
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
      </aside>
      <main className="flex min-w-0 flex-1 flex-col overflow-auto">
        <EnvWarning />
        <Outlet />
      </main>
    </div>
  );
}
