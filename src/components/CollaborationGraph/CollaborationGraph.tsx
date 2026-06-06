'use client';

import { useId, useMemo, useState } from 'react';

import { neighborsOf, type CollaborationGraph as CollaborationGraphModel } from '@/domain/graph';
import { computeOrbitalLayout, type OrbitalLayoutOptions } from '@/domain/layout';

export interface CollaborationGraphProps {
  graph: CollaborationGraphModel;
  /**
   * Layout sizing overrides, forwarded to `computeOrbitalLayout`. Pass a stable
   * reference (module constant or memoized) — an inline object literal changes
   * identity every render and defeats the layout memoization.
   */
  layout?: OrbitalLayoutOptions;
  /** Notifies when the selected talent changes (id or null when cleared). */
  onSelect?: (talentId: string | null) => void;
  className?: string;
}

/**
 * Interactive orbital visualization of the collaboration network. Geometry is
 * delegated to the pure `computeOrbitalLayout`; this component only renders SVG
 * and manages hover/selection focus. Hovering or selecting a talent highlights
 * their collaboration neighborhood and dims the rest.
 */
export function CollaborationGraph({ graph, layout, onSelect, className }: CollaborationGraphProps) {
  const titleId = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const positioned = useMemo(() => computeOrbitalLayout(graph, layout), [graph, layout]);
  const neighborIndex = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const node of graph.nodes) map.set(node.id, neighborsOf(graph, node.id));
    return map;
  }, [graph]);

  const activeId = hoveredId ?? selectedId;
  const highlighted = useMemo(() => {
    if (!activeId) return null;
    const set = new Set<string>([activeId]);
    for (const id of neighborIndex.get(activeId) ?? []) set.add(id);
    return set;
  }, [activeId, neighborIndex]);

  const isDimmed = (id: string): boolean => highlighted !== null && !highlighted.has(id);

  const select = (id: string) => {
    const next = selectedId === id ? null : id;
    setSelectedId(next);
    onSelect?.(next);
  };

  return (
    <svg
      className={className}
      viewBox={`0 0 ${positioned.width} ${positioned.height}`}
      // `group`, not `img`: an `img` is atomic and assistive tech prunes its
      // subtree, which would hide the interactive talent nodes. `group` exposes
      // the children while still carrying an accessible name.
      role="group"
      aria-labelledby={titleId}
      data-testid="collaboration-graph"
    >
      <title id={titleId}>Hololive collaboration network — {graph.nodes.length} talents</title>

      {/* Orbit guide rings */}
      <g aria-hidden="true" fill="none" stroke="currentColor" strokeOpacity={0.08}>
        {positioned.orbits.map((r, i) => (
          <circle key={i} cx={positioned.center.x} cy={positioned.center.y} r={r} />
        ))}
      </g>

      {/* Collaboration edges */}
      <g fill="none" aria-hidden="true">
        {positioned.edges.map((edge) => {
          const dimmed = isDimmed(edge.source) || isDimmed(edge.target);
          return (
            <path
              key={`${edge.source}-${edge.target}`}
              d={`M ${edge.x1} ${edge.y1} Q ${edge.cx} ${edge.cy} ${edge.x2} ${edge.y2}`}
              stroke="currentColor"
              strokeWidth={Math.min(1 + edge.weight, 6)}
              strokeOpacity={dimmed ? 0.05 : 0.25}
            />
          );
        })}
      </g>

      {/* Talent nodes */}
      <g>
        {positioned.nodes.map((node) => {
          const dimmed = isDimmed(node.id);
          const selected = selectedId === node.id;
          return (
            <g
              key={node.id}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={`${node.label} — ${node.degree} collaborators across ${node.streamCount} streams`}
              data-testid={`graph-node-${node.id}`}
              transform={`translate(${node.x} ${node.y})`}
              style={{ cursor: 'pointer', opacity: dimmed ? 0.25 : 1, transition: 'opacity 150ms ease' }}
              onMouseEnter={() => setHoveredId(node.id)}
              onMouseLeave={() => setHoveredId(null)}
              onFocus={() => setHoveredId(node.id)}
              onBlur={() => setHoveredId(null)}
              onClick={() => select(node.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  select(node.id);
                }
              }}
            >
              <circle
                r={node.radius}
                fill={node.color}
                stroke="white"
                strokeOpacity={0.85}
                strokeWidth={selected ? 3 : 1.5}
              />
              {(selected || hoveredId === node.id) && (
                <text
                  y={-node.radius - 6}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight={600}
                  fill="currentColor"
                >
                  {node.label}
                </text>
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
