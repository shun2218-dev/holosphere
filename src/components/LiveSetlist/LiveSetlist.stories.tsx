import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { boxesAreRoomy } from '@/components/ui/focus-box-checks';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { LiveSetlist, type SetlistSong } from './LiveSetlist';

type Talent = Extract<LivePerson, { id: string }>;
const person = (id: string, name: string): Talent => ({
  id,
  name,
  color: TALENTS.find((talent) => talent.id === id)?.color ?? '',
  picture: TALENT_PICTURES.find((picture) => picture.talentId === id),
  href: `/ja/talents/${id}`,
});
const suisei = person('hoshimachi-suisei', '星街すいせい');
const towa = person('towa', '常闇トワ');

const song = (number: number | null, title: string, over: Partial<SetlistSong> = {}) => ({
  title,
  number,
  href: null,
  ...over,
});

const meta = {
  title: 'Lives/LiveSetlist',
  component: LiveSetlist,
  args: {
    phase: 'past',
    setlist: {
      isPartial: false,
      shows: [
        {
          index: 0,
          name: 'STAGE1',
          songs: [
            song(1, 'Stellar Stellar', {
              href: '/ja/music/songs/stellar-stellar',
              performers: [suisei],
            }),
            song(2, 'Capture the Moment', { performers: 'all' }),
            song(3, 'PLATONIC GIRL', { performers: [suisei, towa] }),
            song(4, 'キラメキライダー☆', { performers: 'unknown' }),
          ],
          encore: [],
        },
        {
          index: 1,
          name: 'STAGE2',
          songs: [song(1, 'もう一曲', { performers: [towa] })],
          encore: [song(1, 'Color Rise Harmony', { performers: 'all' })],
        },
      ],
      songCount: 6,
      allCount: 2,
      isCertain: false,
      tabs: [
        { label: 'ALL', href: '/ja/lives/fes', active: true },
        { label: 'STAGE1', href: '/ja/lives/fes?show=stage1', active: false },
        { label: 'STAGE2', href: '/ja/lives/fes?show=stage2', active: false },
      ],
    },
    wasChecked: false,
    chosen: null,
    isSolo: false,
    hasGuests: false,
    labels: ja.lives.detail.setlist,
  },
} satisfies Meta<typeof LiveSetlist>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two stages. A song with a page links to it, and one without doesn't. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Stellar Stellar' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'PLATONIC GIRL' })).toBeNull();
    await expect(canvas.getByText('歌った人は確認できていません')).toBeVisible();
    await expect(canvas.getAllByRole('link', { name: '常闇トワ' })[0]).toHaveAttribute(
      'href',
      '/ja/talents/towa',
    );
    await expect(canvas.getAllByText('全員')).toHaveLength(2);
    await expect(canvas.getByRole('heading', { name: 'STAGE2 アンコール' })).toBeVisible();
    await expect(canvas.getByText('EN1')).toBeVisible();
  },
};

/** With guests, a song by everyone says that they weren't in it. */
export const WithGuests: Story = {
  args: { hasGuests: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('出演者全員（ゲストを除く）')).toHaveLength(2);
    await expect(canvas.queryByText('全員')).toBeNull();
  },
};

/** The summary leaves the guests out of a song by everyone, like the rows. */
export const ChosenWithGuests: Story = {
  args: { hasGuests: true, chosen: { person: suisei, clearHref: '/ja/lives/fes' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-chosen')).toHaveTextContent(
      'うちゲストを除く全員の曲 2曲',
    );
  },
};

/** The number stays on one line with its 「曲」 on the narrowest phone. */
export const ChosenWithGuestsPhone: Story = {
  ...ChosenWithGuests,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    // By style, not by place: story tests don't load the site's font, so lines end elsewhere.
    const together = within(canvasElement).getByText('6').parentElement as HTMLElement;
    await expect(together).toHaveTextContent(/^6曲$/);
    await expect(getComputedStyle(together).whiteSpace).toBe('nowrap');
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** One person's songs keep the numbers they had. */
export const Chosen: Story = {
  args: {
    chosen: { person: suisei, clearHref: '/ja/lives/fes' },
    setlist: {
      isPartial: false,
      shows: [
        {
          index: 0,
          name: 'STAGE1',
          songs: [
            song(2, 'Capture the Moment', { performers: 'all' }),
            song(28, 'PLATONIC GIRL', { performers: [suisei, towa] }),
          ],
          encore: [],
        },
      ],
      songCount: 2,
      allCount: 1,
      isCertain: true,
      tabs: [],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-chosen')).toHaveTextContent(
      '星街すいせいが歌った曲 2曲（うち全員の曲 1曲）',
    );
    await expect(within(canvasElement).getByText('28')).toBeVisible();
    await expect(
      within(canvasElement).getByRole('link', { name: '星街すいせいの選択を外す' }),
    ).toHaveAttribute('href', '/ja/lives/fes');
  },
};

/** A solo live: two columns, and only who joined the artist is named. */
export const Solo: Story = {
  args: {
    isSolo: true,
    setlist: {
      isPartial: false,
      shows: [
        {
          index: 0,
          name: null,
          songs: [
            ...['B4N', 'DARE!?', 'ばかばっか'].map((title, index) => song(index + 1, title)),
            song(4, 'フクロウさん', { performers: [{ id: null, name: 'すりぃ' }] }),
            // The guest alone, without the artist: no "with".
            song(5, 'ゲストの曲', { performers: [towa], isWithoutArtist: true }),
          ],
          encore: [song(1, 'Soar')],
        },
      ],
      songCount: 6,
      allCount: 0,
      isCertain: true,
      tabs: [],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^with/)).toHaveTextContent('with すりぃ');
    await expect(
      canvas.getByRole('link', { name: '常闇トワ' }).parentElement,
    ).not.toHaveTextContent('with');
    await expect(canvas.getByRole('heading', { level: 3, name: 'アンコール' })).toBeVisible();
  },
};

