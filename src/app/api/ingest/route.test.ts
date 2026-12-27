import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Integration test for the webhook: the database mutation and the cache
// invalidation are mocked at their module boundaries, so we exercise the full
// HTTP contract (auth → parse → validate → persist → revalidate) without a DB.
const h = vi.hoisted(() => ({
  ingestStream: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock('@/db/ingest', () => ({ ingestStream: h.ingestStream }));
vi.mock('next/cache', () => ({ revalidateTag: h.revalidateTag }));

import { POST } from './route';

const KEY = 'super-secret-ingest-key';

const validStream = {
  id: 's-100',
  title: 'Collab Minecraft',
  hostId: 'pekora',
  startedAt: '2024-03-04T11:00:00Z',
  durationMin: 180,
  kind: 'collab',
  participantIds: ['pekora', 'marine'],
  tags: ['minecraft'],
};

function makeRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/ingest', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const authHeader = { authorization: `Bearer ${KEY}` };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.INGEST_API_KEY = KEY;
  h.ingestStream.mockResolvedValue(undefined);
});

afterEach(() => {
  delete process.env.INGEST_API_KEY;
});

describe('POST /api/ingest — authentication', () => {
  it('rejects a request with no Authorization header (401) and never touches the DB', async () => {
    const res = await POST(makeRequest(validStream));
    expect(res.status).toBe(401);
    expect(h.ingestStream).not.toHaveBeenCalled();
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });

  it('rejects a wrong bearer token (401)', async () => {
    const res = await POST(makeRequest(validStream, { authorization: 'Bearer nope' }));
    expect(res.status).toBe(401);
    expect(h.ingestStream).not.toHaveBeenCalled();
  });

  it('rejects a non-Bearer scheme (401)', async () => {
    const res = await POST(makeRequest(validStream, { authorization: KEY }));
    expect(res.status).toBe(401);
  });

  it('fails closed when the server key is not configured (401)', async () => {
    delete process.env.INGEST_API_KEY;
    const res = await POST(makeRequest(validStream, authHeader));
    expect(res.status).toBe(401);
    expect(h.ingestStream).not.toHaveBeenCalled();
  });
});

describe('POST /api/ingest — validation', () => {
  it('rejects a malformed JSON body (400)', async () => {
    const res = await POST(makeRequest('{ not json', authHeader));
    expect(res.status).toBe(400);
    expect(h.ingestStream).not.toHaveBeenCalled();
  });

  it('rejects a payload that fails the schema (422) and never touches the DB', async () => {
    const res = await POST(makeRequest({ ...validStream, durationMin: -5 }, authHeader));
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toMatch(/validation/i);
    expect(h.ingestStream).not.toHaveBeenCalled();
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });

  it('rejects unknown extra keys (422)', async () => {
    const res = await POST(makeRequest({ ...validStream, rogue: 1 }, authHeader));
    expect(res.status).toBe(422);
  });
});

describe('POST /api/ingest — success', () => {
  it('persists the validated stream and invalidates the streams cache (200)', async () => {
    const res = await POST(makeRequest(validStream, authHeader));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true, id: 's-100' });

    expect(h.ingestStream).toHaveBeenCalledTimes(1);
    expect(h.ingestStream).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's-100', kind: 'collab' }),
    );
    expect(h.revalidateTag).toHaveBeenCalledWith('streams', 'max');
  });

  it('does not revalidate the cache if persistence fails, and never leaks error internals (500)', async () => {
    h.ingestStream.mockRejectedValueOnce(new Error('connection terminated: secret-host:5432'));
    const res = await POST(makeRequest(validStream, authHeader));

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json).toEqual({ error: 'Failed to persist stream' });
    expect(JSON.stringify(json)).not.toContain('secret-host');
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });

  it('maps a foreign-key violation (unknown talent) to 422, not 500', async () => {
    h.ingestStream.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: '23503' }));
    const res = await POST(makeRequest(validStream, authHeader));

    expect(res.status).toBe(422);
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });
});

describe('POST /api/ingest — the channel two talents share (#532)', () => {
  it('saves both owners on a video sent with one', async () => {
    const res = await POST(
      makeRequest(
        {
          ...validStream,
          title: 'good morning ruffians!',
          hostId: 'fuwawa-abyssgard',
          kind: 'solo',
          participantIds: ['fuwawa-abyssgard'],
        },
        authHeader,
      ),
    );
    expect(res.status).toBe(200);
    expect(h.ingestStream).toHaveBeenCalledWith(
      expect.objectContaining({
        hostId: 'fuwawa-abyssgard',
        kind: 'collab',
        participantIds: ['fuwawa-abyssgard', 'mococo-abyssgard'],
      }),
    );
  });

  it('drops the added owner’s id from the tags too', async () => {
    await POST(
      makeRequest(
        {
          ...validStream,
          title: 'good morning ruffians!',
          hostId: 'fuwawa-abyssgard',
          kind: 'solo',
          participantIds: ['fuwawa-abyssgard'],
          tags: ['chatting', 'mococo-abyssgard', 'fuwawa-abyssgard'],
        },
        authHeader,
      ),
    );
    expect(h.ingestStream).toHaveBeenCalledWith(expect.objectContaining({ tags: ['chatting'] }));
  });
});
