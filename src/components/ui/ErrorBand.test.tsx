import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { contrastRatio, talentTheme } from '@/domain/talent/talent-theme';

import { ErrorBand } from './ErrorBand';

const css = readFileSync('src/app/globals.css', 'utf8');
const token = (name: string) => {
  const value = new RegExp(`--hs-${name}: ([^;]+);`).exec(css)?.[1];
  if (!value) throw new Error(`no --hs-${name}`);
  return value;
};

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
/** `amount` of one colour over another, as the browser mixes them. */
const over = (top: readonly number[], under: string, amount: number) =>
  `#${channels(under)
    .map((c, i) =>
      Math.round(top[i] * amount + c * (1 - amount))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const PAGES = [
  ['the site', token('page')] as const,
  ...TALENTS.map((talent) => [talent.id, talentTheme(talent.color)?.base ?? ''] as const),
];

describe('the error colours (#528)', () => {
  const line = token('error');
  const [red, green, blue, alpha] = (token('error-band').match(/[\d.]+/g) ?? []).map(Number);

  it.each(PAGES)('can be told apart and read on the page of %s (%s)', (_, page) => {
    const band = over([red, green, blue], page, alpha);
    // The line has the page on its left and the band on its right.
    expect(contrastRatio(line, page)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(line, band)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio('#ffffff', band)).toBeGreaterThanOrEqual(4.5);
    // Dimmed to 55% while trying again.
    const dimText = over(channels('#ffffff'), page, 0.55);
    expect(contrastRatio(dimText, over(channels(band), page, 0.55))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('ErrorBand', () => {
  it('has the warning icon, which is not read out, and the text', () => {
    render(<ErrorBand>続きを読み込めませんでした。</ErrorBand>);
    const band = screen.getByTestId('error-band');
    expect(within(band).getByTestId('icon-warning')).toHaveAttribute('aria-hidden', 'true');
    expect(band).toHaveTextContent('続きを読み込めませんでした。');
  });
});
