import dagre from "dagre";
import type { Edge, Node } from "reactflow";

import type { Recipe, SlideDefinition } from "../types";

type SlideKind = "page" | "modal" | "panel";

interface SlideNodeData {
  kind: SlideKind;
  label: string;
  routePattern: string | null;
  noteCount: number;
}

const NODE_WIDTH = 200;
const NODE_HEIGHT = 80;

function asKind(value: string | undefined): SlideKind {
  if (value === "modal" || value === "panel") return value;
  return "page";
}

interface GraphInput {
  recipe: Recipe;
  slides: SlideDefinition[];
  activeSlideId: string | null;
}

export interface BuiltGraph {
  nodes: Node<SlideNodeData>[];
  edges: Edge[];
}

export function buildGraph({ recipe, slides, activeSlideId }: GraphInput): BuiltGraph {
  const nodes: Node<SlideNodeData>[] = [];
  const seen = new Set<string>();

  for (const slide of slides) {
    nodes.push({
      id: slide.slide_id,
      data: {
        kind: asKind(slide.surface_type),
        label: slide.title || slide.slide_id,
        routePattern: slide.route_pattern || null,
        noteCount: slide.speaker_notes.length + slide.special_checks.length,
      },
      position: { x: 0, y: 0 },
      type: "slide",
    });
    seen.add(slide.slide_id);
    seen.add(slide.surface_id);
  }

  for (const modal of recipe.tracked_modals) {
    if (seen.has(modal.name)) continue;
    nodes.push({
      id: modal.name,
      data: { kind: "modal", label: modal.name, routePattern: null, noteCount: 0 },
      position: { x: 0, y: 0 },
      type: "slide",
    });
    seen.add(modal.name);
  }

  // Edges: connect each page slide to every modal slide. This says "from this
  // page, the user can reach these modals". It's coarse — we don't read journey
  // steps to refine — but it captures the intent without over-promising.
  const pageSlides = nodes.filter((node) => node.data.kind === "page");
  const modalSlides = nodes.filter((node) => node.data.kind === "modal");

  const edges: Edge[] = [];
  let edgeIdx = 0;
  for (const page of pageSlides) {
    for (const modal of modalSlides) {
      edges.push({
        id: `${page.id}-${modal.id}-${edgeIdx++}`,
        source: page.id,
        target: modal.id,
        animated: false,
        style: { stroke: "#5dd39e", strokeWidth: 1.5, opacity: 0.6 },
      });
    }
  }

  // Highlight the active slide if it appears in the graph
  if (activeSlideId) {
    for (const node of nodes) {
      if (node.id === activeSlideId) {
        node.data = { ...node.data };
      }
    }
  }

  return layoutGraph({ nodes, edges });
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
