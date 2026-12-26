import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { talentRef, UNKNOWN_TALENT_COLOR } from '@/domain/view/refs';

import { TalentChip } from './TalentChip';

describe('<TalentChip />', () => {
  it('shows the talent name', () => {
    render(<TalentChip talent={talentRef('pekora', { name: '兎田ぺこら', color: '#65c3e8' })} />);
    expect(screen.getByText('兎田ぺこら')).toBeInTheDocument();
  });

  it('paints the dot in the talent brand color', () => {
    const { container } = render(
      <TalentChip talent={talentRef('pekora', { name: '兎田ぺこら', color: '#65c3e8' })} />,
    );
    const dot = container.querySelector('span[aria-hidden="true"]');
    expect(dot).toHaveStyle({ backgroundColor: '#65c3e8' });
  });

  it('hides the dot from assistive tech — it repeats the identity the name already carries', () => {
    const { container } = render(<TalentChip talent={talentRef('pekora', { name: 'Pekora' })} />);
    expect(container.querySelector('span[aria-hidden="true"]')).toBeInTheDocument();
  });

  it('falls back to the id and the neutral color for a host with no roster row', () => {
    const { container } = render(<TalentChip talent={talentRef('unlisted-host')} />);
    expect(screen.getByText('unlisted-host')).toBeInTheDocument();
    expect(container.querySelector('span[aria-hidden="true"]')).toHaveStyle({
      backgroundColor: UNKNOWN_TALENT_COLOR,
    });
  });
});

describe('<TalentChip /> navigation', () => {
  it('links to the talent page when the ref carries an href', () => {
    render(<TalentChip talent={talentRef('pekora', { name: 'Pekora' }, '/ja/talents/pekora')} />);
    const link = screen.getByRole('link', { name: 'Pekora' });
    expect(link).toHaveAttribute('href', '/ja/talents/pekora');
  });

  it('renders plain text when there is no href — a talent on their own page, or an unknown host', () => {
    render(<TalentChip talent={talentRef('pekora', { name: 'Pekora' })} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Pekora')).toBeInTheDocument();
  });
});
