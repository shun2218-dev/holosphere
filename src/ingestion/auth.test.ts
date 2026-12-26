import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { isIngestAuthorized } from './auth';

const request = (authorization?: string) =>
  new Request('https://example.com/api', { headers: authorization ? { authorization } : {} });

beforeEach(() => {
  vi.stubEnv('INGEST_API_KEY', 'test-key');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('lets in only the exact key, as a Bearer token', () => {
  expect(isIngestAuthorized(request('Bearer test-key'))).toBe(true);
  for (const wrong of [
    undefined,
    'test-key',
    'Basic test-key',
    'Bearer ',
    'Bearer test-ke',
    'Bearer test-key2',
  ]) {
    expect(isIngestAuthorized(request(wrong)), String(wrong)).toBe(false);
  }
});

it('lets nobody in when no key is set', () => {
  vi.stubEnv('INGEST_API_KEY', '');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(isIngestAuthorized(request('Bearer '))).toBe(false);
  expect(isIngestAuthorized(request('Bearer test-key'))).toBe(false);
  expect(warn).toHaveBeenCalled();
});
