import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HOLOLIVE_DATASET } from '@/data/hololive';
import { neighborsOf } from '@/domain/graph';
import { buildCollaborationGraph } from '@/domain/graph-build';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { CollaborationGraph } from './CollaborationGraph';

const graph = buildCollaborationGraph(HOLOLIVE_DATASET.talents, HOLOLIVE_DATASET.streams);

// In the fixtures, pekora collaborates with marine/noel/flare/miko but never korone.
describe('<CollaborationGraph />', () => {
  it('dims non-collaborators and keeps neighbors lit while a talent is hovered', () => {
    render(<CollaborationGraph graph={graph} />);
    const pekora = screen.getByTestId('graph-node-pekora');
    const marine = screen.getByTestId('graph-node-marine'); // collaborator
    const korone = screen.getByTestId('graph-node-korone'); // not a collaborator

    expect(pekora.style.opacity).toBe('1');
    expect(korone.style.opacity).toBe('1');

    fireEvent.mouseEnter(pekora);
    expect(pekora.style.opacity).toBe('1'); // active node
    expect(marine.style.opacity).toBe('1'); // neighbor stays lit
    expect(korone.style.opacity).toBe('0.25'); // non-neighbor dimmed

    fireEvent.mouseLeave(pekora);
    expect(korone.style.opacity).toBe('1'); // restored
  });

  it('sets the lines’ colour and opacity once, and only a dimmed line its own (#490)', () => {
    const { container } = render(<CollaborationGraph graph={graph} />);
    const paths = Array.from(
      container.querySelectorAll<SVGPathElement>('[data-testid="collaboration-graph"] path'),
    );
    const group = paths[0].parentElement;
    expect(paths).toHaveLength(graph.edges.length);
    expect(group).toHaveAttribute('stroke', 'currentColor');
    expect(group).toHaveAttribute('stroke-opacity', '0.12');
    // At rest every line inherits both.
    for (const path of paths) {
      expect(path).not.toHaveAttribute('stroke');
      expect(path).not.toHaveAttribute('stroke-opacity');
    }

    fireEvent.mouseEnter(screen.getByTestId('graph-node-pekora'));
    // Lit: pekora and their partners. A line with an end outside that is dimmed.
    const lit = new Set(['pekora', ...neighborsOf(graph, 'pekora')]);
    const lines = graph.edges.map((edge, index) => ({
      dimmed: !lit.has(edge.source) || !lit.has(edge.target),
      opacity: paths[index].getAttribute('stroke-opacity'),
    }));
    expect(lines.some((line) => line.dimmed)).toBe(true);
    expect(lines.some((line) => !line.dimmed)).toBe(true);
    for (const line of lines) {
      expect(line.opacity).toBe(line.dimmed ? '0.03' : null);
    }
  });

  it('toggles aria-pressed selection on click', () => {
    render(<CollaborationGraph graph={graph} />);
    const pekora = screen.getByTestId('graph-node-pekora');

    expect(pekora).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pekora);
    expect(pekora).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(pekora);
    expect(pekora).toHaveAttribute('aria-pressed', 'false');
  });

  it('notifies onSelect with the id, then null when the selection is cleared', () => {
    const onSelect = vi.fn();
    render(<CollaborationGraph graph={graph} onSelect={onSelect} />);
    const pekora = screen.getByTestId('graph-node-pekora');

    fireEvent.click(pekora);
    fireEvent.click(pekora);

    expect(onSelect).toHaveBeenNthCalledWith(1, 'pekora');
    expect(onSelect).toHaveBeenNthCalledWith(2, null);
  });

  it('keeps a static legend visible and shows the details card only on hover', () => {
    render(<CollaborationGraph graph={graph} />);

    // At rest: the legend is always visible, and no overlay card blocks the graph.
    expect(screen.getByTestId('graph-legend')).toHaveTextContent(/thicker/i);
    expect(screen.queryByTestId('graph-info-card')).not.toBeInTheDocument();

    // Hover a talent → the details card appears with that talent's info.
    fireEvent.mouseEnter(screen.getByTestId('graph-node-pekora'));
    const card = screen.getByTestId('graph-info-card');
    expect(within(card).getByText('Usada Pekora')).toBeInTheDocument();
    expect(within(card).getByText('JP Gen 3')).toBeInTheDocument();
    expect(within(card).getByText('Collaborators')).toBeInTheDocument();

    // Leaving hides the details card again (graph unobstructed at rest).
    fireEvent.mouseLeave(screen.getByTestId('graph-node-pekora'));
    expect(screen.queryByTestId('graph-info-card')).not.toBeInTheDocument();
  });

  it('renders English chrome by default and the dictionary labels when provided', () => {
    const { rerender } = render(<CollaborationGraph graph={graph} />);
    // Default (no labels prop) falls back to the English strings.
    expect(screen.getByTestId('graph-legend')).toHaveTextContent(en.collaborationGraph.legend);

    rerender(<CollaborationGraph graph={graph} labels={ja.collaborationGraph} />);
    // Localized labels flow through to the legend and the interpolated aria-label.
    expect(screen.getByTestId('graph-legend')).toHaveTextContent(ja.collaborationGraph.legend);
    expect(screen.getByRole('group', { name: /コラボネットワーク/ })).toBeInTheDocument();
  });

  it('says one collaborator and one collab in the singular, and more in the plural (#362)', () => {
    const counted = (degree: number, sessionCount: number) => ({
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === 'pekora' ? { ...node, degree, sessionCount } : node,
      ),
    });
    const { rerender } = render(<CollaborationGraph graph={counted(1, 1)} />);
    expect(screen.getByTestId('graph-node-pekora')).toHaveAttribute(
      'aria-label',
      'Usada Pekora — 1 collaborator across 1 collab',
    );
    rerender(<CollaborationGraph graph={counted(2, 0)} />);
    expect(screen.getByTestId('graph-node-pekora')).toHaveAttribute(
      'aria-label',
      'Usada Pekora — 2 collaborators across 0 collabs',
    );
    rerender(<CollaborationGraph graph={counted(1, 1)} labels={ja.collaborationGraph} />);
    expect(screen.getByTestId('graph-node-pekora').getAttribute('aria-label')).toMatch(
      /コラボ相手1名・コラボ1回$/,
    );
  });

  it('has no filter of its own: no checkboxes, chips or show-all buttons (#418)', () => {
    render(<CollaborationGraph graph={graph} />);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: /^(All|None)$/ })).toHaveLength(0);
    expect(screen.queryByTestId('branch-filter-JP')).not.toBeInTheDocument();
  });

  it('shows only the given branch, and everyone again without one', () => {
    const { rerender } = render(<CollaborationGraph graph={graph} branch="EN" />);
    expect(screen.queryByTestId('graph-node-pekora')).not.toBeInTheDocument();
    expect(screen.getByTestId('graph-node-mori-calliope')).toBeInTheDocument();
    rerender(<CollaborationGraph graph={graph} branch={null} />);
    expect(screen.getByTestId('graph-node-pekora')).toBeInTheDocument();
    expect(screen.getByTestId('graph-node-mori-calliope')).toBeInTheDocument();
  });

  it('drops the selection link when the branch hides the selected talent', () => {
    const { rerender } = render(<CollaborationGraph graph={graph} lang="en" />);
    fireEvent.click(screen.getByTestId('graph-node-pekora'));
    expect(screen.getByTestId('graph-open-talent')).toBeInTheDocument();
    rerender(<CollaborationGraph graph={graph} lang="en" branch="EN" />);
    expect(screen.queryByTestId('graph-open-talent')).not.toBeInTheDocument();
  });

  it('says so when the branch has nobody', () => {
    const jpOnly = buildCollaborationGraph(
      HOLOLIVE_DATASET.talents.filter((t) => t.id === 'pekora' || t.id === 'marine'),
      HOLOLIVE_DATASET.streams,
    );
    render(<CollaborationGraph graph={jpOnly} branch="ID" />);
    expect(screen.getByTestId('graph-empty')).toHaveTextContent(en.collaborationGraph.empty);
  });

  it('exposes a named group rather than an atomic image so nodes stay reachable', () => {
    render(<CollaborationGraph graph={graph} />);
    // The accessible name comes from `aria-label` (not an SVG `<title>`, which
    // React 19 emits empty during SSR and mismatches on hydration).
    const group = screen.getByRole('group', { name: /collaboration network/i });
    expect(group).toHaveAttribute('data-testid', 'collaboration-graph');
    expect(screen.getByRole('button', { name: /Usada Pekora/ })).toBeInTheDocument();
  });
});

