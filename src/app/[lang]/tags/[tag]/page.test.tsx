// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { describe, expect, it, vi } from 'vitest';

import type { Stream, Talent } from '@/domain/types';

import TagPage, { generateMetadata } from './page';

const data = vi.hoisted(() => ({ streams: [] as Stream[], talents: [] as Talent[] }));

vi.mock('server-only', () => ({}));
vi.mock('@/db/queries', () => ({
  getStreams: async () => data.streams,
  getTalents: async () => data.talents,
}));

const stream = (id: string, hostId: string): Stream => ({
  id,
  title: id,
  hostId,
  startedAt: '2026-10-22T03:00:00Z',
  durationMin: 60,
  kind: 'solo',
  participantIds: [hostId],
  tags: ['minecraft'],
});
const talent = (id: string) => ({ id, name: id, color: '#fff' }) as Talent;

const show = async (lang: string, tag = 'minecraft') => {
  const html = await renderToReadableStream(<TagPage params={Promise.resolve({ lang, tag })} />);
  await html.allReady;
  const text = await new Response(html).text();
  return {
    summary: /data-testid="tag-summary">([^<]*)</.exec(text)?.[1],
    heading: /<h2 id="tag-talents"[^>]*>(.*?)<\/h2>/.exec(text)?.[1].replace(/<!--.*?-->/g, ''),
    text,
  };
};

describe('a tag’s page', () => {
  it('counts every host, but lists only the talents and says so', async () => {
    data.talents = [talent('early'), talent('late'), talent('elsewhere')];
    data.streams = ['late', 'late', 'early', 'not-in-roster'].map((host, i) =>
      stream(`s${i}`, host),
    );

    const ja = await show('ja');
    expect(ja.summary).toBe('配信・動画4本、配信者3人');
    expect(ja.heading).toBe('配信したタレント 2人');
    expect(ja.text).toContain('タレント一覧に掲載していない配信者は、含めていません。');

    const en = await show('en');
    expect(en.summary).toBe('4 streams, 3 hosts');
    expect(en.heading).toBe('Streamed by 2 talents');
    expect(en.text).toContain('Hosts who aren’t on the Talents page aren’t included.');
  });

  it('ends the trail at the tags for an empty tag (#701)', async () => {
    const { text } = await show('ja', '%20');
    expect(text).toMatch(/aria-current="page"[^>]*>(<[^>]*>)*タグ</);
    expect(text).not.toContain('/ja/tags/"');
    expect((await show('ja')).text).toMatch(/aria-current="page"[^>]*>(<[^>]*>)*#minecraft</);
  });

  it('needs no note when every host is in the roster', async () => {
    data.talents = [talent('early')];
    data.streams = [stream('s', 'early')];
    const { summary, text } = await show('en');
    expect(summary).toBe('1 stream, 1 host');
    expect(text).not.toContain('aren’t on the Talents page');
  });

  it('names and links both talents on a video of the shared channel, once (#532)', async () => {
    const [fuwawa, mococo] = ['fuwawa-abyssgard', 'mococo-abyssgard'];
    data.talents = [talent(fuwawa), talent(mococo)];
    data.streams = [
      { ...stream('joint', fuwawa), kind: 'collab', participantIds: [fuwawa, mococo] },
      stream('solo', mococo),
    ];
    const { summary, text } = await show('en');
    expect(summary).toBe('2 streams, 2 hosts');
    const card = (id: string) =>
      [...text.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)]
        .map(([li]) => li)
        .find((li) => li.includes(`watch?v=${id}"`));
    expect(card('joint')).toContain(`href="/en/talents/${fuwawa}"`);
    expect(card('joint')).toContain(`href="/en/talents/${mococo}"`);
    expect(card('solo')).not.toContain(fuwawa);
  });

  it('still counts the hosts when none are in the roster, and says that no talent was found (#529)', async () => {
    data.talents = [];
    data.streams = [stream('a', 'x'), stream('b', 'y')];
    const { summary, heading, text } = await show('ja');
    expect(summary).toBe('配信・動画2本、配信者2人');
    expect(heading).toBe('配信したタレント');
    expect(text).toContain('>このタグの配信をしたタレントは確認できませんでした。<');
  });

  it('says that nobody has used a tag once, with no empty sections (#529)', async () => {
    data.talents = [talent('early')];
    data.streams = [];
    const { text } = await show('ja');
    expect(text.match(/>このタグが付いた配信はまだありません。</g)).toHaveLength(1);
    expect(text).not.toContain('data-testid="tag-recent"');
    expect(text).not.toContain('data-testid="tag-talents"');
  });
});

describe('a tag’s canonical link (#383)', () => {
  const canonicalOf = async (tag: string) => {
    const meta = await generateMetadata({ params: Promise.resolve({ lang: 'ja', tag }) });
    return String(meta.alternates?.canonical);
  };

  it('names the canonical spelling for another spelling of a known tag', async () => {
    expect(await canonicalOf(encodeURIComponent('テトリス99'))).toContain('/ja/tags/Tetris%2099');
    expect(await canonicalOf('Tetris%2099')).toContain('/ja/tags/Tetris%2099');
  });

  it('keeps a tag outside the synonym seed as it is', async () => {
    expect(await canonicalOf('Tetris%20Effect')).toContain('/ja/tags/Tetris%20Effect');
  });
});
