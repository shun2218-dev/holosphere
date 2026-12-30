import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LocaleSwitch } from './LocaleSwitch';

describe('LocaleSwitch', () => {
  it('links only to the other language, by its own name, at the same path', () => {
    const { rerender } = render(<LocaleSwitch lang="en" pathname="/en/tags" />);
    const japanese = screen.getByRole('link', { name: '日本語' });
    expect(screen.getAllByRole('link')).toEqual([japanese]);
    expect(japanese).toHaveAttribute('href', '/ja/tags');
    expect(japanese).toHaveAttribute('lang', 'ja');
    expect(japanese).toHaveAttribute('hreflang', 'ja');

    rerender(<LocaleSwitch lang="ja" pathname="/ja" />);
    const english = screen.getByRole('link', { name: 'English' });
    expect(english).toHaveAttribute('href', '/en');
    expect(english).toHaveAttribute('hreflang', 'en');
  });

  it('keeps the query', () => {
    render(<LocaleSwitch lang="ja" pathname="/ja/talents" query="view=collab&talent=pekora" />);
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/en/talents?view=collab&talent=pekora',
    );
  });

  it('never looks like the page you are on', () => {
    render(<LocaleSwitch lang="ja" pathname="/ja" />);
    expect(screen.getByRole('link')).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link')).not.toHaveClass('underline');
  });
});
