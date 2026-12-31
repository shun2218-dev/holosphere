import { describe, expect, it } from 'vitest';

import { ENDED_ACTIVITIES } from './ended-activities';
import { TALENTS } from './hololive';
import { SHARED_CHANNEL } from './shared-channel';
import { X_ACCOUNTS, xUrl } from './x-accounts';

describe('X accounts', () => {
  it('has everyone in the roster, and nobody else', () => {
    expect(Object.keys(X_ACCOUNTS).toSorted()).toEqual(TALENTS.map(({ id }) => id).toSorted());
  });

  it('has names that X allows', () => {
    for (const { main, sub } of Object.values(X_ACCOUNTS)) {
      for (const handle of sub === undefined ? [main] : [main, sub]) {
        expect(handle).toMatch(/^\w{4,15}$/);
      }
    }
  });

  it('gives one account to two people only on the shared channel', () => {
    const owners = new Map<string, string[]>();
    for (const [id, { main, sub }] of Object.entries(X_ACCOUNTS)) {
      for (const handle of sub === undefined ? [main] : [main, sub]) {
        const key = handle.toLowerCase();
        owners.set(key, [...(owners.get(key) ?? []), id]);
      }
    }
    expect([...owners.values()].filter((ids) => ids.length > 1)).toEqual([
      [...SHARED_CHANNEL.owners],
    ]);
  });

  it('shows no second account for someone whose activities ended', () => {
    for (const { talentId } of ENDED_ACTIVITIES) {
      expect(X_ACCOUNTS[talentId]).not.toHaveProperty('sub');
    }
  });

  it('links to x.com', () => {
    expect(xUrl(X_ACCOUNTS.sora.main)).toBe('https://x.com/tokino_sora');
  });
});
