import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';

import { fetchTalentHistory } from './_talent-history';

const reading = (video_id: string, view_count: string) => ({
  video_id,
  captured_at: '2026-10-02T00:00:00Z',
  view_count,
  like_count: null,
  comment_count: null,
  title: video_id,
  started_at: '2026-10-01T00:00:00Z',
  in_cap: true,
});

describe('fetchTalentHistory', () => {
  const read = async (talentId: string) => {
    const execute = vi.fn().mockResolvedValue({ rows: [reading('a', '5')] });
    const history = await fetchTalentHistory({ execute } as never, talentId);
    const { sql, params } = new PgDialect().sqlToQuery(execute.mock.calls[0][0] as SQL);
    const videos = /WITH videos AS \(\s*([\s\S]*?)\s*\),\s*bound AS/.exec(sql)?.[1];
    return { history, videos, params };
  };

  it('reads the videos they hosted', async () => {
    const { videos, params, history } = await read('pekora');
    expect(videos).toBe('SELECT id, title, started_at FROM streams WHERE "streams"."host_id" = $1');
    expect(params[0]).toBe('pekora');
    expect(history.growth).toMatchObject([{ videoId: 'a', viewCount: 5 }]);
  });

  it('also reads the shared channel’s videos they are on (#532)', async () => {
    const { videos, params } = await read('mococo-abyssgard');
    expect(videos).toContain('"streams"."host_id" in ($2, $3) and exists (');
    expect(videos).toContain('own_sp.talent_id = $4');
    expect(params.slice(0, 4)).toEqual([
      'mococo-abyssgard',
      'fuwawa-abyssgard',
      'mococo-abyssgard',
      'mococo-abyssgard',
    ]);
  });
});
