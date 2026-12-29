import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { checkSearchFocus, checkSearchSize } from '@/components/ui/search-line-checks';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type FilterPerformer, LivePerformerFilter } from './LivePerformerFilter';

const performer = (id: string, nameJp: string, name: string, color: string): FilterPerformer => ({
  id,
  label: nameJp,
  name,
  nameJp,
  color,
  picture: TALENT_PICTURES.find((picture) => picture.talentId === id),
});

const watame = performer('watame', '角巻わため', 'Tsunomaki Watame', '#FFF29E');

const meta = {
  title: 'Lives/LivePerformerFilter',
  component: LivePerformerFilter,
  args: {
    performers: [
      performer('miko', 'さくらみこ', 'Sakura Miko', '#FF9CB4'),
      performer('hoshimachi-suisei', '星街すいせい', 'Hoshimachi Suisei', '#50E5F9'),
      watame,
    ],
    selected: null,
    choice: { kind: null, view: 'list', year: null },
    labels: ja.lives.filter,
    locale: 'ja',
  },
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/ja/lives' } } },
} satisfies Meta<typeof LivePerformerFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing typed: only the field. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('searchbox', { name: '出演者名で絞り込む' })).toBeVisible();
    await expect(canvas.queryByTestId('live-performer-matches')).toBeNull();
  },
};

/** Typing: as tall as every other search field, with a thicker line. */
export const Focused: Story = {
  play: async ({ canvasElement }) => {
    const form = within(canvasElement).getByTestId('live-performer-search');
    await expect(within(form).getByPlaceholderText('出演者名')).toBeVisible();
    await checkSearchSize(form);
    await checkSearchFocus(form);
  },
};

export const FocusedPhoneInEnglish: Story = {
  args: { labels: en.lives.filter, locale: 'en' },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const form = within(canvasElement).getByTestId('live-performer-search');
    await expect(within(form).getByPlaceholderText('Performer name')).toBeVisible();
    await checkSearchSize(form);
    await checkSearchFocus(form);
  },
};

/** Names in either language match, and choosing one keeps the kind. */
export const Matches: Story = {
  args: { choice: { kind: 'solo', view: 'list', year: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox'), 'mi');
    await expect(canvas.getByTestId('live-performer-miko')).toHaveAttribute(
      'href',
      '/ja/lives?kind=solo&talent=miko',
    );
    await expect(canvas.queryByTestId('live-performer-watame')).toBeNull();
    // 「みこ」 in hiragana, too.
    await userEvent.clear(canvas.getByRole('searchbox'));
    await userEvent.type(canvas.getByRole('searchbox'), 'みこ');
    await expect(canvas.getByText('1人見つかりました')).toBeInTheDocument();
  },
};

/** A search sent before hydration comes back as the field's text. */
export const NoMatch: Story = {
  args: { initialQuery: 'だれか' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('live-performer-none')).toBeVisible();
    // Read out, too: focus stays in the field.
    await expect(canvasElement.querySelector('[aria-live="polite"]')).toHaveTextContent(
      'この名前の出演者は見つかりません。',
    );
  },
};

export const Selected: Story = {
  args: { selected: watame, choice: { kind: 'fes', view: 'calendar', year: 2024 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('出演者：角巻わため')).toBeInTheDocument();
    // As tall as the field it replaces, so the page doesn't jump.
    await expect(canvas.getByTestId('live-performer-selected').getBoundingClientRect().height).toBe(
      window.innerWidth >= 768 ? 64 : 54,
    );
    await expect(canvas.getByRole('link', { name: '角巻わための絞り込みを外す' })).toBeVisible();
    await expect(canvas.getByTestId('live-performer-clear')).toHaveAttribute(
      'href',
      '/ja/lives?kind=fes&view=calendar&year=2024',
    );
  },
};

/** A long name on a phone is cut off, not the link to undo it. */
export const SelectedPhone: Story = {
  args: {
    selected: {
      ...watame,
      label: 'エリザベス・ローズ・ブラッドフレイム・とても長い名前',
      picture: undefined,
    },
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const clear = within(canvasElement).getByTestId('live-performer-clear');
    const box = clear.getBoundingClientRect();
    await expect(box.right).toBeLessThanOrEqual(
      canvasElement.ownerDocument.documentElement.clientWidth,
    );
    await expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(
      within(canvasElement).getByTestId('live-performer-selected').getBoundingClientRect().height,
    ).toBe(54);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const SelectedInEnglish: Story = {
  args: {
    selected: { ...watame, label: 'Tsunomaki Watame' },
    labels: en.lives.filter,
    locale: 'en',
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', { name: 'Remove the filter for Tsunomaki Watame' }),
    ).toBeVisible();
  },
};

/** The × empties the field, and the matches go with it. */
export const Cleared: Story = {
  args: { initialQuery: 'みこ' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('live-performer-miko')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '入力を消す' }));
    await expect(canvas.queryByTestId('live-performer-matches')).toBeNull();
    await expect(canvas.getByRole('searchbox')).toHaveFocus();
  },
};
