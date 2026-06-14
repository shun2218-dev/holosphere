import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LocaleSwitch } from './LocaleSwitch';

describe('LocaleSwitch', () => {
  it('points each locale at the same path with its prefix swapped', () => {
    render(<LocaleSwitch lang="en" pathname="/en/analytics" label="Language" withTestIds />);
    expect(screen.getByTestId('lang-en')).toHaveAttribute('href', '/en/analytics');
    expect(screen.getByTestId('lang-ja')).toHaveAttribute('href', '/ja/analytics');
  });

  it('marks the active locale with aria-current', () => {
    render(<LocaleSwitch lang="ja" pathname="/ja" label="Language" withTestIds />);
    expect(screen.getByTestId('lang-ja')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('lang-en')).not.toHaveAttribute('aria-current');
  });

  it('exposes an accessible group label', () => {
    render(<LocaleSwitch lang="en" pathname="/en" label="Language" />);
    expect(screen.getByRole('group', { name: 'Language' })).toBeInTheDocument();
  });

  it('omits test ids unless withTestIds is set', () => {
    render(<LocaleSwitch lang="en" pathname="/en" label="Language" />);
    expect(screen.queryByTestId('lang-en')).toBeNull();
  });
});
