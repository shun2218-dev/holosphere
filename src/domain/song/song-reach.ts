import { fillTemplate } from '@/utils/template';

export interface SongReachLabels {
  /** `{count}` videos of the song, and the words for one. */
  versions: string;
  versionsOne: string;
  /** `{count}` talents who sang it, and the words for one. */
  singers: string;
  singersOne: string;
  /** Between the two. */
  reachJoin: string;
}

/** How widely a song was sung: 「動画53本、33人」. One of each has its own words (#362). */
export function songReach(labels: SongReachLabels, videos: number, singers: number): string {
  const count = (value: number, one: string, other: string) =>
    value === 1 ? one : fillTemplate(other, { count: value });
  return `${count(videos, labels.versionsOne, labels.versions)}${labels.reachJoin}${count(singers, labels.singersOne, labels.singers)}`;
}
