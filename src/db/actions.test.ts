import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UpsertTalentInput } from './actions';

vi.mock('server-only', () => ({}));

const h = vi.hoisted(() => {
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn(() => ({ onConflictDoUpdate }));
  const insert = vi.fn(() => ({ values }));
  const updateTag = vi.fn();
  return { onConflictDoUpdate, values, insert, updateTag };
});

vi.mock('next/cache', () => ({ updateTag: h.updateTag }));
vi.mock('@/db/client', () => ({ db: { insert: h.insert } }));

import { upsertTalent } from './actions';

const valid: UpsertTalentInput = {
  id: 'pekora',
  name: 'Usada Pekora',
  generation: 'gen3',
  debutDate: '2019-07-17',
  color: '#42A5F5',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('upsertTalent', () => {
  it('writes the talent and invalidates the talents cache (read-your-writes)', async () => {
    await upsertTalent(valid);

    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.values).toHaveBeenCalledWith(valid);
    expect(h.onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({ name: 'Usada Pekora', generation: 'gen3' }),
      }),
    );
    expect(h.updateTag).toHaveBeenCalledWith('talents');
  });

  it('rejects an invalid generation without touching the database', async () => {
    await expect(upsertTalent({ ...valid, generation: 'gen99' as never })).rejects.toThrow(
      /Invalid generation/,
    );
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.updateTag).not.toHaveBeenCalled();
  });

  it('rejects a malformed debut date', async () => {
    await expect(upsertTalent({ ...valid, debutDate: '07/17/2019' })).rejects.toThrow(/YYYY-MM-DD/);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it('rejects a malformed hex color', async () => {
    await expect(upsertTalent({ ...valid, color: 'blue' })).rejects.toThrow(/hex/);
    expect(h.insert).not.toHaveBeenCalled();
  });
});
