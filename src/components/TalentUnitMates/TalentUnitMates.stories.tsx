import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentTheme } from '@/domain/talent/talent-theme';

import { TalentUnitMates, type UnitMate } from './TalentUnitMates';

const DEBUTS: Record<string, string> = {
  'sorashina-sopia': '2026年9月24日デビュー',
  'suzuna-tsuzuri': '2026年9月25日デビュー',
  'hyakuto-kyoko': '2026年9月25日デビュー',
};

const mate = (id: string): UnitMate => {
  const talent = TALENTS.find((entry) => entry.id === id);
  const picture = TALENT_PICTURES.find((entry) => entry.talentId === id);
  return {
    id,
    name: talent?.nameJp ?? talent?.name ?? id,
    color: talent?.color ?? '#ffffff',
    href: `/ja/talents/${id}`,
    picture: picture ? { videoId: picture.videoId, crop: picture.crop } : undefined,
    debut: DEBUTS[id] ?? '2026年9月24日デビュー',
    debutShort: (DEBUTS[id] ?? '2026年9月24日デビュー').replace(/^\d+年/, ''),
  };
};

const MATES = ['sorashina-sopia', 'suzuna-tsuzuri', 'hyakuto-kyoko'].map(mate);

const meta = {
  title: 'Talent/TalentUnitMates',
  component: TalentUnitMates,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    heading: 'JP アソビ★まわり隊！のほかの3人',
    mates: MATES,
    all: {
      label: 'JP アソビ★まわり隊！の4人を一覧で見る',
      href: '/ja/talents?group=asobimawaritai',
    },
    layout: 'grid',
    headingId: 'unit-mates',
  },
  decorators: [
    (Story, { args }) => (
      <TalentTheme theme={talentTheme('#53B0FF')}>
        <PageContainer gap="md">
          {/* The PC summary column is 240px wide. */}
          <div className={args.layout === 'list' ? 'w-[240px] max-w-full' : undefined}>
            <Story />
          </div>
        </PageContainer>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentUnitMates>;

export default meta;
type Story = StoryObj<typeof meta>;

/** On a phone, after the views: three pictures in a row, and the way to all four. */
export const Grid: Story = {
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'JP アソビ★まわり隊！のほかの3人',
    );
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
    await expect(canvas.getByTestId('talent-unit-mate-suzuna-tsuzuri')).toHaveAttribute(
      'href',
      '/ja/talents/suzuna-tsuzuri',
    );
    await expect(canvas.getByTestId('talent-unit-all-grid')).toHaveAttribute(
      'href',
      '/ja/talents?group=asobimawaritai',
    );
    const tops = new Set(
      canvas.getAllByRole('listitem').map((item) => Math.round(item.getBoundingClientRect().top)),
    );
    await expect(tops.size).toBe(1);
    // Without the year, so it fits under a narrow picture.
    await expect(canvas.getAllByText('9月25日デビュー')).toHaveLength(2);
  },
};

/** On a PC, in the summary column: a row per person, each tall enough to tap. */
export const List: Story = {
  args: { layout: 'list' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const link of canvas.getAllByRole('link')) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await expect(canvas.getByText('2026年9月24日デビュー')).toBeVisible();
  },
};

/** Nobody else in the unit (or someone who debuted long ago): nothing at all. */
export const Empty: Story = {
  args: { mates: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-unit-mates-grid')).toBeNull();
  },
};

/**
 * One mate, with no picture and a long English name, in the 240px column: their colour
 * instead, and nothing overflows.
 */
export const OneWithoutPictureLongName: Story = {
  args: {
    layout: 'list',
    heading: 'The other 1 in EN Justice',
    mates: [
      {
        ...mate('elizabeth-rose-bloodflame'),
        name: 'Elizabeth Rose Bloodflame',
        picture: undefined,
        debut: 'Debuted June 22, 2024',
        debutShort: 'Debuted Jun 22',
      },
    ],
    all: { label: 'All 4 in EN Justice', href: '/en/talents?group=en_justice' },
  },
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByTestId('talent-unit-mates-list');
    await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
    await expect(within(section).getByTestId('talent-avatar-colour')).toBeInTheDocument();
  },
};

/** The narrowest phone, with the longest unit name: the heading wraps, never overflows. */
export const GridOnTheNarrowestPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByTestId('talent-unit-mates-grid');
    await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
  },
};
