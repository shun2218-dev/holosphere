import { describe, expect, it, vi } from 'vitest';

import { type Decision, newRecord, planMateRepairs } from './_repair-phantom-mates';
import {
  applyHint,
  approvedChanges,
  readOptions,
  safeError,
  safeWarning,
  targetOf,
  windowLabel,
} from './_repair-phantom-mates-cli';

const URL_A = 'postgresql://user:pass@db.example:5432/app';

describe('readOptions', () => {
  it('only counts by default, for the pilot and with the limits', () => {
    expect(readOptions([])).toMatchObject({
      env: '.env.local',
      preview: false,
      write: false,
      selection: { talentId: 'tsukumo-sana', from: '2022-08-01' },
      maxYoutube: 50,
      maxGemini: 1000,
    });
  });

  it.each([
    [['--apply', 'plan.json', '--veto', '']],
    [['--apply', 'plan.json', '--veto=']],
    [['--apply', '']],
    [['--revert', ' ']],
    [['--env', '']],
    [['--max-gemini', '']],
    [['--preview-list', '']],
    [['--to', '']],
    [['--score', 'plan.json', '--labels', 'a', '--labels', '']],
    [['--apply', 'plan.json', '--number', '']],
  ])('refuses the empty value in %j', (args) => {
    expect(() => readOptions(args)).toThrow('is empty');
  });

  it.each([
    [['--preview', '--apply', 'a'], 'only one'],
    [['--apply', 'a', '--revert', 'b'], 'only one'],
    [['--preview-list', 'a', '--preview'], 'only one'],
    [['--preview-list', 'a', '--apply', 'b'], 'only one'],
    [['--preview-list', 'a', '--talent', 'irys'], 'only for tsukumo-sana'],
    [['--preview-list', 'a', '--from', '2022-01-01'], '--from'],
    [['--preview-list', 'a', '--veto', 'v'], '--veto'],
    [['--preview-list', 'a', '--write'], '--write'],
    [['--write'], '--write'],
    [['--apply', 'a', '--number', 'n', '--write'], '--write'],
    [['--preview', '--veto', 'v'], '--veto'],
    [['--apply', 'a', '--number', 'n', '--talent', 'irys'], '--talent'],
    [['--apply', 'a', '--number', 'n', '--to', '2022-07-31'], '--to'],
    [['--revert', 'a', '--to', '2022-07-31'], '--to'],
    [['--preview-list', 'a', '--to', '2022-07-31'], '--to'],
    [['--score', 'a', '--labels', 'b', '--to', '2022-07-31'], '--to'],
    [['--from', '2021-08-22', '--to', '2022-02-30'], '--to must be'],
    [['--from', '2021-08-22', '--to', '31-07-2022'], '--to must be'],
    [['--from', '2022-07-31', '--to', '2022-07-30'], 'before --from'],
    [['--to', '2022-07-31'], 'the default'],
    [['--apply', 'a'], '--number <plan number>'],
    [['--preview', '--number', 'n'], '--number only'],
    [['--revert', 'a', '--number', 'n'], '--number only'],
    [['--measure', '--preview'], 'only one'],
    [['--score', 'a', '--labels', 'b', '--measure'], 'only one'],
    [['--score', 'a'], 'together'],
    [['--labels', 'a'], 'together'],
    [['--preview', '--seed', 'x'], '--measure'],
    [['--sample', '5'], '--measure'],
    [['--measure', '--sample', '0'], 'at least 1'],
    [['--measure', '--sample', 'ten'], '--sample'],
    [['--from', '2022-02-30'], '--from'],
    [['--max-gemini', '-1'], 'max-gemini'],
    [['--max-youtube', '1.5'], '--max-youtube'],
    [['--unknown'], '--unknown'],
  ])('refuses %j', (args, message) => {
    expect(() => readOptions(args)).toThrow(message);
  });
});

