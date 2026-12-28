import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { formatMusicDate } from '@/components/VideoCard/VideoCard';
import { heroWatchLabel, pickSongHero } from '@/domain/song/song-hero';
import { buildSongSummary } from '@/domain/summary/song-summary';
import { isShorts, type MusicVideo } from '@/domain/video/music';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { videoOwnerNames } from '@/i18n/talent-name';
import { formatCount } from '@/utils/format';

import { SongHero, type SongHeroProps } from './SongHero';

const NAMES: Record<string, [ja: string, en: string]> = {
  watame: ['角巻わため', 'Tsunomaki Watame'],
  suisei: ['星街すいせい', 'Hoshimachi Suisei'],
  flare: ['不知火フレア', 'Shiranui Flare'],
  azki: ['AZKi', 'AZKi'],
  'fuwawa-abyssgard': ['フワワ・アビスガード', 'Fuwawa Abyssgard'],
  'mococo-abyssgard': ['モココ・アビスガード', 'Mococo Abyssgard'],
};

const video = (id: string, hostId: string, more: Partial<MusicVideo> = {}): MusicVideo => ({
  id,
  title: id,
  hostId,
  participantIds: [hostId],
  startedAt: '2022-01-06T13:00:00Z',
  durationMin: 4,
  kind: 'solo',
  tags: ['original'],
  viewCount: 1_000,
  likeCount: null,
  commentCount: null,
  ...more,
});

/** The props as the page works them out from the song's videos. */
function propsOf(name: string, videos: MusicVideo[], lang: 'ja' | 'en' = 'ja'): SongHeroProps {
  const dict = lang === 'ja' ? ja : en;
  const hero = pickSongHero(videos);
  const nameOf = (item: MusicVideo) =>
    videoOwnerNames(item, (id) => NAMES[id][lang === 'ja' ? 0 : 1], lang);
  return {
    name,
    summary: buildSongSummary(
      name,
      videos,
      hero,
      new Set(videos.flatMap((item) => item.participantIds)).size,
      dict.summary.song,
      {
        number: (value) => new Intl.NumberFormat(lang).format(value),
        date: (iso) => formatMusicDate(iso, lang),
        views: (value) => formatCount(value, lang),
        name: nameOf,
      },
      lang,
    ),
    art: hero && { videoId: hero.id, vertical: isShorts(hero) },
    watch: hero && {
      videoId: hero.id,
      label: heroWatchLabel(hero, videos, dict.music.songHub, nameOf),
    },
    back: {
      href: `/${lang}/music`,
      label: dict.music.songHub.backToMusic,
      navLabel: dict.nav.breadcrumb,
    },
  };
}

/** The picture and the button are the same video, in the shape it has. */
const showsVideo =
  (id: string, label: string, shape: 'wide' | 'tall' = 'wide'): Story['play'] =>
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const watch = canvas.getByTestId('song-watch');
    await expect(watch).toHaveAttribute('href', `https://www.youtube.com/watch?v=${id}`);
    await expect(watch).toHaveTextContent(label);
    const art = within(canvas.getByTestId('song-hero-art')).getByTestId(`video-art-${id}`);
    await expect(art.clientWidth / art.clientHeight).toBeCloseTo(
      shape === 'wide' ? 16 / 9 : 9 / 16,
      1,
    );
    // On the first screen of a PC, so it doesn't wait.
    await expect(art.querySelector('img')).toHaveAttribute('loading', 'eager');
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  };

const SHORT = { durationMin: 1 };
const COVER = { tags: ['cover'] };

/** The Short came first, so the button says "original", not "first". */
const SHORT_FIRST = [
  video('_Ljqy_AKBRE', 'watame', {
    ...SHORT,
    startedAt: '2022-01-05T11:00:00Z',
    viewCount: 290_635,
  }),
  video('6VGkeUaX-zk', 'watame', { title: '【Animation MV】 My song', viewCount: 11_457_807 }),
];

const JOINT = {
  ...COVER,
  participantIds: ['fuwawa-abyssgard', 'mococo-abyssgard'],
};
/** A cover first posted as a Short, on the shared channel. */
const JOINT_COVER = [
  video('XZvQ8YB01UM', 'fuwawa-abyssgard', { ...JOINT, ...SHORT }),
  video('Em1og_6ovoo', 'fuwawa-abyssgard', { ...JOINT, startedAt: '2022-02-01T00:00:00Z' }),
  video('EBj7JZiyR-s', 'flare', {
    ...COVER,
    startedAt: '2022-03-01T00:00:00Z',
    viewCount: 2_486_898,
  }),
];

