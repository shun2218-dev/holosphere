/**
 * What `repair-phantom-mates.ts` (#336) checks before it connects to anything, and how it
 * shows errors. It is here so that tests can import it without running the script.
 */
import { parseArgs } from 'node:util';

import {
  applyVetoes,
  fingerprint,
  type MateRecord,
  type MateRepair,
  parseMateRecord,
  parseVetoes,
} from './_repair-phantom-mates';
import type { Selection } from './_repair-phantom-mates-run';

export const HELP = `Take out generation-mates who were wrongly saved as participants (#336).

  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] [selection]
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] [selection] --preview
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] [selection] --measure
  npx tsx src/scripts/repair-phantom-mates.ts --score <plan file> --labels <file> [--labels <file> …]
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --preview-list <file>
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --apply <plan file> \\
    --number <plan number> [--veto <file>]
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --revert <apply file> [--write]

  --env <file>        Env file with POSTGRES_URL (POSTGRES_URL_NON_POOLING is preferred),
                      and YOUTUBE_API_KEY and GEMINI_API_KEY for --preview
                      (default .env.local).
  --talent <id>       Look at videos of others that have this talent as a participant
                      (default tsukumo-sana).
  --from <date>       Only videos from this day on, in Japan time (default 2022-08-01).
  --to <date>         Only videos up to and including this day, in Japan time (default: no end).
  --measure           Only read the database, and write three tables to label by hand: likely
                      real collabs, a random sample of all, and one of those that a preview
                      could still remove. Also counts by host.
  --seed <text>       With --measure: other random samples (default 336).
  --sample <n>        With --measure: the size of each random sample (default 100).
  --score <file>      Compare this plan file with labelled tables. Reads only those files.
  --labels <file>     With --score: a table, with real, wrong or unclear as labels. Give it
                      once for each table.
  --preview           Ask YouTube and Gemini. Without it, only counts.
  --preview-list <file>
                      Plan to take only tsukumo-sana off the videos in this file, which the
                      owner checked: one video id a line, "#" starts a comment. Only for
                      videos of others after she graduated. Asks neither YouTube nor Gemini.
  --max-youtube <n>   Send at most n requests to YouTube, 1 unit each (default 50).
  --max-gemini <n>    Send at most n requests to Gemini, retries included (default 1000).
  --apply <file>      Write the changes in this plan file, which the owner approved.
  --number <id>       With --apply, and required: the number at the top of the list the
                      owner read. It must be the one of the plan file.
  --veto <file>       With --apply: who stays. Each line is a video id, or a video id and
                      a talent id. "#" starts a comment. It can't be empty.
  --revert <file>     Undo the run that left this file. Only shows what it would do.
  --write             With --revert: actually write.
  --help              Show this help.
`;

/** A real day, written "YYYY-MM-DD". */
function isDay(text: string): boolean {
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text;
}

export function readOptions(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      env: { type: 'string', default: '.env.local' },
      talent: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      measure: { type: 'boolean', default: false },
      seed: { type: 'string' },
      sample: { type: 'string' },
      score: { type: 'string' },
      labels: { type: 'string', multiple: true },
      preview: { type: 'boolean', default: false },
      'preview-list': { type: 'string' },
      'max-youtube': { type: 'string' },
      'max-gemini': { type: 'string' },
      apply: { type: 'string' },
      number: { type: 'string' },
      veto: { type: 'string' },
      revert: { type: 'string' },
      write: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  // An empty value is usually an unset shell variable. Ignoring it could drop the veto.
  for (const [name, value] of Object.entries(values)) {
    const texts = Array.isArray(value) ? value : [value];
    if (texts.some((text) => typeof text === 'string' && text.trim() === '')) {
      throw new Error(`--${name} is empty.`);
    }
  }
  const files = [values['preview-list'], values.apply, values.revert, values.score];
  const modes = [values.preview, values.measure, ...files.map((file) => file !== undefined)];
  if (modes.filter(Boolean).length > 1) {
    throw new Error(
      'Use only one of --preview, --measure, --score, --preview-list, --apply and --revert.',
    );
  }
  if (values.write && values.revert === undefined) {
    throw new Error('--write only goes with --revert.');
  }
  if (values.veto !== undefined && values.apply === undefined) {
    throw new Error('--veto only goes with --apply.');
  }
  if (values.number !== undefined && values.apply === undefined) {
    throw new Error('--number only goes with --apply.');
  }
  if (values.apply !== undefined && values.number === undefined) {
    throw new Error(
      '--apply needs --number <plan number>: the one at the top of the list that the owner read.',
    );
  }
  if ((values.labels === undefined) !== (values.score === undefined)) {
    throw new Error('--score and --labels only go together.');
  }
  if (!values.measure && (values.seed !== undefined || values.sample !== undefined)) {
    throw new Error('--seed and --sample only go with --measure.');
  }
  const filed = files.some((file) => file !== undefined);
  if (filed && [values.talent, values.from, values.to].some((value) => value !== undefined)) {
    throw new Error(
      '--talent, --from and --to do not go with a file: the file has the videos, and a list is only for tsukumo-sana.',
    );
  }
  const from = values.from ?? '2022-08-01';
  const { to } = values;
  if (!isDay(from)) throw new Error('--from must be a date like 2022-08-01.');
  if (to !== undefined && !isDay(to)) throw new Error('--to must be a date like 2022-08-01.');
  if (to !== undefined && to < from) {
    throw new Error(`--to is before --from (${from}${values.from ? '' : ', the default'}).`);
  }
  const limit = (name: 'max-youtube' | 'max-gemini' | 'sample', fallback: number): number => {
    const value = values[name] ?? String(fallback);
    if (!/^\d+$/.test(value)) throw new Error(`--${name} must be a whole number.`);
    return Number(value);
  };
  const sampleSize = limit('sample', 100);
  if (sampleSize === 0) throw new Error('--sample must be at least 1.');
  return {
    ...values,
    seed: values.seed ?? '336',
    sampleSize,
    selection: {
      talentId: values.talent ?? 'tsukumo-sana',
      from,
      ...(to !== undefined && { to }),
    } satisfies Selection,
    maxYoutube: limit('max-youtube', 50),
    maxGemini: limit('max-gemini', 1000),
  };
}

