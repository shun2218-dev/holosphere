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
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --preview-list <file>
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --apply <plan file> [--veto <file>]
  npx tsx src/scripts/repair-phantom-mates.ts [--env <file>] --revert <apply file> [--write]

  --env <file>        Env file with POSTGRES_URL (POSTGRES_URL_NON_POOLING is preferred),
                      and YOUTUBE_API_KEY and GEMINI_API_KEY for --preview
                      (default .env.local).
  --talent <id>       Look at videos of others that have this talent as a participant
                      (default tsukumo-sana).
  --from <date>       Only videos from this day on, in Japan time (default 2022-08-01).
  --preview           Ask YouTube and Gemini. Without it, only counts.
  --preview-list <file>
                      Plan to take only tsukumo-sana off the videos in this file, which the
                      owner checked: one video id a line, "#" starts a comment. Only for
                      videos of others after she graduated. Asks neither YouTube nor Gemini.
  --max-youtube <n>   Send at most n requests to YouTube, 1 unit each (default 50).
  --max-gemini <n>    Send at most n requests to Gemini, retries included (default 1000).
  --apply <file>      Write the changes in this plan file, which the owner approved.
  --veto <file>       With --apply: who stays. Each line is a video id, or a video id and
                      a talent id. "#" starts a comment. It can't be empty.
  --revert <file>     Undo the run that left this file. Only shows what it would do.
  --write             With --revert: actually write.
  --help              Show this help.
`;

export function readOptions(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      env: { type: 'string', default: '.env.local' },
      talent: { type: 'string' },
      from: { type: 'string' },
      preview: { type: 'boolean', default: false },
      'preview-list': { type: 'string' },
      'max-youtube': { type: 'string' },
      'max-gemini': { type: 'string' },
      apply: { type: 'string' },
      veto: { type: 'string' },
      revert: { type: 'string' },
      write: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  // An empty value is usually an unset shell variable. Ignoring it could drop the veto.
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === 'string' && value.trim() === '') throw new Error(`--${name} is empty.`);
  }
  const files = [values['preview-list'], values.apply, values.revert];
  const modes = [values.preview, ...files.map((file) => file !== undefined)];
  if (modes.filter(Boolean).length > 1) {
    throw new Error('Use only one of --preview, --preview-list, --apply and --revert.');
  }
  if (values.write && values.revert === undefined) {
    throw new Error('--write only goes with --revert.');
  }
  if (values.veto !== undefined && values.apply === undefined) {
    throw new Error('--veto only goes with --apply.');
  }
  const filed = files.some((file) => file !== undefined);
  if (filed && (values.talent !== undefined || values.from !== undefined)) {
    throw new Error(
      '--talent and --from do not go with a file: the file has the videos, and a list is only for tsukumo-sana.',
    );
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

/** The plan and what is left of it after the vetoes, or an error. Reads only local files. */
export function approvedChanges(
  options: Pick<Options, 'apply' | 'veto'>,
  target: string,
  readFile: (path: string) => string,
): { plan: MateRecord; repairs: MateRepair[] } {
  if (!options.apply) throw new Error('--apply needs a plan file.');
  const plan = parseMateRecord(readFile(options.apply), 'preview', target);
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
