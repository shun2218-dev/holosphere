import { Client } from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Options, type Row, SELECT_TALENTS } from './_roster-sync';
import { openTarget, run } from './_roster-sync-run';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('openTarget', () => {
  // The real pg client reads the URL, but it can never connect here.
  let connect: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('PG')) vi.stubEnv(key, undefined);
    }
    connect = vi.spyOn(Client.prototype, 'connect').mockImplementation(() => {
      throw new Error('Tests must not connect');
    });
  });
  afterEach(() => expect(connect).not.toHaveBeenCalled());

  it.each([
    ['postgres://u:p@localhost/app', 'localhost:5432/app'],
    ['postgresql://u:p@127.0.0.1:5433/app?sslmode=disable', '127.0.0.1:5433/app'],
    ['postgres://u:p@[::1]:5433/app', '[::1]:5433/app'],
    ['postgres://u:p@localhost/app?host=::1', '[::1]:5432/app'],
    ['postgres://u:p%40%2F%3F%23@localhost/my-app_1', 'localhost:5432/my-app_1'],
    ['postgres://u:p q@localhost/app', 'localhost:5432/app'],
    ['postgres://u:p@/app', 'localhost:5432/app'],
    ['postgres:///app', 'localhost:5432/app'],
  ])('allows a local database without --remote: %s', (url, target) => {
    expect(openTarget(url, false).target).toBe(target);
  });

  it.each([
    ['a remote host', 'postgres://u:p@db.invalid/app', 'db.invalid:5432/app'],
    ['?host=', 'postgres://u:p@localhost/app?host=db.invalid', 'db.invalid:5432/app'],
    ['a remote IPv6 address', 'postgres://u:p@[2001:db8::1]/app', '[2001:db8::1]:5432/app'],
    ['an IPv6 ?host=', 'postgres://u:p@localhost/app?host=2001:db8::1', '[2001:db8::1]:5432/app'],
  ])('needs --remote for %s', (_, url, target) => {
    expect(() => openTarget(url, false)).toThrow(/isn't on this computer/);
    expect(openTarget(url, true).target).toBe(target);
  });

  it('needs --remote when PGHOST is the host pg would use', () => {
    vi.stubEnv('PGHOST', 'db.invalid');
    expect(() => openTarget('postgres://u:p@/app', false)).toThrow(/isn't on this computer/);
    expect(openTarget('postgres://u:p@/app', true).target).toBe('db.invalid:5432/app');
    // A host in the URL wins.
    expect(openTarget('postgres://u:p@localhost/app', false).target).toBe('localhost:5432/app');
  });

  it('refuses a socket in PGHOST', () => {
    vi.stubEnv('PGHOST', '/tmp');
    expect(() => openTarget('postgres://u:p@/app', true)).toThrow(/URL isn't valid/);
  });

  // "7391" and "hunter" stand for parts of an invented password.
  it.each([
    ['?', 'postgres://admin:7391?hunter@db.invalid/app'],
    ['#', 'postgres://admin:7391#hunter@db.invalid/app'],
    ['? with a local host', 'postgres://localhost:7391?hunter@db.invalid/app'],
    ['/ then ?, which names a database', 'postgres://admin:7391/hunter?x@db.invalid/app'],
    ['/ then #, which names a database', 'postgres://admin:7391/hunter#x@db.invalid/app'],
    ['@, / and ?', 'postgres://admin:x@7391/hunter?x@db.invalid/app'],
    ['/', 'postgres://admin:7391/hunter@db.invalid/app'],
    ['? without a scheme', 'admin:7391?hunter@db.invalid/app'],
    // pg itself would show this "file" in an error, so the URL is checked before pg reads it.
    ['?sslcert=', 'postgres://admin:7391?sslcert=/hunter@db.invalid/app'],
  ])('refuses a password with an unescaped %s, without showing any of it', (_, url) => {
    for (const remote of [false, true]) {
      let error: unknown;
      try {
        openTarget(url, remote);
      } catch (thrown) {
        error = thrown;
      }
      expect(String(error)).toMatch(/URL isn't valid/);
      expect(String(error)).not.toMatch(/7391|hunter|admin|localhost|db\.invalid|app/);
    }
  });

  it.each([
    ['no database', 'postgres://u:p@localhost'],
    ['an empty database', 'postgres://u:p@localhost/'],
    ['a database only in ?database=', 'postgres://u:p@localhost?database=app'],
    ['a fragment', 'postgres://u:p@localhost/app#x'],
    ['a database that pg reads differently', 'postgres://u:p q@localhost/ap\tp'],
    ['another scheme', 'mysql://u:p@localhost/app'],
    ['no scheme', 'localhost:5432/app'],
    ['a socket path', '/tmp app'],
    ['a socket URL', 'socket:/tmp?db=app'],
    ['a socket in ?host=', 'postgres://u:p@/app?host=/tmp'],
    ['an encoded socket', 'postgres://%2Ftmp/app'],
  ])('refuses %s, even with --remote', (_, url) => {
    vi.stubEnv('PGDATABASE', 'other');
    expect(() => openTarget(url, true)).toThrow(/URL isn't valid/);
  });
});

describe('run', () => {
  const row = (id: string, color: string): Row => ({
    id,
    name: id,
    name_jp: null,
    generation: 'gen0',
    debut_date: '2020-01-01',
    birthday: null,
    color,
    youtube_channel_id: null,
  });
  const ROSTER = [row('a', '#222222'), row('b', '#222222'), row('new', '#333333')];
  const DATABASE = [row('a', '#111111'), row('b', '#111111')];
  const CHOICE: Options = {
    env: 'x',
    remote: false,
    columns: ['color'],
    insert: ['new'],
    apply: false,
    plan: null,
  };

  const READ_ONLY = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';
  const READ_WRITE = 'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE';
  const READ = ["SET LOCAL lock_timeout = '10s'", SELECT_TALENTS];
  const UPDATE =
    'UPDATE public.talents SET color = $2 WHERE id = $1 AND color IS NOT DISTINCT FROM $3';
  const INSERT =
    'INSERT INTO public.talents (id, name, name_jp, generation, debut_date, birthday, color, ' +
    'youtube_channel_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)';

  /** Runs it with a fake client. `answer` can change what one query returns. */
  async function runWith(
    options: Options,
    answer: (text: string, values?: unknown[]) => unknown = () => undefined,
  ) {
    const sql: string[] = [];
    const values: unknown[] = [];
    /** Everything printed and sent, in order. */
    const events: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((text) => void events.push(String(text)));
    const query = async (text: string, params?: unknown[]) => {
      sql.push(text);
      events.push(text);
      if (params) values.push(params);
      return (
        answer(text, params) ??
        (text === SELECT_TALENTS ? { rows: DATABASE, rowCount: 2 } : { rows: [], rowCount: 1 })
      );
    };
    const client = { query } as unknown as Pick<Client, 'query'>;
    const error = await run(client, options, 'localhost:1/app', ROSTER).then(
      () => null,
      (thrown: Error) => thrown.message,
    );
    return { sql, values, events, error, output: events.join('\n') };
  }

  /** The options to write the plan that a dry run shows. */
  async function applyOptions(): Promise<Options> {
    const { output } = await runWith(CHOICE);
    const plan = /--apply --plan ([0-9a-f]{12})$/.exec(output)?.[1];
    if (!plan) throw new Error('The dry run showed no plan');
    return { ...CHOICE, apply: true, plan };
  }

  it('only reads in a dry run, then rolls back', async () => {
    const { sql, error, output } = await runWith(CHOICE);
    expect(error).toBeNull();
    expect(sql).toEqual([READ_ONLY, ...READ, 'ROLLBACK']);
    expect(output).toContain('WRITE a.color: "#111111" -> "#222222"');
    expect(output).toContain('Dry run: nothing written.');
  });

  it('only reads when nothing is chosen', async () => {
    const { sql, error, output } = await runWith({ ...CHOICE, columns: [], insert: [] });
    expect(error).toBeNull();
    expect(sql).toEqual([READ_ONLY, ...READ, 'ROLLBACK']);
    expect(output).toContain('Nothing chosen, nothing written.');
    expect(output).not.toContain('WRITE');
  });

  it('writes exactly the reviewed plan, after printing its undo SQL', async () => {
    const options = await applyOptions();
    const { sql, values, events, error } = await runWith(options);
    expect(error).toBeNull();
    expect(sql).toEqual([READ_WRITE, ...READ, UPDATE, UPDATE, INSERT, 'COMMIT']);
    expect(values).toEqual([
      ['a', '#222222', '#111111'],
      ['b', '#222222', '#111111'],
      ['new', 'new', null, 'gen0', '2020-01-01', null, '#333333', null],
    ]);
    const undo = events.findIndex((event) => event.startsWith('DO $undo$'));
    expect(undo).toBeGreaterThan(-1);
    expect(undo).toBeLessThan(events.indexOf(UPDATE));
    expect(events.at(-1)).toBe('\nWritten.');
  });

  it('writes nothing with the wrong plan ID', async () => {
    const { sql, error, output } = await runWith({ ...CHOICE, apply: true, plan: '000000000000' });
    expect(error).toMatch(/isn't plan "000000000000"/);
    expect(sql).toEqual([READ_WRITE, ...READ, 'ROLLBACK']);
    expect(output).not.toContain('Written.');
  });

  it('writes nothing if the data has changed since the dry run', async () => {
    const { sql, error } = await runWith(await applyOptions(), (text) =>
      text === SELECT_TALENTS ? { rows: [row('a', '#111112'), DATABASE[1]] } : undefined,
    );
    expect(error).toMatch(/isn't plan/);
    expect(sql).toEqual([READ_WRITE, ...READ, 'ROLLBACK']);
  });

  it('rolls back when there is nothing left to write', async () => {
    const { sql, error, output } = await runWith(await applyOptions(), (text) =>
      text === SELECT_TALENTS ? { rows: ROSTER } : undefined,
    );
    expect(error).toBeNull();
    expect(sql).toEqual([READ_WRITE, ...READ, 'ROLLBACK']);
    expect(output).toContain('There is nothing to write.');
  });

  it('rolls everything back if a row has just changed', async () => {
    const { sql, error, output } = await runWith(await applyOptions(), (_, values) =>
      values?.[0] === 'b' ? { rowCount: 0 } : undefined,
    );
    expect(error).toMatch(/^b: expected to write 1 row, not 0/);
    expect(sql).toEqual([READ_WRITE, ...READ, UPDATE, UPDATE, 'ROLLBACK']);
    expect(output).not.toContain('Written.');
  });

  it('rolls everything back after an error, and keeps that error', async () => {
    const { sql, error } = await runWith(await applyOptions(), (text) => {
      if (text === INSERT) throw new Error('duplicate channel');
      if (text === 'ROLLBACK') throw new Error('connection lost');
    });
    expect(error).toBe('duplicate channel');
    expect(sql).toEqual([READ_WRITE, ...READ, UPDATE, UPDATE, INSERT, 'ROLLBACK']);
  });

  it('says that the result is unknown if COMMIT fails', async () => {
    const { sql, error, output } = await runWith(await applyOptions(), (text) => {
      if (text === 'COMMIT') throw new Error('connection lost');
    });
    expect(error).toMatch(/^COMMIT failed \(connection lost\), so the changes may or may not be/);
    expect(sql).toEqual([READ_WRITE, ...READ, UPDATE, UPDATE, INSERT, 'COMMIT']);
    expect(output).not.toContain('Written.');
  });
});
