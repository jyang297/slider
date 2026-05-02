import { useMemo } from "react";
import ReactFlow, {
  Background,
  Controls,
  type NodeProps,
} from "reactflow";
import "reactflow/dist/style.css";

import { buildGraph } from "../../lib/graph";
import type { UiState } from "../../types";

interface NodeData {
  kind: "modal" | "bbox" | "focus" | "missing";
  label: string;
  failedTransitions: number;
}

const KIND_COLOR: Record<NodeData["kind"], string> = {
  modal: "#4d3a7a",
  bbox: "#2c5b85",
  focus: "#6d501e",
  missing: "#6b3030",
};

function SurfaceNode({ data }: NodeProps<NodeData>): JSX.Element {
  const isMissing = data.kind === "missing";
  return (
    <div
      style={{
        width: 200,
        minHeight: 60,
        borderRadius: 8,
        padding: "8px 12px",
        background: isMissing ? "#3a1f1f" : "#1a2330",
        border: `1px solid ${KIND_COLOR[data.kind]}`,
        color: "#d8e1ec",
        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
        fontSize: 12,
        boxShadow: data.failedTransitions > 0 ? "0 0 0 2px rgba(255,107,107,0.5)" : "none",
      }}
    >
      <div style={{ fontSize: 10, color: "#7a8a9d", textTransform: "uppercase", letterSpacing: "0.05em" }}>
        {data.kind}
      </div>
      <div style={{ marginTop: 2, color: isMissing ? "#ffb6b6" : "#d8e1ec" }}>{data.label}</div>
      {data.failedTransitions > 0 && (
        <div style={{ marginTop: 4, fontSize: 10, color: "#ff6b6b" }}>
          {data.failedTransitions} failed transition{data.failedTransitions === 1 ? "" : "s"}
        </div>
      )}
    </div>
  );
}

const nodeTypes = { surface: SurfaceNode };

interface Props {
  state: UiState;
}

export default function GraphTab({ state }: Props): JSX.Element {
  const graph = useMemo(() => buildGraph({ recipe: state.recipe }), [state.recipe]);

  if (graph.nodes.length === 0) {
    return (
      <div className="empty">
        Recipe declares no tracked modals or bboxes; nothing to graph yet. Add{" "}
        <code>data-uiprobe="…"</code> attributes to your source and rerun.
      </div>
    );
  }

  return (
    <div className="graph-host" style={{ height: "calc(100vh - 200px)" }}>
      <ReactFlow
        nodes={graph.nodes}
        edges={graph.edges}
        nodeTypes={nodeTypes}
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#1a2330" gap={16} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