const meta = {
  title: 'Music/SongHero',
  component: SongHero,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story, { args }) => (
      <div className="mx-auto min-h-screen max-w-[1280px] p-5 md:p-10">
        {args.art ? <Backdrop art={[args.art]} /> : null}
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SongHero>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An original whose first video is its music video. */
export const MusicVideoFirst: Story = {
  args: propsOf('My song', [
    SHORT_FIRST[1],
    { ...SHORT_FIRST[0], startedAt: '2022-01-07T11:00:00Z' },
  ]),
  play: showsVideo('6VGkeUaX-zk', '最初の動画を見る'),
};

/** A Short came before the music video. */
export const MusicVideoAfterAShort: Story = {
  args: propsOf('My song', SHORT_FIRST),
  play: showsVideo('6VGkeUaX-zk', 'オリジナル曲を見る'),
};

export const MusicVideoAfterAShortInEnglish: Story = {
  args: propsOf('My song', SHORT_FIRST, 'en'),
  play: showsVideo('6VGkeUaX-zk', 'Watch the original'),
};

/** The only case with a vertical picture. */
export const OnlyShorts: Story = {
  args: propsOf('ビビデバ', [
    video('XZvQ8YB01UM', 'suisei', SHORT),
    video('wye1FZ0Dp0s', 'suisei', { ...SHORT, startedAt: '2022-02-01T00:00:00Z' }),
  ]),
  play: showsVideo('XZvQ8YB01UM', '最初の動画を見る', 'tall'),
};

/** Only covers: the video of whoever posted it first. */
export const OnlyCovers: Story = {
  args: propsOf('だから僕は音楽を辞めた', [
    video('EBj7JZiyR-s', 'flare', { ...COVER, viewCount: 2_486_898 }),
    video('Em1og_6ovoo', 'azki', { ...COVER, startedAt: '2022-05-20T12:00:00Z' }),
  ]),
  play: showsVideo('EBj7JZiyR-s', '最初の動画を見る'),
};

/** Only covers, the first a Short: the same people's normal video, with both their names. */
export const CoverAfterAShort: Story = {
  args: propsOf('だから僕は音楽を辞めた', JOINT_COVER),
  play: showsVideo('Em1og_6ovoo', 'フワワ・アビスガードとモココ・アビスガードの動画を見る'),
};

/** The longest button, on the narrowest phone: it takes two lines. */
export const CoverAfterAShortOnANarrowPhone: Story = {
  args: propsOf('だから僕は音楽を辞めた', JOINT_COVER, 'en'),
  globals: { viewport: { value: 'mobile1' } },
  play: showsVideo('Em1og_6ovoo', 'Watch Fuwawa Abyssgard and Mococo Abyssgard’s video'),
};

/** Many videos, most of them vertical: still one picture. */
export const ManyVideos: Story = {
  args: propsOf('ビビデバ', [
    video('8ZP5eqm4JqM', 'suisei', { viewCount: 188_734_330 }),
    ...Array.from({ length: 52 }, (_, i) =>
      video(`dance-${i}`, i % 2 ? 'azki' : 'flare', {
        ...SHORT,
        tags: ['dance'],
        startedAt: '2022-06-01T00:00:00Z',
      }),
    ),
  ]),
  play: async (context) => {
    await showsVideo('8ZP5eqm4JqM', '最初の動画を見る')?.(context);
    await expect(
      context.canvasElement.querySelectorAll('[data-testid^="video-art-"]'),
    ).toHaveLength(1);
  },
};

/** YouTube has no picture for the video: the placeholder keeps the same box. */
export const NoPicture: Story = {
  args: { ...propsOf('My song', SHORT_FIRST), art: { videoId: '', vertical: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('video-art-placeholder')).toBeVisible();
    await expect(canvas.getByTestId('song-watch')).toBeVisible();
  },
};

/** Without videos there is only the name. The page never does this: such a song is a 404. */
export const Empty: Story = {
  args: propsOf('My song', []),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('My song');
    await expect(canvas.queryByTestId('song-hero-art')).toBeNull();
    await expect(canvas.queryByTestId('song-watch')).toBeNull();
  },
};
