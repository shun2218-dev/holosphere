/**
 * Take out generation-mates who were saved as participants of a video only because their
 * profile links are in its description (#336). It never adds anyone. The rules are in
 * `_repair-phantom-mates.ts`.
 *
 *   1. No option: counts the videos and shows what a preview would use. It reads the
 *      database, and asks neither YouTube nor Gemini.
 *   2. `--preview`: asks both, and writes a plan file and a list for the owner.
 *   3. The owner reads the list, and writes what must stay in a veto file.
 *   4. `--apply <plan file> --number <its number> [--veto <file>]` makes exactly the
 *      changes that are left. The number is at the top of the list the owner read.
 *   5. `--revert <apply file>` undoes them, if ever needed.
 *
 * `--measure` writes tables to label by hand, from the database alone, and `--score` tells
 * how a plan does against them. The latter doesn't even connect.
 *
 * `--preview-list <file>` makes the plan of step 2 from the owner's own list of videos
 * instead, for Tsukumo Sana alone. It only reads the database.
 *
 * SAFETY:
 *   - Only `--apply`, and `--revert` with `--write`, can write. Every other run is in a
 *     transaction that Postgres keeps read-only.
 *   - Whatever is missing, private, blocked, failed or unclear stays as it is.
 *   - `--max-youtube` and `--max-gemini` count every request, retries too. At a limit or
 *     a spent quota the preview stops, and its file is marked and can't be applied.
 *   - `--apply` asks nobody again. It locks the videos and writes nothing if any of them
 *     changed since the preview. All writes are in ONE transaction.
 *   - Every run that writes leaves its file first, with the values before and after, and
 *     never touches it again. `--revert` only acts on rows which that run wrote last.
 *   - The database host is neither shown nor saved: people share this output.
 *
 * The pages' nightly numbers follow with the next `refresh-analytics.ts` run.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { Pool } from 'pg';

import { extractStreamMetadata, GeminiCallBudget } from '@/ingestion/extract';
import { fetchVideoDetailsBatch, YouTubeCallBudget } from '@/ingestion/youtube';

import { isLocalHost, urlFromEnvFile } from './_db-env';
import { AFTER_GRADUATION } from './_phantom-mate-names';
import {
  entriesOf,
  likelyReal,
  measureReport,
  mergeLabels,
  openSample,
  parseLabels,
  randomSample,
  sampleTable,
  scorePlan,
  scoreReport,
} from './_phantom-mate-sample';
import {
  countDetails,
  countReasons,
  decideFromList,
  isFromList,
  listReport,
  type MateRepair,
  newRecord,
  ownerList,
  parseMateRecord,
  parseVideoList,
  planMateRepairs,
  REASONS,
} from './_repair-phantom-mates';
import {
  applyHint,
  approvedChanges,
  HELP,
  type Options,
  readOptions,
  safeError,
  safeWarning,
  targetOf,
  windowLabel,
} from './_repair-phantom-mates-cli';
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

const readText = (path: string): string => readFileSync(path, 'utf8');
const createdNow = () => new Date().toISOString();

/** `phantom-mates-*` is in .gitignore. The time and process id keep runs apart. */
const fileName = (label: string, createdAt: string, extension: 'json' | 'txt' | 'tsv'): string =>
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

/** One text for the talent and the days, to compare a plan with the labelled tables. */
const windowOf = (selection: Selection): string =>
  `${selection.talentId} ${windowLabel(selection)}`;

