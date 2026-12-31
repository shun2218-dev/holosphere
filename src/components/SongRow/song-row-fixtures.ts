import { songRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';

import type { SongRowProps } from './SongRow';

/** Songs for the stories, as their pages pick the picture. A Short has a vertical one. */
const SONGS = [
  ['ビビデバ', '8ZP5eqm4JqM', false],
  ['IRIS OUT', 'XPx_jZv5D7o', false],
  ['爆ラブ+ケミストリー', 'Coy8q-hVgSI', true],
  ['アイドル', 'ZDuoUAAU0ug', false],
  ['強風オールバック', 'U2jl3QIoVws', false],
] as const;

export const songRows = (
  locale: Locale,
  more: readonly Omit<SongRowProps, 'song' | 'art'>[],
): SongRowProps[] =>
  more.map((rest, index) => {
    const [name, videoId, vertical] = SONGS[index];
    return {
      song: songRef(`song-${index}`, name, `/${locale}/music/songs/song-${index}`),
      art: { videoId, vertical },
      ...rest,
    };
  });
