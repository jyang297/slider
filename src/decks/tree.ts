import type { SlideDefinition } from "../models.js";

export interface SlideTreeNode {
  slideId: string;
  parentId: string | null;
  childIds: string[];
}

/**
 * Parent inference, in priority order:
 *   1. Non-page slide with same route_pattern as a page  → that page is parent.
 *   2. Page slide with a strict route-prefix match       → longest-prefix page is parent.
 *      (e.g. /posts/:id's parent is /posts, /posts's parent is /)
 *   3. Shared journey_refs                                → first page with overlap.
 *   4. Otherwise orphan (rendered alongside other roots).
 */
function isStrictRoutePrefix(parent: string, child: string): boolean {
  if (parent === "/") return child !== "/";
  if (!child.startsWith(parent)) return false;
  if (child === parent) return false;
  return child[parent.length] === "/";
}

function inferParent(
  slide: SlideDefinition,
  allSlides: SlideDefinition[],
): SlideDefinition | null {
  const others = allSlides.filter((other) => other.slide_id !== slide.slide_id);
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

export function buildSlideTree(slides: SlideDefinition[]): Map<string, SlideTreeNode> {
  const tree = new Map<string, SlideTreeNode>();
  for (const slide of slides) {
    tree.set(slide.slide_id, { slideId: slide.slide_id, parentId: null, childIds: [] });
  }
  for (const slide of slides) {
    const parent = inferParent(slide, slides);
    if (!parent) continue;
    const childNode = tree.get(slide.slide_id);
    const parentNode = tree.get(parent.slide_id);
    if (childNode && parentNode) {
      childNode.parentId = parent.slide_id;
      parentNode.childIds.push(slide.slide_id);
    }
  }
  return tree;
}

export function findParentSlide(
  slides: SlideDefinition[],
  slideId: string,
): SlideDefinition | null {
  const tree = buildSlideTree(slides);
  const node = tree.get(slideId);
  if (!node?.parentId) return null;
  return slides.find((slide) => slide.slide_id === node.parentId) ?? null;
}

export function rootSlides(slides: SlideDefinition[]): SlideDefinition[] {
  const tree = buildSlideTree(slides);
  return slides.filter((slide) => tree.get(slide.slide_id)?.parentId === null);
}
