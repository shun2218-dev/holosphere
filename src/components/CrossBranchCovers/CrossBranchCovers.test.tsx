import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CrossBranchCovers } from './CrossBranchCovers';

describe('<CrossBranchCovers /> navigation', () => {
  it('links every singer to their talent page', () => {
    render(
      <CrossBranchCovers
        groups={[
          {
            branch: 'JP',
            branchLabel: 'JP',
            versionCount: 2,
            talents: [
              { id: 'pekora', name: 'Pekora', color: '#65c3e8', href: '/ja/talents/pekora' },
            ],
          },
          {
            branch: 'EN',
            branchLabel: 'EN',
            versionCount: 1,
            talents: [{ id: 'calli', name: 'Calli', color: '#d21f3c', href: '/ja/talents/calli' }],
          },
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Pekora' })).toHaveAttribute(
      'href',
      '/ja/talents/pekora',
    );
    expect(screen.getByRole('link', { name: 'Calli' })).toHaveAttribute(
      'href',
      '/ja/talents/calli',
    );
  });
});
