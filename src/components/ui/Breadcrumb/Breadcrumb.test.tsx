import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Breadcrumb } from './Breadcrumb';

describe('<Breadcrumb />', () => {
  it('links to the parent collection', () => {
    render(<Breadcrumb href="/ja/talents" label="タレント一覧に戻る" navLabel="パンくずリスト" />);
    expect(screen.getByRole('link', { name: 'タレント一覧に戻る' })).toHaveAttribute(
      'href',
      '/ja/talents',
    );
  });

  it('exposes itself as a breadcrumb landmark', () => {
    render(<Breadcrumb href="/en/music" label="Back to Music" navLabel="Breadcrumb" />);
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
  });

  it('carries the page-specific test id so existing page tests keep resolving', () => {
    render(
      <Breadcrumb
        href="/en/talents"
        label="Back to talents"
        navLabel="Breadcrumb"
        testId="back-to-talents"
      />,
    );
    expect(screen.getByTestId('back-to-talents')).toBeInTheDocument();
  });

  it('omits the link test id when a page does not ask for one', () => {
    render(<Breadcrumb href="/en/talents" label="Back" navLabel="Breadcrumb" />);
    // The arrow Icon keeps its own id; only the link's is opt-in.
    expect(screen.getByRole('link', { name: 'Back' })).not.toHaveAttribute('data-testid');
  });
});
