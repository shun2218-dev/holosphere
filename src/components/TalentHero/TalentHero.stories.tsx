import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import { localizedGenerationLabel } from '@/i18n/generation-label';

import { TalentHero } from './TalentHero';

/** As on the talent page: the colours of the talent with this name. */
const themeOf = (name: string) =>
  talentTheme(TALENTS.find((talent) => [talent.nameJp, talent.name].includes(name))?.color ?? '');

const meta = {
  title: 'Talent/TalentHero',
  component: TalentHero,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    name: 'さくらみこ',
    branch: { label: 'JP', href: '/ja/branches/jp' },
    generation: 'Gen 0',
    separator: '、',
    debut: '2018年8月1日デビュー',
    penlight: '公式ペンライト: ライトピンク（hololive\u00a07th\u00a0fes.）',
    back: { label: 'タレント一覧に戻る', href: '/ja/talents' },
    songs: { label: '歌った曲を見る', href: '/ja/talents/miko/music' },
    art: [
      { videoId: 'XZvQ8YB01UM', vertical: true },
      { videoId: 'wye1FZ0Dp0s', vertical: true },
    ],
  },
  decorators: [
    (Story, { args }) => (
      <TalentTheme theme={themeOf(args.name)}>
        <div className="min-h-screen">
          <PageContainer gap="md">
            <Story />
          </PageContainer>
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentHero>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two vertical pictures fill the picture area, with nothing cut off. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent('さくらみこ');
    // Her roster colour, not the site's.
    await expect(title).toHaveStyle({ color: 'rgb(255, 156, 180)' });
    await expect(canvas.getByTestId('talent-songs-link')).toHaveAttribute(
      'href',
      '/ja/talents/miko/music',
    );
    await expect(canvas.getByTestId('talent-hero-art').children).toHaveLength(2);
    // Plain text in the page's muted colour, never in the penlight's.
    const penlight = canvas.getByTestId('talent-penlight');
    await expect(penlight).toHaveTextContent('公式ペンライト: ライトピンク（hololive 7th fes.）');
    await expect(penlight).toHaveStyle({ color: 'rgb(227, 232, 243)' });
    await expect(penlight.children).toHaveLength(0);
  },
};

/** One landscape picture keeps its own shape. */
export const OneLandscape: Story = {
  args: { art: [{ videoId: '8ZP5eqm4JqM', vertical: false }] },
};

/** One vertical picture takes half of the picture area. */
export const OneVertical: Story = {
  args: { art: [{ videoId: 'XZvQ8YB01UM', vertical: true }] },
};

/** On a phone, a long name steps down in size, and breaks after 「・」. */
export const LongName: Story = {
  globals: { viewport: { value: 'mobile2' } },
  args: { name: 'ネリッサ・レイヴンクロフト' },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
    const title = within(canvasElement).getByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent('ネリッサ・レイヴンクロフト');
    await expect(title.querySelectorAll('wbr')).toHaveLength(1);
  },
};