export type Options = ReturnType<typeof readOptions>;

/** Settings in a Postgres URL that win over the rest of it, or choose another schema. */
const ROUTING = ['port', 'user', 'database', 'dbname', 'db', 'options'];

function parseUrl(url: string): URL {
  if (!URL.canParse(url)) throw new Error('The database URL in the env file is not valid.');
  const parsed = new URL(url);
  // It would win over the address, which the "local or REMOTE" line is about.
  if (parsed.searchParams.has('host') || parsed.searchParams.has('hostaddr')) {
    throw new Error('Put the host in the address of the database URL, not in its settings.');
  }
  return parsed;
}

/** Tells one database from another. Only a fingerprint: the files get shared. */
export function targetOf(url: string): string {
  const { hostname, port, pathname, username, searchParams } = parseUrl(url);
  const settings = ROUTING.map((name) => searchParams.getAll(name));
  return fingerprint(JSON.stringify([hostname, port || '5432', pathname, username, settings]));
}

/** The selected days, for the owner's list and the tables to label. */
export const windowLabel = ({ from, to }: Selection): string =>
  to === undefined ? `${from}以降` : `${from}から${to}まで`;

const inShell = (word: string): string =>
  /^[\w./:@%+=,-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;

/**
 * How a preview ends. The number isn't in it, nor anywhere else on the screen: it proves
 * that someone opened the list only when it can't be copied from here.
 */
export const applyHint = (env: string, planPath: string): string =>
  'Nothing was written. Once the owner approves the list, run this with the number that is ' +
  'at the top of that list:\n\n' +
  `  npx tsx src/scripts/repair-phantom-mates.ts --env ${inShell(env)} ` +
  `--apply ${inShell(planPath)} --number PLAN_NUMBER\n\n` +
  'If someone on it must stay, add: --veto <file>';

/** The plan and what is left of it after the vetoes, or an error. Reads only local files. */
export function approvedChanges(
  options: Pick<Options, 'apply' | 'veto' | 'number'>,
  target: string,
  readFile: (path: string) => string,
): { plan: MateRecord; repairs: MateRepair[] } {
  if (!options.apply) throw new Error('--apply needs a plan file.');
  const plan = parseMateRecord(readFile(options.apply), 'preview', target);
  // The right number isn't shown: copied from here, it would no longer prove anything.
  if (plan.id !== options.number) {
    throw new Error(
      '--number is not the number of this plan file, so nothing was written. Use the number ' +
        'at the top of the list that the owner read, and the plan file that came with it.',
    );
  }
  if (options.veto === undefined) return { plan, repairs: plan.repairs };
  const vetoes = options.veto === '' ? [] : parseVetoes(readFile(options.veto));
  if (vetoes.length === 0) {
    throw new Error('The veto list has nobody in it. Leave out --veto if nobody must stay.');
  }
  return { plan, repairs: applyVetoes(plan.repairs, vetoes) };
}

/**
 * An error as it may be shown. People share this output, and errors from outside can name
 * the database's address or quote a response. So those only show their code; the messages
 * we show in full are our own, and Node's about options and files.
 */
export function safeError(error: unknown, url = ''): string {
  if (!(error instanceof Error)) return 'unknown error';
  const { code } = error as { code?: unknown };
  if (typeof code === 'string' && !/^(?:ERR_PARSE_ARGS_|ENOENT$|EEXIST$|EACCES$)/.test(code)) {
    return `${error.name} (${code})`;
  }
  let text = error.message;
  if (URL.canParse(url)) {
    const { hostname } = new URL(url);
    if (hostname) text = text.replaceAll(hostname, '<address>');
  }
  return text
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<address>')
    .replace(/(?:[\da-f]{0,4}:){2,7}[\da-f]{0,4}/gi, (found) =>
      // A time like 18:38:00 has too few parts for an address.
      /^(?:[01]?\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(found) ? found : '<address>',
    );
}

/** The clients' warnings end with " — ", the URL and the response body. Show none of it. */
export const safeWarning = (line: string): string => line.split(' — ', 1)[0];
