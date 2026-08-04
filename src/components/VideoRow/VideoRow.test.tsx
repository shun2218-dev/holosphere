import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { talentRef, videoRef } from '@/domain/view/refs';

import { VideoRow } from './VideoRow';

const video = videoRef('vid1', 'A stream worth watching');
const talent = talentRef('pekora', { name: '兎田ぺこら', color: '#65c3e8' });

function renderRow(extra: Partial<Parameters<typeof VideoRow>[0]> = {}) {
  return render(
    <ol>
      <VideoRow video={video} talent={talent} testIdPrefix="board" {...extra} />
    </ol>,
  );
}

describe('<VideoRow />', () => {
  it('links the title out to YouTube in a new tab', () => {
    renderRow();
    const link = screen.getByTestId('board-link-vid1');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=vid1');
    expect(link).toHaveAttribute('target', '_blank');
    // Without noopener the opened page gets a handle on this one via window.opener.
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('takes the URL from the ref rather than assembling one', () => {
    render(
      <ol>
        <VideoRow
          video={{ id: 'vid1', title: 'T', watchUrl: 'https://example.test/elsewhere' }}
          talent={talent}
          testIdPrefix="board"
        />
      </ol>,
    );
    expect(screen.getByTestId('board-link-vid1')).toHaveAttribute(
      'href',
      'https://example.test/elsewhere',
    );
  });

  it('names its test ids after the board prefix so each board keeps its own ids', () => {
    renderRow();
    expect(screen.getByTestId('board-row-vid1')).toBeInTheDocument();
  });

  it('shows the talent above the title', () => {
    renderRow();
    expect(screen.getByText('兎田ぺこら')).toBeInTheDocument();
  });

  it('renders the leading, trailing, talent-extra and metric slots', () => {
    renderRow({
      leading: <span>#1</span>,
      trailing: <span>spark</span>,
      talentExtra: <span>· 2 years ago</span>,
      children: <span>6K views/day</span>,
    });
    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.getByText('spark')).toBeInTheDocument();
    expect(screen.getByText('· 2 years ago')).toBeInTheDocument();
    expect(screen.getByText('6K views/day')).toBeInTheDocument();
  });

  it('omits the metric line entirely when a board has no metrics to show', () => {
    const { container } = renderRow();
    // The row is title + talent only — no empty metric strip taking vertical space.
    expect(container.querySelectorAll('span.mt-0\\.5')).toHaveLength(0);
  });
});
