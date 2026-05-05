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
  kind: "page" | "modal" | "panel";
  label: string;
  routePattern: string | null;
  noteCount: number;
}

const KIND_COLOR: Record<NodeData["kind"], string> = {
  page: "#2c5b85",
  modal: "#4d3a7a",
  panel: "#6d501e",
};

function SlideNode({ data }: NodeProps<NodeData>): JSX.Element {
  return (
    <div
      style={{
        width: 200,
        minHeight: 60,
        borderRadius: 8,
        padding: "8px 12px",
        background: "#1a2330",
        border: `1px solid ${KIND_COLOR[data.kind]}`,
        color: "#d8e1ec",
        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
        fontSize: 12,
      }}
    >
      <div style={{ fontSize: 10, color: "#7a8a9d", textTransform: "uppercase", letterSpacing: "0.05em" }}>
        {data.kind}
      </div>
      <div style={{ marginTop: 2, color: "#d8e1ec" }}>{data.label}</div>
      {data.routePattern && (
        <div style={{ marginTop: 4, fontSize: 10, color: "#7a8a9d" }}>{data.routePattern}</div>
      )}
      {data.noteCount > 0 && (
        <div style={{ marginTop: 4, fontSize: 10, color: "#5dd39e" }}>
          {data.noteCount} note{data.noteCount === 1 ? "" : "s"}
        </div>
      )}
    </div>
  );
}

const nodeTypes = { slide: SlideNode };

interface Props {
  state: UiState;
}

export default function GraphTab({ state }: Props): JSX.Element {
  const graph = useMemo(
    () =>
      buildGraph({
        recipe: state.recipe,
        slides: state.slides,
        activeSlideId: null,
      }),
    [state.recipe, state.slides],
  );

  if (graph.nodes.length === 0) {
    return (
      <div className="empty">
        No slides yet. <code>slider init</code> creates one page slide; modal slides appear as you
        declare them in the recipe (or after interactive runs auto-detect them).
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
