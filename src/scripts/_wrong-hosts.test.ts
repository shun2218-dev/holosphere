import { describe, expect, it, vi } from 'vitest';

import { SHARED_CHANNEL } from '@/data/shared-channel';

import { checkHosts, quotaUnits, readSaved, reportLines, type Uploader } from './_wrong-hosts';

const [FUWAWA, MOCOCO] = SHARED_CHANNEL.owners;
const ROSTER = [
  { id: 'flare', youtubeChannelId: 'UC-flare' },
  { id: 'noel', youtubeChannelId: 'UC-noel' },
  { id: FUWAWA, youtubeChannelId: SHARED_CHANNEL.channelId },
  { id: MOCOCO, youtubeChannelId: null },
];
const video = (id: string, hostId: string) => ({ id, title: `Title ${id}`, hostId });
const by = (channelId: string): Uploader => ({ channelId, channelTitle: `${channelId} Ch.` });

function fakeClient(videos: unknown[]) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('FROM talents')) return { rows: ROSTER };
    if (sql.includes('FROM streams')) return { rows: videos };
    return { rows: [] };
  });
  return { query };
}

describe('readSaved', () => {
  it('only reads, in a read-only transaction that it ends', async () => {
    const client = fakeClient([video('a', 'flare')]);
    const { videos, hosts } = await readSaved(client);

    expect(videos).toEqual([video('a', 'flare')]);
    expect(hosts.get('UC-noel')).toBe('noel');
    const statements = client.query.mock.calls.map(([sql]) => sql);
    expect(statements[0]).toMatch(/^BEGIN .* READ ONLY$/);
    expect(statements.at(-1)).toBe('ROLLBACK');
    for (const sql of statements.slice(1, -1)) expect(sql).toMatch(/^SELECT /);
  });

  it('ends the transaction when a read fails', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.startsWith('SELECT')) throw new Error('read failed');
      return { rows: [] };
    });
    await expect(readSaved({ query })).rejects.toThrow('read failed');
    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
  });
});

describe('checkHosts', () => {
  it('sorts videos by who uploaded them', async () => {
    const { videos, hosts } = await readSaved(
      fakeClient([
        video('own', 'flare'),
        video('collab', 'flare'),
        video('outside', 'noel'),
        video('gone', 'noel'),
        video('both', FUWAWA),
        video('solo', MOCOCO),
        video('taken', 'noel'),
      ]),
    );
    const uploaders = new Map([
      ['own', by('UC-flare')],
      ['collab', by('UC-noel')],
      ['outside', by('UC-else')],
      ['both', by(SHARED_CHANNEL.channelId)],
      ['solo', by(SHARED_CHANNEL.channelId)],
      ['taken', by(SHARED_CHANNEL.channelId)],
    ]);
    const check = await checkHosts(videos, hosts, async () => uploaders);

    expect(check.otherTalent.map((v) => [v.id, v.hostId, v.uploaderHostId])).toEqual([
      ['collab', 'flare', 'noel'],
      ['taken', 'noel', FUWAWA],
    ]);
    expect(check.notInRoster.map((v) => v.id)).toEqual(['outside']);
    expect(check.unknown.map((v) => v.id)).toEqual(['gone']);
    expect(check).toMatchObject({ checked: 6, notChecked: 0, error: null });
    expect(reportLines(check)).toContain('  collab  flare → noel  "Title collab"');
    expect(reportLines(check)).toContain(
      '  outside  noel → UC-else "UC-else Ch."  "Title outside"',
    );
  });

  it('asks for 50 ids a call, as estimated, and stops at the first failed call', async () => {
    const videos = Array.from({ length: 120 }, (_, i) => video(`v${i}`, 'flare'));
    const hosts = new Map([['UC-flare', 'flare']]);
    const all = async (ids: string[]) => new Map(ids.map((id) => [id, by('UC-flare')]));

    const ok = vi.fn(all);
    expect(await checkHosts(videos, hosts, ok)).toMatchObject({ checked: 120, error: null });
    expect(ok.mock.calls.map(([ids]) => ids.length)).toEqual([50, 50, 20]);
    expect(quotaUnits(120)).toBe(3);

    const failing = vi.fn(all);
    failing.mockImplementationOnce(all).mockRejectedValueOnce(new Error('quotaExceeded'));
    const check = await checkHosts(videos, hosts, failing);
    expect(failing).toHaveBeenCalledTimes(2);
    expect(check).toMatchObject({ checked: 50, notChecked: 70, error: 'quotaExceeded' });
    expect(reportLines(check).at(-1)).toMatch(/^INCOMPLETE: 70 /);
  });
});