describe('<CollaborationGraph /> drill-in', () => {
  it('offers a link to the selected talent', () => {
    render(<CollaborationGraph graph={graph} lang="ja" />);
    expect(screen.queryByTestId('graph-open-talent')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('graph-node-pekora'));
    expect(screen.getByTestId('graph-open-talent')).toHaveAttribute('href', '/ja/talents/pekora');
  });

  it('does not offer it on hover — a link under the cursor is unreachable by keyboard', () => {
    render(<CollaborationGraph graph={graph} lang="ja" />);
    fireEvent.mouseEnter(screen.getByTestId('graph-node-pekora'));
    expect(screen.queryByTestId('graph-open-talent')).not.toBeInTheDocument();
  });

  it('clears the link when the selection is toggled off', () => {
    render(<CollaborationGraph graph={graph} lang="ja" />);
    const node = screen.getByTestId('graph-node-pekora');
    fireEvent.click(node);
    fireEvent.click(node);
    expect(screen.queryByTestId('graph-open-talent')).not.toBeInTheDocument();
  });

  it.each([
    ['ja', 'アソビ★まわり隊！'],
    ['en', 'ASOBI★MAWARI-TAI!'],
    [undefined, 'ASOBI★MAWARI-TAI!'],
  ] as const)("shows the generation in the page's language (%s)", (lang, label) => {
    render(<CollaborationGraph graph={graph} lang={lang} />);
    fireEvent.click(screen.getByTestId('graph-node-achichi-mela'));
    expect(screen.getByTestId('graph-info-card')).toHaveTextContent(label);
  });

  it('stays a pure filter surface when no locale is supplied', () => {
    render(<CollaborationGraph graph={graph} />);
    fireEvent.click(screen.getByTestId('graph-node-pekora'));
    expect(screen.queryByTestId('graph-open-talent')).not.toBeInTheDocument();
  });
});
