/**
 * Take out generation-mates who were saved as participants of a video only because their
 * profile links are in its description (#336). It never adds anyone. The rules are in
 * `_repair-phantom-mates.ts`.
 *
 *   1. No option: counts the videos and shows what a preview would use. It reads the
 *      database, and asks neither YouTube nor Gemini.
 *   2. `--preview`: asks both, and writes a plan file and a list for the owner.
 *   3. The owner reads the list, and writes what must stay in a veto file.
 *   4. `--apply <plan file> [--veto <file>]` makes exactly the changes that are left.
 *   5. `--revert <apply file>` undoes them, if ever needed.
 *
 * SAFETY:
 *   - Only `--apply`, and `--revert` with `--write`, can write. Every other run is in a
 *     transaction that Postgres keeps read-only.
 *   - Whatever is missing, private, blocked, failed or unclear stays as it is.
 *   - `--max-youtube` and `--max-gemini` count every request, retries too. At a limit or
 *     a spent quota the preview stops, and its file is marked and can't be applied.
 *   - `--apply` asks nobody again. It locks the videos and writes nothing if any of them
 *     changed since the preview. All writes are in ONE transaction.
 *   - Every run that writes leaves its file first, with the values before and after.
 *   - The database host is neither shown nor saved: people share this output.
 *
 * The pages' nightly numbers follow with the next `refresh-analytics.ts` run.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parse } from 'dotenv';
import { Pool } from 'pg';

import { extractStreamMetadata, GeminiCallBudget } from '@/ingestion/extract';
import { fetchVideoDetailsBatch, YouTubeCallBudget } from '@/ingestion/youtube';

import { describe, isLocalHost, urlFromEnvFile } from './_db-env';
import {
  countReasons,
  type MateRecord,
  type MateRepair,
  ownerList,
  parseMateRecord,
  parseVetoes,
  planMateRepairs,
  REASONS,
  type RunMode,
  TOOL,
  targetKey,
} from './_repair-phantom-mates';
import {
  applyPlan,
  type DbClient,
  estimate,
  preview,
  readSelection,
  revertRun,
  type Selection,
  usageLines,
} from './_repair-phantom-mates-run';
import { pickRepairModel } from './_repair-tags';

const HELP = `Take out generation-mates who were wrongly saved as participants (#336).

  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] [selection]
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] [selection] --preview
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --apply <plan file> [--veto <file>]
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --revert <apply file> [--write]

  --env <file>        Env file with POSTGRES_URL (POSTGRES_URL_NON_POOLING is preferred),
                      and YOUTUBE_API_KEY and GEMINI_API_KEY for --preview
                      (default .env.local).
  --talent <id>       Look at videos of others that have this talent as a participant
                      (default tsukumo-sana).
  --from <date>       Only videos from this day on, in Japan time (default 2022-08-01).
  --preview           Ask YouTube and Gemini. Without it, only counts.
  --max-youtube <n>   Send at most n requests to YouTube, 1 unit each (default 50).
  --max-gemini <n>    Send at most n requests to Gemini, retries included (default 1000).
  --apply <file>      Write the changes in this plan file, which the owner approved.
  --veto <file>       With --apply: who stays. Each line is a video id, or a video id and
                      a talent id. "#" starts a comment.
  --revert <file>     Undo the run that left this file. Only shows what it would do.
  --write             With --revert: actually write.
  --help              Show this help.
`;

function readOptions(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      env: { type: 'string', default: '.env.local' },
      talent: { type: 'string' },
      from: { type: 'string' },
      preview: { type: 'boolean', default: false },
      'max-youtube': { type: 'string' },
      'max-gemini': { type: 'string' },
      apply: { type: 'string' },
      veto: { type: 'string' },
      revert: { type: 'string' },
      write: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const modes = [values.preview, values.apply !== undefined, values.revert !== undefined];
  if (modes.filter(Boolean).length > 1) {
    throw new Error('Use only one of --preview, --apply and --revert.');
  }
  if (values.write && values.revert === undefined) {
    throw new Error('--write only goes with --revert.');
  }
  if (values.veto !== undefined && values.apply === undefined) {
    throw new Error('--veto only goes with --apply.');
  }
  const filed = values.apply !== undefined || values.revert !== undefined;
  if (filed && (values.talent !== undefined || values.from !== undefined)) {
    throw new Error('--talent and --from do not go with a file: the file has the videos.');
  }
  const from = values.from ?? '2022-08-01';
  const day = new Date(`${from}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== from) {
    throw new Error('--from must be a date like 2022-08-01.');
  }
  const limit = (name: 'max-youtube' | 'max-gemini', fallback: number): number => {
    const value = values[name] ?? String(fallback);
    if (!/^\d+$/.test(value)) throw new Error(`--${name} must be a whole number.`);
    return Number(value);
  };
  return {
    ...values,
    selection: { talentId: values.talent ?? 'tsukumo-sana', from } satisfies Selection,
    maxYoutube: limit('max-youtube', 50),
    maxGemini: limit('max-gemini', 1000),
  };
}

type Options = ReturnType<typeof readOptions>;

const createdNow = () => new Date().toISOString();

/** `phantom-mates-*` is in .gitignore. The time and process id keep runs apart. */
const fileName = (label: string, createdAt: string, extension: 'json' | 'txt'): string =>
  `phantom-mates-${label}.${createdAt.replace(/[:.]/g, '-')}.${process.pid}.${extension}`;

