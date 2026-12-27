import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentPairPath } from '@/domain/talent/talent-url';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type TalentCollab, TalentCollabs } from './TalentCollabs';

// `next/image` validates `remotePatterns` from next.config, which jsdom doesn't load.
vi.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => (
    // biome-ignore lint/performance/noImgElement: test stub for next/image
    <img src={src} alt={alt} />
  ),
}));

const collab = (id: string, sessions: number, extra: Partial<TalentCollab> = {}) => ({
  id,
  name: id.toUpperCase(),
  generation: 'JP 0期生',
  color: '#FF9CB4',
  sessions,
  picture: { videoId: `v-${id}`, crop: { x: 100, y: 0, width: 300, squareY: 40 } },
  ...extra,
});

const many = Array.from({ length: 10 }, (_, i) => collab(`t${i}`, 100 - i));

describe('<TalentCollabs />', () => {
  it('shows eight tiles and five rows, each linking to the two talents’ videos', () => {
    render(
      <TalentCollabs
        talentId="suisei"
        collabs={many}
        headingId="h"
        labels={ja.talent.collabs}
        locale="ja"
      />,
    );
    const tiles = within(screen.getByTestId('collab-tiles')).getAllByRole('link');
    const rows = within(screen.getByTestId('collab-rows')).getAllByRole('link');
    expect(tiles).toHaveLength(8);
    expect(rows).toHaveLength(5);
    expect(tiles[0]).toHaveAttribute('href', talentPairPath('ja', 'suisei', 't0'));
    expect(tiles[0]).toHaveAttribute('href', '/ja/talents/suisei/with/t0');
    expect(rows[0]).toHaveAttribute('href', talentPairPath('ja', 'suisei', 't0'));
    expect(tiles[0]).toHaveTextContent('2人が出た企画を見る');
  });

  it('writes the generation and the count, and the name in their readable colour', () => {
    render(
      <TalentCollabs
        talentId="suisei"
        collabs={[collab('miko', 640)]}
        headingId="h"
        labels={ja.talent.collabs}
        locale="ja"
      />,
    );
    const tile = screen.getByTestId('collaborator-miko');
    expect(tile).toHaveTextContent('MIKOJP 0期生・640回2人が出た企画を見る');
    expect(within(tile).getByText('MIKO')).toHaveStyle({
      color: talentNameColor('#FF9CB4') as string,
    });
    expect(screen.getByTestId('collaborator-row-miko')).toHaveTextContent('640回');
  });

  it('leaves out an unknown generation and counts one collab in the singular', () => {
    render(
      <TalentCollabs
        talentId="suisei"
        collabs={[collab('x', 1, { generation: null, picture: undefined })]}
        headingId="h"
        labels={en.talent.collabs}
        locale="en"
      />,
    );
    expect(screen.getByTestId('collaborator-x')).toHaveTextContent(/^X1 collabSee their videos$/);
    // No picture: their colour instead, in both layouts.
    expect(screen.getAllByTestId('talent-avatar-colour')).toHaveLength(2);
  });

  it('says so when there is no one (#529)', () => {
    render(
      <TalentCollabs
        talentId="suisei"
        collabs={[]}
        headingId="h"
        labels={ja.talent.collabs}
        locale="ja"
      />,
    );
    expect(screen.getByTestId('talent-collabs-empty')).toHaveTextContent(ja.talent.collabs.empty);
    // Nothing to count: no note on how collabs are counted.
    expect(screen.queryByText(ja.talent.collabs.sub)).toBeNull();
  });
});
