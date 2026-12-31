import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { ICON_NAMES, Icon, type IconName, type IconSize } from './Icon';

const meta = {
  title: 'UI/Icon',
  component: Icon,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

type Group = 'move' | 'act' | 'show' | 'decorate';

const GROUPS: Record<Group, string> = {
  move: '移動',
  act: '操作',
  show: '表示と状態',
  decorate: '飾り',
};

/** What each icon says, and the sizes the site draws it at. A new name won't compile without one. */
const USES: Record<IconName, { group: Group; meaning: string; sizes: readonly IconSize[] }> = {
  'arrow-right': { group: 'move', meaning: '言葉のリンクの後ろ。その先へ進む', sizes: ['text'] },
  'caret-left': { group: 'move', meaning: 'ページ送り。前のページ', sizes: ['md'] },
  'caret-right': {
    group: 'move',
    meaning: '数の右。その数の内訳へ進む。ページ送りの次のページ',
    sizes: ['text', 'md'],
  },
  'arrow-down': { group: 'move', meaning: 'ページの下のほうにある欄に進む', sizes: ['text'] },
  'arrow-left': { group: 'move', meaning: '前のページや前の月に戻る', sizes: ['text'] },
  'arrow-up-right': { group: 'move', meaning: 'サイトの外へ出る', sizes: ['text'] },
  search: { group: 'act', meaning: '検索する', sizes: ['sm', 'lg'] },
  close: { group: 'act', meaning: '入力を消す、選択を外す、閉じる', sizes: ['sm', 'md', 'lg'] },
  globe: { group: 'move', meaning: 'もう一方の言語のページへ', sizes: ['text'] },
  share: { group: 'act', meaning: '共有する', sizes: ['md'] },
  sort: { group: 'act', meaning: '並べ替える', sizes: ['md'] },
  list: { group: 'show', meaning: '一覧で見る', sizes: ['lg'] },
  calendar: { group: 'show', meaning: 'カレンダーで見る', sizes: ['lg'] },
  check: { group: 'show', meaning: '選択中', sizes: ['text'] },
  'caret-down': { group: 'show', meaning: '折りたたみ、選択欄', sizes: ['text'] },
  'caret-up': { group: 'show', meaning: '伸びている', sizes: ['text'] },
  warning: { group: 'show', meaning: '失敗した', sizes: ['sm', 'md', 'xl'] },
  eye: { group: 'show', meaning: '再生数（これだけ塗りつぶし）', sizes: ['xs'] },
  trophy: { group: 'decorate', meaning: '記録', sizes: ['text'] },
  cake: { group: 'decorate', meaning: '記念日', sizes: ['text'] },
  'music-note': { group: 'decorate', meaning: '画像がないとき', sizes: ['xl'] },
};

/**
 * Every icon the site draws, by what it is for: large, then at the sizes it is used
 * at. Under them, the marks that aren't here, and why (#526).
 */
export const AllIcons: Story = {
  args: { name: 'search' },
  render: () => (
    <div className="flex flex-col gap-10">
      {(Object.keys(GROUPS) as Group[]).map((group) => (
        <section key={group} aria-label={GROUPS[group]}>
          <h2 className="border-line border-b pb-2 text-lg">{GROUPS[group]}</h2>
          <ul className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {ICON_NAMES.filter((name) => USES[name].group === group).map((name) => (
              <li key={name} className="flex items-center gap-4">
                <Icon name={name} size="xl" />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block">{name}</span>
                  <span className="block text-muted text-xs">{USES[name].meaning}</span>
                </span>
                <span className="flex items-center gap-2 text-muted text-xs">
                  {USES[name].sizes.map((size) => (
                    <span key={size} className="flex items-center gap-1">
                      <Icon name={name} size={size} />
                      {size}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section aria-label="ここにないもの" className="text-sm">
        <h2 className="border-line border-b pb-2 text-lg">ここにないもの</h2>
        <ul className="mt-4 flex list-disc flex-col gap-1.5 pl-5 text-muted">
          <li>ロゴ: UI/Logo</li>
          <li>YouTube と X のロゴ: UI/BrandLogo（公式の形と色のまま）</li>
          <li>メニューのボタンの3本線と、メニューの×: Site/SiteNav（線が1本ずつ動く）</li>
          <li>読み込み中の輪: Site/LinkPendingRing（CSS の動き）</li>
          <li>図とグラフの線や形: それぞれの部品</li>
          <li>時差の「‹」「›」: 前の日と次の日の記号。説明文でも文字として使う</li>
          <li>検索欄の ×: スクリプトが動く前だけ、ブラウザのもの</li>
        </ul>
      </section>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ICON_NAMES) await expect(canvas.getByText(name)).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const AllIconsOnAPhone: Story = {
  ...AllIcons,
  globals: { viewport: { value: 'mobile1' } },
};

/** Inline sizing: an icon defaults to `1em`, so it tracks the surrounding text. */
export const InlineWithText: Story = {
  args: { name: 'trophy' },
  render: () => (
    <p className="flex items-center gap-1.5 text-amber-200 text-sm">
      <Icon name="trophy" />
      100K+ views
    </p>
  ),
};

/**
 * The `size` scale. Sizing goes through this prop, never `className` — a `h-*`
 * passed that way is silently ignored (issue #233), which is why the prop exists.
 */
export const Sizes: Story = {
  args: { name: 'trophy' },
  render: () => (
    <div className="flex flex-wrap items-end gap-6 text-muted">
      {(['text', 'xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
        <span key={size} className="flex flex-col items-center gap-2 text-center">
          <Icon name="trophy" size={size} />
          <span className="text-[10px] text-muted">{size}</span>
        </span>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const boxes = [...canvasElement.querySelectorAll('svg[data-testid="icon-trophy"]')].map(
      (el) => el.getBoundingClientRect().height,
    );
    // text = 1em (16px here), then the fixed steps, strictly ascending.
    await expect(boxes).toEqual([16, 14, 16, 20, 24, 32]);
  },
};

/** Icons inherit `currentColor`, so per-badge tints just work. */
export const Tinted: Story = {
  args: { name: 'trophy' },
  render: () => (
    <div className="flex flex-wrap items-center gap-4">
      <Icon name="trophy" size="lg" className="text-amber-200" />
      <Icon name="cake" size="lg" className="text-rose-200" />
      <Icon name="arrow-right" size="lg" className="text-accent" />
    </div>
  ),
};

/** The only sign of what it means: `title` names it for screen readers. */
export const Named: Story = {
  args: { name: 'check', size: 'xl', title: '選択中' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('img', { name: '選択中' })).toBeVisible();
  },
};
