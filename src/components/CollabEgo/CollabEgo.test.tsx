import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { CollabEgo } from './CollabEgo';
import { egoFixture, SUISEI_PARTNERS } from './ego-fixture';

const renderEgo = (fixture = egoFixture(TALENTS, 'hoshimachi-suisei', SUISEI_PARTNERS)) =>
  render(<CollabEgo {...fixture} labels={ja.collabView.ego} locale="ja" />);

describe('<CollabEgo />', () => {
  it('names the talent in the middle, with their branch, generation and numbers', () => {
    renderEgo();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('星街すいせい');
    expect(screen.getByText('JP、0期生')).toBeInTheDocument();
    const stats = screen.getByLabelText('星街すいせいの配信の数');
    expect(stats).toHaveTextContent('ほかの人の配信への出演1,101本');
    expect(stats).toHaveTextContent('自分のチャンネルの配信1,156本');
  });

  it('links every partner on the map to the map around them', () => {
    renderEgo();
    const map = screen.getByRole('group', { name: /星街すいせいを真ん中に/ });
    const links = within(map).getAllByRole('link');
    expect(links).toHaveLength(SUISEI_PARTNERS.length);
    expect(links[0]).toHaveAttribute('href', '/ja/talents?view=collab&talent=miko');
    expect(links[0]).toHaveAccessibleName(
      'さくらみこ、一緒に出た企画641回。さくらみこを真ん中にする',
    );
  });

  it('lists the partners most first, each linking to their own page, never the pair’s', () => {
    renderEgo();
    const list = screen.getByTestId('collab-ego-partners');
    const rows = within(list).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(
      SUISEI_PARTNERS.map(([id]) => `/ja/talents/${id}`),
    );
    expect(rows[0]).toHaveTextContent('さくらみこ641回');
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href')).not.toMatch(/\/with\//);
    }
  });

  it('labels the rings with round counts', () => {
    renderEgo();
    for (const label of ['600回', '400回', '200回']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('links to the talent’s page and back to everyone', () => {
    renderEgo();
    expect(screen.getByTestId('collab-ego-talent-page')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei',
    );
    expect(screen.getByTestId('collab-ego-whole-map')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab',
    );
  });

  it('says so when nobody streamed with them', () => {
    renderEgo(egoFixture(TALENTS, 'hoshimachi-suisei', []));
    expect(screen.getByTestId('collab-ego-none')).toHaveTextContent(
      '星街すいせいがほかの人と一緒に出た配信は、まだ見つかっていません。',
    );
    expect(screen.queryByTestId('collab-ego-partners')).not.toBeInTheDocument();
    expect(screen.queryByTestId('collab-ego-more')).not.toBeInTheDocument();
  });

  it('with nobody, neither explains the map nor names it as a group of 0', () => {
    renderEgo(egoFixture(TALENTS, 'hoshimachi-suisei', []));
    expect(screen.queryByText(ja.collabView.ego.note, { exact: false })).not.toBeInTheDocument();
    expect(screen.getByTestId('collab-ego-map')).not.toHaveAttribute('aria-label');
    expect(screen.getByTestId('collab-ego-map')).not.toHaveAttribute('role');
    expect(screen.getByTestId('collab-ego-whole-map')).toBeInTheDocument();
  });

  it('draws each line in the partner’s colour and the glow in the centre’s', () => {
    const { container } = renderEgo();
    const lines = container.querySelectorAll('line');
    expect(lines).toHaveLength(SUISEI_PARTNERS.length);
    for (const line of lines) expect(line.style.stroke).not.toBe('');
    // Two partners with different colours get different lines.
    expect(new Set([...lines].map((line) => line.style.stroke)).size).toBeGreaterThan(1);
    const centre = screen.getByTestId('collab-ego-centre').firstElementChild as HTMLElement;
    // The glow mixes her colour, not the site's accent.
    expect(centre.style.boxShadow).toContain('color-mix');
    expect(centre.style.boxShadow).not.toContain('--color-accent');
  });

  it('puts the names in the upper half above the avatar, the rest below', () => {
    const { container } = renderEgo();
    const side = (id: string) =>
      container
        .querySelector(`[data-testid="collab-ego-partner-${id}"] [data-label-side]`)
        ?.getAttribute('data-label-side');
    expect(side('miko')).toBe('above');
    expect(side('towa')).toBe('above');
    expect(side('fubuki')).toBe('below');
  });

  it('writes the rings’ counts under the map for a phone', () => {
    renderEgo();
    expect(screen.getByTestId('collab-ego-rings-caption')).toHaveTextContent(
      '輪は内側から 600回・400回・200回',
    );
  });

  it('says one collab in the singular in English', () => {
    render(
      <CollabEgo
        {...egoFixture(TALENTS, 'hoshimachi-suisei', [['miko', 1]], 'en')}
        labels={en.collabView.ego}
        locale="en"
      />,
    );
    expect(screen.getByTestId('collab-ego-partner-miko')).toHaveAccessibleName(
      'Sakura Miko, 1 collab together. Put Sakura Miko in the middle',
    );
  });

  it('gives the phone’s extra rows their own test ids', () => {
    renderEgo();
    expect(screen.getAllByTestId('collab-ego-row-watame')).toHaveLength(1);
    expect(screen.getAllByTestId('collab-ego-more-row-watame')).toHaveLength(1);
  });

  it('offers 「8人すべて」 only when there are more than five', () => {
    renderEgo(egoFixture(TALENTS, 'hoshimachi-suisei', SUISEI_PARTNERS.slice(0, 5)));
    expect(screen.queryByTestId('collab-ego-more')).not.toBeInTheDocument();
  });
});
