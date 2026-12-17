import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border p-5">
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <h2 className="font-medium">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Table({ head, rows, mono }: { head: string[]; rows: ReactNode[][]; mono?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>{head.map((h) => <th key={h} className="py-1.5 pr-4 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, k) => <td key={k} className={cn("py-1.5 pr-4 align-top", mono && "font-mono text-xs")}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
