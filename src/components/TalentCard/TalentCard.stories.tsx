import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, waitFor, within } from 'storybook/test';

import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentAffiliationLabel } from '@/i18n/affiliation-label';
import type { Locale } from '@/i18n/config';
import { localizedTalentName } from '@/i18n/talent-name';

import { TalentCard, type TalentCardProps } from './TalentCard';

const pictureOf = (talentId: string) =>
  TALENT_PICTURES.find((picture) => picture.talentId === talentId);

/** Not a real talent: everyone in the roster has a picture and a colour. */
const INVENTED: TalentCardProps = {
  talent: { id: 'invented', name: '架空タレント', generation: 'JP 0期生', color: '#4FB286' },
  href: '/ja/talents/invented',
};

/** Someone in the roster, as on the page. */
const rosterArgs = (talentId: string, locale: Locale): TalentCardProps => {
  const talent = TALENTS.find(({ id }) => id === talentId);
  if (!talent) throw new Error(`${talentId} isn't in the roster`);
  return {
    talent: {
      id: talent.id,
      name: localizedTalentName(talent, locale),
      generation: talentAffiliationLabel(talent, locale),
      color: talent.color,
    },
    href: `/${locale}/talents/${talent.id}`,
    picture: pictureOf(talentId),
  };
};

const meta = {
  title: 'Talents/TalentCard',
  component: TalentCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="p-8">
        {/* As wide as one of six on a 1280px screen. */}
        <div style={{ width: 210 }}>
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    talent: {
      id: 'miko',
      name: 'さくらみこ',
      generation: 'JP 0期生',
      color: '#FF9CB4',
    },
    href: '/ja/talents/miko',
    picture: pictureOf('miko'),
  },
} satisfies Meta<typeof TalentCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: one link, named after the talent and their generation. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'さくらみこ JP 0期生' })).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
  },
};

/** English, with a dark colour that has to be lightened. */
export const English: Story = {
  args: {
    talent: {
      id: 'sora',
      name: 'Tokino Sora',
      generation: 'JP Gen 0',
      color: '#245EFF',
    },
    href: '/en/talents/sora',
    picture: pictureOf('sora'),
  },
};

/** Empty: a talent whose picture hasn't been chosen yet. */
export const NoPicture: Story = {
  args: { ...INVENTED, picture: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-colour-panel')).toBeEmptyDOMElement();
    await expect(canvasElement.querySelector('img')).toBeNull();
  },
};

/** Every file of the picture failed to load: the same panel as with no picture. */
export const PictureFailed: Story = {
  args: {
    ...INVENTED,
    picture: { videoId: '___________', crop: { x: 176, y: 36, width: 378, squareY: 112 } },
    eager: true,
  },
  play: async ({ canvasElement }) => {
    // Doesn't depend on the network: each event stands for one file that failed.
    await waitFor(() => {
      canvasElement.querySelector('img')?.dispatchEvent(new Event('error'));
      expect(within(canvasElement).getByTestId('talent-colour-panel')).toBeVisible();
    });
  },
};

/** The longest parts between 「・」, at the width of a phone's three columns. */
export const LongNameOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  decorators: [
    (Story) => (
      <div style={{ width: 105 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    talent: {
      id: 'elizabeth-rose-bloodflame',
      name: 'エリザベス・ローズ・ブラッドフレイム',
      generation: 'EN Justice',
      color: '#C7383B',
    },
    href: '/ja/talents/elizabeth-rose-bloodflame',
    picture: pictureOf('elizabeth-rose-bloodflame'),
  },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link');
    await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
  },
};

/** A new talent, with her picture. The unit's name is the one used in Japanese. */
export const NewTalent: Story = {
  args: rosterArgs('achichi-mela', 'ja'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('link', { name: '熱千めら JP アソビ★まわり隊！' }),
    ).toHaveAttribute('href', '/ja/talents/achichi-mela');
    await expect(
      canvas.getByTestId(`video-art-${pictureOf('achichi-mela')?.videoId}`),
    ).toBeVisible();
  },
};

/** The longest generation name, at the width of a 320px phone's three columns. */
export const LongGenerationOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  decorators: LongNameOnAPhone.decorators,
  args: rosterArgs('hyakuto-kyoko', 'ja'),
  play: LongNameOnAPhone.play,
};

/** The same in English, where the name of the unit is one long word. */
export const LongGenerationInEnglish: Story = {
  ...LongGenerationOnAPhone,
  args: rosterArgs('sorashina-sopia', 'en'),
};

/** In two groups (#654): on a phone, the second one goes on its own line, whole. */
export const TwoGroupsOnAPhone: Story = {
  ...LongGenerationOnAPhone,
  args: rosterArgs('fubuki', 'ja'),
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', {
      name: '白上フブキ JP 1期生・ゲーマーズ',
    });
    await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
    // One line for each group: neither is broken.
    const label = link.lastElementChild?.lastElementChild as HTMLElement;
    const lines = label.offsetHeight / Number.parseFloat(getComputedStyle(label).lineHeight);
    await expect(Math.round(lines)).toBe(2);
  },
};

export const TwoGroupsInEnglish: Story = {
  ...LongGenerationOnAPhone,
  args: rosterArgs('fubuki', 'en'),
};

/** As wide as on a PC. */
export const TwoGroups: Story = { args: rosterArgs('fubuki', 'ja') };

/** A colour the theme can't read: the site's colours are used. */
export const MalformedColour: Story = {
  args: {
    ...INVENTED,
    talent: { ...INVENTED.talent, color: 'oops' },
    picture: undefined,
  },
};
