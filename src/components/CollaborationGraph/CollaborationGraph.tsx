'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import {
  type CollaborationGraph as CollaborationGraphModel,
  filterGraph,
  neighborsOf,
} from '@/domain/graph';
import { computeOrbitalLayout, type OrbitalLayoutOptions } from '@/domain/layout';
import { talentPath } from '@/domain/talent/talent-url';
import { type BranchId, GENERATION_BRANCH } from '@/domain/types';
import { affiliationLabel } from '@/i18n/affiliation-label';
import type { Locale } from '@/i18n/config';

/**
 * Round a layout coordinate to 2 dp for SVG output. Node/edge positions come
 * from `Math.cos`/`Math.sin`, and transcendental functions can differ by 1 ULP
 * between the SSR engine (Node's V8) and the browser's V8 — e.g. `193.244811…723`
 * vs `…720`. Stringified verbatim those mismatch on hydration; quantising to a
 * sub-pixel grid makes the server and client emit byte-identical attributes.
 * `toFixed` is spec-deterministic, so both sides format the rounded value the same.
 */
const svgCoord = (n: number): string => n.toFixed(2);

/** A line's opacity: faint, so the dots read first and a crowd of lines stays a haze. */
const EDGE_OPACITY = 0.12;
/** A line away from the hovered or selected talent. */
const DIMMED_EDGE_OPACITY = 0.03;

/**
 * Localizable strings for the graph's chrome. `graphAria`/`nodeAria` are
 * templates with `{count}`/`{name}`/`{degree}`/`{streams}` tokens filled at
 * render. Supplied by the page from the active dictionary; the English defaults
 * below keep the component self-contained for Storybook and tests.
 */
export interface CollaborationGraphLabels {
  empty: string;
  /** One sentence under the graph: what the rings, dots and lines mean. */
  legend: string;
  generation: string;
  collaborators: string;
  collabStreams: string;
  graphAria: string;
  /** `{degree}` and `{streams}` take the counts below, singular or plural. */
  nodeAria: string;
  collaboratorCountOne: string;
  collaboratorCountOther: string;
  collabCountOne: string;
  collabCountOther: string;
  /** Drill-in link for the selected talent; `{name}` is their display name. */
  openTalent: string;
}

const DEFAULT_LABELS: CollaborationGraphLabels = {
  empty: 'No talents to show for this branch.',
  legend:
    "Each ring is a debut generation; a dot is larger for more collabs, and a line is thicker for more collabs together. One event streamed from several channels counts once, and Shorts don't count.",
  generation: 'Generation',
  collaborators: 'Collaborators',
  collabStreams: 'Collabs',
  graphAria: 'Hololive collaboration network — {count} talents',
  nodeAria: '{name} — {degree} across {streams}',
  collaboratorCountOne: '1 collaborator',
  collaboratorCountOther: '{count} collaborators',
  collabCountOne: '1 collab',
  collabCountOther: '{count} collabs',
  openTalent: 'Open {name}’s page',
};

/** Replace `{token}` placeholders in a label template. */
const fill = (template: string, vars: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));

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
  /**
   * Active locale. Supplied by the page, it turns the selected talent into a
   * link to their page; without it the graph stays a pure filter surface, which
   * is what it was before — and why a screen full of talents led nowhere. It also
   * chooses the language of the generation labels, English by default.
   *
   * A `Locale` rather than an href builder: this is a Client Component, and a
   * function prop cannot cross the server/client boundary.
   */
  lang?: Locale;
  /**
   * Show only this branch's talents (and the lines between them); null or absent
   * for everyone. The collab view's picker sets it with its branch tabs (#418), so
   * the graph has no filter of its own.
   */
  branch?: BranchId | null;
  /** Localized chrome strings; falls back to English when omitted. */
  labels?: CollaborationGraphLabels;
  className?: string;
}

/**
 * Interactive orbital visualization of the collaboration network. Geometry is
 * delegated to the pure `computeOrbitalLayout`; this component only renders SVG
 * and manages hover/selection focus. Hovering or selecting a talent highlights
 * their collaboration neighborhood and dims the rest.
 */
