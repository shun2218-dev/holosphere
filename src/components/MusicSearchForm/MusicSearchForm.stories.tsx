import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { checkSearchFocus, checkSearchSize } from '@/components/ui/search-line-checks';
import ja from '@/i18n/dictionaries/ja.json';

import { MusicSearchForm } from './MusicSearchForm';

const meta = {
  title: 'Music/MusicSearchForm',
  component: MusicSearchForm,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
  args: { lang: 'en' },
} satisfies Meta<typeof MusicSearchForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: active facets ride along as hidden inputs; `page` never does. */
export const Default: Story = {
  args: {
    filter: {
      q: 'phony',
      types: ['cover'],
      branches: ['JP', 'EN'],
      formats: ['karaoke'],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = canvas.getByTestId('music-search-form');
    // No `method`: a form is a GET without one, and `next/form` doesn't take it.
    await expect((form as HTMLFormElement).method).toBe('get');
    await expect(form).toHaveAttribute('action', '/en/music');
    // The visible input owns q; it is labelled for screen readers.
    const input = canvas.getByRole('searchbox', { name: 'Search music' });
    await expect(input).toHaveValue('phony');
    // Facets are preserved as hidden inputs…
    await expect(form.querySelector('input[type="hidden"][name="type"]')).toHaveValue('cover');
    await expect(form.querySelector('input[type="hidden"][name="branch"]')).toHaveValue('jp,en');
    await expect(form.querySelector('input[type="hidden"][name="video"]')).toHaveValue('0');
    await expect(form.querySelector('input[type="hidden"][name="karaoke"]')).toHaveValue('1');
    // …but q is not duplicated and page is never preserved (page-reset rule).
    await expect(form.querySelector('input[type="hidden"][name="q"]')).toBeNull();
    await expect(form.querySelector('input[name="page"]')).toBeNull();
  },
};

/** Empty: the default view — no hidden inputs at all, empty search box. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = canvas.getByTestId('music-search-form');
    await expect(form.querySelectorAll('input[type="hidden"]').length).toBe(0);
    await expect(canvas.getByTestId('music-search-input')).toHaveValue('');
  },
};

/** Edge case: only "default" facet values (regular videos) — still zero hidden inputs. */
export const EdgeCaseDefaultsOmitted: Story = {
  args: { filter: { formats: ['video'], types: [], q: '   ' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = canvas.getByTestId('music-search-form');
    await expect(form.querySelectorAll('input[type="hidden"]').length).toBe(0);
  },
};

/** Japanese labels from the dictionary. */
export const Localized: Story = {
  args: { lang: 'ja', labels: ja.music.search, filter: { q: 'フォニイ' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-search-form')).toHaveAttribute('action', '/ja/music');
    await expect(canvas.getByRole('searchbox', { name: '歌を検索' })).toHaveValue('フォニイ');
    await expect(canvas.getByRole('button', { name: '検索' })).toBeInTheDocument();
  },
};

/** Typing: as tall as every other search field, with a thicker line. */
export const Focused: Story = {
  args: { lang: 'ja', labels: ja.music.search },
  play: async ({ canvasElement }) => {
    const form = within(canvasElement).getByTestId('music-search-form');
    await checkSearchSize(form);
    await checkSearchFocus(form);
  },
};

export const FocusedPhone: Story = {
  ...Focused,
  globals: { viewport: { value: 'mobile1' } },
};

/** A long query scrolls inside the field and never pushes the button out. */
export const LongQuery: Story = {
  args: { filter: { q: 'とても長い検索語を入力しても検索ボタンを押し出しません'.repeat(2) } },
};

/** The × empties the box only: the results change with the next search. */
export const Cleared: Story = {
  args: { lang: 'ja', labels: ja.music.search, filter: { q: 'フォニイ' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '入力を消す' }));
    await expect(canvas.getByRole('searchbox')).toHaveValue('');
    await expect(canvas.getByRole('searchbox')).toHaveFocus();
  },
};
