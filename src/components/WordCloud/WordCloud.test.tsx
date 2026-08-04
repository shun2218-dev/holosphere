import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildWordCloudLayout, type TermFrequency } from '@/domain/talent/word-cloud';

import { WordCloud } from './WordCloud';

const terms: TermFrequency[] = [
  { term: 'minecraft', lang: 'en', count: 40 },
  { term: 'karaoke', lang: 'en', count: 22 },
  { term: 'お絵かき', lang: 'ja', count: 15 },
  { term: 'apex', lang: 'en', count: 9 },
];

// The component takes the prebuilt layout (as the page computes it server-side).
const layoutOf = (t: TermFrequency[]) => buildWordCloudLayout(t);

describe('<WordCloud />', () => {
  it('renders the empty state when there are no terms', () => {
    render(<WordCloud layout={layoutOf([])} />);
    expect(screen.getByTestId('word-cloud-empty')).toBeInTheDocument();
  });

  it('renders the SVG cloud with a summary label', () => {
    render(<WordCloud layout={layoutOf(terms)} />);
    expect(screen.getByTestId('word-cloud-svg')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /word cloud/i })).toBeInTheDocument();
  });

  it('provides an accessible table fallback (one row per term + header)', () => {
    render(<WordCloud layout={layoutOf(terms)} />);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(terms.length + 1);
    expect(within(table).getByText('40')).toBeInTheDocument();
    expect(within(table).getByText('Japanese')).toBeInTheDocument();
  });

  it('surfaces every term (cloud + mobile list + table)', () => {
    render(<WordCloud layout={layoutOf(terms)} />);
    // "minecraft" appears in the SVG, the mobile degradation list, and the table.
    expect(screen.getAllByText('minecraft').length).toBeGreaterThanOrEqual(2);
  });
});
