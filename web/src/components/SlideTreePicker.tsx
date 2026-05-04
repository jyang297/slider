import { useMemo, useState } from "react";

import { buildSlideForest, type SlideTreeNode } from "../lib/tree";
import type { SlideDefinition } from "../types";

interface Props {
  slides: SlideDefinition[];
  selected: string;
  onSelect: (slideId: string) => void;
  notesCount: (slideId: string) => number;
}

interface NodeRowProps {
  node: SlideTreeNode;
  depth: number;
  selected: string;
  onSelect: (slideId: string) => void;
  notesCount: (slideId: string) => number;
  expanded: Set<string>;
  toggleExpanded: (slideId: string) => void;
}

function kindBadge(surfaceType: string): string {
  if (surfaceType === "page") return "page";
  if (surfaceType === "modal") return "modal";
  if (surfaceType === "panel") return "panel";
  return surfaceType;
}

function NodeRow({
  node,
  depth,
  selected,
  onSelect,
  notesCount,
  expanded,
  toggleExpanded,
}: NodeRowProps): JSX.Element {
  const isSelected = selected === node.slide.slide_id;
  const isOpen = expanded.has(node.slide.slide_id);
  const hasChildren = node.children.length > 0;
  const count = notesCount(node.slide.slide_id);

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(node.slide.slide_id)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(node.slide.slide_id);
          }
        }}
        style={{
          display: "grid",
          gridTemplateColumns: `${depth * 16 + 8}px 14px 1fr auto`,
          alignItems: "center",
          gap: 6,
          padding: "6px 8px",
          background: isSelected ? "rgba(78, 161, 255, 0.12)" : "transparent",
          borderLeft: isSelected ? "2px solid var(--accent)" : "2px solid transparent",
          cursor: "pointer",
          fontSize: 13,
        }}
      >
        <span />
        {hasChildren ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              toggleExpanded(node.slide.slide_id);
            }}
            style={{
              border: 0,
              background: "transparent",
              color: "var(--muted)",
              padding: 0,
              width: 14,
              height: 14,
              cursor: "pointer",
              fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
              fontSize: 10,
            }}
            aria-label={isOpen ? "collapse" : "expand"}
          >
            {isOpen ? "▼" : "▶"}
          </button>
        ) : (
          <span style={{ color: "var(--border)", fontSize: 10, fontFamily: "ui-monospace" }}>·</span>
        )}
        <span
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            minWidth: 0,
          }}
        >
          <span className={`tag ${kindBadge(node.slide.surface_type)}`} style={{ flexShrink: 0 }}>
            {kindBadge(node.slide.surface_type)}
          </span>
          <span
            style={{
              fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
              fontSize: 12,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={node.slide.title}
          >
            {node.slide.slide_id}
          </span>
        </span>
        <span
          style={{
            fontSize: 11,
            color: count > 0 ? "var(--good)" : "var(--muted)",
            fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
            flexShrink: 0,
          }}
          title={count === 0 ? "no notes" : `${count} note${count === 1 ? "" : "s"}`}
        >
          {count > 0 ? `${count} note${count === 1 ? "" : "s"}` : "no notes"}
        </span>
      </div>
      {hasChildren && isOpen
        ? node.children.map((child) => (
            <NodeRow
              key={child.slide.slide_id}
              node={child}
              depth={depth + 1}
              selected={selected}
              onSelect={onSelect}
              notesCount={notesCount}
              expanded={expanded}
              toggleExpanded={toggleExpanded}
            />
          ))
        : null}
    </>
  );
}

export default function SlideTreePicker({ slides, selected, onSelect, notesCount }: Props): JSX.Element {
  const forest = useMemo(() => buildSlideForest(slides), [slides]);
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    // Default: all roots expanded so children are visible.
    const initial = new Set<string>();
    for (const node of forest) initial.add(node.slide.slide_id);
    return initial;
  });

  function toggleExpanded(slideId: string): void {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(slideId)) next.delete(slideId);
      else next.add(slideId);
      return next;
    });
  }

  if (forest.length === 0) {
    return <div className="empty">no slides defined</div>;
  }

  return (
    <div
      style={{
        background: "var(--panel-2)",
        border: "1px solid var(--border)",
        borderRadius: 6,
        marginBottom: 12,
        overflow: "hidden",
      }}
    >
      {forest.map((node) => (
        <NodeRow
          key={node.slide.slide_id}
          node={node}
          depth={0}
          selected={selected}
          onSelect={onSelect}
          notesCount={notesCount}
          expanded={expanded}
          toggleExpanded={toggleExpanded}
        />
      ))}
    </div>
  );
}
