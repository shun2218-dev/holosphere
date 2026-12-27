/**
 * Pure planning for `repair-shared-channel.ts`: compare each saved video of the shared
 * channel with the rule ingestion uses (`@/data/shared-channel`), check a reviewed plan
 * against a fresh one, and plan the way back.
 */
import {
  isSharedChannelOwner,
  SHARED_CHANNEL,
  SHARED_CHANNEL_VIDEOS,
  sharedVideoCredits,
  sharedVideoOwners,
} from '@/data/shared-channel';
import type { StreamKind } from '@/domain/types';

export interface SharedChannelRow {
  id: string;
  title: string;
  hostId: string;
  kind: StreamKind;
  participantIds: string[];
}

export interface Credits {
  hostId: string;
  kind: StreamKind;
  participantIds: string[];
}

/** One change, with everything needed to undo it. */
export interface SharedChannelRepair {
  streamId: string;
  title: string;
  before: Credits;
  after: Credits;
  added: string[];
  removed: string[];
}

export type RunMode = 'dry-run' | 'apply' | 'revert';

/** The JSON file each run leaves. `target` is host:port/db, never credentials. */
export interface RepairRecord {
  mode: RunMode;
  target: string;
  createdAt: string;
  /** False until the database has committed. Always false for a dry run. */
  committed: boolean;
  /** Which file this run applied or reverted. */
  source: string | null;
  repairs: SharedChannelRepair[];
  nearMisses: Array<{ streamId: string; title: string }>;
}

export function planSharedChannelRepairs(rows: readonly SharedChannelRow[]): SharedChannelRepair[] {
  return rows.flatMap((row) => {
    const after = sharedVideoCredits(row);
    if (!after) return [];
    const added = after.participantIds.filter((id) => !row.participantIds.includes(id));
    const removed = row.participantIds.filter((id) => !after.participantIds.includes(id));
    const unchanged =
      added.length === 0 &&
      removed.length === 0 &&
      after.hostId === row.hostId &&
      after.kind === row.kind;
    if (unchanged) return [];
    const { hostId, kind, participantIds } = row;
    return [
      {
        streamId: row.id,
        title: row.title,
        before: { hostId, kind, participantIds },
        after,
        added,
        removed,
      },
    ];
  });
}

const SOLO_HINT = /solo|ソロ|ver\./i;
const OWNER_NAME = /fuwawa|mococo|フワワ|モココ/i;

/**
 * Videos left with both, whose title hints at one: for a person to check, and to add to
 * the hand-kept list if they are solo. FUWAMOCO is not an owner's name.
 */
export function findNearMisses(
  rows: readonly SharedChannelRow[],
): Array<{ streamId: string; title: string }> {
  return rows
    .filter((row) => {
      const title = row.title.normalize('NFKC');
      return (
        isSharedChannelOwner(row.hostId) &&
        !Object.hasOwn(SHARED_CHANNEL_VIDEOS, row.id) &&
        sharedVideoOwners(row).length === SHARED_CHANNEL.owners.length &&
        SOLO_HINT.test(title) &&
        OWNER_NAME.test(title)
      );
    })
    .map(({ id, title }) => ({ streamId: id, title }));
}

/** The credits as text, whatever order the participants were read in. */
const creditsKey = ({ hostId, kind, participantIds }: Credits) =>
  JSON.stringify([hostId, kind, [...participantIds].sort()]);

export const sameCredits = (a: Credits, b: Credits) => creditsKey(a) === creditsKey(b);

/** The videos whose change isn't the same in both plans. Empty means the plans agree. */
export function planDifferences(
  approved: readonly SharedChannelRepair[],
  fresh: readonly SharedChannelRepair[],
): string[] {
  const keys = (repairs: readonly SharedChannelRepair[]) =>
    new Map(
      repairs.map((repair) => [
        repair.streamId,
        JSON.stringify([repair.title, creditsKey(repair.before), creditsKey(repair.after)]),
      ]),
    );
  const [a, b] = [keys(approved), keys(fresh)];
  return [...new Set([...a.keys(), ...b.keys()])].filter((id) => a.get(id) !== b.get(id));
}

/**
 * The way back: each applied change the other way round, only where the video is still
 * as the change left it. Anything changed since is `skipped`, never overwritten.
 */
export function planRevert(
  applied: readonly SharedChannelRepair[],
  rows: readonly SharedChannelRow[],
): { reverts: SharedChannelRepair[]; skipped: string[] } {
  const now = new Map(rows.map((row) => [row.id, row]));
  const reverts: SharedChannelRepair[] = [];
  const skipped: string[] = [];
  for (const { streamId, before, after, added, removed } of applied) {
    const row = now.get(streamId);
    if (row && sameCredits(row, after)) {
      reverts.push({
        streamId,
        title: row.title,
        before: after,
        after: before,
        added: removed,
        removed: added,
      });
    } else {
      skipped.push(streamId);
    }
  }
  return { reverts, skipped };
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isCredits = (value: unknown): value is Credits => {
  const credits = value as Credits | null;
  return (
    typeof credits?.hostId === 'string' &&
    (credits.kind === 'solo' || credits.kind === 'collab') &&
    isStrings(credits.participantIds)
  );
};

/** Read a record, and refuse one of another kind of run or another database. */
export function parseRecord(text: string, mode: RunMode, target: string): RepairRecord {
  const record = JSON.parse(text) as RepairRecord | null;
  const valid =
    Array.isArray(record?.repairs) &&
    record.repairs.every(
      (repair) =>
        typeof repair?.streamId === 'string' &&
        typeof repair.title === 'string' &&
        isCredits(repair.before) &&
        isCredits(repair.after) &&
        isStrings(repair.added) &&
        isStrings(repair.removed),
    );
  if (!record || !valid) throw new Error('This is not a record of repair-shared-channel.ts.');
  if (record.mode !== mode) {
    throw new Error(`This is the record of a run in "${record.mode}" mode; it must be "${mode}".`);
  }
  if (record.target !== target) {
    throw new Error(`The record is for ${record.target}, but the target is ${target}.`);
  }
  return record;
}

/** The changes grouped by what happens to the video, for the list the owner reads. */
export function summarizeRepairs(repairs: readonly SharedChannelRepair[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { before, after, added, removed } of repairs) {
    const parts = [
      ...(before.hostId === after.hostId ? [] : [`host ${before.hostId} → ${after.hostId}`]),
      ...added.map((id) => `+${id}`),
      ...removed.map((id) => `-${id}`),
      ...(before.kind === after.kind ? [] : [`${before.kind} → ${after.kind}`]),
    ];
    const key = parts.join(', ');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
