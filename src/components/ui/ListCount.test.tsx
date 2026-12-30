import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ListCount } from './ListCount';

const videos = { ja: ja.music, en: en.music };
const songs = { ja: ja.songs, en: en.songs };

describe('ListCount', () => {
  it.each([
    ['ja', 2380, '2,380本', '新しい順'],
    ['en', 2380, '2,380 videos', 'Newest first'],
    ['en', 1, '1 video', 'Newest first'],
  ] as const)('says how many videos and their order (%s, %d)', (locale, count, amount, order) => {
    const t = videos[locale];
    render(
      <ListCount
        count={count}
        one={t.countOne}
        other={t.countOther}
        order={t.order}
        locale={locale}
      />,
    );
    expect(screen.getByText(amount)).toBeInTheDocument();
    expect(screen.getByText(order)).toBeInTheDocument();
  });

  it.each([
    ['ja', '1,516曲', '動画が多い順'],
    ['en', '1,516 songs', 'Most videos first'],
  ] as const)('says how many songs and their order (%s)', (locale, amount, order) => {
    const t = songs[locale];
    render(
      <ListCount
        count={1516}
        one={t.countLineOne}
        other={t.countLine}
        order={t.order}
        locale={locale}
      />,
    );
    expect(screen.getByText(amount)).toBeInTheDocument();
    expect(screen.getByText(order)).toBeInTheDocument();
  });

  it('is not there for an empty list', () => {
    const { container } = render(
      <ListCount count={0} one="1本" other="{count}本" order="新しい順" locale="ja" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
