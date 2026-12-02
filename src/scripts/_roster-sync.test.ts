import { getTableColumns } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { talents } from '@/db/schema';

import {
  COLUMNS,
  choosePlan,
  diffRoster,
  insertStatement,
  isEmpty,
  parseOptions,
  planId,
  type Row,
  rosterRow,
  SELECT_TALENTS,
  undoSql,
  updateStatement,
  writePlan,
} from './_roster-sync';

const row = (id: string, patch: Partial<Row> = {}): Row => ({
  id,
  name: id,
  name_jp: null,
  generation: 'gen0',
  debut_date: '2020-01-01',
  birthday: '01-01',
  color: '#000000',
  youtube_channel_id: null,
  ...patch,
});
const IDS = ['a', 'b', 'c'];
const NONE = { columns: [], insert: [] };

describe('rosterRow', () => {
  it('covers every column of the table', () => {
    const columns = Object.values(getTableColumns(talents)).map((column) => column.name);
    expect(['id', ...COLUMNS].sort()).toEqual(columns.sort());
    for (const talent of TALENTS) expect(Object.keys(rosterRow(talent)).sort()).toEqual(columns);
  });

  it('uses NULL for a missing name or channel', () => {
    const azki = TALENTS.find(({ id }) => id === 'azki');
    const mococo = TALENTS.find(({ id }) => id === 'mococo-abyssgard');
    if (!azki || !mococo) throw new Error('not in the roster');
    expect(rosterRow(azki).name_jp).toBeNull();
    expect(rosterRow(mococo).youtube_channel_id).toBeNull();
  });
});

describe('parseOptions', () => {
  it('only reads by default', () => {
    expect(parseOptions(['--env', 'x'], IDS)).toEqual({
      env: 'x',
      remote: false,
      columns: [],
      insert: [],
      apply: false,
      plan: null,
    });
  });

  it('reads a choice and its plan', () => {
    const args = ['--env=x', '--remote', '--columns=color, name_jp', '--insert=a,b'];
    expect(parseOptions([...args, '--apply', '--plan', 'f00'], IDS)).toEqual({
      env: 'x',
      remote: true,
      columns: ['color', 'name_jp'],
      insert: ['a', 'b'],
      apply: true,
      plan: 'f00',
    });
  });

  it.each([
    ['no database', [], /--env/],
    ['a column that may only be shown', ['--env=x', '--columns=generation'], /"generation"/],
    ['an unknown column', ['--env=x', '--columns=color,id'], /"id"/],
    ['an empty list', ['--env=x', '--columns='], /--columns/],
    ['an unknown talent', ['--env=x', '--insert=a,nobody'], /"nobody"/],
    ['a repeated talent', ['--env=x', '--insert=a,a'], /repeated/],
    ['--apply with nothing chosen', ['--env=x', '--apply', '--plan=f00'], /--columns/],
    ['--apply without a plan', ['--env=x', '--columns=color', '--apply'], /--plan/],
    ['a plan without --apply', ['--env=x', '--columns=color', '--plan=f00'], /--apply/],
    ['an unknown option', ['--env=x', '--force'], /--force/],
    ['an extra argument', ['--env=x', 'color'], /color/],
  ])('rejects %s', (_, args, message) => {
    expect(() => parseOptions(args, IDS)).toThrow(message);
  });
});

describe('diffRoster and choosePlan', () => {
  const diff = diffRoster(
    [
      row('c'),
      row('b', { color: '#111111', name: 'B', generation: 'gen1' }),
      row('a', { name_jp: 'あ' }),
      row('same'),
    ],
    [row('a'), row('b'), row('same'), row('z'), row('y')],
  );

  it('shows every difference, and the talents on one side only', () => {
    expect(diff).toEqual({
      updates: [
        { id: 'a', changes: [{ column: 'name_jp', current: null, next: 'あ' }] },
        {
          id: 'b',
          changes: [
            { column: 'name', current: 'b', next: 'B' },
            { column: 'generation', current: 'gen0', next: 'gen1' },
            { column: 'color', current: '#000000', next: '#111111' },
          ],
        },
      ],
      missing: [row('c')],
      extra: ['y', 'z'],
    });
  });

  it('writes nothing that was not chosen', () => {
    expect(isEmpty(choosePlan(diff, NONE))).toBe(true);
    expect(choosePlan(diff, { columns: ['color'], insert: [] })).toEqual({
      updates: [{ id: 'b', changes: [{ column: 'color', current: '#000000', next: '#111111' }] }],
      inserts: [],
    });
    expect(choosePlan(diff, { columns: [], insert: ['c'] })).toEqual({
      updates: [],
      inserts: [row('c')],
    });
  });

  it('has nothing to do when they match, or the talent is already there', () => {
    const none = diffRoster([row('a')], [row('a')]);
    expect(none).toEqual({ updates: [], missing: [], extra: [] });
    expect(isEmpty(choosePlan(none, { columns: ['color'], insert: ['a'] }))).toBe(true);
  });

  it('refuses a roster with the same ID twice', () => {
    expect(() => diffRoster([row('a'), row('a')], [])).toThrow(/twice/);
  });
});

