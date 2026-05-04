import type { SlideDefinition } from "../types";

export interface SlideTreeNode {
  slide: SlideDefinition;
  children: SlideTreeNode[];
}

// Mirrors src/decks/tree.ts on the server. Same heuristic for parent inference:
//   1. Non-page slide with same route → child of that page.
//   2. Page slide with strict route-prefix match → longest-prefix page is parent.
//   3. Shared journey_refs → first page with overlap.
//   4. Otherwise orphan (rendered alongside other roots).
function isStrictRoutePrefix(parent: string, child: string): boolean {
  if (parent === "/") return child !== "/";
  if (!child.startsWith(parent)) return false;
  if (child === parent) return false;
  return child[parent.length] === "/";
}

function inferParent(slide: SlideDefinition, slides: SlideDefinition[]): SlideDefinition | null {
  const others = slides.filter((entry) => entry.slide_id !== slide.slide_id);
  const pages = others.filter((entry) => entry.surface_type === "page");

  if (slide.surface_type !== "page") {
    const sameRoute = pages.find((page) => page.route_pattern === slide.route_pattern);
    if (sameRoute) return sameRoute;
  }

  const prefixCandidates = pages
    .filter((page) => isStrictRoutePrefix(page.route_pattern, slide.route_pattern))
    .sort((a, b) => b.route_pattern.length - a.route_pattern.length);
  if (prefixCandidates.length > 0) return prefixCandidates[0];

  const byJourney = pages.find((page) =>
    slide.journey_refs.some((journey) => page.journey_refs.includes(journey)),
  );
  return byJourney ?? null;
}

export function buildSlideForest(slides: SlideDefinition[]): SlideTreeNode[] {
  const nodes = new Map<string, SlideTreeNode>();
  for (const slide of slides) {
    nodes.set(slide.slide_id, { slide, children: [] });
  }
  const roots: SlideTreeNode[] = [];
  for (const slide of slides) {
    const parent = inferParent(slide, slides);
    const childNode = nodes.get(slide.slide_id);
    if (!childNode) continue;
    if (parent) {
      const parentNode = nodes.get(parent.slide_id);
      if (parentNode) {
        parentNode.children.push(childNode);
        continue;
      }
    }
    roots.push(childNode);
  }
  return roots;
}