/** No official penlight colour: nothing is shown, not even a blank line. */
export const NoPenlight: Story = {
  args: {
    name: '九十九佐命',
    branch: { label: 'EN', href: '/ja/branches/en' },
    generation: 'EN Promise',
    debut: '2021年8月23日デビュー',
    penlight: null,
    songs: { label: '歌った曲を見る', href: '/ja/talents/tsukumo-sana/music' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-penlight')).toBeNull();
    const facts = canvas.getByText(/デビュー/);
    await expect(facts.nextElementSibling).toBe(canvas.getByTestId('talent-songs-link'));
  },
};

/** Someone who has left. The fes. shows which list it is from, not that it's current. */
export const OlderFes: Story = {
  args: {
    name: '湊あくあ',
    generation: 'Gen 2',
    debut: '2018年8月8日デビュー',
    penlight: '公式ペンライト: ライトピンク（hololive\u00a05th\u00a0fes.）',
    songs: { label: '歌った曲を見る', href: '/ja/talents/minato-aqua/music' },
  },
};

/** Nothing is cut off, and the colour and the fes. are each on one line. */
const wrapsBetweenParts: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const text = canvas.getByTestId('talent-penlight').firstChild as Text;
  const end = text.data.search(/ ?[(（]/);
  for (const [from, to] of [
    [text.data.indexOf(': ') + 2, end],
    [text.data.search(/[(（]/), text.length],
  ]) {
    const range = document.createRange();
    range.setStart(text, from);
    range.setEnd(text, to);
    await expect(new Set([...range.getClientRects()].map(({ top }) => top)).size).toBe(1);
  }
  for (const id of ['talent-hero', 'talent-penlight']) {
    const box = canvas.getByTestId(id);
    await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
  }
};

/** The longest Japanese line, on the narrowest phone: it wraps. */
export const LongPenlightOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    name: '風真いろは',
    generation: 'holoX',
    debut: '2021年11月30日デビュー',
    penlight: '公式ペンライト: ライトグリーン（hololive\u00a07th\u00a0fes.）',
    songs: { label: '歌った曲を見る', href: '/ja/talents/kazama-iroha/music' },
  },
  play: wrapsBetweenParts,
};

/** The same line with text at 1.5 times the size: the colour still stays on one line. */
export const LongPenlightWithLargeText: Story = {
  ...LongPenlightOnAPhone,
  beforeEach: () => {
    const root = document.documentElement;
    const { fontSize } = root.style;
    root.style.fontSize = '150%';
    return () => {
      root.style.fontSize = fontSize;
    };
  },
};

/** The longest English line, with a long name, on the narrowest phone. */
export const LongPenlightInEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    name: 'Aki Rosenthal',
    branch: { label: 'JP', href: '/en/branches/jp' },
    generation: 'Gen 1',
    separator: ', ',
    debut: 'Debuted June 1, 2018',
    penlight: 'Official penlight: Light green (hololive\u00a07th\u00a0fes.)',
    back: { label: 'Back to talents', href: '/en/talents' },
    songs: { label: 'See their songs', href: '/en/talents/aki-rosenthal/music' },
  },
  play: wrapsBetweenParts,
};

/** A new talent with no videos, songs, pictures or penlight colour. */
export const NewTalent: Story = {
  args: {
    name: '熱千めら',
    generation: localizedGenerationLabel('asobimawaritai', 'ja'),
    debut: '2026年9月24日デビュー',
    penlight: null,
    songs: null,
    art: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-link').parentElement).toHaveTextContent(
      'JP、アソビ★まわり隊！2026年9月24日デビュー',
    );
    // Her roster colour.
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveStyle({
      color: 'rgb(83, 176, 255)',
    });
    await expect(canvas.queryByTestId('talent-penlight')).toBeNull();
    await expect(canvas.queryByTestId('talent-songs-link')).toBeNull();
    await expect(canvas.queryByTestId('talent-hero-art')).toBeNull();
  },
};

/** The longest generation name in Japanese, on the narrowest phone. */
export const LongGenerationOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { ...NewTalent.args, name: '百灯キョーコ', debut: '2026年9月25日デビュー' },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero).toHaveTextContent('アソビ★まわり隊！');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** And in English, with the darkest of their colours. */
export const LongGenerationInEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ...NewTalent.args,
    name: 'Suzuna Tsuzuri',
    branch: { label: 'JP', href: '/en/branches/jp' },
    generation: localizedGenerationLabel('asobimawaritai', 'en'),
    separator: ', ',
    debut: 'Debuted September 25, 2026',
    back: { label: 'Back to talents', href: '/en/talents' },
  },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero).toHaveTextContent('ASOBI★MAWARI-TAI!');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** No songs, penlight colour or pictures: only the name and facts, with no empty frame. */
export const Empty: Story = {
  args: { penlight: null, songs: null, art: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-songs-link')).toBeNull();
    await expect(canvas.queryByTestId('talent-hero-art')).toBeNull();
  },
};