describe('planId', () => {
  const plan = (current: string, next = '#222222') =>
    choosePlan(diffRoster([row('a', { color: next })], [row('a', { color: current })]), {
      columns: ['color'],
      insert: [],
    });

  it('is the same for the same plan', () => {
    expect(planId('db', plan('#111111'))).toBe(planId('db', plan('#111111')));
    expect(planId('db', plan('#111111'))).toMatch(/^[0-9a-f]{12}$/);
  });

  it('changes with the target, the current value, the new value or a new talent', () => {
    const base = plan('#111111');
    const ids = [
      planId('db', base),
      planId('other', base),
      planId('db', plan('#111112')),
      planId('db', plan('#111111', '#333333')),
      planId('db', { ...base, inserts: [row('c')] }),
      planId('db', { ...base, inserts: [row('c', { color: '#444444' })] }),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the SQL that writes', () => {
  it('reads dates and enums as text', () => {
    expect(SELECT_TALENTS).toContain('debut_date::text AS debut_date');
    expect(SELECT_TALENTS).toContain('generation::text AS generation');
  });

  it('updates a row only while it has the values that were shown', () => {
    const changes = [
      { column: 'color' as const, current: '#1', next: '#2' },
      { column: 'name_jp' as const, current: null, next: "o'" },
    ];
    expect(updateStatement({ id: 'a', changes })).toEqual({
      text:
        'UPDATE public.talents SET color = $2, name_jp = $3 WHERE id = $1 AND ' +
        'color IS NOT DISTINCT FROM $4 AND name_jp IS NOT DISTINCT FROM $5',
      values: ['a', '#2', "o'", '#1', null],
    });
  });

  it('keeps every inserted value out of the SQL text', () => {
    const { text, values } = insertStatement(row('a', { name: "x'); DROP" }));
    expect(text).toBe(
      'INSERT INTO public.talents (id, name, name_jp, generation, debut_date, birthday, color, ' +
        'youtube_channel_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    );
    expect(values).toEqual([
      'a',
      "x'); DROP",
      null,
      'gen0',
      '2020-01-01',
      '01-01',
      '#000000',
      null,
    ]);
  });

  it.each([0, 2, null])('stops at the first write that affects %s rows', async (rowCount) => {
    const change = { column: 'color' as const, current: '#1', next: '#2' };
    const plan = {
      updates: ['a', 'b'].map((id) => ({ id, changes: [change] })),
      inserts: [row('c')],
    };
    const query = vi.fn().mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValue({ rowCount });
    await expect(writePlan(query, plan)).rejects.toThrow(/^b: expected to write 1 row/);
    expect(query).toHaveBeenCalledTimes(2);

    const all = vi.fn().mockResolvedValue({ rowCount: 1 });
    await writePlan(all, plan);
    expect(all).toHaveBeenCalledTimes(3);
  });
});

describe('undoSql', () => {
  it('puts back the old values only while a row still has the new ones', () => {
    const changes = [
      { column: 'name' as const, current: "Ina'nis", next: 'a\\b' },
      { column: 'name_jp' as const, current: null, next: '名' },
    ];
    const [sql, ...rest] = undoSql({ updates: [{ id: 'a', changes }], inserts: [] });
    expect(rest).toEqual([]);
    expect(sql).toContain(
      "UPDATE public.talents SET name = 'Ina''nis', name_jp = NULL WHERE id = 'a' AND " +
        "name IS NOT DISTINCT FROM E'a\\\\b' AND name_jp IS NOT DISTINCT FROM '名';\n" +
        "  IF NOT FOUND THEN RAISE EXCEPTION USING MESSAGE = 'a has changed since the sync.",
    );
    expect(sql).not.toContain('DELETE');
  });

  it('never ends its block early, whatever a value contains', () => {
    const changes = [{ column: 'name' as const, current: '$undo$ $undo1$', next: 'x' }];
    const [sql] = undoSql({ updates: [{ id: 'a', changes }], inserts: [] });
    expect(sql.startsWith('DO $undo2$\n')).toBe(true);
    expect(sql.split('$undo2$')).toHaveLength(3);
  });

  it('locks new talents, checks what points at them, and only then deletes them', () => {
    const [sql, ...rest] = undoSql({ updates: [], inserts: [row('a', { name: "o'" }), row('b')] });
    expect(rest).toEqual([]);
    const steps = [
      "ARRAY['a', 'b']",
      "<> 'read committed'",
      "SET LOCAL lock_timeout = '10s';",
      'LOCK TABLE public.talents IN SHARE ROW EXCLUSIVE MODE;',
      'FOR UPDATE;',
      "confrelid = 'public.talents'::regclass",
      // Any key to something other than exactly `id` stops it before anything else.
      'IF ref.confkey IS DISTINCT FROM id_key THEN\n      RAISE EXCEPTION',
      'EXECUTE format(',
      'IF used THEN\n      RAISE EXCEPTION',
      'END LOOP;',
      "DELETE FROM public.talents WHERE id = 'a' AND name IS NOT DISTINCT FROM 'o''' AND",
      "DELETE FROM public.talents WHERE id = 'b' AND",
    ].map((step) => sql.indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((x, y) => x - y));
    expect(sql).toMatch(/id_key CONSTANT smallint\[\] := ARRAY\(\n.* AND attname = 'id'\n/);
    for (const column of COLUMNS) expect(sql).toContain(`${column} IS NOT DISTINCT FROM`);
    expect(sql.match(/IF NOT FOUND THEN RAISE EXCEPTION/g)).toHaveLength(2);
  });

  it('has no SQL for an empty plan, and a block each for updates and inserts', () => {
    expect(undoSql({ updates: [], inserts: [] })).toEqual([]);
    const changes = [{ column: 'color' as const, current: '#1', next: '#2' }];
    const both = undoSql({ updates: [{ id: 'a', changes }], inserts: [row('b')] });
    expect(both.map((sql) => sql.includes('DELETE'))).toEqual([false, true]);
  });
});
