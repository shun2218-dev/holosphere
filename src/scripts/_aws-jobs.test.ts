// @vitest-environment node
/**
 * Tests for the shell scripts the AWS jobs run (`scripts/jobs/*.sh`), and checks
 * that the two templates (`infra/aws/*.yaml`) match. They live here because Vitest
 * only collects tests under `src/`. Fake `curl` and `aws` commands come first on
 * PATH, and the templates are only read as text, so nothing reaches the network
 * or AWS.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const JOBS_DIR = path.resolve(process.cwd(), 'scripts/jobs');
const KEY = 'test-ingest-key';
const APP_URL = 'https://app.example.com';

let dir: string;

function write(name: string, content: string, executable = false): void {
  const file = path.join(dir, name);
  writeFileSync(file, content);
  if (executable) chmodSync(file, 0o755);
}

function read(name: string): string {
  const file = path.join(dir, name);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

function run(script: string, args: string[], env: Record<string, string>) {
  const result = spawnSync('bash', [path.join(JOBS_DIR, script), ...args], {
    encoding: 'utf8',
    env: { PATH: `${dir}:${process.env.PATH}`, FAKE_DIR: dir, NODE_ENV: 'test', ...env },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aws-jobs-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('incremental-ingest.sh', () => {
  // The poll route's own errors, with the marker only the route adds. `feed` says
  // whether the feed is why it failed (#325).
  const ROUTE_ERROR = JSON.stringify({
    error: 'No talent is registered for channel "UCx"',
    failedBefore: 'videos.list',
    feed: 'not-read',
  });
  const FEED_ERROR = JSON.stringify({
    error: 'Could not read the channel feed: RSS HTTP 500',
    failedBefore: 'videos.list',
    feed: 'unreadable',
  });

  // Saves its arguments, the header it was given and its environment, then answers
  // with `<channel id>.json`, or fails if that file doesn't exist. If there is a
  // `<channel id>.exit`, it exits with that code. Like the real curl, it treats an
  // HTTP error (22) differently for each option: --fail-with-body keeps the body,
  // --fail drops it, and without either it succeeds. Two calls at once would both
  // try to create `busy`, and the second one records that.
  const FAKE_CURL = `#!/usr/bin/env bash
mkdir "$FAKE_DIR/busy" 2>/dev/null || echo overlap >> "$FAKE_DIR/overlap"
printf '%s\\n' "$*" >> "$FAKE_DIR/args"
env >> "$FAKE_DIR/env"
name=channels
fail=none
while (( $# > 0 )); do
  case "$1" in
    --fail-with-body) fail=body ;;
    --fail|-f) fail=empty ;;
    -H) [[ "$2" == @* ]] && cat "\${2#@}" >> "$FAKE_DIR/headers"; shift ;;
    -d) name=$(jq -r .channelId <<<"$2"); shift ;;
  esac
  shift
done
sleep 0.02
status=0
if [[ -f "$FAKE_DIR/$name.json" ]]; then
  body=$(<"$FAKE_DIR/$name.json")
  [[ ! -f "$FAKE_DIR/$name.exit" ]] || status=$(<"$FAKE_DIR/$name.exit")
else
  body='${ROUTE_ERROR}'
  status=22
fi
if (( status == 22 )); then
  case "$fail" in
    none) status=0 ;;
    empty) body= ;;
  esac
fi
(( status == 0 )) || echo "curl: ($status) request failed" >&2
printf '%s' "$body"
rmdir "$FAKE_DIR/busy"
exit "$status"
`;

  const summary = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({
      feed: 'ok',
      candidates: 15,
      ingested: 0,
      skippedExisting: 15,
      skippedQuarantined: 0,
      deferred: 0,
      skippedNotFinished: 0,
      youtubeFailed: 0,
      geminiFailed: 0,
      quotaExhausted: 0,
      quotaReason: null,
      invalid: 0,
      dbFailed: 0,
      answerCheck: 'not-needed',
      ingestedIds: [],
      ...overrides,
    });

  function setChannels(ids: string[]): void {
    write(
      'channels.json',
      JSON.stringify({ count: ids.length, channels: ids.map((channelId) => ({ channelId })) }),
    );
  }

  const ingest = (env: Record<string, string> = {}) =>
    run('incremental-ingest.sh', [], { APP_URL, INGEST_API_KEY: KEY, ...env });

  beforeEach(() => {
    write('curl', FAKE_CURL, true);
    setChannels(['UCa', 'UCb']);
    write('UCa.json', summary({ ingested: 1, ingestedIds: ['video1'] }));
    write('UCb.json', summary());
  });

  it('polls every channel in order, one at a time, and succeeds', () => {
    const { status, output } = ingest({ APP_URL: `${APP_URL}/` });

    expect(output).toContain('Registry returned 2 channel(s).');
    expect(output).toContain('"channels":2,"candidates":30,"ingested":1,"skippedExisting":30');
    expect(output).toContain('HTTP-failed channel polls: 0 / 2');
    expect(output).toContain('Ingested: video1');
    expect(status).toBe(0);

    const calls = read('args').trim().split('\n');
    expect(calls).toHaveLength(3);
    expect(calls[0]).toContain(`${APP_URL}/api/ingestion/channels`);
    expect(calls[1]).toContain('{"channelId":"UCa"}');
    expect(calls[2]).toContain('{"channelId":"UCb"}');
    expect(read('overlap')).toBe('');
  });

  it('sends the key only in the header, not in arguments, the environment or output', () => {
    const { output } = ingest();

    expect(read('headers').trim().split('\n')).toEqual(
      Array(3).fill(`Authorization: Bearer ${KEY}`),
    );
    expect(read('args')).not.toContain(KEY);
    expect(read('env')).not.toContain(KEY);
    expect(output).not.toContain(KEY);
  });

  // The fake curl doesn't retry. With --fail-with-body, the real one also prints the
  // body of each failed try, so a retry that works would still look malformed.
  it('retries only the channel list, without the bodies of failed tries', () => {
    ingest();

    const [list, ...polls] = read('args')
      .trim()
      .split('\n')
      .map((call) => call.split(' '));
    expect(list).toContain('--fail');
    expect(list).not.toContain('--fail-with-body');
    expect(list[list.indexOf('--retry') + 1]).toBe('2');
    expect(polls).toHaveLength(2);
    for (const poll of polls) {
      expect(poll).toContain('--fail-with-body');
      expect(poll).not.toContain('--fail');
      expect(poll).not.toContain('--retry');
    }
  });

  it('keeps going after failed polls and succeeds below the limit', () => {
    setChannels(['UCx1', 'UCx2', 'UCx3', 'UCx4', 'UCb']);
    const { status, output } = ingest();

    expect(output).toContain('failed for channel UCx1');
    expect(output).toContain('HTTP-failed channel polls: 4 / 5');
    expect(status).toBe(0);
  });

  it('fails when five polls fail', () => {
    setChannels(['UCx1', 'UCx2', 'UCx3', 'UCx4', 'UCx5']);
    const { status, output } = ingest();

    expect(output).toContain('5 channel poll(s) failed over HTTP (threshold 5)');
    expect(status).toBe(1);
  });

  // curl exits with 22 for an HTTP error, 28 for a timeout, and 18 or 56 if the
  // connection ends early. Without the route's own error, nobody knows whether
  // videos.list failed (#323).
  it.each([
    ['a Vercel timeout', 22, 'An error occurred\n\nFUNCTION_INVOCATION_TIMEOUT\n'],
    // A gateway can answer with any status, so the status can't tell them apart.
    ['a gateway 502', 22, '{"error":"bad gateway"}'],
    ['a gateway 503', 22, '{"error":"service unavailable"}'],
    ['a gateway 504', 22, '{"error":"upstream timeout"}'],
    ['a gateway error with extra keys', 22, '{"error":"upstream timeout","status":504,"id":"x"}'],
    ['a route error from before the marker', 22, '{"error":"Could not read the channel feed: x"}'],
    ['a different marker', 22, '{"error":"x","failedBefore":"unknown"}'],
    ['a marker that is not text', 22, '{"error":"x","failedBefore":true}'],
    ['a marker without an error', 22, '{"failedBefore":"videos.list"}'],
    ['a marked error, then something else', 22, `${ROUTE_ERROR}{}`],
    ['a marked error that was cut off', 18, ROUTE_ERROR],
    ['a Vercel timeout as JSON', 22, '{"error":{"code":"504","message":"timed out"}}'],
    ['an empty HTTP error', 22, ''],
    ['an HTML error', 22, '<html></html>'],
    ['two JSON values', 22, '{"error":"a"}{"error":"b"}'],
    ['a curl timeout', 28, ''],
    ['a connection that ends early', 18, '{"error":"cut off"}'],
    ['a connection that is reset', 56, summary()],
  ])('polls the other channels, then fails, after %s', (_label, code, body) => {
    write('UCa.json', body);
    write('UCa.exit', String(code));
    const { status, output } = ingest();

    expect(output).toContain('no usable answer for channel UCa');
    expect(output).toContain('UCb: {');
    expect(output).toContain('HTTP-failed channel polls: 1 / 2');
    expect(output).toContain('Lost poll responses: 1 / 2');
    expect(output).toContain('ERROR: 1 poll response(s) were lost');
    expect(output).not.toContain(KEY);
    expect(status).toBe(1);
    expect(ingest({ MAX_HTTP_FAILED: '100' }).status).toBe(1);
  });

  it('keeps the limit of five for errors the route reports itself', () => {
    write('UCa.json', ROUTE_ERROR);
    write('UCa.exit', '22');
    const { status, output } = ingest();

    expect(output).toContain('Lost poll responses: 0 / 2');
    expect(output).toContain('HTTP-failed channel polls: 1 / 2');
    expect(status).toBe(0);
    expect(ingest({ MAX_HTTP_FAILED: '1' }).status).toBe(1);
  });

  describe('RSS feeds (#325)', () => {
    const fail = (name: string, body: string, code = 22) => {
      write(`${name}.json`, body);
      write(`${name}.exit`, String(code));
    };

    it('fails for one unreadable feed, after polling the other channels', () => {
      fail('UCa', FEED_ERROR);
      const { status, output } = ingest();

      expect(output).toContain('RSS feed of channel UCa');
      expect(output).toContain('UCb: {');
      expect(output).toContain('HTTP-failed channel polls: 1 / 2');
      expect(output).toContain('RSS feed failures: 1 / 2');
      expect(output).toContain('Lost poll responses: 0 / 2');
      expect(output).toContain('ERROR: 1 RSS feed(s)');
      expect(status).toBe(1);
      expect(ingest({ MAX_HTTP_FAILED: '100' }).status).toBe(1);
    });

    // Includes the site before #325, whose feed error looks like its other errors.
    it.each([
      ['no feed field', undefined],
      ['an unknown value', 'maybe'],
      ['null', null],
      ['false', false],
      ['a feed that was read', 'ok'],
    ])('treats a marked error with %s as a feed failure', (_, feed) => {
      fail('UCa', JSON.stringify({ ...JSON.parse(ROUTE_ERROR), feed }));
      const { status, output } = ingest();

      expect(output).toContain('RSS feed failures: 1 / 2');
      expect(output).toContain('Lost poll responses: 0 / 2');
      expect(status).toBe(1);
    });

    it('treats a gateway error that only looks like a feed failure as lost', () => {
      fail('UCa', '{"error":"Could not read the channel feed: x","feed":"unreadable"}');
      const { status, output } = ingest();

      expect(output).toContain('RSS feed failures: 0 / 2');
      expect(output).toContain('Lost poll responses: 1 / 2');
      expect(status).toBe(1);
    });

    it.each([
      ['a site from before #325, which still sends candidates', { feed: undefined }],
      ['a feed that was not read', { feed: 'not-read' }],
      ['an unreadable feed', { feed: 'unreadable' }],
      ['no candidates', { candidates: undefined }],
      ['null candidates', { candidates: null }],
      ['candidates as text', { candidates: '15' }],
      ['too many candidates', { candidates: 1000001 }],
    ])('rejects a success response with %s', (_, overrides) => {
      write('UCa.json', summary(overrides));
      const { status, output } = ingest();

      expect(output).toContain('malformed response for channel UCa');
      expect(output).toContain('Malformed poll responses: 1 / 2');
      expect(status).toBe(1);
    });

    it('accepts one channel with no videos, and shows the count for each channel', () => {
      write('UCa.json', summary({ candidates: 0, skippedExisting: 0 }));
      const { status, output } = ingest();

      expect(output).toMatch(/UCa: \{"candidates":0,/);
      expect(output).toMatch(/UCb: \{"candidates":15,/);
      expect(output).toMatch(/Aggregate: \{.*"candidates":15,/);
      expect(status).toBe(0);
    });

    it('accepts feeds with only saved videos, because there is nothing new', () => {
      write('UCa.json', summary());
      const { status, output } = ingest();

      expect(output).toMatch(/Aggregate: \{.*"candidates":30,"ingested":0,"skippedExisting":30,/);
      expect(output).not.toContain('ERROR');
      expect(status).toBe(0);
    });

    const NO_VIDEOS = 'ERROR: no RSS feed had any videos';
    const empty = () => summary({ candidates: 0, skippedExisting: 0 });

    it('fails when every feed has no videos', () => {
      write('UCa.json', empty());
      write('UCb.json', empty());
      const { status, output } = ingest();

      expect(output).toContain(NO_VIDEOS);
      expect(status).toBe(1);
    });

    // Otherwise a run could pass because a few polls, which are allowed to fail,
    // happened to be the only channels with videos.
    it('fails when the polls that worked had no videos, whatever the others did', () => {
      write('UCa.json', empty());
      fail('UCb', ROUTE_ERROR);
      const allowed = ingest();
      expect(allowed.output).toContain(NO_VIDEOS);
      expect(allowed.output).toContain('RSS feed failures: 0 / 2');
      expect(allowed.status).toBe(1);

      rmSync(path.join(dir, 'UCb.exit'));
      write('UCb.json', '{}');
      expect(ingest().output).toContain(NO_VIDEOS);
    });

    it('fails when no poll worked, even if the limit for failed polls is higher', () => {
      fail('UCa', ROUTE_ERROR);
      fail('UCb', ROUTE_ERROR);
      const { status, output } = ingest({ MAX_HTTP_FAILED: '100' });

      expect(output).toContain(NO_VIDEOS);
      expect(output.match(/ERROR/g)).toHaveLength(1);
      expect(status).toBe(1);
    });
  });

  describe('Gemini answers (#355)', () => {
    const CHECK_FAILED = 'Gemini answer check(s) failed';
    const NONE_SAVED_OR_INVALID = (failed: number) =>
      `ERROR: no video was saved or invalid, and ${failed} failed in Gemini`;

    it.each([
      ['a site from before #355, which does not send it', undefined],
      ['null', null],
      ['an unknown value', 'maybe'],
      ['an empty value', ''],
      ['true', true],
      ['a list', ['ok']],
    ])('rejects a response if answerCheck is %s, but polls the other channels', (_, value) => {
      write('UCa.json', summary({ answerCheck: value }));
      const { status, output } = ingest();

      expect(output).toContain('malformed response for channel UCa');
      expect(output).toContain('Malformed poll responses: 1 / 2');
      expect(output).toContain('UCb: {');
      expect(status).toBe(1);
    });

    it('fails with a site from before #355, after polling every channel', () => {
      write('UCa.json', summary({ answerCheck: undefined }));
      write('UCb.json', summary({ answerCheck: undefined }));
      const { status, output } = ingest();

      expect(output).toContain('Malformed poll responses: 2 / 2');
      expect(read('args').trim().split('\n')).toHaveLength(3);
      expect(status).toBe(1);
    });

    it.each(['not-needed', 'ok'])('accepts %s, and shows it for each channel', (value) => {
      write('UCa.json', summary({ answerCheck: value }));
      const { status, output } = ingest();

      expect(output).toMatch(new RegExp(`UCa: \\{.*"answerCheck":"${value}"`));
      expect(output).toMatch(/Aggregate: \{.*"answerChecksFailed":0/);
      expect(output).not.toContain('ERROR');
      expect(status).toBe(0);
    });

    it.each([0, 1])('fails for one failed check with geminiFailed=%i', (geminiFailed) => {
      write('UCa.json', summary({ ingested: 1, ingestedIds: ['video1'] }));
      write('UCb.json', summary({ answerCheck: 'failed', geminiFailed }));
      const { status, output } = ingest({ MAX_GEMINI_FAILED: '100' });

      expect(output).toMatch(/UCb: \{.*"answerCheck":"failed"/);
      expect(output).toMatch(/Aggregate: \{.*"answerChecksFailed":1/);
      expect(output).toContain(`ERROR: 1 ${CHECK_FAILED}`);
      expect(output.match(/ERROR/g)).toHaveLength(1);
      expect(status).toBe(1);
    });

    it('adds up the failed checks', () => {
      write('UCa.json', summary({ answerCheck: 'failed' }));
      write('UCb.json', summary({ answerCheck: 'failed' }));
      expect(ingest().output).toContain(`ERROR: 2 ${CHECK_FAILED}`);
    });

    // [failed, ingested, invalid] for each channel.
    it.each<[string, number[], number[], number]>([
      ['one failure', [1, 0, 0], [0, 0, 0], 0],
      ['two failures in one channel', [2, 0, 0], [0, 0, 0], 1],
      ['two failures across channels', [1, 0, 0], [1, 0, 0], 1],
      ['three failures across channels', [2, 0, 0], [1, 0, 0], 1],
      ['two failures, and one saved in the same channel', [2, 1, 0], [0, 0, 0], 0],
      ['two failures, and one saved in another channel', [2, 0, 0], [0, 1, 0], 0],
      ['two failures, and one invalid in another channel', [2, 0, 0], [0, 0, 1], 0],
      ['nine failures and one saved', [9, 0, 0], [0, 1, 0], 0],
      ['ten failures and one saved', [10, 0, 0], [0, 1, 0], 1],
    ])('with passing checks and %s', (label, a, b, expected) => {
      for (const [name, [geminiFailed, ingested, invalid]] of [
        ['UCa', a],
        ['UCb', b],
      ] as const) {
        write(
          `${name}.json`,
          summary({ answerCheck: 'ok', geminiFailed, ingested, invalid, ingestedIds: [] }),
        );
      }
      const { status, output } = ingest();

      expect(status).toBe(expected);
      const noneSaved = expected === 1 && !label.startsWith('ten');
      expect(output.includes(NONE_SAVED_OR_INVALID(a[0] + b[0]))).toBe(noneSaved);
      expect(output).not.toContain(CHECK_FAILED);
      // Raising the other limit doesn't turn this rule off.
      expect(ingest({ MAX_GEMINI_FAILED: '100' }).status).toBe(noneSaved ? 1 : 0);
    });

    // A video whose save failed got a usable answer, so the message can't say that none
    // did. But dbFailed isn't added to the total: it includes markers that couldn't be saved.
    it.each([
      ['deferred videos', { deferred: 5 }],
      ['failed saves', { dbFailed: 1 }],
    ])('does not count %s as saved or invalid', (_, overrides) => {
      write('UCa.json', summary({ answerCheck: 'ok', geminiFailed: 2 }));
      write('UCb.json', summary(overrides));
      const { status, output } = ingest({ MAX_DB_FAILED: '5' });

      expect(output).toContain(NONE_SAVED_OR_INVALID(2));
      expect(output).not.toContain('usable answer');
      expect(output.match(/ERROR/g)).toHaveLength(1);
      expect(status).toBe(1);
    });

    // The run fails either way, but the operator needs to see both causes.
    it('reports Gemini failures even when another response is malformed', () => {
      write('UCa.json', '{}');
      write('UCb.json', summary({ answerCheck: 'ok', geminiFailed: 2 }));
      const { status, output } = ingest();

      expect(output).toContain(NONE_SAVED_OR_INVALID(2));
      expect(output).toContain('ERROR: 1 poll response(s) were malformed');
      expect(status).toBe(1);
    });
  });

  it('fails when the channel list request fails', () => {
    rmSync(path.join(dir, 'channels.json'));
    const { status, output } = ingest();

    expect(output).toContain('GET /api/ingestion/channels failed');
    expect(status).toBe(1);
  });

  it.each([
    ['youtubeFailed', 0, 0],
    ['youtubeFailed', 1, 1],
    ['youtubeFailed', 12, 1],
    ['geminiFailed', 9, 0],
    ['geminiFailed', 10, 1],
    ['dbFailed', 1, 1],
    ['quotaExhausted', 1, 1],
  ])('with %s=%i, exits with %i', (field, value, expected) => {
    write('UCb.json', summary({ [field]: value }));
    const { status, output } = ingest();

    expect(status).toBe(expected);
    expect(output.includes(`ERROR: ${field}=${value}`)).toBe(expected === 1);
  });

  it('adds the counts up across channels before checking a limit', () => {
    write('UCa.json', summary({ geminiFailed: 5 }));
    write('UCb.json', summary({ geminiFailed: 5 }));
    expect(ingest().status).toBe(1);
  });

  // Bash arithmetic breaks above 2^63 - 1, and the limit checks would then pass.
  describe.each([
    'youtubeFailed',
    'geminiFailed',
    'quotaExhausted',
    'dbFailed',
  ])('a huge %s', (field) => {
    const withCount = (value: string) => summary({ [field]: 'COUNT' }).replace('"COUNT"', value);

    it('still works at the largest count allowed, in every channel', () => {
      write('UCa.json', withCount('1000000'));
      write('UCb.json', withCount('1000000'));
      const { status, output } = ingest();

      expect(output).toContain('Malformed poll responses: 0 / 2');
      expect(output).toContain(`ERROR: ${field}=2000000 `);
      expect(status).toBe(1);
    });

    it.each(['1000001', '1e19', '1e400'])('is malformed when it is %s', (value) => {
      write('UCa.json', withCount(value));
      const { status, output } = ingest();

      expect(output).toContain('malformed response for channel UCa');
      expect(output).toContain('Malformed poll responses: 1 / 2');
      expect(output).toContain('UCb: {');
      expect(status).toBe(1);
    });
  });

  it('adds YouTube failures up, shows them, and still reports what was ingested', () => {
    write('UCa.json', summary({ youtubeFailed: 3, ingested: 1, ingestedIds: ['video1'] }));
    write('UCb.json', summary({ youtubeFailed: 4 }));
    const { status, output } = ingest();

    expect(output).toMatch(/UCa: \{.*"youtubeFailed":3/);
    expect(output).toMatch(/Aggregate: \{.*"youtubeFailed":7/);
    expect(output).toContain('ERROR: youtubeFailed=7');
    expect(output).toContain('Ingested: video1');
    expect(status).toBe(1);
    expect(ingest({ MAX_YOUTUBE_FAILED: '8' }).status).toBe(0);
  });

  it('lets the environment change a limit', () => {
    write('UCb.json', summary({ geminiFailed: 2 }));
    expect(ingest({ MAX_GEMINI_FAILED: '2' }).status).toBe(1);
    expect(ingest({ MAX_GEMINI_FAILED: '3' }).status).toBe(0);
  });

  it.each([
    ['billing-depleted', 'does NOT reset at midnight'],
    ['daily-quota', 'resets at midnight Pacific'],
    [null, 'check the quota AND the billing balance'],
  ])('explains what to do when quotaReason is %s', (quotaReason, expected) => {
    write('UCb.json', summary({ quotaExhausted: 1, quotaReason }));
    expect(ingest().output).toContain(expected);
  });

  // Site versions from before #583 don't send the count, as in the other tests here.
  it('reports videos from channels outside the roster, but never fails for them', () => {
    write('UCb.json', summary({ skippedOtherChannel: 15 }));
    const { status, output } = ingest();
    expect(output).toMatch(/Aggregate: .*"skippedOtherChannel":15/);
    expect(status).toBe(0);
  });

  it('accepts responses without the two optional counts', () => {
    write('UCb.json', summary({ skippedQuarantined: undefined, quotaExhausted: undefined }));
    expect(ingest().status).toBe(0);
  });

  it.each([
    ['APP_URL', ''],
    ['INGEST_API_KEY', ''],
    ['APP_URL', 'http://app.example.com'],
    ['INGEST_API_KEY', `${KEY}\nextra`],
    ['MAX_DB_FAILED', 'a[0]'],
    ['MAX_YOUTUBE_FAILED', 'a[0]'],
  ])('rejects %s=%j before sending anything', (name, value) => {
    const { status, output } = ingest({ [name]: value });

    expect(output).toContain(name);
    expect(output).not.toContain(KEY);
    expect(status).toBe(1);
    expect(read('args')).toBe('');
  });

  it.each([
    ['HTML', '<html></html>'],
    ['an empty body', ''],
    ['no channels array', '{"count":1}'],
    ['an empty list', '{"count":0,"channels":[]}'],
    ['a wrong count', '{"count":2,"channels":[{"channelId":"UCa"}]}'],
    ['a channel without an id', '{"count":1,"channels":[{"channelId":null}]}'],
    ['an unsafe id', '{"count":1,"channels":[{"channelId":"UCa\\"}"}]}'],
  ])('fails if the channel list has %s', (_label, body) => {
    write('channels.json', body);
    const { status, output } = ingest();

    expect(output).toContain('malformed or empty list');
    expect(status).toBe(1);
    expect(read('args').trim().split('\n')).toHaveLength(1);
  });

  it.each([
    ['HTML', '<html></html>'],
    ['an empty body', ''],
    ['a missing count', JSON.stringify({ ingested: 0, ingestedIds: [] })],
    ['no youtubeFailed count', summary({ youtubeFailed: undefined })],
    ['a null youtubeFailed count', summary({ youtubeFailed: null })],
    ['a count that is a string', summary({ dbFailed: '1' })],
    ['a negative count', summary({ dbFailed: -1 })],
    ['a fraction', summary({ geminiFailed: 0.5 })],
    ['no list of ingested ids', summary({ ingestedIds: undefined })],
  ])('polls the other channels, then fails, if a response has %s', (_label, body) => {
    write('UCa.json', body);
    const { status, output } = ingest();

    expect(output).toContain('malformed response for channel UCa');
    expect(output).toContain('UCb: {');
    expect(output).toContain('1 poll response(s) were malformed');
    expect(status).toBe(1);
  });
});

describe('with-secrets.sh', () => {
  const SECRET = 'postgres://user:pa$$"w`ord@db.example.com/app?a=1&b=2';
  // `${name}` holds the value of that parameter; a missing file is an access error.
  const FAKE_AWS = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_DIR/args"
env >> "$FAKE_DIR/env"
[[ "$1 $2 $3" == 'ssm get-parameter --name' ]] || exit 2
file="$FAKE_DIR/param-\${4##*/}"
[[ -f "$file" ]] || { echo 'AccessDeniedException' >&2; exit 254; }
cat "$file"
echo
`;
  const SHOW_ENV = ['--', 'bash', '-c', 'printf "%s" "$FIRST" > "$FAKE_DIR/first"; exit 7'];

  const withSecrets = (args: string[], env: Record<string, string> = {}) =>
    run('with-secrets.sh', args, { SECRET_PREFIX: '/test/jobs', ...env });

  beforeEach(() => {
    write('aws', FAKE_AWS, true);
    write('param-FIRST', SECRET);
    write('param-SECOND', 'second-secret');
  });

  it('passes the exact value on, and keeps the exit status of the command', () => {
    const { status, output } = withSecrets(['FIRST', 'SECOND', ...SHOW_ENV]);

    expect(status).toBe(7);
    expect(read('first')).toBe(SECRET);
    expect(output).toBe('');
    expect(read('args')).toBe(
      ['FIRST', 'SECOND']
        .map(
          (name) =>
            `ssm get-parameter --name /test/jobs/${name} --with-decryption --query Parameter.Value --output text\n`,
        )
        .join(''),
    );
  });

  it('reads only the parameters it is given', () => {
    withSecrets(['FIRST', ...SHOW_ENV]);
    expect(read('args')).not.toContain('SECOND');
  });

  it('reads every value before it exports any, so later aws calls inherit none', () => {
    write('param-SECOND', 'second-secret');
    const { status } = withSecrets(['FIRST', 'SECOND', ...SHOW_ENV]);

    expect(status).toBe(7);
    expect(read('args').trim().split('\n')).toHaveLength(2);
    expect(read('env')).not.toContain(SECRET);
  });

  it.each([
    ['SHELLOPTS turns on allexport', { SHELLOPTS: 'allexport' }],
    ['a variable it uses is already exported', { value: 'x', values: 'x', raw: 'x' }],
  ])('keeps secrets from later aws calls if %s', (_label, env) => {
    const { status } = withSecrets(['FIRST', 'SECOND', ...SHOW_ENV], env);

    expect(status).toBe(7);
    expect(read('env')).not.toContain(SECRET);
  });

  it('keeps secrets out of the output under bash tracing', () => {
    const { output } = withSecrets(['FIRST', ...SHOW_ENV], { SHELLOPTS: 'xtrace' });
    expect(output).not.toContain(SECRET);
  });

  it.each([
    ['cannot be read', undefined, 'could not read'],
    ['is empty', '', 'is empty'],
    ['contains a newline', 'secret-part\nmore', 'contains whitespace'],
    ['ends in a newline', 'secret-part\n', 'contains whitespace'],
    ['ends in two newlines', 'secret-part\n\n', 'contains whitespace'],
    ['is only a newline', '\n', 'contains whitespace'],
  ])('does not run the command if a parameter %s', (_label, value, expected) => {
    if (value === undefined) rmSync(path.join(dir, 'param-SECOND'));
    else write('param-SECOND', value);
    const { status, output } = withSecrets(['FIRST', 'SECOND', ...SHOW_ENV]);

    expect(output).toContain(`${expected}`);
    expect(output).toContain('SECOND');
    expect(output).not.toContain('secret-part');
    expect(output).not.toContain(SECRET);
    expect(status).toBe(1);
    expect(existsSync(path.join(dir, 'first'))).toBe(false);
  });

  it.each([
    ['no separator', ['FIRST']],
    ['no names', ['--', 'true']],
    ['no command', ['FIRST', '--']],
    ['a bad name', ['first;x', '--', 'true']],
  ])('rejects %s', (_label, args) => {
    expect(withSecrets(args).status).toBe(1);
    expect(read('args')).toBe('');
  });

  it('rejects a missing prefix', () => {
    expect(withSecrets(['FIRST', ...SHOW_ENV], { SECRET_PREFIX: '' }).status).toBe(1);
    expect(read('args')).toBe('');
  });
});

/**
 * The two stacks share fixed names instead of references, so CloudFormation can't
 * catch a mismatch before deployment. These checks read the templates as text.
 */
describe('AWS templates', () => {
  const read = (name: string) =>
    readFileSync(path.join(process.cwd(), 'infra/aws', name), 'utf8').replaceAll(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: CloudFormation syntax, not JavaScript.
      '${AWS::StackName}',
      'holosphere-jobs',
    );
  const jobs = read('scheduled-jobs.yaml');
  const admin = read('admin.yaml');
  const resource = (template: string, id: string) =>
    template.match(new RegExp(`^  ${id}:\\n(?:(?:    .*)?\\n)+`, 'm'))?.[0] ?? '';
  const all = (text: string, pattern: RegExp) =>
    [...text.matchAll(pattern)].map((match) => match[1]).sort();

  it.each([
    ['Metrics', 'metrics'],
    ['Analytics', 'analytics'],
    ['IncrementalIngest', 'incremental-ingest'],
    ['Catchup', 'catchup'],
    ['Normalize', 'normalize'],
  ])('%s: the project, role, secrets, log group and schedule match', (id, name) => {
    const project = resource(jobs, `${id}Project`);
    const role = resource(admin, `${id}Role`);
    const schedule = resource(jobs, `${id}Schedule`);
    const fullName = `holosphere-jobs-${name}`;

    expect(project).toContain(`Name: !Sub ${fullName}\n`);
    expect(project).toContain(`:role/${fullName}\n`);
    expect(project).toContain(`'/aws/codebuild/${fullName}'`);
    expect(resource(admin, `${id}LogGroup`)).toContain(
      `LogGroupName: /aws/codebuild/${fullName}\n`,
    );

    expect(role).toContain(`RoleName: ${fullName}\n`);
    expect(all(role, /aws:SourceArn: .*:project\/(\S+)/g)).toEqual([fullName]);
    expect(role).toContain('aws:SourceAccount: !Ref AWS::AccountId');
    expect(role).toContain(`Resource: !GetAtt ${id}LogGroup.Arn`);

    // Each secret is listed twice in the role: to read it, and to decrypt it.
    const used = all(project, /with-secrets\.sh ([A-Z_ ]+) --/g)[0].split(' ');
    expect(all(role, /parameter\/holosphere\/jobs\/([A-Z_]+)/g)).toEqual([...used, ...used].sort());

    expect(schedule).toContain(`Arn: !GetAtt ${id}Project.Arn`);
    expect(schedule).toContain(':role/holosphere-jobs-scheduler\n');
    expect(schedule).toContain(':holosphere-jobs-dlq');
    expect(resource(admin, 'SchedulerRole')).toContain(`:project/${fullName}\n`);
    expect(resource(admin, 'BuildAlertRule')).toContain(`- ${fullName}\n`);
    // Each schedule must use its own parameter, so the defaults below turn them all off.
    expect(all(schedule, /^ +State: *(.*)$/gm)).toEqual([`!Ref ${id}ScheduleState`]);
    expect(jobs).toMatch(new RegExp(`^  ${id}ScheduleState:\\n.*\\n    Default: DISABLED$`, 'm'));
  });

  it('has no schedules except the five checked above', () => {
    expect(all(jobs, /^ {2}(\w+):\n {4}Type: AWS::Scheduler::Schedule$/gm)).toEqual([
      'AnalyticsSchedule',
      'CatchupSchedule',
      'IncrementalIngestSchedule',
      'MetricsSchedule',
      'NormalizeSchedule',
    ]);
  });

  it('lets the deploy role read CloudFormation details for the jobs stack only', () => {
    const statements = resource(admin, 'DeployRole').split('- Sid: ').slice(1);
    const withEvents = statements.filter((text) =>
      text.includes('- cloudformation:DescribeEvents\n'),
    );
    expect(withEvents).toHaveLength(1);
    expect(all(withEvents[0], /^ +Resource: (.*)$/gm)).toEqual([
      // biome-ignore lint/suspicious/noTemplateCurlyInString: CloudFormation syntax, not JavaScript.
      '!Sub arn:${AWS::Partition}:cloudformation:${AWS::Region}:${AWS::AccountId}:stack/holosphere-jobs/*',
    ]);
    // Change set ARNs don't name their stack, so they can't be limited to this one.
    expect(statements.join('')).not.toMatch(/:changeSet\//);
  });

  it('keeps everything except projects, schedules and alarms in the admin stack', () => {
    expect([...new Set(all(jobs, /^ {4}Type: (AWS::\S+)$/gm))]).toEqual([
      'AWS::CloudWatch::Alarm',
      'AWS::CodeBuild::Project',
      'AWS::Scheduler::Schedule',
      'AWS::Scheduler::ScheduleGroup',
    ]);
    expect(admin).toContain('QueueName: holosphere-jobs-dlq\n');
    expect(admin).toContain('TopicName: holosphere-jobs-alerts\n');
  });

  it('lets the deploy role pass roles, but not change IAM or reach every resource', () => {
    const statements = resource(admin, 'DeployRole').split('- Sid: ').slice(1);
    const allows = statements.filter((statement) => statement.includes('Effect: Allow'));
    const denies = statements.filter((statement) => statement.includes('Effect: Deny'));

    const allowed = allows.join('');
    expect([
      ...new Set(all(allowed, /\b((?:iam|sts|ssm|kms|sns|sqs|events):\w+)(?=[,\s\]])/g)),
    ]).toEqual(['iam:PassRole', 'sqs:DeleteMessage', 'sqs:GetQueueUrl', 'sqs:ReceiveMessage']);
    expect(allowed).not.toMatch(/Resource: '?\*/);
    for (const statement of allows.filter((text) => text.includes('iam:PassRole'))) {
      expect(statement).toContain('iam:PassedToService');
    }

    // Exact names, so a wildcard can't add another project or role.
    const jobNames = ['analytics', 'catchup', 'incremental-ingest', 'metrics', 'normalize'].map(
      (name) => `holosphere-jobs-${name}`,
    );
    expect(all(allowed, /:project\/(\S+)/g)).toEqual(jobNames);
    expect(all(allowed, /:role\/(\S+)/g)).toEqual([...jobNames, 'holosphere-jobs-scheduler']);

    const denied = denies.join('');
    for (const action of ['iam:Create*', 'iam:Put*', 'iam:Update*', 'iam:Attach*', 'sts:Assume*']) {
      expect(denied).toContain(action);
    }
    expect(denied).toContain(':role/holosphere-deploy\n');
    expect(denied).toContain(':stack/holosphere-admin/*\n');
  });

  it('names every alarm exactly, in the deploy role and the topic policy', () => {
    const noSuccess = all(jobs, /AlarmName: !Sub (\S+)/g);
    const everyAlarm = [...noSuccess, ...all(admin, /AlarmName: (\S+)/g)].sort();
    expect(noSuccess).toHaveLength(3);
    expect(everyAlarm).toHaveLength(4);

    const statements = resource(admin, 'DeployRole').split('- Sid: ');
    const alarmsIn = (text = '') => all(text, /:alarm:(\S+)/g);
    const statement = (sid: string) => statements.find((text) => text.startsWith(`${sid}\n`));
    expect(alarmsIn(statement('ReadAndTestAlarms'))).toEqual(everyAlarm);
    expect(alarmsIn(statement('ManageNoSuccessAlarms'))).toEqual(noSuccess);
    expect(alarmsIn(statement('PutAlarmsThatOnlyNotifyTopic'))).toEqual(noSuccess);
    expect(alarmsIn(resource(admin, 'AlertTopicPolicy'))).toEqual(everyAlarm);
  });

  // A schedule's Input can override StartBuild settings, using the scheduler role.
  it('denies unused CodeBuild settings to both roles that can start a build', () => {
    for (const id of ['DeployRole', 'SchedulerRole']) {
      expect(resource(admin, id)).toContain('ManagedPolicyArns: [!Ref CodeBuildLimits]\n');
    }

    const limits = resource(admin, 'CodeBuildLimits').match(/^ +- \{ Sid: .*$/gm) ?? [];
    expect(all(limits.join('\n'), /Sid: (\w+)/g)).toEqual([
      'NoArtifacts',
      'NoAutoRetry',
      'NoBatchRole',
      'NoCache',
      'NoCertificate',
      'NoFileSystems',
      'NoFleet',
      'NoInsecureSsl',
      'NoPrivilegedMode',
      'NoRegistryCredential',
      'NoRoleOverride',
      'NoS3Logs',
      'NoSecondaryArtifacts',
      'NoSecondarySources',
      'NoSourceAuth',
      'NoVpc',
      'OnlyAwsImages',
      'OnlyLinuxContainers',
      'OnlyListedSizes',
    ]);
    for (const limit of limits) {
      expect(limit).toContain('Effect: Deny');
      expect(limit).toContain("Resource: '*'");
      // Project-only settings have no StartBuild key.
      expect(limit.includes('codebuild:StartBuild')).toBe(
        !/Sid: (NoVpc|NoFileSystems|NoBatchRole),/.test(limit),
      );
      // A negated condition is also true when the key is missing, which would deny
      // every plain StartBuild.
      const negated = limit.match(/StringNot\w+: \{ '([^']+)'/);
      expect(limit.includes("'Null'")).toBe(negated !== null);
      if (negated) expect(limit).toContain(`'Null': { '${negated[1]}': 'false' }`);
    }
    // Without ForAnyValue, IAM doesn't reliably match keys that can hold several
    // values, so these settings might not be denied.
    for (const [sid, key] of [
      ['NoSecondaryArtifacts', 'secondaryArtifacts.artifactIdentifier'],
      ['NoSecondarySources', 'secondarySources.sourceIdentifier'],
      ['NoFileSystems', 'fileSystemLocations.location'],
    ]) {
      expect(limits.find((limit) => limit.includes(`Sid: ${sid},`))).toContain(
        `Condition: { 'ForAnyValue:StringLike': { 'codebuild:${key}': '?*' } }`,
      );
    }
    expect(limits.filter((limit) => limit.includes('ForAnyValue:'))).toHaveLength(3);
    expect(resource(admin, 'DeployRole')).toMatch(
      /ForAllValues:StringEquals:\n +cloudwatch:AlarmActions: !Ref AlertTopic\n/,
    );
    expect(limits.find((limit) => limit.includes('NoPrivilegedMode'))).toContain(
      "Bool: { 'codebuild:environment.privilegedMode': 'true' }",
    );
  });

  // zsh doesn't allow comments in pasted commands by default. They become arguments
  // or commands, so a step can fail while the steps around it still run.
  it('has no comments in the command blocks of the guide', () => {
    const guide = readFileSync(path.join(process.cwd(), 'docs/AWS_SCHEDULED_JOBS.md'), 'utf8');
    const blocks = all(guide, /^ *```bash\n([\s\S]*?)^ *```$/gm);
    expect(blocks.length).toBeGreaterThan(50);
    expect(blocks.filter((block) => /(^|\s)#/m.test(block))).toEqual([]);
  });

  it('has no default alert address, and hides it', () => {
    const parameter = resource(admin, 'AlertEmail');
    expect(parameter).toContain('NoEcho: true');
    expect(parameter).not.toContain('Default:');
    expect(jobs).not.toContain('AlertEmail');
  });
});

// The operator pastes these functions from the guide, so they are tested from there.
// The fake commands split lists into pages of 100, as the real ones do.
const hasZsh = spawnSync('zsh', ['--version']).status === 0;

describe.each([
  { shell: 'bash', flags: ['--norc', '--noprofile'], skip: false },
  { shell: 'zsh', flags: ['-f'], skip: !hasZsh },
])('checks in the AWS guide ($shell)', ({ shell, flags, skip }) => {
  const FAKE_GH = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const { state, stateExit, pages, failAfter } = JSON.parse(fs.readFileSync(process.env.FAKE_DIR + '/gh.json'));
if (args.includes('--jq')) {
  if (state === undefined) { console.log('{"message":"Not Found"}'); process.exit(1); }
  console.log(state);
  process.exit(stateExit || 0);
}
let out = args.includes('--paginate') ? pages : pages.slice(0, 1);
if (failAfter !== undefined) out = out.slice(0, failAfter);
console.log(typeof pages === 'string' ? pages : JSON.stringify(args.includes('--slurp') ? out : out[0]));
process.exitCode = failAfter === undefined ? 0 : 1;
`;
  const FAKE_AWS = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const dir = process.env.FAKE_DIR;
