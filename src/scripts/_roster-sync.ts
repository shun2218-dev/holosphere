/**
 * Pure logic for `sync-roster.ts` (#365): compares the roster with the `talents`
 * table, and builds the SQL that writes and undoes only what the operator chose.
 * `_roster-sync-run.ts` chooses the database and runs the SQL.
 */
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { escapeLiteral } from 'pg';

import type { Talent } from '@/domain/types';

/** Every column of `talents` except `id`. All of them are compared. */
export const COLUMNS = [
  'name',
  'name_jp',
  'generation',
  'debut_date',
  'birthday',
  'color',
  'youtube_channel_id',
] as const;
export type Column = (typeof COLUMNS)[number];

/** The only columns `--columns` accepts. Differences in the others are only shown. */
export const UPDATABLE_COLUMNS = ['color', 'name', 'name_jp'] as const satisfies readonly Column[];

/** A row of `talents`, with every value as text. */
export type Row = { id: string } & Record<Column, string | null>;

export interface Change {
  column: Column;
  current: string | null;
  next: string | null;
}
export interface Update {
  id: string;
  changes: Change[];
}

export interface Diff {
  /** Talents in both, with at least one column that differs. */
  updates: Update[];
  /** In the roster, but not in the database. */
  missing: Row[];
  /** In the database, but not in the roster. They are never changed. */
  extra: string[];
}

/** Exactly what would be written. */
export interface Plan {
  updates: Update[];
  inserts: Row[];
}

export interface Options {
  env: string;
  remote: boolean;
  columns: Column[];
  insert: string[];
  apply: boolean;
  plan: string | null;
}

