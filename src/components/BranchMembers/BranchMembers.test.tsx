import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { talentRef } from '@/domain/view/refs';

import { BranchMembers, headingWithCount } from './BranchMembers';

const aqua = {
  talent: talentRef(
    'minato-aqua',
    { name: '湊あくあ', color: '#ff66cc' },
    '/ja/talents/minato-aqua',
  ),
  generation: 'JP 2期生',
};
const sora = {
  talent: talentRef('sora', { name: 'ときのそら', color: '#3366ff' }, '/ja/talents/sora'),
  generation: 'JP 0期生',
};

describe('<BranchMembers />', () => {
  it('lists each person with their generation, in the order given', () => {
    render(
      <BranchMembers
        heading="所属タレント"
        ariaLabel="JP 所属のタレント"
        members={[sora, aqua]}
        data-testid="branch-members"
      />,
    );
    const list = screen.getByRole('list', { name: 'JP 所属のタレント' });
    expect(list).toHaveAttribute('data-testid', 'branch-members');
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['ときのそらJP 0期生', '湊あくあJP 2期生']);
    expect(within(list).getByRole('link', { name: '湊あくあ' })).toHaveAttribute(
      'href',
      '/ja/talents/minato-aqua',
    );
  });

  it('puts the count in the heading, after the name', () => {
    render(
      <BranchMembers
        heading={headingWithCount('卒業・活動終了', '1人')}
        ariaLabel="JP を卒業した人"
        members={[aqua]}
        data-testid="branch-ended"
      />,
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('卒業・活動終了 1人');
  });

  it('renders nothing with nobody in it', () => {
    const { container } = render(
      <BranchMembers heading="卒業・活動終了" ariaLabel="" members={[]} data-testid="x" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
