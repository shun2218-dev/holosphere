/**
 * Manual-override ingestion for ONE quarantined video (R6 escape hatch).
 *
 * A video that keeps getting blocked, empty or unusable answers from Gemini ends
 * up quarantined in `ingestion_failures` and is skipped by every poll. This script
 * forces it in WITHOUT Gemini: the deterministic fields (id, title, start time,
 * duration) come from the YouTube API, participants collapse to the host alone,
 * and tags are operator-supplied. On success the quarantine row is cleared.
 *
 * WARNING: the host is saved as the only participant, so a collab loses the
 * others. Don't use this to recover good videos after an outage.
 *
 * Like `seed-historical.ts`, this is a standalone Node script that builds its own
 * node-postgres Drizzle client from `.env.local` (set `ENV_FILE=.env.production`
 * to target prod) and reuses the shared validation + upsert, so it can never
 * drift from the automated paths. Note: it cannot expire the dashboard's cache
 * (no `revalidateTag` outside the server); the hourly cached read picks the row
 * up on its own, exactly as after a backfill.
 *
 * Usage:
 *   npx tsx src/scripts/ingest-video-override.ts --video <id> --host <talentId> \
 *     [--tags game,Minecraft] [--dry-run]
 *
 * Required env: YOUTUBE_API_KEY, POSTGRES_URL. (No GEMINI_API_KEY — that's the point.)
 */
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { streamIngestSchema } from '@/app/api/ingest/schema';
import { upsertStreamTx } from '@/db/ingest-core';
import { ingestionFailures, schema, talents } from '@/db/schema';
import { assertHostUploaded, buildOverrideCandidate } from '@/ingestion/override';
import { channelHostsOf } from '@/ingestion/uploader';
import { fetchVideoDetails } from '@/ingestion/youtube';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

const HELP = `Force-ingest ONE quarantined video, bypassing Gemini.

  npx tsx src/scripts/ingest-video-override.ts --video <id> --host <talentId> [options]

  --video <id>      YouTube video id to force in (required).
  --host <talentId> Roster id that hosts the video (required); it becomes the
                    only participant, so the stream is recorded as solo. Stops
                    if another channel uploaded the video.
  --tags <a,b,c>    Comma-separated tags (optional; normalised by the shared
                    ingest schema like every other path).
  --dry-run         Fetch + validate, but write nothing and clear nothing.
  --help            Show this help.

  Required env (.env.local): YOUTUBE_API_KEY, POSTGRES_URL.
  Env file: defaults to .env.local; set ENV_FILE=.env.production to override.
`;

interface CliOptions {
  video: string;
  host: string;
  tags: string[];
  dryRun: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let video: string | undefined;
  let host: string | undefined;
  let tags: string[] = [];
  let dryRun = false;

  const next = (i: number, flag: string): string => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Missing value for ${flag}`);
    }
    return value;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--help':
      case '-h':
        console.log(HELP);
        process.exit(0);
        break;
      case '--video':
        video = next(i, arg);
        i += 1;
        break;
      case '--host':
        host = next(i, arg);
        i += 1;
        break;
      case '--tags':
        tags = next(i, arg)
          .split(',')
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0);
        i += 1;
        break;
      case '--dry-run':
        dryRun = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!video) throw new Error('--video <id> is required (see --help)');
  if (!host) throw new Error('--host <talentId> is required (see --help)');
  return { video, host, tags, dryRun };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — add it to .env.local`);
  return value;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const youtubeApiKey = requireEnv('YOUTUBE_API_KEY');
  const connectionString = requireEnv('POSTGRES_URL');

  const pool = new Pool({ connectionString, max: 3 });
  const db = drizzle(pool, { schema });

  try {
    const rosterRows = await db
      .select({ id: talents.id, youtubeChannelId: talents.youtubeChannelId })
      .from(talents);
    const rosterIds = new Set(rosterRows.map((row) => row.id));
    if (!rosterIds.has(options.host)) {
      throw new Error(
        `--host "${options.host}" is not a known talent id. Known ids: ${[...rosterIds].join(', ')}`,
      );
    }

    const {
      videos: [video],
    } = await fetchVideoDetails([options.video], youtubeApiKey);
    if (!video) throw new Error(`YouTube returned no video for id "${options.video}"`);
    assertHostUploaded(video, options.host, channelHostsOf(rosterRows));
    if (video.durationMin <= 0 || !video.startedAt) {
      throw new Error(
        `Video "${options.video}" is not a finished stream yet (no final duration) — nothing to override.`,
      );
    }

    const parsed = streamIngestSchema.safeParse(
      buildOverrideCandidate(video, options.host, options.tags, rosterIds),
    );
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');
      throw new Error(`Validation failed: ${issues}`);
    }

    // Not always solo/--host: the rule for a shared channel can change both.
    const credits = `${parsed.data.kind}/${parsed.data.participantIds.join('+')}`;
    if (options.dryRun) {
      console.log(
        `[dry] would upsert ${video.id} "${parsed.data.title}" — ${credits}, ` +
          `tags: [${parsed.data.tags.join(', ')}] and clear its quarantine row`,
      );
      return;
    }

    await db.transaction((tx) => upsertStreamTx(tx, parsed.data));
    const cleared = await db
      .delete(ingestionFailures)
      .where(eq(ingestionFailures.videoId, video.id))
      .returning({ attempts: ingestionFailures.attempts });

    console.log(
      `✓ ${video.id} "${parsed.data.title}" upserted (${credits}, ` +
        `tags: [${parsed.data.tags.join(', ')}]). ` +
        (cleared.length > 0
          ? `Cleared its quarantine row (${cleared[0].attempts} failed attempt(s)).`
          : 'No quarantine row to clear.'),
    );
    console.log(
      'Note: the dashboard cache refreshes on its own schedule; the row appears on the next cached read.',
    );
  } finally {
    await pool.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Video override failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