export const SoloPhone: Story = { ...Solo, globals: { viewport: { value: 'mobile1' } } };

/** Only the songs a report names: no numbers, and a note that says why. */
export const Partial: Story = {
  args: {
    setlist: {
      isPartial: true,
      shows: [
        {
          index: 0,
          name: 'DAY1',
          songs: [song(null, 'Myth Medley', { performers: [suisei] })],
          encore: [],
        },
      ],
      songCount: 1,
      allCount: 0,
      isCertain: false,
      tabs: [],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(ja.lives.detail.setlist.partial)).toBeVisible();
    await expect(canvas.queryByText('1')).toBeNull();
  },
};

/** Someone was there, but none of the songs we know of were theirs. */
export const NoSongs: Story = {
  args: {
    chosen: { person: towa, clearHref: '/ja/lives/fes' },
    setlist: { isPartial: true, shows: [], songCount: 0, allCount: 0, isCertain: false, tabs: [] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('live-setlist-none')).toHaveTextContent(
      '常闇トワが歌ったと確認できた曲はありません。',
    );
    // Not 「歌った曲 0曲」: we don't know that.
    await expect(canvas.getByTestId('live-setlist-chosen')).toHaveTextContent(
      '常闇トワが歌ったと確認できた曲 0曲',
    );
  },
};

/** It's over, and nobody has looked for the setlist yet. It says so however long ago it was. */
export const Empty: Story = {
  args: { setlist: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-unknown')).toHaveTextContent(
      'セットリストはまだ確認できていません。',
    );
  },
};

export const EmptyEnglish: Story = {
  args: { setlist: null, labels: en.lives.detail.setlist },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-unknown')).toHaveTextContent(
      'We haven’t confirmed the setlist yet.',
    );
  },
};

/** Someone looked, and there was none (#533). */
export const CheckedAndNone: Story = {
  args: { setlist: null, wasChecked: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-unknown')).toHaveTextContent(
      ja.lives.detail.setlist.unknown,
    );
  },
};

export const CheckedAndNoneEnglish: Story = {
  args: { setlist: null, wasChecked: true, labels: en.lives.detail.setlist },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-unknown')).toHaveTextContent(
      en.lives.detail.setlist.unknown,
    );
  },
};

/** Announced, but not held yet: nothing is unconfirmed, it just hasn't happened. */
export const BeforeTheLive: Story = {
  args: { setlist: null, phase: 'before' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-unknown')).toHaveTextContent(
      'このライブは開催前です。公演終了後に掲載します。',
    );
  },
};

/** From its first day to its last, in English. */
export const DuringTheLive: Story = {
  args: { setlist: null, phase: 'on', labels: en.lives.detail.setlist },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-setlist-unknown')).toHaveTextContent(
      'The setlist will be added after the live.',
    );
  },
};

/** Reached with the keyboard: 「ALL」 is narrower than 44px, and sits in the middle of its box (#521). */
export const FocusedShortTab: Story = {
  // The page's own side room, which the box of the first tab reaches into.
  decorators: [
    (Story) => (
      <div className="px-5">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation');
    const links = within(nav).getAllByRole('link');
    await boxesAreRoomy(links);
    await expect(links[0].getBoundingClientRect().left).toBe(nav.getBoundingClientRect().left);
    links[0].focus();
    await expect(getComputedStyle(links[0], '::before').outlineStyle).toBe('solid');
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const FocusedShortTabPhone: Story = {
  ...FocusedShortTab,
  globals: { viewport: { value: 'mobile1' } },
};

/** In English on a phone, with guests: the long line wraps beside the ×, never under it. */
export const ChosenInEnglishPhone: Story = {
  args: {
    hasGuests: true,
    chosen: {
      person: { ...towa, name: 'Elizabeth Rose Bloodflame' },
      clearHref: '/en/lives/fes',
    },
    labels: en.lives.detail.setlist,
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clear = canvas.getByTestId('live-setlist-clear');
    await expect(clear).toHaveAccessibleName('Clear the selection of Elizabeth Rose Bloodflame');
    const line = clear.previousElementSibling as HTMLElement;
    await expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(
      clear.getBoundingClientRect().left,
    );
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** A medley links each song it names that has a page (#505). The title stays whole. */
export const Medley: Story = {
  args: {
    setlist: {
      isPartial: false,
      shows: [
        {
          index: 0,
          name: null,
          songs: [
            song(1, '星街すいせいメドレー（Newton、ソワレ）', {
              parts: [
                { text: '星街すいせいメドレー（', href: null },
                { text: 'Newton', href: '/ja/music/songs/newton' },
                { text: '、', href: null },
                { text: 'ソワレ', href: null },
                { text: '）', href: null },
              ],
            }),
          ],
          encore: [],
        },
      ],
      songCount: 1,
      allCount: 0,
      isCertain: true,
      tabs: [],
    },
    isSolo: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
    const newton = canvas.getByRole('link', { name: 'Newton' });
    await expect(newton).toHaveAttribute('href', '/ja/music/songs/newton');
    await expect(newton.parentElement).toHaveTextContent('星街すいせいメドレー（Newton、ソワレ）');
  },
};
