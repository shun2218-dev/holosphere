import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TALENTS } from '@/data/hololive';
import { GENERATION_BRANCH } from '@/domain/types';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import { CollabPicker, type PickerTalent } from './CollabPicker';

const talents: PickerTalent[] = TALENTS.map((talent) => ({
  id: talent.id,
  label: localizedTalentName(talent, 'ja'),
  name: talent.name,
  nameJp: talent.nameJp,
  color: talent.color,
  branch: GENERATION_BRANCH[talent.generation],
}));

const labels = ja.collabView.picker;

const renderPicker = (props: Partial<Parameters<typeof CollabPicker>[0]> = {}) =>
  render(
    <CollabPicker
      talents={talents}
      selectedId={null}
      intro={ja.collabView.intro}
      labels={labels}
      locale="ja"
      {...props}
    />,
  );

const avatars = () =>
  within(screen.getByRole('list', { name: labels.listAria })).getAllByRole('link');

describe('<CollabPicker />', () => {
  it('links every talent to the map around them', () => {
    renderPicker();
    expect(avatars()).toHaveLength(talents.length);
    expect(screen.getByTestId('collab-picker-miko')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab&talent=miko',
    );
  });

  it('marks the chosen talent', () => {
    renderPicker({ selectedId: 'miko' });
    expect(screen.getByTestId('collab-picker-miko')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('collab-picker-miko')).toHaveTextContent(labels.selected);
    expect(screen.getByTestId('collab-picker-sora')).not.toHaveAttribute('aria-current');
  });

  it('narrows the avatars by either name as you type', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.type(screen.getByRole('searchbox'), 'すいせい');
    expect(avatars().map((a) => a.getAttribute('data-testid'))).toEqual([
      'collab-picker-hoshimachi-suisei',
    ]);
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'Suisei');
    expect(avatars()).toHaveLength(1);
  });

  it('narrows by branch, with the counts for the current search', async () => {
    const user = userEvent.setup();
    renderPicker();
    const en = talents.filter((t) => t.branch === 'EN');
    const enButton = screen.getByTestId('collab-picker-branch-EN');
    expect(enButton).toHaveTextContent(`EN ${en.length}`);
    await user.click(enButton);
    expect(enButton).toHaveAttribute('aria-pressed', 'true');
    expect(avatars()).toHaveLength(en.length);
  });

  it('reads a search sent without JavaScript', () => {
    renderPicker({ initialQuery: 'みこ' });
    expect(screen.getByRole('searchbox')).toHaveValue('みこ');
    expect(avatars()).toHaveLength(1);
  });

  it('is a GET form to the collab view, so it works without JavaScript', () => {
    renderPicker();
    const form = screen.getByRole('search');
    expect(form).toHaveAttribute('action', '/ja/talents');
    expect(form).toHaveAttribute('method', 'GET');
    expect(within(form).getByDisplayValue('collab')).toHaveAttribute('name', 'view');
  });

  it('empties the search with the ×, which is there only with text (#525)', async () => {
    const user = userEvent.setup();
    renderPicker();
    expect(screen.queryByRole('button', { name: labels.clearText })).toBeNull();
    await user.type(screen.getByRole('searchbox'), 'みこ');
    await user.click(screen.getByRole('button', { name: labels.clearText }));
    expect(avatars()).toHaveLength(talents.length);
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('says so when no name matches', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.type(screen.getByRole('searchbox'), 'zzzz');
    expect(screen.getByTestId('collab-picker-empty')).toHaveTextContent(labels.noMatch);
  });

  it('hides all but two rows on a PC until 「すべて見る」', async () => {
    const user = userEvent.setup();
    renderPicker();
    const items = screen.getAllByRole('listitem');
    expect(items[19].className).not.toMatch(/md:hidden/);
    expect(items[20].className).toMatch(/md:hidden lg:flex/);
    expect(items[32].className).toMatch(/md:hidden/);
    await user.click(screen.getByTestId('collab-picker-show-all'));
    expect(screen.getAllByRole('listitem')[32].className).not.toMatch(/md:hidden/);
    expect(screen.getByTestId('collab-picker-show-fewer')).toBeInTheDocument();
  });

  it('starts with everyone shown when the chosen talent is past the first rows', () => {
    renderPicker({ selectedId: talents[40].id });
    expect(screen.getAllByRole('listitem')[40].className).not.toMatch(/md:hidden/);
  });

  it('shows everyone when a partner past the first rows is chosen on the map', () => {
    const props = {
      talents,
      intro: ja.collabView.intro,
      labels,
      locale: 'ja' as const,
    };
    const { rerender } = render(<CollabPicker {...props} selectedId={talents[0].id} />);
    expect(screen.getAllByRole('listitem')[40].className).toMatch(/md:hidden/);
    // Following a link keeps the component and changes only the chosen talent.
    rerender(<CollabPicker {...props} selectedId={talents[40].id} />);
    expect(screen.getAllByRole('listitem')[40].className).not.toMatch(/md:hidden/);
  });

  it('adds a third row on md only, when the chosen talent is the 21st–32nd', () => {
    renderPicker({ selectedId: talents[25].id });
    const items = screen.getAllByRole('listitem');
    // Shown on md (where two rows are 20) as well as lg (where they are 32).
    expect(items[25].className).not.toMatch(/md:hidden/);
    // Not everyone: the 33rd on is still behind 「すべて見る」.
    expect(items[32].className).toMatch(/md:hidden/);
    expect(screen.getByTestId('collab-picker-show-all')).toBeInTheDocument();
  });

  it('beside the empty map, shows five to a row and four rows on a PC, with no intro (#491)', () => {
    render(
      <CollabPicker talents={talents} selectedId={null} compact labels={labels} locale="ja" />,
    );
    expect(screen.queryByText(ja.collabView.intro)).not.toBeInTheDocument();
    const list = screen.getByTestId('collab-picker-list');
    expect(list.className).toMatch(/lg:grid-cols-5/);
    expect(list.className).not.toMatch(/lg:grid-cols-16/);
    const items = within(list).getAllByRole('listitem');
    // The 21st on are behind 「すべて見る」 on a PC as well as a tablet.
    expect(items[19].className).not.toMatch(/md:hidden/);
    expect(items[20].className).toMatch(/md:hidden/);
    expect(items[20].className).not.toMatch(/lg:flex/);
    expect(screen.getByTestId('collab-picker-show-all').className).not.toMatch(/lg:hidden/);
  });

  it('announces how many are shown after a search', async () => {
    const user = userEvent.setup();
    renderPicker();
    const count = screen.getByTestId('collab-picker-count');
    expect(count).toHaveAttribute('aria-live', 'polite');
    await user.type(screen.getByRole('searchbox'), 'ぺこ');
    expect(count).toHaveTextContent('1人を表示中');
  });

  it('clears a search and a branch tab that would hide a talent chosen on the map', async () => {
    const user = userEvent.setup();
    const props = { talents, intro: ja.collabView.intro, labels, locale: 'ja' as const };
    const { rerender } = render(<CollabPicker {...props} selectedId="pekora" />);
    await user.click(screen.getByTestId('collab-picker-branch-JP'));
    await user.type(screen.getByRole('searchbox'), 'ぺこ');
    expect(avatars()).toHaveLength(1);
    // Following an EN partner on the map: neither the search nor JP would show her.
    rerender(<CollabPicker {...props} selectedId="mori-calliope" />);
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByTestId('collab-picker-branch-all')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('collab-picker-mori-calliope')).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('keeps a search and a branch tab that still show the new choice', async () => {
    const user = userEvent.setup();
    const props = { talents, intro: ja.collabView.intro, labels, locale: 'ja' as const };
    const { rerender } = render(<CollabPicker {...props} selectedId="pekora" />);
    await user.click(screen.getByTestId('collab-picker-branch-JP'));
    rerender(<CollabPicker {...props} selectedId="marine" />);
    expect(screen.getByTestId('collab-picker-branch-JP')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('collab-picker-marine')).toHaveAttribute('aria-current', 'true');
  });

  it('opens everyone without JavaScript: 「すべて見る」 is a link to ?all=1', () => {
    renderPicker({ selectedId: 'miko' });
    expect(screen.getByTestId('collab-picker-show-all')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab&talent=miko&all=1#collab-picker-list',
    );
  });

  it('starts open when the page was asked for ?all=1', () => {
    renderPicker({ initialExpanded: true });
    expect(screen.getAllByRole('listitem')[40].className).not.toMatch(/md:hidden/);
    expect(screen.getByTestId('collab-picker-show-fewer')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab#collab-picker-list',
    );
  });

  it('announces how many of the matches are on screen while the list is closed', async () => {
    const original = window.matchMedia;
    // A large PC: two rows are 32.
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      renderPicker();
      expect(screen.getByTestId('collab-picker-count')).toHaveTextContent(
        `${talents.length}人のうち32人を表示中`,
      );
      await user.click(screen.getByTestId('collab-picker-show-all'));
      expect(screen.getByTestId('collab-picker-count')).toHaveTextContent(
        `${talents.length}人を表示中`,
      );
    } finally {
      window.matchMedia = original;
    }
  });

  it('keeps the chosen talent when the search is sent without JavaScript', () => {
    renderPicker({ selectedId: 'miko' });
    const form = screen.getByRole('search');
    expect(within(form).getByDisplayValue('miko')).toHaveAttribute('name', 'talent');
  });

  it('counts the talents left to scroll through on a phone', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.click(screen.getByTestId('collab-picker-branch-ID'));
    const id = talents.filter((t) => t.branch === 'ID').length;
    expect(
      screen.getByText(`横にスクロールすると${id}人を見られます。名前を入力すると絞り込めます。`),
    ).toBeInTheDocument();
  });
});
