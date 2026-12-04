import { type ActivityHeatmap, buildActivityHeatmap } from '@/domain/heatmap';
import type { Talent } from '@/domain/types';

/**
 * The same data drawn by the components before and after #431, so their layouts can be
 * compared (`develop-layout.test.tsx`).
 */

/** Busiest on Saturday at 22:00, with a second peak at 13:00 on weekdays. */
export function heatmapCase(): ActivityHeatmap {
  const heatmap = buildActivityHeatmap([]);
  for (const cell of heatmap.cells) {
    cell.streamCount =
      cell.weekday === 5 && cell.hour === 22 ? 15 : cell.hour === 13 ? 4 : cell.hour % 3;
  }
  heatmap.maxStreamCount = Math.max(...heatmap.cells.map((cell) => cell.streamCount));
  return heatmap;
}

const talent = (id: string, debutDate: string, birthday: string | null): Talent => ({
  id,
  name: id,
  generation: 'id_gen2',
  debutDate,
  birthday,
  color: '#D60E54',
});

/** One celebrated today (4 December 2026), one tomorrow, two later in the month. */
export const CALENDAR_TALENTS = [
  talent('ollie', '2020-12-04', '10-13'),
  talent('anya', '2020-12-05', '03-12'),
  talent('shion', '2018-08-17', '12-08'),
  talent('ayame', '2018-09-03', '12-13'),
];
export const CALENDAR_DATE = '2026-12-04';

export const HERO_CASE = {
  name: 'Sakura Miko',
  branch: { label: 'JP', href: '/en/branches/jp' },
  unit: 'Gen 0',
  debut: 'Debuted August 1, 2018',
  penlight: 'Official penlight: Light pink (hololive 7th fes.)',
  celebration: 'Next celebration: Birthday, Mar 5 in Japan (in 90 days)',
  back: { label: 'Back to all talents', href: '/en/talents' },
  songs: { label: 'See her songs', href: '/en/talents/miko/music' },
  art: [
    { videoId: 'XZvQ8YB01UM', vertical: true },
    { videoId: 'wye1FZ0Dp0s', vertical: true },
  ],
} as const;
export const HERO_CELEBRATION_DATE = '2027-03-05';