export interface Statement {
  text: string;
  values: (string | null)[];
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function rosterRow(talent: Talent): Row {
  return {
    id: talent.id,
    name: talent.name,
    name_jp: talent.nameJp ?? null,
    generation: talent.generation,
    debut_date: talent.debutDate,
    birthday: talent.birthday,
    color: talent.color,
    youtube_channel_id: talent.youtubeChannelId ?? null,
  };
}

function parseList(flag: string, value: string | undefined, allowed: readonly string[]): string[] {
  if (value === undefined) return [];
  const items = value.split(',').map((item) => item.trim());
  for (const item of items) {
    if (!allowed.includes(item)) throw new Error(`${flag}: unknown value ${JSON.stringify(item)}`);
  }
  if (new Set(items).size !== items.length) throw new Error(`${flag}: a value is repeated`);
  return items;
}

/** Throws for anything unknown, missing or contradictory, before any connection. */
export function parseOptions(args: string[], rosterIds: readonly string[]): Options {
  const { values } = parseArgs({
    args,
    strict: true,
    allowPositionals: false,
    options: {
      env: { type: 'string' },
      remote: { type: 'boolean', default: false },
      columns: { type: 'string' },
      insert: { type: 'string' },
      apply: { type: 'boolean', default: false },
      plan: { type: 'string' },
    },
  });
  if (!values.env) throw new Error('--env <file> is required. There is no default database.');
  const options: Options = {
    env: values.env,
    remote: values.remote,
    columns: parseList('--columns', values.columns, UPDATABLE_COLUMNS) as Column[],
    insert: parseList('--insert', values.insert, rosterIds),
    apply: values.apply,
    plan: values.plan ?? null,
  };
  if (options.apply && options.columns.length + options.insert.length === 0) {
    throw new Error('--apply needs --columns, --insert or both.');
  }
  if (options.apply && !options.plan) {
    throw new Error('--apply needs --plan <id>, from the dry run you reviewed.');
  }
  if (!options.apply && options.plan) throw new Error('--plan is only used with --apply.');
  return options;
}

export function diffRoster(roster: readonly Row[], database: readonly Row[]): Diff {
  const current = new Map(database.map((row) => [row.id, row]));
  const rosterIds = new Set(roster.map((row) => row.id));
  if (rosterIds.size !== roster.length) throw new Error('The roster has the same ID twice.');

  const updates: Update[] = [];
  const missing: Row[] = [];
  for (const next of [...roster].sort(byId)) {
    const row = current.get(next.id);
    if (!row) {
      missing.push(next);
      continue;
    }
    const changes = COLUMNS.filter((column) => row[column] !== next[column]).map((column) => ({
      column,
      current: row[column],
      next: next[column],
    }));
    if (changes.length > 0) updates.push({ id: next.id, changes });
  }
  const extra = database
    .map((row) => row.id)
    .filter((id) => !rosterIds.has(id))
    .sort();
  return { updates, missing, extra };
}

/**
 * Keeps only the chosen columns and new talents. A chosen talent who is already in
 * the database isn't written, so running the same command again is safe.
 */
export function choosePlan(diff: Diff, choice: Pick<Options, 'columns' | 'insert'>): Plan {
  return {
    updates: diff.updates
      .map(({ id, changes }) => ({
        id,
        changes: changes.filter(({ column }) => choice.columns.includes(column)),
      }))
      .filter(({ changes }) => changes.length > 0),
    inserts: diff.missing.filter(({ id }) => choice.insert.includes(id)),
  };
}

export const isEmpty = (plan: Plan) => plan.updates.length + plan.inserts.length === 0;

/**
 * Changes when the target or anything that would be written changes, including
 * the current values. `--apply` only runs the plan whose ID it was given.
 */
export function planId(target: string, plan: Plan): string {
  return createHash('sha256')
    .update(JSON.stringify([target, plan]))
    .digest('hex')
    .slice(0, 12);
}

export const SELECT_TALENTS = `SELECT id, ${COLUMNS.map(
  (column) => `${column}::text AS ${column}`,
).join(', ')} FROM public.talents ORDER BY id`;

/** Changes nothing if any of the values has changed since the plan was made. */
export function updateStatement({ id, changes }: Update): Statement {
  const set = changes.map(({ column }, i) => `${column} = $${i + 2}`);
  const unchanged = changes.map(
    ({ column }, i) => `${column} IS NOT DISTINCT FROM $${i + 2 + changes.length}`,
  );
  return {
    text: `UPDATE public.talents SET ${set.join(', ')} WHERE id = $1 AND ${unchanged.join(' AND ')}`,
    values: [id, ...changes.map(({ next }) => next), ...changes.map(({ current }) => current)],
  };
}

export function insertStatement(row: Row): Statement {
  const params = ['id', ...COLUMNS].map((_, i) => `$${i + 1}`);
  return {
    text: `INSERT INTO public.talents (id, ${COLUMNS.join(', ')}) VALUES (${params.join(', ')})`,
    values: [row.id, ...COLUMNS.map((column) => row[column])],
  };
}

/** Run inside a transaction. Throws if a row wasn't written, so roll back then. */
export async function writePlan(
  query: (text: string, values: (string | null)[]) => Promise<{ rowCount: number | null }>,
  plan: Plan,
): Promise<void> {
  const writes = [
    ...plan.updates.map((update) => ({ id: update.id, ...updateStatement(update) })),
    ...plan.inserts.map((row) => ({ id: row.id, ...insertStatement(row) })),
  ];
  for (const { id, text, values } of writes) {
    const { rowCount } = await query(text, values);
    if (rowCount !== 1) {
      throw new Error(`${id}: expected to write 1 row, not ${rowCount}. It may have just changed.`);
    }
  }
}

const literal = (value: string | null) => (value === null ? 'NULL' : escapeLiteral(value).trim());
const same = (column: string, value: string | null) =>
  `${column} IS NOT DISTINCT FROM ${literal(value)}`;
const stopUnlessFound = (id: string, done: string) =>
  `  IF NOT FOUND THEN RAISE EXCEPTION USING MESSAGE = ${literal(
    `${id} has changed since the sync. Nothing was ${done}.`,
  )}; END IF;`;

/** A `DO` block is one statement: it does everything, or nothing after an error. */
function doBlock(declare: string[], body: string[]): string {
  const text = [...declare, 'BEGIN', ...body, 'END'].join('\n');
  let tag = '$undo$';
  for (let n = 1; text.includes(tag); n += 1) tag = `$undo${n}$`;
  return `DO ${tag}\n${text}\n${tag};`;
}

/**
 * SQL that undoes exactly this plan: one block for the updates, one for the
 * inserts. Each does nothing at all if any of its rows has changed since.
 *
 * Deleting a talent also deletes everything that points at them, such as their
 * streams (`ON DELETE CASCADE`). So the insert block stops if anything does. It
 * finds the tables from the foreign keys when it runs, which covers tables added
 * later. It can only check keys to exactly `id`, so any other key to `talents`
 * stops it too, even one without rows.
 *
 * Two locks keep that check true until the end. The table lock waits for a
 * migration that is adding a foreign key, and holds back new ones. It doesn't hold
 * back new rows in other tables, so `FOR UPDATE` does that. If any lock takes over
 * 10 seconds, the block stops without deleting anything.
 */
export function undoSql({ updates, inserts }: Plan): string[] {
  const blocks: string[] = [];
  if (updates.length > 0) {
    blocks.push(
      doBlock(
        [],
        updates.flatMap(({ id, changes }) => {
          const set = changes.map(({ column, current }) => `${column} = ${literal(current)}`);
          const unchanged = changes.map(({ column, next }) => same(column, next));
          return [
            `  UPDATE public.talents SET ${set.join(', ')} WHERE ${[`id = ${literal(id)}`, ...unchanged].join(' AND ')};`,
            stopUnlessFound(id, 'undone'),
          ];
        }),
      ),
    );
  }
  if (inserts.length > 0) {
    blocks.push(
      doBlock(
        [
          'DECLARE',
          `  ids CONSTANT text[] := ARRAY[${inserts.map(({ id }) => literal(id)).join(', ')}];`,
          '  id_key CONSTANT smallint[] := ARRAY(',
          "    SELECT attnum FROM pg_attribute WHERE attrelid = 'public.talents'::regclass AND attname = 'id'",
          '  );',
          '  ref record;',
          '  used boolean;',
        ],
        [
          '  -- In other modes, the check below could miss rows that were just added.',
          "  IF current_setting('transaction_isolation') <> 'read committed' THEN",
          "    RAISE EXCEPTION 'Run this in READ COMMITTED. Nothing was deleted.';",
          '  END IF;',
          "  SET LOCAL lock_timeout = '10s';",
          '  LOCK TABLE public.talents IN SHARE ROW EXCLUSIVE MODE;',
          '  PERFORM 1 FROM public.talents WHERE id = ANY (ids) ORDER BY id FOR UPDATE;',
          '  FOR ref IN',
          '    SELECT c.conrelid::regclass AS tbl, a.attname AS col, c.confkey',
          '    FROM pg_constraint c',
          '    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)',
          "    WHERE c.contype = 'f' AND c.confrelid = 'public.talents'::regclass",
          '  LOOP',
          '    IF ref.confkey IS DISTINCT FROM id_key THEN',
          "      RAISE EXCEPTION '% has a foreign key to talents that is not only to id. Nothing was deleted.', ref.tbl;",
          '    END IF;',
          "    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = ANY ($1))', ref.tbl, ref.col)",
          '      INTO used USING ids;',
          '    IF used THEN',
          "      RAISE EXCEPTION '% has rows for these talents. Nothing was deleted.', ref.tbl;",
          '    END IF;',
          '  END LOOP;',
          ...inserts.flatMap((row) => [
            `  DELETE FROM public.talents WHERE ${[
              `id = ${literal(row.id)}`,
              ...COLUMNS.map((column) => same(column, row[column])),
            ].join(' AND ')};`,
            stopUnlessFound(row.id, 'deleted'),
          ]),
        ],
      ),
    );
  }
  return blocks;
}
