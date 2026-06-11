import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UpsertTalentInput } from './actions';

vi.mock('server-only', () => ({}));

const h = vi.hoisted(() => {
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn(() => ({ onConflictDoUpdate }));
  const insert = vi.fn(() => ({ values }));
  const updateTag = vi.fn();
  const cookieGet = vi.fn();
  const cookies = vi.fn(async () => ({ get: cookieGet }));
  return { onConflictDoUpdate, values, insert, updateTag, cookieGet, cookies };
});

vi.mock('next/cache', () => ({ updateTag: h.updateTag }));
vi.mock('next/headers', () => ({ cookies: h.cookies }));
vi.mock('@/db/client', () => ({ db: { insert: h.insert } }));

import { upsertTalent } from './actions';

/** Default to an authorized admin session; individual tests override. */
const asAdmin = () => h.cookieGet.mockReturnValue({ value: 'admin' });

const valid: UpsertTalentInput = {
  id: 'pekora',
  name: 'Usada Pekora',
  generation: 'gen3',
  debutDate: '2019-07-17',
  birthday: '01-12',
  color: '#42A5F5',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('upsertTalent', () => {
  it('rejects an unauthenticated caller and never touches the database', async () => {
    h.cookieGet.mockReturnValue(undefined); // no session
    await expect(upsertTalent(valid)).rejects.toThrow(/Unauthorized/);
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.updateTag).not.toHaveBeenCalled();
  });

  it('rejects a non-admin role', async () => {
    h.cookieGet.mockReturnValue({ value: 'viewer' });
    await expect(upsertTalent(valid)).rejects.toThrow(/Unauthorized/);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it('writes the talent and invalidates the talents cache (read-your-writes)', async () => {
    asAdmin();
    await upsertTalent(valid);

    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.values).toHaveBeenCalledWith(valid);
    expect(h.onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({
          name: 'Usada Pekora',
          generation: 'gen3',
        }),
      }),
    );
    expect(h.updateTag).toHaveBeenCalledWith('talents');
  });

  it('rejects an invalid generation without touching the database', async () => {
    asAdmin();
    await expect(upsertTalent({ ...valid, generation: 'gen99' as never })).rejects.toThrow(
      /Invalid generation/,
    );
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.updateTag).not.toHaveBeenCalled();
  });

  it('rejects a malformed debut date', async () => {
    asAdmin();
    await expect(upsertTalent({ ...valid, debutDate: '07/17/2019' })).rejects.toThrow(/YYYY-MM-DD/);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it('rejects a malformed birthday', async () => {
    asAdmin();
    await expect(upsertTalent({ ...valid, birthday: '1-12' })).rejects.toThrow(/birthday/);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it('accepts a null birthday (unknown)', async () => {
    asAdmin();
    await upsertTalent({ ...valid, birthday: null });
    expect(h.insert).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed hex color', async () => {
    asAdmin();
    await expect(upsertTalent({ ...valid, color: 'blue' })).rejects.toThrow(/hex/);
    expect(h.insert).not.toHaveBeenCalled();
  });
});
