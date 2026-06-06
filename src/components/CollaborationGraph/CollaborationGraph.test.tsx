import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { buildCollaborationGraph } from '@/domain/graph';
import { HOLOLIVE_DATASET } from '@/data/hololive';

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

  it('shows an explainer in the info card by default, and talent details on hover', () => {
    render(<CollaborationGraph graph={graph} />);
    const card = screen.getByTestId('graph-info-card');

    // Default: the "what is this" explainer + legend.
    expect(within(card).getByText(/Collaboration Orbit/i)).toBeInTheDocument();
    expect(within(card).getByText(/Line thickness/i)).toBeInTheDocument();

    // Hover a talent → the card switches to that talent's details.
    fireEvent.mouseEnter(screen.getByTestId('graph-node-pekora'));
    expect(within(card).getByText('Usada Pekora')).toBeInTheDocument();
    expect(within(card).getByText('Gen 3')).toBeInTheDocument();
    expect(within(card).getByText('Collaborators')).toBeInTheDocument();

    // Leaving restores the explainer.
    fireEvent.mouseLeave(screen.getByTestId('graph-node-pekora'));
    expect(within(card).getByText(/Collaboration Orbit/i)).toBeInTheDocument();
  });

  it('exposes a named group rather than an atomic image so nodes stay reachable', () => {
    render(<CollaborationGraph graph={graph} />);
    const root = screen.getByTestId('collaboration-graph');
    expect(root).toHaveAttribute('role', 'group');
    expect(screen.getByRole('button', { name: /Usada Pekora/ })).toBeInTheDocument();
  });
});
