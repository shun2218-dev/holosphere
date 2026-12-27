// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';

import { ActivityView } from './ActivityView';

const airtime = vi.hoisted(() => ({ ids: [] as string[] }));
const predictions = vi.hoisted(() => ({ entries: [] as object[] }));

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ connection: async () => {} }));
vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getAnalyticsSnapshots: async () => new Map(),
  getAirtimeTotals: async () => ({
    entries: airtime.ids.map((talentId) => ({ talentId, streamCount: 1, liveMinutes: 60 })),
    computedAt: null,
  }),
  getNowRising: async () => ({ entries: [] }),
  getFandomPulse: async () => ({ points: [] }),
  getComebacks: async () => ({ entries: [] }),
  getPredictions: async () => predictions,
}));

const show = async (ids: string[]) => {
  airtime.ids = ids;
  const stream = await renderToReadableStream(<ActivityView locale="ja" />);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
};

it('says that two talents’ hours overlap, only when both are in the list (#532)', async () => {
  expect(await show(['fuwawa-abyssgard', 'mococo-abyssgard'])).toContain(
    'フワワ・アビスガードとモココ・アビスガードの配信時間には、2人の同じ配信が入っています。',
  );
  expect(await show(['fuwawa-abyssgard', 'miko'])).not.toContain('2人の同じ配信');
});

it('leaves out a saved countdown to a milestone that is not the next one any more (#538)', async () => {
  const saved = (videoId: string, currentViews: number, targetMilestone: number) => ({
    videoId,
    talentId: 'pekora',
    title: videoId,
    currentViews,
    targetMilestone,
    progress: 0.9,
    viewsPerDay: 10_000,
    etaDaysSoonest: 8,
    etaDaysLatest: 12,
    latestCapturedAt: new Date().toISOString(),
  });
  predictions.entries = [
    saved('new-ladder', 1_900_000, 2_000_000),
    saved('old-ladder', 1_900_000, 5_000_000),
    saved('too-small', 90_000, 100_000),
  ];
  const html = await show([]);
  expect(html).toContain('new-ladder');
  expect(html).not.toContain('old-ladder');
  expect(html).not.toContain('too-small');
});