const fake = JSON.parse(fs.readFileSync(dir + '/aws.json'));
fs.appendFileSync(dir + '/profiles', (process.env.AWS_PROFILE || 'none') + '\\n');
if (args[1] === 'list-builds-for-project') {
  if (fake.raw !== undefined) console.log(fake.raw);
  else if (args.includes('--no-paginate')) console.log(JSON.stringify({ ids: fake.ids.slice(0, 100), nextToken: 'x' }));
  else console.log(JSON.stringify({ ids: fake.ids }));
  process.exit(fake.listExit || 0);
}
const ids = args.slice(args.indexOf('--ids') + 1);
fs.appendFileSync(dir + '/batches', ids.length + '\\n');
if (ids.length < 1 || ids.length > 100) process.exit(255);
if (fake.found) {
  console.log(JSON.stringify({ found: fake.found, missing: [] }));
  process.exit(0);
}
const has = (list, id) => (list || []).includes(id);
console.log(JSON.stringify({
  found: ids.filter((id) => !has(fake.missing, id) && !has(fake.dropped, id))
    .map((id) => ({ id, done: !has(fake.unfinished, id), phase: 'BUILD' })),
  missing: ids.filter((id) => has(fake.missing, id)),
}));
process.exitCode = has(ids, fake.failOn) ? fake.failExit : 0;
`;

  beforeEach(() => {
    write('gh', FAKE_GH, true);
    write('aws', FAKE_AWS, true);
  });

  function check(command: string) {
    const guide = readFileSync(path.join(process.cwd(), 'docs/AWS_SCHEDULED_JOBS.md'), 'utf8');
    const functions = ['workflow_is_off', 'unfinished_runs', 'unfinished_builds'].map((name) => {
      const source = guide.match(new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?^\\}$`, 'm'))?.[0];
      if (!source) throw new Error(`${name} is not in the guide`);
      return source;
    });
    const result = spawnSync(shell, [...flags, '-c', `${functions.join('\n')}\n${command}`], {
      encoding: 'utf8',
      env: { PATH: `${dir}:${process.env.PATH}`, FAKE_DIR: dir, NODE_ENV: 'test' },
    });
    return { status: result.status, output: result.stdout };
  }

  const runs = (count: number, unfinished: Record<number, string> = {}) => {
    const all = Array.from({ length: count }, (_, i) => ({
      id: i,
      status: unfinished[i] ?? 'completed',
      event: 'schedule',
      created_at: '2026-01-01T00:00:00Z',
    }));
    return Array.from({ length: Math.max(1, Math.ceil(count / 100)) }, (_, page) => ({
      total_count: count,
      workflow_runs: all.slice(page * 100, (page + 1) * 100),
    }));
  };
  const gh = (fake: object) => write('gh.json', JSON.stringify(fake));
  const aws = (fake: object) => write('aws.json', JSON.stringify(fake));
  const builds = (count: number) =>
    Array.from({ length: count }, (_, i) => `holosphere-jobs-metrics:${i}`);

  it.skipIf(skip).each(['disabled_manually', 'disabled_inactivity'])('accepts %s', (state) => {
    gh({ state });
    expect(check('workflow_is_off x.yml')).toEqual({
      status: 0,
      output: `OK: x.yml is ${state}\n`,
    });
  });

  it.skipIf(skip).each(['active', 'disabled_fork', 'deleted', '', undefined])(
    'stops when the workflow state is %j',
    (state) => {
      gh({ state });
      const { status, output } = check('workflow_is_off x.yml');
      expect(status).toBe(1);
      expect(output).toMatch(/^STOP: x\.yml is /);
    },
  );

  it.skipIf(skip)('stops if gh prints an accepted state but fails', () => {
    gh({ state: 'disabled_manually', stateExit: 1 });
    const { status, output } = check('workflow_is_off x.yml');
    expect(status).toBe(1);
    expect(output).toMatch(/^STOP: x\.yml is not readable/);
  });

  // The same ID can come back twice, such as when it changes while being read.
  it.skipIf(skip).each([
    ['first', 0],
    ['last', 1],
  ])('finds an unfinished copy of a repeated ID when it comes %s', (_, unfinished) => {
    const states = [0, 1].map((i) => i === unfinished);
    gh({
      pages: states.map((isUnfinished) => ({
        total_count: 1,
        workflow_runs: [
          { ...runs(1)[0].workflow_runs[0], status: isUnfinished ? 'queued' : 'completed' },
        ],
      })),
    });
    aws({
      ids: builds(1),
      found: states.map((isUnfinished) => ({
        id: builds(1)[0],
        done: !isUnfinished,
        phase: 'BUILD',
      })),
    });

    expect(check('unfinished_runs x.yml')).toEqual({
      status: 1,
      output: 'WAIT: 1 of 1 runs unfinished\n0 queued schedule 2026-01-01T00:00:00Z\n',
    });
    expect(check('unfinished_builds p')).toEqual({
      status: 1,
      output: 'WAIT: 1 of 1 builds unfinished\nholosphere-jobs-metrics:0 BUILD\n',
    });
  });

  it.skipIf(skip)('lists an ID once when every copy is unfinished', () => {
    const run = { ...runs(1)[0].workflow_runs[0], status: 'queued' };
    gh({ pages: [{ total_count: 1, workflow_runs: [run, run] }] });
    const build = { id: builds(1)[0], done: false, phase: 'BUILD' };
    aws({ ids: builds(1), found: [build, build] });

    expect(check('unfinished_runs x.yml').output).toMatch(/^WAIT: 1 of 1 .*\n0 queued .*\n$/);
    expect(check('unfinished_builds p').output).toMatch(/^WAIT: 1 of 1 .*\n\S+:0 BUILD\n$/);
  });

  it.skipIf(skip)('accepts no runs and no builds', () => {
    gh({ pages: runs(0) });
    aws({ ids: [] });
    expect(check('unfinished_runs x.yml && unfinished_builds p')).toEqual({
      status: 0,
      output: 'OK: checked 0 runs, none unfinished\nOK: checked 0 builds, none unfinished\n',
    });
    expect(read('batches')).toBe('');
  });

  it.skipIf(skip).each(['queued', 'in_progress', 'requested', 'waiting', 'pending', 'new_status'])(
    'finds an old %s run after the first 1,000',
    (status) => {
      gh({ pages: runs(1118, { 1117: status }) });
      const result = check('unfinished_runs x.yml');
      expect(result.status).toBe(1);
      expect(result.output).toContain('WAIT: 1 of 1118 runs unfinished\n');
      expect(result.output).toContain(`1117 ${status} schedule`);
    },
  );

  it.skipIf(skip)('accepts many finished runs and builds', () => {
    gh({ pages: runs(250) });
    aws({ ids: builds(250) });
    const result = check('unfinished_runs x.yml && AWS_PROFILE=admin unfinished_builds p');
    expect(result.status).toBe(0);
    expect(result.output).toContain('OK: checked 250 runs');
    expect(result.output).toContain('OK: checked 250 builds');
    expect(read('batches')).toBe('100\n100\n50\n');
    // The list request and every batch use the profile given to the function.
    expect(read('profiles')).toBe('admin\n'.repeat(4));
  });

  it.skipIf(skip).each([
    // A complete-looking first page, so only the exit code shows the error.
    ['an error on a later page', { pages: [...runs(100), ...runs(100)], failAfter: 1 }],
    ['an error on the first page', { pages: runs(0), failAfter: 0 }],
    ['a missing page', { pages: runs(250).slice(0, 2) }],
    ['a repeated page', { pages: [runs(200)[0], runs(200)[0]] }],
    ['different totals', { pages: [runs(100)[0], { total_count: 101, workflow_runs: [] }] }],
    ['a run without a status', { pages: [{ total_count: 1, workflow_runs: [{ id: 1 }] }] }],
    ['an object instead of a list of runs', { pages: [{ total_count: 0, workflow_runs: {} }] }],
    [
      'a run inside an object instead of a list',
      { pages: [{ total_count: 1, workflow_runs: { run: runs(1)[0].workflow_runs[0] } }] },
    ],
    [
      'an object instead of a list of runs on a later page',
      { pages: [...runs(1), { total_count: 1, workflow_runs: {} }] },
    ],
    ['an object instead of a list of pages', { pages: JSON.stringify({ page: runs(0)[0] }) }],
    // These were already rejected before the list types were checked.
    ['null instead of a list of runs', { pages: [{ total_count: 0, workflow_runs: null }] }],
    ['text instead of a list of runs', { pages: [{ total_count: 0, workflow_runs: '' }] }],
    ['no list of runs', { pages: [{ total_count: 0 }] }],
    ['text instead of a total', { pages: [{ total_count: '0', workflow_runs: [] }] }],
    ['a null total', { pages: [{ total_count: null, workflow_runs: [] }] }],
    ['no total', { pages: [{ workflow_runs: [] }] }],
    ['a null page', { pages: [null] }],
    ['no pages', { pages: [] }],
    ['invalid JSON', { pages: '[{' }],
    ['no output', { pages: '' }],
  ])('never reports "none" for runs after %s', (_, fake) => {
    gh(fake);
    const { status, output } = check('unfinished_runs x.yml');
    expect(status).toBe(1);
    expect(output).toMatch(/^STOP: could not check every run of x\.yml\./);
    expect(output).not.toContain('OK');
  });

  // In the wrong account or region, AWS also says that these don't exist.
  it.skipIf(skip).each([
    [
      'cloudformation describe-stacks',
      '--stack-name holosphere-jobs --query Stacks[0].StackStatus',
    ],
    ['scheduler get-schedule-group', '--name holosphere-jobs --query State'],
    [
      'scheduler get-schedule',
      '--group-name holosphere-jobs --name holosphere-jobs-metrics --query State',
    ],
  ])('uses the admin profile, Tokyo and exact names in §12 for %s', (command, rest) => {
    write('aws', '#!/bin/sh\necho "$@"\nexit 254\n', true);
    const guide = readFileSync(path.join(process.cwd(), 'docs/AWS_SCHEDULED_JOBS.md'), 'utf8');
    const section = guide.slice(guide.indexOf('\n## 12. '), guide.indexOf('\n## 13. '));
    const blocks = [...section.matchAll(/^ *```bash\n([\s\S]*?)^ *```$/gm)]
      .map((match) => match[1])
      .filter((block) => block.includes(`aws ${command} `));
    expect(blocks).toHaveLength(1);
    const setup = 'export AWS_PROFILE=holosphere AWS_REGION=us-east-1; ADMIN_PROFILE="my admin"';
    expect(check(`${setup}\n${blocks[0]}`)).toEqual({
      status: 254,
      output: `${command} --profile my admin --region ap-northeast-1 ${rest}\n`,
    });
  });

  it.skipIf(skip)('checks the builds in §12 with the admin profile, in Tokyo', () => {
    write(
      'aws',
      `#!/bin/sh
echo "$AWS_PROFILE $AWS_REGION $*" >> "$FAKE_DIR/calls"
case "$2" in
  list-builds-for-project) echo '{"ids":["b:1"]}' ;;
  *) echo '{"found":[{"id":"b:1","done":true}],"missing":[]}' ;;
esac
`,
      true,
    );
    const guide = readFileSync(path.join(process.cwd(), 'docs/AWS_SCHEDULED_JOBS.md'), 'utf8');
    const section = guide.slice(guide.indexOf('\n## 12. '), guide.indexOf('\n## 13. '));
    const blocks = [...section.matchAll(/^ *```bash\n([\s\S]*?)^ *```$/gm)]
      .map((match) => match[1])
      .filter((block) => block.includes('unfinished_builds '));
    expect(blocks).toHaveLength(1);
    const setup = 'export AWS_PROFILE=holosphere AWS_REGION=us-east-1; ADMIN_PROFILE="my admin"';
    expect(check(`${setup}\n${blocks[0]}`)).toEqual({
      status: 0,
      output: 'OK: checked 1 builds, none unfinished\n',
    });
    const calls = read('calls').trim().split('\n');
    expect(calls).toHaveLength(2);
    expect(calls[0]).toBe(
      'my admin ap-northeast-1 codebuild list-builds-for-project --project-name holosphere-jobs-metrics --output json',
    );
    expect(calls[1]).toMatch(/^my admin ap-northeast-1 codebuild batch-get-builds .* b:1$/);
  });

  it.skipIf(skip)('finds an old unfinished build in a later batch', () => {
    aws({ ids: builds(250), unfinished: ['holosphere-jobs-metrics:249'] });
    expect(check('unfinished_builds p')).toEqual({
      status: 1,
      output: 'WAIT: 1 of 250 builds unfinished\nholosphere-jobs-metrics:249 BUILD\n',
    });
  });

  it.skipIf(skip).each([
    ['a list error after partial output', { ids: builds(100), listExit: 255 }],
    ['a list error with an empty list', { ids: [], listExit: 255 }],
    [
      'an error in a middle batch',
      { ids: builds(250), failOn: 'holosphere-jobs-metrics:150', failExit: 1 },
    ],
    [
      'an error in the last batch',
      { ids: builds(250), failOn: 'holosphere-jobs-metrics:249', failExit: 255 },
    ],
    ['a build AWS cannot find', { ids: builds(150), missing: ['holosphere-jobs-metrics:149'] }],
    [
      'a build missing from the response',
      { ids: builds(150), dropped: ['holosphere-jobs-metrics:149'] },
    ],
    [
      'text instead of true or false',
      { ids: builds(1), found: [{ id: builds(1)[0], done: 'false', phase: 'BUILD' }] },
    ],
    ['an incomplete list', { raw: '{"ids":[],"nextToken":"x"}' }],
    ['a list without IDs', { raw: '{}' }],
    ['invalid JSON', { raw: '{"ids":[' }],
    ['no output', { raw: '' }],
  ])('never reports "none" for builds after %s', (_, fake) => {
    aws(fake);
    const { status, output } = check('unfinished_builds p');
    expect(status).toBe(1);
    expect(output).toMatch(/^STOP: could not check every build of p\./);
    expect(output).not.toContain('OK');
  });
});

/**
 * The GitHub catch-up sweep runs seed-historical, which reads GEMINI_MODEL from its
 * environment. Without it, the sweep could use a different model from incremental
 * ingest whenever the site's GEMINI_MODEL is set (#356).
 */
describe('catchup-sweep.yml', () => {
  const workflow = readFileSync(
    path.join(process.cwd(), '.github/workflows/catchup-sweep.yml'),
    'utf8',
  );
  const sweepStep =
    workflow.match(/- name: Reconcile every channel's full history[\s\S]*?\n {8}run: .*\n/)?.[0] ??
    '';

  it('passes GEMINI_MODEL from a repository variable to seed-historical', () => {
    expect(sweepStep).toContain('npx tsx src/scripts/seed-historical.ts --all');
    // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions syntax, not JavaScript.
    expect(sweepStep).toContain('GEMINI_MODEL: ${{ vars.GEMINI_MODEL }}');
  });
});
