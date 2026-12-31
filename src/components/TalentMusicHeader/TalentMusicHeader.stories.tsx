import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { buildTalentMusicSummary } from '@/domain/summary/talent-music-summary';
import { talentTheme } from '@/domain/talent/talent-theme';
import type { MusicVideo } from '@/domain/video/music';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { pageTrail } from '@/seo/page-trail';

import { TalentMusicHeader } from './TalentMusicHeader';

const colorOf = (id: string) => TALENTS.find((talent) => talent.id === id)?.color ?? '';

/** One of their songs: an original or a cover, on a day (noon in Japan). */
const song = (id: string, day: string, original: boolean): MusicVideo => ({
  id,
  title: id,
  hostId: 'hoshimachi-suisei',
  participantIds: ['hoshimachi-suisei'],
  startedAt: `${day}T03:00:00Z`,
  durationMin: 4,
  kind: 'solo',
  tags: [original ? 'original' : 'cover'],
  viewCount: 1000,
  likeCount: null,
  commentCount: null,
});

/** `count` songs, newest first: `originals` of them originals, the newest `recent` in 2026. */
const songs = (count: number, originals: number, recent: number) =>
  Array.from({ length: count }, (_, index) =>
    song(
      `s${index}`,
      index < recent ? '2026-06-01' : '2024-06-01',
      // The newest ones are the originals, so 2026's are all originals.
      index < originals,
    ),
  );

const summaryOf = (name: string, list: MusicVideo[], lang: 'ja' | 'en' = 'ja') =>
  buildTalentMusicSummary(
    name,
    list,
    (lang === 'ja' ? ja : en).summary.talentMusic,
    (value) => new Intl.NumberFormat(lang).format(value),
    lang,
  );

const trailOf = (name: string, lang: 'ja' | 'en') => {
  const dict = lang === 'ja' ? ja : en;
  return (
    <Breadcrumb
      crumbs={pageTrail(
        lang,
        dict,
        { name: dict.meta.talentsTitle, path: `/${lang}/talents` },
        { name, path: `/${lang}/talents/id` },
        { name: dict.meta.musicTitle, path: `/${lang}/talents/id/music` },
      )}
      navLabel={dict.nav.breadcrumb}
    />
  );
};

const meta = {
  title: 'Talent/TalentMusicHeader',
  component: TalentMusicHeader,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    title: '星街すいせいの歌',
    trail: trailOf('星街すいせい', 'ja'),
    count: { value: '92', unit: '本' },
    summary: summaryOf('星街すいせい', songs(92, 46, 8)),
    note: ja.music.talent.note,
    art: ['2Z6f4XNNOls', 'kPqmld3_lSs', 'M1GYqy0tHV0', 'di9NZ6ja_mE'],
  },
  decorators: [
    (Story, { parameters }) => (
      <TalentTheme theme={talentTheme(colorOf(parameters.talentId ?? 'hoshimachi-suisei'))}>
        <div className="min-h-screen">
          <PageContainer gap="md">
            <Story />
          </PageContainer>
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentMusicHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Four of their newest songs beside the one count. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('星街すいせいの歌');
    await expect(canvas.getByTestId('talent-music-count')).toHaveTextContent('92');
    // Four pictures with no space between the two rows, however tall the text beside them is.
    const art = canvas.getByTestId('talent-music-art');
    const boxes = [...art.children].map((picture) => picture.getBoundingClientRect());
    await expect(boxes[2].top).toBeCloseTo(boxes[0].bottom, 0);
    await expect(canvas.getByTestId('talent-music-art').children).toHaveLength(4);
    // The kinds in a sentence (#445), without the most viewed song.
    await expect(canvas.getByTestId('talent-music-summary')).toHaveTextContent(
      '星街すいせいの歌は、オリジナル曲と歌ってみたが46本ずつです。2026年に出た8本は、すべてオリジナル曲です。',
    );
  },
};

/** In English, with more covers than originals and both kinds in the newest year. */
export const English: Story = {
  args: {
    title: 'Hoshimachi Suisei’s songs',
    trail: trailOf('Hoshimachi Suisei', 'en'),
    count: { value: '30', unit: 'songs' },
    summary: summaryOf('Hoshimachi Suisei', songs(30, 4, 6), 'en'),
    note: en.music.talent.note,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-music-summary')).toHaveTextContent(
      'Hoshimachi Suisei has 4 originals and 26 covers. In 2026, they released 4 originals and 2 covers.',
    );
  },
};

/** The narrowest phone: the sentence wraps between its parts, and nothing overflows. */
export const OnANarrowPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByTestId('talent-music-header');
    await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  },
};

/** One song: one picture, and a long name. */
export const OneSongLongName: Story = {
  args: {
    title: 'ラオーラ・パンテーラ・ジ・アンブレイカブル・ウルトラロングネームの歌',
    trail: trailOf('ラオーラ・パンテーラ・ジ・アンブレイカブル・ウルトラロングネーム', 'ja'),
    count: { value: '1', unit: '本' },
    summary: summaryOf(
      'ラオーラ・パンテーラ・ジ・アンブレイカブル・ウルトラロングネーム',
      songs(1, 1, 1),
    ),
    art: ['UpEPkPg8YP4'],
  },
};

/** No songs yet: their `/talents` picture, and no count at all (never 「0本」). */
export const Empty: Story = {
  parameters: { talentId: 'sorashina-sopia' },
  args: {
    title: '宙科そぴあの歌',
    trail: trailOf('宙科そぴあ', 'ja'),
    count: null,
    summary: null,
    note: null,
    art: [],
    portrait: TALENT_PICTURES.find((p) => p.talentId === 'sorashina-sopia') ?? null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-music-counts')).toBeNull();
    await expect(canvas.queryByTestId('talent-music-summary')).toBeNull();
    await expect(canvas.getByTestId('talent-music-portrait')).toBeVisible();
  },
};