async function countOrPreview(options: Options, url: string): Promise<number> {
  const { selection, maxYoutube, maxGemini, env } = options;
  const { streams, roster, tables, ownVideos } = await withClient(url, (client) =>
    readSelection(client, selection),
  );
  const cost = estimate(streams, roster, ownVideos);
  const { from, to } = selection;
  const days = to === undefined ? `since ${from}` : `from ${from} to ${to}`;
  console.log(
    `${cost.videos} video(s) ${days} have ${selection.talentId} but another host. ` +
      `${cost.withMates} have a generation-mate of their host: ${cost.people} people to check.`,
  );
  console.log(
    `A preview uses about ${cost.youtubeUnits} YouTube unit(s) and at most ` +
      `${cost.geminiRequests} Gemini request(s), without retries ` +
      `(limits: ${maxYoutube} and ${maxGemini}).`,
  );
  if (cost.youtubeUnits > maxYoutube || cost.geminiRequests > maxGemini) {
    console.log(
      'A limit may stop the preview, and then nothing of it can be applied. Raise that limit.',
    );
  }
  if (options.measure) {
    const createdAt = createdNow();
    const entries = entriesOf(streams, roster, ownVideos);
    const real = likelyReal(entries);
    const random = randomSample(entries, options.sampleSize, options.seed);
    const open = openSample(entries, options.sampleSize, options.seed);
    const report = [
      `対象: ${windowLabel(selection)}に、${selection.talentId} が参加者として登録された、ほかの人の動画`,
      `プレビューの Gemini の回数: 多くて${cost.geminiRequests}回（再試行は別）`,
      ...measureReport(entries, roster),
      `無作為の見本: 全体から ${random.length}件、まだ決まらないものから ${open.length}件（--seed ${options.seed} --sample ${options.sampleSize}）`,
    ];
    const window = windowOf(selection);
    const paths = {
      real: fileName('measure-overlap', createdAt, 'tsv'),
      random: fileName('measure-random', createdAt, 'tsv'),
      open: fileName('measure-open', createdAt, 'tsv'),
      counts: fileName('measure', createdAt, 'txt'),
    };
    save(paths.real, sampleTable('overlap', real, roster, window));
    save(paths.random, sampleTable('random', random, roster, window));
    save(paths.open, sampleTable('open', open, roster, window));
    save(paths.counts, `${report.join('\n')}\n`);
    console.log(
      `\n${report.join('\n')}\n\nLikely real collabs (${real.length}): ${paths.real}\n` +
        `Random sample (${random.length}):       ${paths.random}\n` +
        `Random, still open (${open.length}):  ${paths.open}\n` +
        `These counts:              ${paths.counts}\n` +
        'Neither YouTube nor Gemini was asked. Nothing was written to the database. ' +
        'Label with real, wrong or unclear, then: --score <plan file> --labels <file> [--labels <file> …]',
    );
    return 0;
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

  const { decisions, links, stopped } = await preview({
    streams,
    roster,
    ownVideos,
    fetchBatch: (ids) => fetchVideoDetailsBatch(ids, youtubeKey, { budget: youtube }),
    // `stopOnBlock`: else a blocked prompt is sent again without the description, and that
    // answer says nothing about it. `strictParticipants`: else an entry in a wrong form is
    // dropped, and whoever it named looks left out.
    ask: async (video, hostId) => {
      const { participantIds } = await extractStreamMetadata(video, hostId, names, {
        apiKey: geminiKey,
        model,
        budget: gemini,
        stopOnBlock: true,
        strictParticipants: true,
      });
      return participantIds;
    },
    log: console.log,
  });

  const createdAt = createdNow();
  const complete = stopped === null;
  const record = newRecord({
    mode: 'preview',
    complete,
    target: targetOf(url),
    tables,
    createdAt,
    transaction: null,
    source: null,
    window: windowOf(selection),
    repairs: planMateRepairs(streams, decisions, links),
    decisions,
  });
  const label = complete ? 'plan' : 'PARTIAL-not-for-apply';
  const planPath = fileName(label, createdAt, 'json');
  const listPath = fileName(label, createdAt, 'txt');
  const usage = usageLines(youtube, gemini);
  save(planPath, JSON.stringify(record, null, 2));
  save(
    listPath,
    ownerList(record, roster, [
      `対象: ${windowLabel(selection)}に、${selection.talentId} が参加者として登録された、ほかの人の動画`,
      `モデル: ${model}`,
      ...usage,
    ]),
  );

  console.log(usage.join('\n'));
  for (const [reason, count] of countReasons(decisions)) {
    console.log(`  ${count} × [${REASONS[reason].outcome}] ${REASONS[reason].text}`);
    for (const [detail, n] of countDetails(decisions, reason))
      console.log(`      ${n} × ${detail}`);
  }
  console.log(`\nThe list to read: ${listPath}\nThe plan file:    ${planPath}`);
  if (!complete) {
    console.log(`It stopped before the end, and this file can't be applied. ${stopped}`);
    return 1;
  }
  console.log(applyHint(env, planPath));
  return 0;
}

/** The same plan and list as a preview, from the owner's own list of videos. */
async function previewList(path: string, url: string, env: string): Promise<number> {
  const ids = parseVideoList(readText(path));
  const { talentId, lastDay } = AFTER_GRADUATION;
  // From the last day itself: `decideFromList` leaves out what is too early.
  const { streams, roster, tables } = await withClient(url, (client) =>
    readSelection(client, { talentId, from: lastDay, listed: ids }),
  );
  const result = decideFromList(ids, streams);
  const { decisions } = result;
  const createdAt = createdNow();
  const record = newRecord({
    mode: 'preview',
    complete: true,
    target: targetOf(url),
    tables,
    createdAt,
    transaction: null,
    source: path,
    // YouTube isn't asked, and `--apply` doesn't use the rules for this plan.
    repairs: planMateRepairs(streams, decisions, new Map()),
    decisions,
  });
  const planPath = fileName('plan', createdAt, 'json');
  const listPath = fileName('plan', createdAt, 'txt');
  const count = `オーナーの一覧: ${ids.length}本。計画に入れた動画 ${decisions.length}本、入れなかった動画 ${result.leftOut.length}本`;
  const report = listReport(result, roster);
  save(planPath, JSON.stringify(record, null, 2));
  save(listPath, ownerList(record, roster, [count], [...report, '']));
  console.log([count, '', ...report].join('\n'));
  console.log(
    `\nThe list to read: ${listPath}\nThe plan file:    ${planPath}\n` +
      `Neither YouTube nor Gemini was asked. ${applyHint(env, planPath)}`,
  );
  return 0;
}

const show = (repairs: readonly MateRepair[]): void => {
  for (const { streamId, title, added, removed, after } of repairs) {
    const people = [...removed.map((id) => `-${id}`), ...added.map((id) => `+${id}`)];
    console.log(`  ${streamId} ${people.join(' ')} → ${after.kind}  "${title}"`);
  }
};

/** Saves the run's file before its first write. Nothing changes that file afterwards. */
function journal(mode: 'apply' | 'revert', url: string, source: string, tables: string) {
  const createdAt = createdNow();
  const path = fileName(mode, createdAt, 'json');
  const saveFirst = (repairs: MateRepair[], transaction: string): void => {
    const record = newRecord({
      mode,
      complete: true,
      target: targetOf(url),
      tables,
      createdAt,
      transaction,
      source,
      repairs,
      decisions: [],
    });
    save(path, JSON.stringify(record, null, 2));
    console.log(`This run's file: ${path}`);
  };
  return { path, saveFirst };
}

// In both, the files are checked before connecting, so that a wrong one never gets near
// the database.

async function apply(options: Options, url: string): Promise<number> {
  const { plan, repairs } = approvedChanges(options, targetOf(url), readText);
  // Without the number, which is only on the owner's list: see `applyHint`.
  console.log(`The plan: ${repairs.length} of ${plan.repairs.length} video(s).`);
  const { path, saveFirst } = journal('apply', url, options.apply as string, plan.tables);
  const written = await withClient(url, (client) =>
    applyPlan(client, repairs, plan.tables, saveFirst, { checkOverlap: !isFromList(plan) }),
  );
  show(written);
  console.log(
    written.length === 0
      ? 'Nothing is left to change. Nothing was written.'
      : `Changed ${written.length} video(s). To undo it: --revert ${path}`,
  );
  return 0;
}

async function revert(options: Options, url: string): Promise<number> {
  const source = options.revert as string;
  const applied = parseMateRecord(readText(source), 'apply', targetOf(url));
  const { saveFirst } = journal('revert', url, source, applied.tables);
  const run = { ...applied, transaction: applied.transaction as string };
  const { reverts, skipped } = await withClient(url, (client) =>
    revertRun(client, run, options.write, saveFirst),
  );
  show(reverts);
  for (const id of skipped)
    console.log(`  left alone, not written by that run or changed since: ${id}`);
  if (options.write && reverts.length > 0) {
    console.log(`Put back ${reverts.length} video(s).`);
  } else {
    console.log(`${reverts.length} video(s) to put back. Nothing was written.`);
    if (reverts.length > 0) console.log('Add --write to put them back.');
  }
  return 0;
}

/** How a plan does against tables that a person labelled. Doesn't connect to anything. */
function score(planPath: string, labelPaths: readonly string[]): number {
  const plan = parseMateRecord(readText(planPath), 'preview', null);
  const labels = mergeLabels(labelPaths.map((path) => parseLabels(readText(path))));
  console.log([`計画: ${planPath}`, ...scoreReport(scorePlan(plan, labels))].join('\n'));
  return 0;
}

let databaseUrl = '';

async function main(): Promise<number> {
  const options = readOptions(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  if (options.score !== undefined) return score(options.score, options.labels ?? []);
  const url = urlFromEnvFile(options.env, true);
  databaseUrl = url;
  targetOf(url); // stops at a URL we can't read
  const writes = options.apply !== undefined || options.write;
  console.log(
    `Database: the ${isLocalHost(url) ? 'local' : 'REMOTE'} one in ${options.env}  ` +
      `[${writes ? 'WRITES' : 'read-only'}]`,
  );
  if (options.apply !== undefined) return apply(options, url);
  if (options.revert !== undefined) return revert(options, url);
  if (options['preview-list'] !== undefined) {
    return previewList(options['preview-list'], url, options.env);
  }
  return countOrPreview(options, url);
}

const warn = console.warn;
console.warn = (line: unknown) => warn(safeWarning(String(line)));

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('Repair failed:', safeError(error, databaseUrl));
    process.exit(1);
  });
