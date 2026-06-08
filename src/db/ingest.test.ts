import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Stream } from '@/domain/types';

vi.mock('server-only', () => ({}));

// Mock the Drizzle client. `transaction(cb)` invokes the callback with a `tx`
// exposing the same insert/delete builders, so we can assert the exact sequence
// of statements without a real database.
const h = vi.hoisted(() => {
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  // The insert builder is both awaitable (for the participant insert) and
  // chainable into `.onConflictDoUpdate` (for the stream upsert).
  const valuesResult: {
    onConflictDoUpdate: typeof onConflictDoUpdate;
    then: (r: (v: unknown) => void) => void;
  } = {
    onConflictDoUpdate,
    // biome-ignore lint/suspicious/noThenProperty: intentional thenable to mock an awaitable Drizzle builder.
    then: (resolve) => resolve(undefined),
  };
  const values = vi.fn((_rows: unknown) => valuesResult);
  const insert = vi.fn((_table: unknown) => ({ values }));
  const where = vi.fn((_predicate: unknown) => Promise.resolve(undefined));
  const del = vi.fn((_table: unknown) => ({ where }));
  const transaction = vi.fn(async (cb: (tx: unknown) => Promise<void>) =>
    cb({ insert, delete: del }),
  );
  return { onConflictDoUpdate, values, insert, where, del, transaction };
});

vi.mock('@/db/client', () => ({ transaction: h.transaction }));

import { ingestStream } from './ingest';
import { streamParticipants, streams } from './schema';

const stream: Stream = {
  id: 's-100',
  title: 'Collab Minecraft',
  hostId: 'pekora',
  startedAt: '2024-03-04T11:00:00Z',
  durationMin: 180,
  kind: 'collab',
  participantIds: ['pekora', 'marine'],
  tags: ['minecraft'],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ingestStream', () => {
  it('runs the whole write in a single transaction', async () => {
    await ingestStream(stream);
    expect(h.transaction).toHaveBeenCalledTimes(1);
  });

  it('UPSERTs the stream row, keyed on its primary key', async () => {
    await ingestStream(stream);

    expect(h.insert.mock.calls[0][0]).toBe(streams);
    const values = h.values.mock.calls[0][0] as Record<string, unknown>;
    expect(values).toMatchObject({
      id: 's-100',
      title: 'Collab Minecraft',
      hostId: 'pekora',
    });
    // The ISO string is converted to a Date for the timestamp column.
    expect(values.startedAt).toBeInstanceOf(Date);

    expect(h.onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ target: streams.id }),
    );
  });

  it('clears the existing participant edges before inserting the new set', async () => {
    await ingestStream(stream);

    expect(h.del).toHaveBeenCalledWith(streamParticipants);
    expect(h.where).toHaveBeenCalledTimes(1);

    // Second insert targets the join table with one row per participant.
    expect(h.insert.mock.calls[1][0]).toBe(streamParticipants);
    expect(h.values.mock.calls[1][0]).toEqual([
      { streamId: 's-100', talentId: 'pekora' },
      { streamId: 's-100', talentId: 'marine' },
    ]);
  });

  it('de-duplicates participant ids before insertion', async () => {
    await ingestStream({
      ...stream,
      participantIds: ['pekora', 'marine', 'pekora', 'marine'],
    });

    expect(h.values.mock.calls[1][0]).toEqual([
      { streamId: 's-100', talentId: 'pekora' },
      { streamId: 's-100', talentId: 'marine' },
    ]);
  });
});
