/**
 * The work of `find-wrong-hosts.ts` (#583): compare the saved host of each video with the
 * channel that uploaded it. It is here so that tests can import it without running the
 * script, which reads the env and connects to a database.
 */
import { channelHostOf } from '@/data/shared-channel';
import { type ChannelHosts, channelHostsOf } from '@/ingestion/uploader';

/** `videos.list` takes up to 50 ids for 1 quota unit. */
export const IDS_PER_CALL = 50;

/** The quota units a full check costs, without retries. */
export const quotaUnits = (videos: number): number => Math.ceil(videos / IDS_PER_CALL);

export interface SavedVideo {
  id: string;
  title: string;
  hostId: string;
}

export interface Uploader {
  channelId: string;
  channelTitle: string;
}

export interface WrongHost extends SavedVideo {
  uploader: Uploader;
  /** The talent who should host it. `null`: the uploader isn't in the roster. */
  uploaderHostId: string | null;
}

export interface HostCheck {
  /** Videos whose uploader we know. */
  checked: number;
  /** Uploaded by another talent's channel. */
  otherTalent: WrongHost[];
  /** Uploaded by a channel that isn't in the roster. */
  notInRoster: WrongHost[];
  /** YouTube didn't return these (deleted or private, for example), so nobody can tell. */
  unknown: SavedVideo[];
  /** Not checked, because a call failed. Then the check isn't complete. */
  notChecked: number;
  /** Why it stopped early, or `null`. */
  error: string | null;
}

/** Only this part of `pg` is needed, so tests can pass a fake. */
export interface ReadClient {
  // biome-ignore lint/suspicious/noExplicitAny: the shape depends on the statement, as in pg
  query(sql: string): Promise<{ rows: any[] }>;
}

/**
 * Read every video and the roster, in a transaction that Postgres itself keeps read-only.
 * It ends before any YouTube call, so it holds nothing open meanwhile.
 */
export async function readSaved(
  client: ReadClient,
): Promise<{ videos: SavedVideo[]; hosts: ChannelHosts }> {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const roster = await client.query(
      'SELECT id, youtube_channel_id AS "youtubeChannelId" FROM talents',
    );
    const videos = await client.query(
      'SELECT id, title, host_id AS "hostId" FROM streams ORDER BY started_at DESC, id',
    );
    return { videos: videos.rows, hosts: channelHostsOf(roster.rows) };
  } finally {
    await client.query('ROLLBACK');
  }
}

/**
 * Ask who uploaded each video, one call at a time. It stops at the first call that still
 * fails after its retries: with a spent quota, the others would fail too.
 */
export async function checkHosts(
  videos: readonly SavedVideo[],
  hosts: ChannelHosts,
  fetchUploaders: (ids: string[]) => Promise<ReadonlyMap<string, Uploader>>,
): Promise<HostCheck> {
  const result: HostCheck = {
    checked: 0,
    otherTalent: [],
    notInRoster: [],
    unknown: [],
    notChecked: 0,
    error: null,
  };
  for (let start = 0; start < videos.length; start += IDS_PER_CALL) {
    const batch = videos.slice(start, start + IDS_PER_CALL);
    let uploaders: ReadonlyMap<string, Uploader>;
    try {
      uploaders = await fetchUploaders(batch.map(({ id }) => id));
    } catch (error) {
      result.notChecked = videos.length - start;
      result.error = error instanceof Error ? error.message : String(error);
      break;
    }
    for (const video of batch) {
      const uploader = uploaders.get(video.id);
      if (!uploader) {
        result.unknown.push(video);
        continue;
      }
      result.checked += 1;
      const uploaderHostId = hosts.get(uploader.channelId) ?? null;
      if (uploaderHostId === null) {
        result.notInRoster.push({ ...video, uploader, uploaderHostId });
      } else if (uploaderHostId !== channelHostOf(video.hostId)) {
        // The two talents of the shared channel count as one here (#532).
        result.otherTalent.push({ ...video, uploader, uploaderHostId });
      }
    }
  }
  return result;
}

/** What the script prints: each wrong video, then the totals. */
export function reportLines(check: HostCheck): string[] {
  const line = ({ id, title, hostId, uploader, uploaderHostId }: WrongHost) =>
    `  ${id}  ${hostId} → ${uploaderHostId ?? `${uploader.channelId} "${uploader.channelTitle}"`}  "${title}"`;
  return [
    `Uploaded by another talent (${check.otherTalent.length}):`,
    ...check.otherTalent.map(line),
    `Uploaded by a channel outside the roster (${check.notInRoster.length}):`,
    ...check.notInRoster.map(line),
    `Not on YouTube any more, so unknown: ${check.unknown.length}`,
    `Checked: ${check.checked}`,
    ...(check.error
      ? [`INCOMPLETE: ${check.notChecked} video(s) weren't checked. ${check.error}`]
      : []),
  ];
}
