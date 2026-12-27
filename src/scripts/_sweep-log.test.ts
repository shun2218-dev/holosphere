import { describe, expect, it } from 'vitest';

import {
  appendSweepRun,
  buildSweepDays,
  parseSweepRuns,
  SWEEP_LOG_RETENTION_DAYS,
  type SweepRun,
  unmeasuredHostsOf,
} from './_sweep-log';

const run = (finishedAt: string, overrides: Partial<SweepRun> = {}): SweepRun => ({
  startedAt: finishedAt,
  finishedAt,
  complete: true,
  unmeasuredHosts: [],
  ...overrides,
});

describe('unmeasuredHostsOf', () => {
  const videos = [
    { id: 'a1', hostId: 'aki' },
    { id: 'a2', hostId: 'aki' },
    { id: 'm1', hostId: 'mio' },
    { id: 's1', hostId: 'sora' },
  ];

  it('measures a talent whose batches were all answered and one of whose videos came back', () => {
    const settled = new Set(['a1', 'a2', 'm1', 's1']);
    // a2 is missing from the answer (private): settled, not read. Aki is still measured.
    expect(unmeasuredHostsOf(videos, settled, new Set(['a1', 'm1', 's1']))).toEqual([]);
  });

  it('does not measure a talent with a video in a failed batch', () => {
    const settled = new Set(['a1', 'm1', 's1']);
    expect(unmeasuredHostsOf(videos, settled, new Set(['a1', 'm1', 's1']))).toEqual(['aki']);
  });

  it('does not measure a talent none of whose videos came back (#415)', () => {
    const settled = new Set(['a1', 'a2', 'm1', 's1']);
    expect(unmeasuredHostsOf(videos, settled, new Set(['a1', 'a2', 's1']))).toEqual(['mio']);
  });
});

describe('appendSweepRun / parseSweepRuns', () => {
  it('appends, keeps the order by finish time, and drops runs past the retention', () => {
    const now = new Date('2026-12-12T03:00:00Z');
    const old = new Date(now.getTime() - (SWEEP_LOG_RETENTION_DAYS + 1) * 86_400_000);
    const previous = {
      metric: 'metrics_sweeps',
      runs: [run(old.toISOString()), run('2026-12-11T15:00:00Z')],
    };
    const log = appendSweepRun(previous, run('2026-12-12T03:00:00Z'), now);
    expect(log.runs.map((r) => r.finishedAt)).toEqual([
      '2026-12-11T15:00:00Z',
      '2026-12-12T03:00:00Z',
    ]);
  });

  it('starts a log from nothing and skips malformed runs', () => {
    expect(appendSweepRun(undefined, run('2026-12-12T03:00:00Z'), new Date()).runs).toHaveLength(1);
    expect(
      parseSweepRuns({
        runs: [
          run('2026-12-12T03:00:00Z'),
          { finishedAt: 'nope', startedAt: 'nope', complete: true, unmeasuredHosts: [] },
          { ...run('2026-12-12T03:00:00Z'), complete: 'yes' },
          null,
        ],
      }),
    ).toHaveLength(1);
    expect(parseSweepRuns('not a log')).toEqual([]);
  });
});

describe('buildSweepDays', () => {
  it('counts a day only for a complete run, on the day it finished', () => {
    const days = buildSweepDays(
      [
        run('2026-12-10T03:00:00Z'),
        run('2026-12-11T03:00:00Z', { complete: false }),
        // Started before midnight, finished after: it counts for the 12th.
        run('2026-12-12T00:20:00Z', { startedAt: '2026-12-11T23:50:00Z' }),
      ],
      [],
    );
    expect(days.siteDays).toEqual(['2026-12-10', '2026-12-12']);
    expect(days.loggedFrom).toBe('2026-12-10');
  });

  it("leaves out a day a complete run did not measure that talent's videos (#415)", () => {
    const days = buildSweepDays(
      [
        run('2026-12-10T03:00:00Z'),
        run('2026-12-11T03:00:00Z', { unmeasuredHosts: ['mio'] }),
        run('2026-12-12T03:00:00Z'),
      ],
      [],
    );
    expect(days.daysFor('mio')).toEqual(['2026-12-10', '2026-12-12']);
    expect(days.daysFor('aki')).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    // Measured by a second run the same day: the day counts.
    const twice = buildSweepDays(
      [run('2026-12-11T03:00:00Z', { unmeasuredHosts: ['mio'] }), run('2026-12-11T15:00:00Z')],
      [],
    );
    expect(twice.daysFor('mio')).toEqual(['2026-12-11']);
  });

  it('uses the older evidence only before the log starts', () => {
    const days = buildSweepDays(
      [run('2026-12-11T03:00:00Z', { complete: false }), run('2026-12-12T03:00:00Z')],
      ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', 'bad'],
    );
    expect(days.siteDays).toEqual(['2026-12-09', '2026-12-10', '2026-12-12']);
    expect(days.daysFor('mio')).toEqual(['2026-12-09', '2026-12-10', '2026-12-12']);
    expect(days.loggedFrom).toBe('2026-12-11');
  });

  it('is the older evidence alone with no log', () => {
    const days = buildSweepDays([], ['2026-12-10', '2026-12-09']);
    expect(days.siteDays).toEqual(['2026-12-09', '2026-12-10']);
    expect(days.loggedFrom).toBeNull();
  });
});

describe('the channel two talents share (#532)', () => {
  const [fuwawa, mococo] = ['fuwawa-abyssgard', 'mococo-abyssgard'];

  it('is measured as one, whoever hosts the videos', () => {
    const videos = [
      { id: 'joint', hostId: fuwawa },
      { id: 'solo', hostId: mococo },
    ];
    expect(unmeasuredHostsOf(videos, new Set(['joint', 'solo']), new Set(['joint']))).toEqual([]);
    expect(unmeasuredHostsOf(videos, new Set(['joint']), new Set(['joint']))).toEqual([fuwawa]);
  });

  it('gives both the same days, also from a log written before', () => {
    const run = (day: string, unmeasuredHosts: string[]) => ({
      startedAt: `2026-12-${day}T01:00:00.000Z`,
      finishedAt: `2026-12-${day}T02:00:00.000Z`,
      complete: true,
      unmeasuredHosts,
    });
    const days = buildSweepDays([run('10', []), run('11', [fuwawa])], []);
    expect(days.daysFor(fuwawa)).toEqual(['2026-12-10']);
    expect(days.daysFor(mococo)).toEqual(['2026-12-10']);
  });
});