/** 'wx' never writes over the file of another run. */
const save = (path: string, text: string): void => writeFileSync(path, text, { flag: 'wx' });

async function withClient<T>(url: string, work: (client: DbClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const client = await pool.connect();
    try {
      return await work(client);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

async function countOrPreview(options: Options, url: string): Promise<number> {
  const { selection, maxYoutube, maxGemini, env } = options;
  const { streams, roster } = await withClient(url, (client) => readSelection(client, selection));
  const cost = estimate(streams, roster);
  console.log(
    `${cost.videos} video(s) since ${selection.from} have ${selection.talentId} but another host. ` +
      `${cost.withMates} have a generation-mate of their host: ${cost.people} people to check.`,
  );
  console.log(
    `A preview uses about ${cost.youtubeUnits} YouTube unit(s) and at most ` +
      `${cost.geminiRequests} Gemini request(s), without retries ` +
      `(limits: ${maxYoutube} and ${maxGemini}).`,
  );
  if (cost.youtubeUnits > maxYoutube || cost.geminiRequests > maxGemini) {
    console.log('A limit may stop the preview. Then nothing of it can be applied.');
  }
  if (!options.preview) {
    console.log('Neither YouTube nor Gemini was asked. Add --preview to do it.');
    return 0;
  }

  const keys = parse(readFileSync(env, 'utf8'));
  const keyOf = (name: string): string => {
    const key = keys[name]?.trim();
    if (!key) throw new Error(`No ${name} found in "${env}"`);
    return key;
  };
  const youtubeKey = keyOf('YOUTUBE_API_KEY');
  const geminiKey = keyOf('GEMINI_API_KEY');
  const { model } = pickRepairModel({
    envFile: keys.GEMINI_MODEL,
    shell: process.env.GEMINI_MODEL,
  });
  const youtube = new YouTubeCallBudget(maxYoutube);
  const gemini = new GeminiCallBudget(maxGemini);
  // The same names, in the same form, as ingestion gives Gemini.
  const names = new Map(roster.map(({ id, name }) => [id, name]));

  const { decisions, stopped } = await preview({
    streams,
    roster,
    fetchBatch: (ids) => fetchVideoDetailsBatch(ids, youtubeKey, { budget: youtube }),
    // Without `stopOnBlock`, a blocked prompt is sent again without the description, and
    // that answer says nothing about it.
    ask: async (video, hostId) => {
      const options = { apiKey: geminiKey, model, budget: gemini, stopOnBlock: true };
      return (await extractStreamMetadata(video, hostId, names, options)).participantIds;
    },
    log: console.log,
  });

  const createdAt = createdNow();
  const complete = stopped === null;
  const record: MateRecord = {
    tool: TOOL,
    mode: 'preview',
    complete,
    target: targetKey(describe(url)),
    createdAt,
    committed: false,
    source: null,
    repairs: planMateRepairs(streams, decisions),
    decisions,
  };
  const label = complete ? 'plan' : 'PARTIAL-not-for-apply';
  const planPath = fileName(label, createdAt, 'json');
  const listPath = fileName(label, createdAt, 'txt');
  const usage = usageLines(youtube, gemini);
  save(planPath, JSON.stringify(record, null, 2));
  save(
    listPath,
    ownerList(record, roster, [
      `対象: ${selection.from}以降に、${selection.talentId} が参加者として登録された、ほかの人の動画`,
      `モデル: ${model}`,
      ...usage,
    ]),
  );

  console.log(usage.join('\n'));
  for (const [reason, count] of countReasons(decisions)) {
    console.log(`  ${count} × [${REASONS[reason].outcome}] ${REASONS[reason].text}`);
  }
  console.log(`\nThe list to read: ${listPath}\nThe plan file:    ${planPath}`);
  if (!complete) {
    console.log(`It stopped before the end, and this file can't be applied. ${stopped}`);
    return 1;
  }
  console.log(
    `Nothing was written. Once the owner approves the list: --apply ${planPath} [--veto <file>]`,
  );
  return 0;
}

async function applyOrRevert(options: Options, url: string): Promise<number> {
  const mode: RunMode = options.apply === undefined ? 'revert' : 'apply';
  const source = (options.apply ?? options.revert) as string;
  const target = targetKey(describe(url));
  // Checked before connecting, so that a wrong file never gets near the database.
  const plan = parseMateRecord(
    readFileSync(source, 'utf8'),
    mode === 'apply' ? 'preview' : 'apply',
    target,
  );
  const vetoes = options.veto ? parseVetoes(readFileSync(options.veto, 'utf8')) : [];

  const createdAt = createdNow();
  const path = fileName(mode, createdAt, 'json');
  const recordOf = (repairs: MateRepair[], committed: boolean): string => {
    const record: MateRecord = {
      tool: TOOL,
      mode,
      complete: true,
      target,
      createdAt,
      committed,
      source,
      repairs,
      decisions: [],
    };
    return JSON.stringify(record, null, 2);
  };
  const saveFirst = (repairs: MateRepair[]) => {
    save(path, recordOf(repairs, false));
    console.log(`This run's file: ${path}`);
  };
  const show = (repairs: readonly MateRepair[]) => {
    for (const { streamId, title, added, removed, after } of repairs) {
      const people = [...removed.map((id) => `-${id}`), ...added.map((id) => `+${id}`)];
      console.log(`  ${streamId} ${people.join(' ')} → ${after.kind}  "${title}"`);
    }
  };

  if (mode === 'apply') {
    const written = await withClient(url, (client) =>
      applyPlan(client, plan.repairs, vetoes, saveFirst),
    );
    show(written);
    if (written.length === 0) {
      console.log('Nothing is left to change. Nothing was written.');
      return 0;
    }
    writeFileSync(path, recordOf(written, true));
    console.log(`Changed ${written.length} video(s). To undo it: --revert ${path}`);
    return 0;
  }

  const { reverts, skipped } = await withClient(url, (client) =>
    revertRun(client, plan.repairs, options.write, saveFirst),
  );
  show(reverts);
  for (const id of skipped) console.log(`  left alone, changed since: ${id}`);
  if (!options.write || reverts.length === 0) {
    console.log(`${reverts.length} video(s) to put back. Nothing was written.`);
    if (reverts.length > 0) console.log('Add --write to put them back.');
    return 0;
  }
  writeFileSync(path, recordOf(reverts, true));
  console.log(`Put back ${reverts.length} video(s).`);
  return 0;
}

/** Connection errors name the database host. This output gets shared, so take it out. */
let hostName = '';
const withoutHost = (text: string): string =>
  (hostName ? text.replaceAll(hostName, '<database host>') : text).replace(
    /\b\d{1,3}(?:\.\d{1,3}){3}\b/g,
    '<address>',
  );

async function main(): Promise<number> {
  const options = readOptions(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  const url = urlFromEnvFile(options.env, true);
  hostName = URL.canParse(url) ? new URL(url).hostname : '';
  const writes = options.apply !== undefined || options.write;
  console.log(
    `Database: the ${isLocalHost(url) ? 'local' : 'REMOTE'} one in ${options.env}  ` +
      `[${writes ? 'WRITES' : 'read-only'}]`,
  );
  return options.apply !== undefined || options.revert !== undefined
    ? applyOrRevert(options, url)
    : countOrPreview(options, url);
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    const text = error instanceof Error ? error.message || error.name : String(error);
    console.error('Repair failed:', withoutHost(text));
    process.exit(1);
  });
