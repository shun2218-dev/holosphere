import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TALENTS } from '@/data/hololive';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type SongLiveItem, SongLives } from './SongLives';

const person = (id: string, name: string): LivePerson => ({
  id,
  name,
  color: TALENTS.find((talent) => talent.id === id)?.color ?? '',
  href: `/ja/talents/${id}`,
});
const suisei = person('hoshimachi-suisei', '星街すいせい');
const by = (...people: LivePerson[]) => people.map((one) => ({ person: one, cities: null }));

const live = (
  slug: string,
  title: string,
  startDate: string,
  over: Partial<SongLiveItem> = {},
): SongLiveItem => ({
  slug,
  href: `/ja/lives/${slug}`,
  title,
  startDate,
  date: startDate.slice(5).replace('-', '.'),
  place: null,
  isMedley: false,
  isSharedMedley: false,
  singers: by(suisei),
  unknown: null,
  ...over,
});

const lives = [
  live(
    'once-upon-a-stellar',
    'HOSHIMACHI SUISEI ARENA TOUR 2026「Once Upon a Stellar」',
    '2026-09-09',
    { date: '09.09、11.12', place: '横浜、福岡' },
  ),
  live('supernova-reboot', 'Hoshimachi Suisei Live “SuperNova: REBOOT”', '2026-02-21'),
  live('6th-fes', 'hololive 6th fes. Color Rise Harmony', '2025-03-08', {
    date: '03.08–09',
    place: 'CREATORS’ STAGE',
    singers: by(
      person('sora', 'ときのそら'),
      person('roboco', 'ロボ子さん'),
      person('miko', 'さくらみこ'),
      suisei,
      person('azki', 'AZKi'),
    ),
  }),
  live('supernova', 'Hoshimachi Suisei 日本武道館 Live “SuperNova”', '2025-02-01'),
  live('spectra-of-nova', 'Hoshimachi Suisei Live Tour 2024 “Spectra of Nova”', '2024-11-14', {
    date: '11.14、12.10、12.28',
    place: '埼玉、大阪、福岡',
    singers: [
      { person: suisei, cities: null },
      { person: { id: null, name: 'ツミキ' }, cities: '大阪' },
    ],
  }),
  live('flower-fantasista', 'さくらみこ1st Live “flower fantasista!”', '2024-10-26'),
  live('5th-fes', 'hololive 5th fes. Capture the Moment', '2024-03-16', { date: '03.16–17' }),
];

const meta = {
  title: 'Music/SongLives',
  component: SongLives,
  args: { lives, labels: ja.music.songHub.lives },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 text-ink md:px-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SongLives>;

export default meta;
type Story = StoryObj<typeof meta>;

const fits = async (canvasElement: HTMLElement) => {
  const root = within(canvasElement).getByTestId('song-lives');
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
};

/** Five lives, and a button that opens the rest in place. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('article')).toHaveLength(5);
    // Whoever was only in one city has it beside them. From outside the roster: no link.
    const tour = within(canvas.getByTestId('live-spectra-of-nova'));
    await expect(tour.getByText('（大阪）').parentElement).toHaveTextContent(/^ツミキ（大阪）$/);
    await expect(tour.queryByRole('link', { name: 'ツミキ' })).toBeNull();
    // A singer's link is above the row's.
    const singer = tour.getByRole('link', { name: '星街すいせい' });
    const box = singer.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    await expect(singer.contains(hit)).toBe(true);
  },
};

/** The rest opened: the focus is on the first new live, and the years go on. */
export const Opened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '残りの2件を見る' }));
    await expect(canvas.getAllByRole('article')).toHaveLength(7);
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(
      canvas.getByRole('link', { name: 'さくらみこ1st Live “flower fantasista!”' }),
    ).toHaveFocus();
    // Still 2024.
    await expect(
      canvas.getByTestId('live-flower-fantasista').querySelector('time'),
    ).toHaveTextContent(/^10\.26$/);
  },
};