describe('the days', () => {
  const selected = (...args: string[]) => readOptions(args).selection;

  it('can end on the day they start, and are the same in every mode that selects', () => {
    const window = { talentId: 'tsukumo-sana', from: '2021-08-22', to: '2022-07-31' };
    const args = ['--from', window.from, '--to', window.to];
    for (const mode of [[], ['--preview'], ['--measure']]) {
      expect(selected(...args, ...mode)).toEqual(window);
    }
    expect(selected('--from', '2022-07-31', '--to', '2022-07-31').to).toBe('2022-07-31');
  });

  it('takes several labelled tables', () => {
    expect(readOptions(['--score', 'p', '--labels', 'a', '--labels', 'b']).labels).toEqual([
      'a',
      'b',
    ]);
  });

  it('are in the list for the owner', () => {
    expect(windowLabel(selected())).toBe('2022-08-01以降');
    expect(windowLabel(selected('--from', '2021-08-22', '--to', '2022-07-31'))).toBe(
      '2021-08-22から2022-07-31まで',
    );
  });

  it('come with a seed and a size for the sample', () => {
    expect(readOptions(['--measure'])).toMatchObject({ seed: '336', sampleSize: 100 });
    expect(readOptions(['--measure', '--seed', 'b', '--sample', '20'])).toMatchObject({
      seed: 'b',
      sampleSize: 20,
    });
  });
});

describe('targetOf', () => {
  it('is the same for the same database, and never shows its address', () => {
    expect(targetOf(URL_A)).toBe(
      targetOf('postgresql://user:other@db.example/app?sslmode=require'),
    );
    expect(targetOf(URL_A)).toMatch(/^[\da-f]{16}$/);
  });

  it.each([
    'postgresql://user:pass@other.example:5432/app',
    'postgresql://user:pass@db.example:5433/app',
    'postgresql://user:pass@db.example:5432/app2',
    'postgresql://someone:pass@db.example:5432/app',
    `${URL_A}?options=-csearch_path%3Dcopy`,
    `${URL_A}?port=5433`,
  ])('tells %s apart', (url) => {
    expect(targetOf(url)).not.toBe(targetOf(URL_A));
  });

  it('refuses a URL it cannot read, or with the host in its settings', () => {
    expect(() => targetOf('nonsense')).toThrow('not valid');
    expect(() => targetOf('postgresql://localhost/app?host=db.example')).toThrow('in the address');
  });
});

