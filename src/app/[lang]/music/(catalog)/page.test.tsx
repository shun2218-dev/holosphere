// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { MusicVideo } from '@/domain/video/music';

import MusicPage from './page';

vi.mock('server-only', () => ({}));

const [FUWAWA, MOCOCO] = ['fuwawa-abyssgard', 'mococo-abyssgard'];

const VIDEOS = vi.hoisted(() => [] as MusicVideo[]);

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getMusicCatalog: async () => ({ videos: VIDEOS, statsAsOf: null }),
  getMusicRankings: async () => null,
}));

const video = (id: string, participantIds: string[], day: number): MusicVideo => ({
  id,
  title: id,
  hostId: participantIds[0],
  participantIds,
  startedAt: `2026-10-0${day}T00:00:00Z`,
  durationMin: 4,
  kind: participantIds.length > 1 ? 'collab' : 'solo',
  tags: ['cover', '怪物'],
  viewCount: 1000,
  likeCount: null,
  commentCount: null,
});

it('names and links both talents on a video of the shared channel (#532)', async () => {
  VIDEOS.push(video('joint', [FUWAWA, MOCOCO], 1), video('solo', [MOCOCO], 2));
  const page = await MusicPage({
    params: Promise.resolve({ lang: 'ja' }),
    searchParams: Promise.resolve({ q: '怪物' }),
  });
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');

  const links = [...html.matchAll(/<a[^>]*data-testid="video-card-co-owner-([^"]*)"[^>]*>/g)];
  expect(links.map(([, id]) => id)).toEqual(['joint']);
  expect(links[0][0]).toContain(`href="/ja/talents/${MOCOCO}/music"`);
  expect(html).toContain('最初はフワワ・アビスガードとモココ・アビスガード、');
});
