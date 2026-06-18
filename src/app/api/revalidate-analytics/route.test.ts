import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The cache primitive is mocked at its module boundary so we exercise the full HTTP
// contract (auth → revalidate) without a Next.js server runtime.
const h = vi.hoisted(() => ({ revalidateTag: vi.fn() }));

vi.mock('next/cache', () => ({ revalidateTag: h.revalidateTag }));

import { POST } from './route';

const KEY = 'super-secret-ingest-key';

function makeRequest(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/api/revalidate-analytics', { method: 'POST', headers });
}

const authHeader = { authorization: `Bearer ${KEY}` };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.INGEST_API_KEY = KEY;
});

afterEach(() => {
  delete process.env.INGEST_API_KEY;
});

describe('POST /api/revalidate-analytics — authentication', () => {
  it('rejects a request with no Authorization header (401) and never revalidates', async () => {
    const res = await POST(makeRequest());
    expect(res.status).toBe(401);
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });

  it('rejects a wrong bearer token (401)', async () => {
    const res = await POST(makeRequest({ authorization: 'Bearer nope' }));
    expect(res.status).toBe(401);
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });

  it('rejects a non-Bearer scheme (401)', async () => {
    const res = await POST(makeRequest({ authorization: KEY }));
    expect(res.status).toBe(401);
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });

  it('fails closed when the server key is not configured (401)', async () => {
    delete process.env.INGEST_API_KEY;
    const res = await POST(makeRequest(authHeader));
    expect(res.status).toBe(401);
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });
});

describe('POST /api/revalidate-analytics — revalidation', () => {
  it('busts ONLY the analytics tag with immediate expiry on a valid request', async () => {
    const res = await POST(makeRequest(authHeader));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, tag: 'analytics' });
    // Exactly one tag, never STREAMS/TALENTS — no over-invalidation of unrelated caches.
    expect(h.revalidateTag).toHaveBeenCalledTimes(1);
    expect(h.revalidateTag).toHaveBeenCalledWith('analytics', { expire: 0 });
  });
});
