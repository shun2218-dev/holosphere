import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import { SearchButton } from './SearchButton';
import { SearchField } from './SearchField';
import { SEARCH_LINE } from './search-line';
import { checkSearchFocus, checkSearchSize } from './search-line-checks';

const meta = {
  title: 'UI/SearchField',
  component: SearchField,
  args: {
    'aria-label': '楽曲を検索',
    placeholder: '曲名・タレント名',
    clearLabel: '入力を消す',
  },
  decorators: [
    (Story) => (
      <div className="p-8">
        <form role="search" className={SEARCH_LINE} onSubmit={(event) => event.preventDefault()}>
          <Story />
          <SearchButton label="検索" />
        </form>
      </div>
    ),
  ],
} satisfies Meta<typeof SearchField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing to empty, so no ×. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button', { name: '入力を消す' })).toBeNull();
  },
};

/** Typing: the underline is thicker, with no box round the text. */
export const Focused: Story = {
  args: { defaultValue: 'ぺこ' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: '入力を消す' });
    await checkSearchSize(canvas.getByRole('search'));
    await checkSearchFocus(canvas.getByRole('search'));
  },
};

export const FocusedPhone: Story = {
  ...Focused,
  globals: { viewport: { value: 'mobile1' } },
};

/** The × is 44px each way and clear of the search button. */
export const WithText: Story = {
  args: { defaultValue: 'ぺこ' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clear = (
      await canvas.findByRole('button', { name: '入力を消す' })
    ).getBoundingClientRect();
    const search = canvas.getByRole('button', { name: '検索' }).getBoundingClientRect();
    await expect(clear.width).toBeGreaterThanOrEqual(44);
    await expect(clear.height).toBeGreaterThanOrEqual(44);
    await expect(clear.right).toBeLessThanOrEqual(search.left);
  },
};

/** Long text stops at the ×, on the narrowest phone too. */
export const LongText: Story = {
  args: { defaultValue: 'とても長い検索語を入力しても、消すボタンも検索ボタンも押し出しません' },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clear = await canvas.findByRole('button', { name: '入力を消す' });
    await expect(canvas.getByRole('searchbox').getBoundingClientRect().right).toBeLessThanOrEqual(
      clear.getBoundingClientRect().left,
    );
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** Emptied from the keyboard: Tab reaches the ×, and focus goes back to the field. */
export const Cleared: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('searchbox');
    await userEvent.type(field, 'みこ');
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: '入力を消す' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(field).toHaveValue('');
    await expect(field).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: '入力を消す' })).toBeNull();
  },
};

/** A field whose parent holds the text, such as one that filters as you type. */
export const Controlled: Story = {
  render: function Controlled(args) {
    const [text, setText] = useState('みこ');
    return <SearchField {...args} value={text} onValueChange={setText} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: '入力を消す' }));
    await expect(canvas.getByRole('searchbox')).toHaveValue('');
    await expect(canvas.getByRole('searchbox')).toHaveFocus();
  },
};

/** A search in the same page, then back: the box follows, and what was found is read out. */
export const SearchedInTheSamePage: Story = {
  render: function SearchedInTheSamePage(args) {
    const [query, setQuery] = useState('');
    return (
      <>
        <SearchField {...args} defaultValue={query} result={query ? '動画 16本' : '動画 120本'} />
        <button type="button" onClick={() => setQuery(query ? '' : 'みこ')}>
          {query ? '戻る' : '進む'}
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const said = canvas.getByTestId('search-result');
    await expect(said).toHaveTextContent(/^$/);
    await userEvent.click(canvas.getByRole('button', { name: '進む' }));
    await expect(canvas.getByRole('searchbox')).toHaveValue('みこ');
    await expect(said).toHaveTextContent('動画 16本');
    await userEvent.click(canvas.getByRole('button', { name: '戻る' }));
    await expect(canvas.getByRole('searchbox')).toHaveValue('');
    await expect(said).toHaveTextContent('動画 120本');
  },
};
