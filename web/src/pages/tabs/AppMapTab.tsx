import { useMemo, useState } from "react";
import ReactFlow, { Background, Controls, MarkerType, type Edge, type Node } from "reactflow";
import "reactflow/dist/style.css";
import dagre from "@dagrejs/dagre";
import { CircleCheck, CircleDashed, Map as MapIcon, TriangleAlert, X } from "lucide-react";
import type { AppMap, Requirement } from "@qagent/shared";
import { EmptyState, ErrorState, LoadingRows } from "@/components/States";
import { Panel, Table } from "@/components/Panel";
import { useAppMap, useRequirements } from "@/lib/data";
import { cn } from "@/lib/utils";

const COLORS = ["#38bdf8", "#f472b6", "#a3e635", "#fbbf24", "#c084fc", "#fb923c", "#2dd4bf", "#f87171"];
const NODE_W = 190;
const NODE_H = 66;

export function AppMapTab({ projectId }: { projectId: string }) {
  const map = useAppMap(projectId);
  const reqs = useRequirements(projectId);
  if (map.isLoading) return <LoadingRows rows={4} />;
  if (map.error) return <ErrorState error={map.error} onRetry={() => map.refetch()} />;
  return (
    <div className="space-y-6">
      {map.data ? <MapView map={map.data} /> : <EmptyState icon={MapIcon} title="No app map yet" hint="Start an exploration on the Overview tab. The screens and journeys appear here." />}
      {reqs.data && reqs.data.length > 0 && <Requirements items={reqs.data} />}
      {map.data && (
        <Panel title="API calls" hint="Recorded while the agent used the app.">
          <Table head={["Method", "Path", "Statuses seen", "Request fields"]} rows={map.data.apiCalls.map((c) => [c.method, c.path, c.statuses.join(", "), c.requestKeys.join(", ") || "–"])} mono />
        </Panel>
      )}
    </div>
  );
}

function MapView({ map }: { map: AppMap }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = map.screens.find((s) => s.id === selectedId);

  const { nodes, edges } = useMemo(() => {
    const idByTitle = new Map(map.screens.map((s) => [s.title, s.id]));
    const g = new dagre.graphlib.Graph({ multigraph: true }).setGraph({ rankdir: "LR", nodesep: 40, ranksep: 90 }).setDefaultEdgeLabel(() => ({}));
    for (const s of map.screens) g.setNode(s.id, { width: NODE_W, height: NODE_H });
    const edges: Edge[] = [];
    map.journeys.forEach((j, ji) => {
      const color = COLORS[ji % COLORS.length];
      const ids = j.steps.flatMap((t) => idByTitle.get(t) ?? []);
      ids.slice(1).forEach((to, i) => {
        g.setEdge(ids[i], to, {}, `${ji}-${i}`);
        edges.push({
          id: `${ji}-${i}`, source: ids[i], target: to, data: { journey: j.name }, type: ji === 0 ? "default" : "smoothstep",
          style: { stroke: color, strokeWidth: 2 }, markerEnd: { type: MarkerType.ArrowClosed, color },
        });
      });
    });
    dagre.layout(g);
    const nodes: Node[] = map.screens.map((s) => {
      const { x, y } = g.node(s.id);
      return {
        id: s.id, position: { x: x - NODE_W / 2, y: y - NODE_H / 2 }, sourcePosition: "right" as Node["sourcePosition"], targetPosition: "left" as Node["targetPosition"],
        data: {
          label: (
            <div className="text-left">
              <p className="truncate text-sm font-medium">{s.title}</p>
              <p className="truncate font-mono text-[10px] opacity-70">{s.path}</p>
              {s.forms.length > 0 && <p className="text-[10px] opacity-70">{s.forms.length} form{s.forms.length > 1 && "s"}</p>}
            </div>
          ),
        },
        style: { width: NODE_W, background: "var(--card)", color: "var(--card-foreground)", border: "1px solid var(--border)", borderRadius: 8 },
      };
    });
    return { nodes, edges };
  }, [map]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Journeys">
        {map.journeys.map((j, i) => {
          const on = !hidden.includes(j.name);
          return (
            <button
              key={j.name}
              aria-pressed={on}
              title={j.steps.join(" → ")}
              onClick={() => setHidden((h) => (on ? [...h, j.name] : h.filter((n) => n !== j.name)))}
              className={cn("flex items-center gap-2 rounded-md border border-border px-2.5 py-1 text-xs", !on && "opacity-40")}
            >
              <span className="size-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
              {j.name}
            </button>
          );
        })}
      </div>
      <div className="flex h-[26rem] overflow-hidden rounded-lg border border-border">
        <div className="min-w-0 flex-1">
          <ReactFlow
            nodes={nodes.map((n) => (n.id === selectedId ? { ...n, style: { ...n.style, border: "1px solid var(--foreground)" } } : n))}
            edges={edges.filter((e) => !hidden.includes(e.data.journey))}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            nodesConnectable={false}
            fitView
          >
            <Background color="#333" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        {selected && (
          <aside className="w-80 shrink-0 space-y-4 overflow-auto border-l border-border p-4" aria-label="Screen details">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">{selected.title}</p>
                <p className="font-mono text-xs text-muted-foreground">{selected.path}</p>
              </div>
              <button aria-label="Close" onClick={() => setSelectedId(null)}><X className="size-4" /></button>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Fields</p>
              {selected.forms.length === 0 ? <p className="text-sm text-muted-foreground">No forms on this screen.</p>
                : <Table head={["Label", "Type", "Required"]} rows={selected.forms.flatMap((f) => f.fields.map((x) => [x.label, x.type, x.required ? "yes" : "not marked"]))} />}
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">API calls from this screen</p>
              <ul className="space-y-1 font-mono text-xs">
                {map.apiCalls.filter((c) => c.seenOn.includes(selected.path)).map((c) => <li key={c.method + c.path}>{c.method} {c.path} ({c.statuses.join(", ")})</li>)}
                {!map.apiCalls.some((c) => c.seenOn.includes(selected.path)) && <li className="font-sans text-sm text-muted-foreground">None seen.</li>}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function Requirements({ items }: { items: Requirement[] }) {
  const missing = items.filter((r) => r.found === false).length;
  return (
    <Panel title="Requirements" hint={missing ? `${missing} not found in the app` : undefined}>
      <ul className="divide-y divide-border">
        {items.map((r) => {
          const Icon = r.found === null ? CircleDashed : r.found ? CircleCheck : TriangleAlert;
          return (
            <li key={r.id} className="flex items-start gap-3 py-2.5 text-sm">
              <Icon className={cn("mt-0.5 size-4 shrink-0", r.found === null ? "text-muted-foreground" : r.found ? "text-emerald-400" : "text-amber-400")} />
              <span className="w-8 shrink-0 font-mono text-xs leading-5">{r.code}</span>
              <div className="min-w-0 flex-1">
                <p>{r.title}</p>
                {r.notes && <p className="text-xs text-muted-foreground">{r.notes}</p>}
              </div>
              <span className="text-xs text-muted-foreground">{r.found === null ? "Not checked" : r.found ? "Found" : "Not found"}</span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
