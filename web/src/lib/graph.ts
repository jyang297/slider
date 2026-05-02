import dagre from "dagre";
import type { Edge, Node } from "reactflow";

import type { Recipe, RecipeStep } from "../types";

type SurfaceKind = "modal" | "bbox" | "focus" | "missing";

interface SurfaceNodeData {
  kind: SurfaceKind;
  label: string;
  selectors: string[];
  failedTransitions: number;
}

const NODE_WIDTH = 200;
const NODE_HEIGHT = 80;

function resolveSelectorToSurface(selectorKey: string | undefined, recipe: Recipe): string | null {
  if (!selectorKey) return null;
  const modal = recipe.tracked_modals.find((entry) => entry.selector === selectorKey);
  if (modal) return modal.name;
  const bbox = recipe.tracked_bboxes.find((entry) => entry.selector === selectorKey);
  if (bbox) return bbox.name;
  return null;
}

function surfaceKind(name: string, recipe: Recipe): SurfaceKind {
  if (recipe.tracked_modals.some((entry) => entry.name === name)) return "modal";
  if (recipe.tracked_bboxes.some((entry) => entry.name === name)) return "bbox";
  return "focus";
}

interface GraphInput {
  recipe: Recipe;
}

export interface BuiltGraph {
  nodes: Node<SurfaceNodeData>[];
  edges: Edge[];
}

interface RawEdge {
  from: string;
  to: string;
  signal: string;
  journey: string;
  kind: "expected" | "fail";
}

function inferEdgesFromJourney(
  journeyName: string,
  steps: RecipeStep[],
  recipe: Recipe,
  edges: RawEdge[],
  missingSinks: Set<string>,
): void {
  let currentSurface: string | null = null;
  for (const step of steps) {
    if (step.kind === "click" || step.kind === "upload") {
      currentSurface = resolveSelectorToSurface(step.selector, recipe);
    } else if (step.kind === "check_signal" && currentSurface) {
      const signalName = step.signal ?? "";
      const signal = recipe.signals[signalName];
      const targetSurface = signal ? resolveSelectorToSurface(signal.selector, recipe) : null;
      const kind: RawEdge["kind"] = step.on_false ? "fail" : "expected";
      let to: string;
      if (targetSurface) {
        to = targetSurface;
      } else {
        to = `missing:${signalName || "unknown"}`;
        missingSinks.add(to);
      }
      edges.push({ from: currentSurface, to, signal: signalName, journey: journeyName, kind });
    } else if (step.kind === "snapshot") {
      currentSurface = null;
    }
  }
}

function dedupeEdges(raw: RawEdge[]): RawEdge[] {
  const seen = new Map<string, RawEdge>();
  for (const edge of raw) {
    const key = `${edge.from}->${edge.to}::${edge.signal}::${edge.kind}`;
    if (!seen.has(key)) seen.set(key, edge);
  }
  return [...seen.values()];
}

export function buildGraph({ recipe }: GraphInput): BuiltGraph {
  const surfaceNames = new Set<string>();
  for (const modal of recipe.tracked_modals) surfaceNames.add(modal.name);
  for (const bbox of recipe.tracked_bboxes) surfaceNames.add(bbox.name);

  const rawEdges: RawEdge[] = [];
  const missingSinks = new Set<string>();
  for (const [journeyName, journey] of Object.entries(recipe.journeys)) {
    inferEdgesFromJourney(journeyName, journey.steps as RecipeStep[], recipe, rawEdges, missingSinks);
  }
  const edges = dedupeEdges(rawEdges);

  const failsBySurface = new Map<string, number>();
  for (const edge of edges) {
    if (edge.kind === "fail") {
      failsBySurface.set(edge.from, (failsBySurface.get(edge.from) ?? 0) + 1);
    }
  }

  const nodes: Node<SurfaceNodeData>[] = [];
  for (const name of surfaceNames) {
    nodes.push({
      id: name,
      data: {
        kind: surfaceKind(name, recipe),
        label: name,
        selectors: [],
        failedTransitions: failsBySurface.get(name) ?? 0,
      },
      position: { x: 0, y: 0 },
      type: "surface",
    });
  }
  for (const sink of missingSinks) {
    nodes.push({
      id: sink,
      data: {
        kind: "missing",
        label: sink.replace("missing:", ""),
        selectors: [],
        failedTransitions: 0,
      },
      position: { x: 0, y: 0 },
      type: "surface",
    });
  }

  const flowEdges: Edge[] = edges.map((edge, idx) => ({
    id: `${edge.journey}-${idx}-${edge.from}-${edge.to}`,
    source: edge.from,
    target: edge.to,
    label: edge.signal,
    animated: edge.kind === "fail",
    style: edge.kind === "fail"
      ? { stroke: "#ff6b6b", strokeWidth: 2 }
      : { stroke: "#5dd39e", strokeWidth: 2 },
    labelStyle: { fill: "#7a8a9d", fontSize: 11 },
    labelBgStyle: { fill: "#0e141b" },
  }));

  return layoutGraph({ nodes, edges: flowEdges });
}

function layoutGraph(graph: BuiltGraph): BuiltGraph {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({ rankdir: "LR", nodesep: 60, ranksep: 80 });
  for (const node of graph.nodes) {
    dagreGraph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of graph.edges) {
    dagreGraph.setEdge(edge.source, edge.target);
  }
  dagre.layout(dagreGraph);
  const positioned = graph.nodes.map((node) => {
    const dagreNode = dagreGraph.node(node.id);
    return {
      ...node,
      position: {
        x: dagreNode.x - NODE_WIDTH / 2,
        y: dagreNode.y - NODE_HEIGHT / 2,
      },
    };
  });
  return { nodes: positioned, edges: graph.edges };
}
