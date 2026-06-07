'use client';

import { useMemo, useState } from 'react';

import { neighborsOf, type CollaborationGraph as CollaborationGraphModel } from '@/domain/graph';
import { computeOrbitalLayout, type OrbitalLayoutOptions } from '@/domain/layout';
import type { GenerationId } from '@/domain/types';

/**
 * Round a layout coordinate to 2 dp for SVG output. Node/edge positions come
 * from `Math.cos`/`Math.sin`, and transcendental functions can differ by 1 ULP
 * between the SSR engine (Node's V8) and the browser's V8 — e.g. `193.244811…723`
 * vs `…720`. Stringified verbatim those mismatch on hydration; quantising to a
 * sub-pixel grid makes the server and client emit byte-identical attributes.
 * `toFixed` is spec-deterministic, so both sides format the rounded value the same.
 */
const svgCoord = (n: number): string => n.toFixed(2);

/** Human-friendly generation labels for the explainer card. */
const GENERATION_LABELS: Record<GenerationId, string> = {
  gen0: 'Gen 0',
  gen1: 'Gen 1',
  gen2: 'Gen 2',
  gamers: 'Gamers',
  gen3: 'Gen 3',
  gen4: 'Gen 4',
  gen5: 'Gen 5',
  holox: 'holoX',
  regloss: 'ReGLOSS',
  flowglow: 'FLOW GLOW',
  en_myth: 'EN Myth',
  en_promise: 'EN Promise',
  en_advent: 'EN Advent',
  en_justice: 'EN Justice',
  id_gen1: 'ID Gen 1',
  id_gen2: 'ID Gen 2',
  id_gen3: 'ID Gen 3',
};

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

  const activeNode = activeId ? (graph.nodes.find((node) => node.id === activeId) ?? null) : null;

  return (
    <div className={`relative ${className ?? ''}`}>
      <svg
        className="w-full"
        viewBox={`0 0 ${positioned.width} ${positioned.height}`}
        // `group`, not `img`: an `img` is atomic and assistive tech prunes its
        // subtree, which would hide the interactive talent nodes. `group` exposes
        // the children while still carrying an accessible name.
        role="group"
        // Name lives on `aria-label`, not an SVG `<title>`: React 19 treats
        // `<title>` as hoistable document metadata and emits it empty during
        // SSR, which mismatches the client-rendered text on hydration.
        aria-label={`Hololive collaboration network — ${graph.nodes.length} talents`}
        data-testid="collaboration-graph"
      >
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
              d={`M ${svgCoord(edge.x1)} ${svgCoord(edge.y1)} Q ${svgCoord(edge.cx)} ${svgCoord(edge.cy)} ${svgCoord(edge.x2)} ${svgCoord(edge.y2)}`}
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
              transform={`translate(${svgCoord(node.x)} ${svgCoord(node.y)})`}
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

      {/* Details card — rendered only while a talent is active so it never
          blocks the graph at rest. Decorative (the same data is in each node's
          aria-label) and pointer-events-none so it never intercepts node clicks. */}
      {activeNode && (
        <div
          aria-hidden="true"
          data-testid="graph-info-card"
          className="pointer-events-none absolute right-3 top-3 w-56 rounded-xl border border-white/10 bg-black/50 p-3 text-xs leading-relaxed text-white/70 shadow-lg backdrop-blur-sm"
        >
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-white/40"
                style={{ backgroundColor: activeNode.color }}
              />
              <span className="text-sm font-semibold text-white">{activeNode.label}</span>
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
              <dt className="text-white/50">Generation</dt>
              <dd className="text-right text-white/90">{GENERATION_LABELS[activeNode.generation]}</dd>
              <dt className="text-white/50">Collaborators</dt>
              <dd className="text-right text-white/90">{activeNode.degree}</dd>
              <dt className="text-white/50">Collab streams</dt>
              <dd className="text-right text-white/90">{activeNode.streamCount}</dd>
            </dl>
          </div>
        </div>
      )}

      {/* Static legend in normal flow — always visible, never overlaps the graph.
          Hover/select a talent for its details in the card above. */}
      <ul
        aria-hidden="true"
        data-testid="graph-legend"
        className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/40"
      >
        <li>Ring — debut generation</li>
        <li>Dot size — collab streams</li>
        <li>Line thickness — streams shared</li>
      </ul>
    </div>
  );
}
