// @vitest-environment node
import { expect, it, vi } from 'vitest';

import BranchPage, { generateStaticParams } from './page';

vi.mock('server-only', () => ({}));

const reads = vi.hoisted(() => ({ count: 0 }));

vi.mock('@/db/queries', () => ({
  getTalents: async () => {
    reads.count += 1;
    return [];
  },
  getStreams: async () => {
    reads.count += 1;
    return [];
  },
}));

const pageFor = (branch: string) => BranchPage({ params: Promise.resolve({ lang: 'en', branch }) });

// The page itself throws, not a part of it under `<Suspense>`: only then is the
// status a real 404 (#284).
it.each([
  'no-such-branch',
  'jpn',
  'dev',
])('/en/branches/%s is not found before anything streams', async (branch) => {
  await expect(pageFor(branch)).rejects.toMatchObject({
    digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
  });
  expect(reads.count).toBe(0);
});

it('lets every branch it prerenders through', async () => {
  for (const { branch } of generateStaticParams()) {
    await expect(pageFor(branch)).resolves.toBeTruthy();
  }
  expect(reads.count).toBe(0);
});