export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => fits(canvasElement),
};

/** Nobody knows who sang it, a medley, everyone, and singers known only for one show. */
export const SpecialRows: Story = {
  args: {
    lives: [
      live('unknown', 'hololive STAGE World Tour ’25 -Synchronize!-', '2025-07-27', {
        place: '香港',
        singers: [],
        unknown: '歌った人は確認できていません',
      }),
      live('medley', 'さくらみこ 2nd Live', '2024-10-29', { isMedley: true }),
      live('everyone', 'hololive 4th fes. Our Bright Parade', '2023-03-18', {
        date: '03.18、03.19',
        place: 'hololive stage DAY1、hololive stage DAY2',
        singers: '出演者全員（51人）',
      }),
      live('partly', 'hololive English 4th Concert -Serendipity-', '2022-07-03', {
        singers: '歌った人：15人',
        unknown: '歌った人は確認できていません（DAY2）',
      }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByTestId('live-medley')).getByText('メドレー')).toBeVisible();
    await expect(canvas.getAllByText('メドレー')).toHaveLength(1);
    await expect(canvas.getByText('歌った人は確認できていません')).toBeVisible();
    await expect(canvas.getByText('出演者全員（51人）')).toBeVisible();
    // Four lives: nothing is hidden.
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

/** A medley more than one person sang: they are the medley's singers, not each this song's. */
export const SharedMedleys: Story = {
  args: {
    lives: [
      live('two', 'hololive 7th fes. Ridin’ on Dreams', '2026-03-06', {
        isMedley: true,
        isSharedMedley: true,
        singers: by(person('towa', '常闇トワ'), person('mori-calliope', '森カリオペ')),
      }),
      live('everyone', 'Operation: Heartful Cuties', '2025-12-01', {
        isMedley: true,
        isSharedMedley: true,
        singers: '出演者全員（12人）',
      }),
      live('alone', 'さくらみこ 2nd Live', '2024-10-29', { isMedley: true }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await fits(canvasElement);
    const singers = canvas.getByRole('list', { name: 'メドレーを歌った人：' });
    await expect(within(singers).getAllByRole('link')).toHaveLength(2);
    await expect(canvas.getByText('メドレーを歌った人：出演者全員（12人）')).toBeVisible();
    // One singer sang all of it.
    await expect(canvas.getByTestId('live-alone')).not.toHaveTextContent('歌った人');
  },
};

export const SharedMedleysOnAPhone: Story = {
  ...SharedMedleys,
  globals: { viewport: { value: 'mobile1' } },
};

/** English with ten long names, on the narrowest phone. */
export const LongNamesInEnglish: Story = {
  args: {
    labels: en.music.songHub.lives,
    lives: [
      live(
        'long',
        'hololive English 2nd Concert -Breaking Dimensions- With A Longer Title',
        '2025-08-24',
        {
          date: '08.24, 2026.02.27',
          place: 'Kuala Lumpur, Taipei',
          isMedley: true,
          isSharedMedley: true,
          singers: [
            ...by(
              ...TALENTS.toSorted((a, b) => b.name.length - a.name.length)
                .slice(0, 9)
                .map(({ id, name }) => person(id, name)),
            ),
            { person: { id: null, name: 'A Guest With A Very Long Name' }, cities: 'Kuala Lumpur' },
          ],
        },
      ),
    ],
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await fits(canvasElement);
    await expect(within(canvasElement).getAllByRole('link')).toHaveLength(10);
    await expect(
      within(canvasElement).getByText(/Only lives with a confirmed setlist/),
    ).toBeVisible();
  },
};

/** No lives: nothing at all, on purpose (UI_SPEC §1.6). */
export const Empty: Story = {
  args: { lives: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('song-lives')).toBeNull();
    await expect(within(canvasElement).queryByRole('heading')).toBeNull();
  },
};