describe('approvedChanges', () => {
  const decision = (streamId: string): Decision => ({
    streamId,
    title: streamId,
    startedAt: '2023-01-01T00:00:00.000Z',
    hostId: 'ouro-kronii',
    talentId: 'tsukumo-sana',
    reason: 'removed',
    note: '',
  });
  const decisions = [decision('v1'), decision('v2')];
  const repairs = planMateRepairs(
    decisions.map(({ streamId: id, title, startedAt, hostId, talentId }) => ({
      id,
      title,
      startedAt,
      hostId,
      kind: 'collab',
      description: null,
      participantIds: [hostId, talentId],
    })),
    decisions,
    new Map(decisions.map(({ streamId }) => [streamId, []])),
  );
  const plan = (change: object = {}) =>
    JSON.stringify(
      newRecord({
        mode: 'preview',
        complete: true,
        target: 'here',
        tables: 't',
        createdAt: '',
        transaction: null,
        source: null,
        repairs,
        decisions,
        ...change,
      }),
    );
  const read = (files: Record<string, string>) => (path: string) => files[path];
  /** The options with the number that this plan has. */
  const given = (veto?: string, text = plan()) => ({
    apply: 'plan',
    veto,
    number: JSON.parse(text).id as string,
  });

  it('takes the plan, minus the vetoes', () => {
    const files = read({ plan: plan(), veto: 'v1 # stays' });
    expect(approvedChanges(given(), 'here', files).repairs).toEqual(repairs);
    expect(approvedChanges(given('veto'), 'here', files).repairs).toEqual([repairs[1]]);
  });

  it.each([
    ['an empty veto list', { veto: '# nobody yet\n\n' }, 'nobody in it'],
    ['a veto that matches nothing', { veto: 'v9' }, 'v9'],
    ['a partial plan', { plan: plan({ complete: false }) }, 'stopped before the end'],
    ['changes nobody reviewed', { plan: plan({ decisions: [decision('v1')] }) }, 'reviewed list'],
    ['a plan made with older rules', { plan: plan({ rules: 1 }) }, 'other rules'],
    ['a plan for another database', { plan: plan({ target: 'there' }) }, 'another database'],
  ])('refuses %s', (_, change, message) => {
    const files = read({ plan: plan(), veto: 'v1', ...change });
    expect(() => approvedChanges(given('veto'), 'here', files)).toThrow(message);
  });

  it('refuses another number than the one of the plan, and does not tell the right one', () => {
    const files = read({ plan: plan() });
    const { number } = given();
    for (const other of ['0123456789abcdef', number.slice(0, 8), '', undefined]) {
      let message = '';
      try {
        approvedChanges({ apply: 'plan', veto: undefined, number: other }, 'here', files);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain('--number is not the number of this plan');
      expect(message).not.toContain(number);
    }
  });

  it('ends a preview with the command to copy, but not with the number', () => {
    const hint = applyHint('.env.production', 'plan.json');
    expect(hint.split('\n')).toContain(
      '  npx tsx src/scripts/repair-phantom-mates.ts --env .env.production --apply plan.json --number PLAN_NUMBER',
    );
    expect(hint).toContain('at the top of that list');
    expect(applyHint('my env', "it's.json")).toContain("--env 'my env' --apply 'it'\\''s.json'");
  });

  it('refuses an empty path instead of ignoring it', () => {
    const files = vi.fn(read({ plan: plan() }));
    expect(() => approvedChanges(given(''), 'here', files)).toThrow('nobody');
    expect(() => approvedChanges({ ...given(), apply: '' }, 'here', files)).toThrow('--apply');
  });
});

describe('what is shown of errors', () => {
  it('shows only the code of an error from outside', () => {
    const outside = Object.assign(new Error('connect ECONNREFUSED 2001:db8::1:5432'), {
      code: 'ECONNREFUSED',
    });
    expect(safeError(outside, URL_A)).toBe('Error (ECONNREFUSED)');
  });

  it.each([
    'cannot reach db.example now',
    'cannot reach 192.0.2.10:5432 now',
    'cannot reach 2001:db8:85a3::8a2e:370:7334 now',
    'cannot reach [::1]:5432 now',
    'cannot reach ::ffff:192.0.2.10 now',
  ])('takes the address out of "%s"', (text) => {
    const shown = safeError(new Error(text), URL_A);
    expect(shown).toContain('<address>');
    expect(shown).not.toMatch(/db\.example|192|2001|370|::1|ffff/);
  });

  it('keeps our own words, and those about options and files', () => {
    expect(safeError(new Error('The plan is for other tables.'), URL_A)).toBe(
      'The plan is for other tables.',
    );
    const missing = Object.assign(new Error("ENOENT: 'plan.json'"), { code: 'ENOENT' });
    expect(safeError(missing)).toContain('plan.json');
  });

  it('keeps a time of day, but nothing that could be an address', () => {
    expect(safeError(new Error('stopped at 2026-12-28T18:38:00.345Z'), URL_A)).toBe(
      'stopped at 2026-12-28T18:38:00.345Z',
    );
    expect(safeError(new Error('stopped at 9:05:59'), URL_A)).toBe('stopped at 9:05:59');
    for (const text of [
      'at ::12:34:56',
      'at 12:34:56:78',
      'at 12:34:99',
      'at 1:2:3:4:12:34:56:7',
    ]) {
      expect(safeError(new Error(text), URL_A), text).toBe('at <address>');
    }
  });

  it('cuts the URL and the response off a warning', () => {
    expect(safeWarning('[retry] gemini: retrying in 5ms — HTTP 503 — https://x — body')).toBe(
      '[retry] gemini: retrying in 5ms',
    );
  });
});
