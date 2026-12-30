import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GENERATIONS } from '@/domain/types';
import { affiliationLabel } from '@/i18n/affiliation-label';

import { AffiliationText } from './AffiliationText';

const html = (label: string) => render(<AffiliationText label={label} />).container.innerHTML;

describe('AffiliationText (#654)', () => {
  it('is plain text for one group, so nothing changes for anyone in one', () => {
    for (const generation of GENERATIONS) {
      for (const locale of ['ja', 'en'] as const) {
        const { container } = render(
          <AffiliationText label={affiliationLabel(generation, locale)} />,
        );
        expect(container.childElementCount).toBe(0);
        expect(container).toHaveTextContent(affiliationLabel(generation, locale));
      }
    }
  });

  it('can break only between two groups', () => {
    const nowrap = (text: string) => `<span class="whitespace-nowrap">${text}</span>`;
    expect(html('JP 1期生・ゲーマーズ')).toBe(
      `${nowrap('JP 1期生・')}<wbr>${nowrap('ゲーマーズ')}`,
    );
    expect(html('JP Gen 1 & Gamers')).toBe(`${nowrap('JP Gen 1 &amp;')} ${nowrap('Gamers')}`);
  });
});