export function CollaborationGraph({
  graph,
  layout,
  onSelect,
  lang,
  branch = null,
  labels = DEFAULT_LABELS,
  className,
}: CollaborationGraphProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const visibleIds = useMemo(
    () =>
      new Set(
        graph.nodes
          .filter((node) => branch === null || GENERATION_BRANCH[node.generation] === branch)
          .map((node) => node.id),
      ),
    [graph, branch],
  );
  const filteredGraph = useMemo(() => filterGraph(graph, visibleIds), [graph, visibleIds]);

  const positioned = useMemo(
    () => computeOrbitalLayout(filteredGraph, layout),
    [filteredGraph, layout],
  );
  const neighborIndex = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const node of filteredGraph.nodes) map.set(node.id, neighborsOf(filteredGraph, node.id));
    return map;
  }, [filteredGraph]);

  // A stale selection (talent hidden after being selected) must not drive the
  // highlight or details card, since its node is no longer rendered.
  const rawActiveId = hoveredId ?? selectedId;
  const activeId = rawActiveId && visibleIds.has(rawActiveId) ? rawActiveId : null;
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
  // The drill-in is driven by *selection*, never hover: the info card above is
  // decorative (aria-hidden, pointer-events-none) so it cannot hold a link, and
  // a link that appeared under the cursor would be unreachable by keyboard.
  // Selecting a node is deliberate and works from the keyboard, so the link
  // lives in normal flow below the graph where it can be tabbed to.
  const selectedNode =
    selectedId && visibleIds.has(selectedId)
      ? (graph.nodes.find((node) => node.id === selectedId) ?? null)
      : null;

  return (
    <div className={className}>
      {/* Graph area — its own relative anchor so the details card overlays it. */}
      <div className="relative">
        {positioned.nodes.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted" data-testid="graph-empty">
            {labels.empty}
          </p>
        ) : (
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
            aria-label={fill(labels.graphAria, { count: filteredGraph.nodes.length })}
            data-testid="collaboration-graph"
          >
            {/* Orbit guide rings — decorative, non-focusable. */}
            {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: decorative SVG group with no focusable descendants; the <svg> is role="group", so the rings must stay hidden from AT. */}
            <g aria-hidden="true" fill="none" stroke="currentColor" strokeOpacity={0.08}>
              {positioned.orbits.map((r) => (
                <circle key={r} cx={positioned.center.x} cy={positioned.center.y} r={r} />
              ))}
            </g>

            {/* Collaboration edges — decorative, non-focusable. The colour and the usual opacity are set once here and inherited: the
              whole roster has thousands of lines, and the same two attributes on each
              made the page ~130KB bigger (#490). A dimmed line sets its own opacity,
              which replaces the inherited one (stroke-opacity doesn't multiply). */}
            {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: decorative SVG group with no focusable descendants; the <svg> is role="group", so the edges must stay hidden from AT. */}
            <g fill="none" aria-hidden="true" stroke="currentColor" strokeOpacity={EDGE_OPACITY}>
              {positioned.edges.map((edge) => {
                const dimmed = isDimmed(edge.source) || isDimmed(edge.target);
                return (
                  <path
                    key={`${edge.source}-${edge.target}`}
                    d={`M ${svgCoord(edge.x1)} ${svgCoord(edge.y1)} Q ${svgCoord(edge.cx)} ${svgCoord(edge.cy)} ${svgCoord(edge.x2)} ${svgCoord(edge.y2)}`}
                    strokeWidth={Math.min(1 + edge.weight, 6)}
                    strokeOpacity={dimmed ? DIMMED_EDGE_OPACITY : undefined}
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
                    aria-label={fill(labels.nodeAria, {
                      name: node.label,
                      degree:
                        node.degree === 1
                          ? labels.collaboratorCountOne
                          : fill(labels.collaboratorCountOther, { count: node.degree }),
                      streams:
                        node.sessionCount === 1
                          ? labels.collabCountOne
                          : fill(labels.collabCountOther, { count: node.sessionCount }),
                    })}
                    data-testid={`graph-node-${node.id}`}
                    transform={`translate(${svgCoord(node.x)} ${svgCoord(node.y)})`}
                    style={{
                      cursor: 'pointer',
                      opacity: dimmed ? 0.25 : 1,
                      transition: 'opacity 150ms ease',
                    }}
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
        )}

        {/* Details card — rendered only while a talent is active so it never
          blocks the graph at rest. Decorative (the same data is in each node's
          aria-label) and pointer-events-none so it never intercepts node clicks. */}
        {activeNode && (
          <div
            aria-hidden="true"
            data-testid="graph-info-card"
            className="pointer-events-none absolute right-3 top-3 w-56 rounded-xl border border-white/10 bg-black/50 p-3 text-xs leading-relaxed text-muted shadow-lg backdrop-blur-sm"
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
                <dt className="text-muted">{labels.generation}</dt>
                <dd className="text-right text-white/90">
                  {affiliationLabel(activeNode.generation, lang ?? 'en')}
                </dd>
                <dt className="text-muted">{labels.collaborators}</dt>
                <dd className="text-right text-white/90">{activeNode.degree}</dd>
                <dt className="text-muted">{labels.collabStreams}</dt>
                <dd className="text-right text-white/90">{activeNode.sessionCount}</dd>
              </dl>
            </div>
          </div>
        )}
      </div>

      {/* Drill-in for the selected talent (UI_SPEC principle 4). Selection keeps
          its existing meaning — scoping the highlight — and this is a separate,
          explicit affordance rather than a click-through, so filtering the graph
          never navigates away by accident. */}
      {selectedNode && lang && (
        <p className="mt-3">
          <Link
            href={talentPath(lang, selectedNode.id)}
            data-testid="graph-open-talent"
            className="inline-flex items-center gap-1 text-sm font-medium text-accent transition hover:text-ink motion-reduce:transition-none"
          >
            {fill(labels.openTalent, { name: selectedNode.label })}
            <Icon name="arrow-right" />
          </Link>
        </p>
      )}

      {/* One sentence under the graph says what the rings, dots and lines mean. */}
      <p data-testid="graph-legend" className="mt-3 text-xs leading-relaxed text-muted">
        {labels.legend}
      </p>
    </div>
  );
}
