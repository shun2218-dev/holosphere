import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PageContainer } from './PageContainer';

describe('PageContainer', () => {
  it('renders a <main> with the centered max-width shell', () => {
    render(<PageContainer data-testid="page">content</PageContainer>);
    const el = screen.getByTestId('page');
    expect(el.tagName).toBe('MAIN');
    expect(el).toHaveClass('mx-auto', 'max-w-[1280px]', 'px-5', 'md:px-10');
    expect(el).toHaveClass('gap-10', 'sm:gap-12');
  });

  it('applies the `md` gap variant', () => {
    render(
      <PageContainer gap="md" data-testid="page">
        x
      </PageContainer>,
    );
    expect(screen.getByTestId('page')).toHaveClass('gap-8');
  });

  it('honors the `as` prop and forwards aria attributes', () => {
    render(
      <PageContainer as="section" aria-busy data-testid="page">
        x
      </PageContainer>,
    );
    const el = screen.getByTestId('page');
    expect(el.tagName).toBe('SECTION');
    expect(el).toHaveAttribute('aria-busy', 'true');
  });
});
