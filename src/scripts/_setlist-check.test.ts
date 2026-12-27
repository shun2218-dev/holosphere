// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { LIVE_SETLISTS } from '@/data/live-setlists';
import { LIVES } from '@/data/lives';
import type { Live } from '@/domain/live/live';

import {
  checkIssuesIn,
  checkLives,
  draftIssue,
  EVENTS_SITEMAP,
  eventPageOf,
  FIRST_LAST_DAY,
  findReport,
  type IssueDraft,
  MAX_ISSUES_PER_RUN,
  parseSitemap,
  runCheck,
  slugsIn,
  uncheckedLives,
} from './_setlist-check';

const fixture = (name: string) =>
  readFileSync(path.join(process.cwd(), 'src/scripts/fixtures/setlist-check', name), 'utf8');
const SITEMAP = fixture('sitemap.xml');
const WITH_REPORT = fixture('with-report.html');
const WITHOUT_REPORT = fixture('without-report.html');
const CUT_OFF = fixture('cut-off.html.txt');

const pageUrl = (slug: string) => `https://hololive.hololivepro.com/events/${slug}/`;
function live(slug: string, endDate: string, over: Partial<Live> = {}): Live {
  return {
    slug,
    title: `Live ${slug}`,
    kind: 'solo',
    startDate: endDate,
    endDate,
    venue: null,
    performers: ['watame'],
    guests: [],
    siteUrl: null,
    sources: [{ kind: 'official', url: pageUrl(slug) }],
    reviewedOn: '2026-12-27',
    ...over,
  };
}

/** The site, from saved pages. Any other address is an error. */
const site = (pages: Record<string, string>) =>
  vi.fn(async (url: string) => {
    const text = { [EVENTS_SITEMAP]: SITEMAP, ...pages }[url];
    if (text === undefined) throw new Error(`HTTP 503 for ${url}`);
    return text;
  });

describe('uncheckedLives', () => {
  const find = (lives: Live[], records = {}) =>
    uncheckedLives(lives, records, { today: '2027-02-01', since: FIRST_LAST_DAY }).map(
      ({ slug }) => slug,
    );

  it('leaves out lives that are not over, and lives that have any record', () => {
    const lives = [
      live('today', '2027-02-01'),
      live('later', '2027-01-20'),
      live('sooner', '2027-01-10'),
      live('known', '2027-01-10'),
      live('none', '2027-01-10'),
    ];
    const records = {
      known: LIVE_SETLISTS['6th-fes'],
      none: { status: 'none', checkedOn: '2027-02-20', sources: [] },
    };
    expect(find(lives, records)).toEqual(['sooner', 'later']);
  });

  it('starts with the lives too recent for a record, and leaves the older ones to #506', () => {
    expect(find([live('old', '2026-11-22'), live('new', '2026-11-23')])).toEqual(['new']);
    const first = uncheckedLives(LIVES, {}, { today: '2026-12-28', since: FIRST_LAST_DAY });
    expect(first.map(({ slug }) => slug)).toEqual([
      'x-rechord',
      'regalia',
      'rebellion',
      'dream-spark',
    ]);
  });
});

describe('parseSitemap', () => {
  it('gives the day in Japan each page changed', () => {
    const pages = parseSitemap(SITEMAP);
    expect(pages.size).toBe(4);
    expect(pages.get(pageUrl('rebellion'))).toBe('2026-12-21');
    const late = SITEMAP.replace('2026-12-21T13:24:59+09:00', '2026-12-21T15:30:00Z');
    expect(parseSitemap(late).get(pageUrl('rebellion'))).toBe('2026-12-22');
  });

  it.each([
    ['an error page', '<html>Sorry</html>'],
    ['cut off', SITEMAP.slice(0, 400)],
    ['no dates', SITEMAP.replaceAll(/<lastmod>.*?<\/lastmod>/g, '')],
    ['empty', '<urlset></urlset>'],
  ])('fails on a sitemap it does not know: %s', (_, xml) => {
    expect(() => parseSitemap(xml)).toThrow(/sitemap/);
  });
});

describe('findReport', () => {
  const withDetail = (text: string) => WITHOUT_REPORT.replace('</article>', `${text}</article>`);

  it('finds a report, and only counts its numbered songs', () => {
    expect(findReport(WITH_REPORT)).toEqual({ captions: 3, highest: 21 });
  });

  it.each([
    '<!-- content report --><p>…</p>',
    '<section class="live-report"></section>',
    '<img src="https://example.com/live_report01.webp">',
    '<p>取材・文 ／ 名前</p>',
    '<p>ライブレポート</p>',
    '<p>M4: 曲名</p>',
  ])('takes a report in a new shape for one, not for none: %s', (text) => {
    expect(findReport(withDetail(text))).toEqual({ captions: 0, highest: 0 });
  });

  it('finds none on a whole page without one', () => {
    expect(findReport(WITHOUT_REPORT)).toBeNull();
    // Only the event itself counts, not the menus around it.
    expect(findReport(WITHOUT_REPORT.replace('<main>', '<nav>report</nav><main>'))).toBeNull();
  });

  it.each([
    ['another page', '<html><main>Maintenance</main></html>'],
    ['cut off', CUT_OFF],
    ['cut off after the event', WITHOUT_REPORT.replace('</html>', '')],
    ['cut off, with a report', WITH_REPORT.slice(0, WITH_REPORT.indexOf('M21'))],
    ['without its details', WITHOUT_REPORT.replaceAll('<!--content detail-->', '')],
  ])('fails on a page that is not a whole event page: %s', (_, html) => {
    expect(() => findReport(html)).toThrow('not a complete event page');
  });
});

describe('checkLives', () => {
  const rebellion = live('rebellion', '2026-12-16');
  const xRechord = live('x-rechord', '2026-11-29');

  it('asks about a live whose page has a report, with none of its text', async () => {
    const read = site({ [pageUrl('rebellion')]: WITH_REPORT });
    const { drafts, failed } = await checkLives([rebellion], '2026-12-27', { read });
    expect(failed).toEqual([]);
    expect(drafts.map(({ slug, reason }) => [slug, reason])).toEqual([['rebellion', 'report']]);
    expect(drafts[0].body).toContain('番号付きの曲名が3件あり、いちばん大きい番号は M21 です。');
    expect(drafts[0].body).toContain('2027-01-20 以降');
    expect(drafts[0].body).not.toMatch(/SECRET|someone|touch|Song [ABC]/);
  });

  it('waits while the page has no report, and does not open one that has not changed', async () => {
    const read = site({ [pageUrl('rebellion')]: WITHOUT_REPORT });
    const { drafts, waiting } = await checkLives([xRechord, rebellion], '2027-01-02', { read });
    expect(drafts).toEqual([]);
    expect(waiting).toEqual(['x-rechord', 'rebellion']);
    expect(read.mock.calls.flat()).toEqual([EVENTS_SITEMAP, pageUrl('rebellion')]);
  });

  it('asks for the final check from 35 days after the last day, once it has read the page', async () => {
    const read = site({ [pageUrl('x-rechord')]: WITHOUT_REPORT });
    const reasons = async (today: string) =>
      (await checkLives([xRechord], today, { read })).drafts.map(({ reason }) => reason);
    expect(await reasons('2027-01-02')).toEqual([]);
    expect(read).not.toHaveBeenCalledWith(pageUrl('x-rechord'));
    expect(await reasons('2027-01-03')).toEqual(['final']);
    expect(read).toHaveBeenCalledWith(pageUrl('x-rechord'));
  });

  it('sees a report added on the last evening', async () => {
    const sameDay = live('rebellion', '2026-12-21');
    const read = site({ [pageUrl('rebellion')]: WITH_REPORT });
    const { drafts } = await checkLives([sameDay], '2026-12-28', { read });
    expect(drafts.map(({ reason }) => reason)).toEqual(['report']);
  });

  it('sees a report added in the middle of a tour', async () => {
    const tour = live('rebellion', '2026-12-26', { startDate: '2026-12-01' });
    const read = site({ [pageUrl('rebellion')]: WITH_REPORT });
    const { drafts } = await checkLives([tour], '2026-12-28', { read });
    expect(drafts.map(({ reason }) => reason)).toEqual(['report']);
  });

  it('never says there is no report when the sitemap missed the change', async () => {
    const read = site({ [pageUrl('x-rechord')]: WITH_REPORT });
    const { drafts } = await checkLives([xRechord], '2027-01-03', { read });
    expect(drafts.map(({ reason }) => reason)).toEqual(['report']);
  });

  it('asks after a week about a live without an official event page', async () => {
    const other = live('other', '2027-01-01', {
      sources: [
        { kind: 'official', url: 'https://hololive.hololivepro.com/news/20261129-01-426/' },
      ],
    });
    const read = site({});
    const reasons = async (today: string) =>
      (await checkLives([other], today, { read })).drafts.map(({ reason }) => reason);
    expect(await reasons('2027-01-07')).toEqual([]);
    expect(await reasons('2027-01-08')).toEqual(['no-page']);
    expect(await reasons('2027-02-05')).toEqual(['final']);
    expect(read).not.toHaveBeenCalled();
  });

  it('never takes a page it could not read for one without a report', async () => {
    const lives = [rebellion, live('missing', '2026-11-01'), xRechord];
    const read = site({ [pageUrl('x-rechord')]: WITHOUT_REPORT });
    const { drafts, failed } = await checkLives(lives, '2027-02-01', { read });
    expect(failed).toEqual([
      { slug: 'rebellion', error: `HTTP 503 for ${pageUrl('rebellion')}` },
      { slug: 'missing', error: 'its page is not in the sitemap' },
    ]);
    expect(drafts.map(({ slug }) => slug)).toEqual(['x-rechord']);
  });

  it('stops when the sitemap cannot be read', async () => {
    const read = site({ [EVENTS_SITEMAP]: '<html></html>' });
    await expect(checkLives([xRechord], '2027-02-01', { read })).rejects.toThrow('sitemap');
  });
});

describe('draftIssue', () => {
  it('marks each live, so that a second run finds it, open or closed', () => {
    const bodies = LIVES.map((one) => draftIssue(one, { kind: 'final', page: null }).body);
    expect(slugsIn(bodies)).toEqual(new Set(LIVES.map(({ slug }) => slug)));
    expect(slugsIn(['x', ''])).toEqual(new Set());
  });

  it('does not say it looked at a page the live does not have', () => {
    const body = (page: string | null) =>
      draftIssue(live('x', '2027-01-01'), { kind: 'final', page }).body;
    expect(body(pageUrl('x'))).toContain('公式のイベントページにレポートは見つかっていません');
    expect(body(null)).toContain('ジョブでは確かめられていません');
  });

  it('notifies nobody, whatever a title or an address has in it', () => {
    const drafts = [
      ...LIVES,
      live('at', '2027-01-01', { title: 'Live @someone', siteUrl: 'https://x.com/@someone' }),
    ].map((one) => draftIssue(one, { kind: 'no-page' }));
    expect(drafts.filter(({ title, body }) => /@\w/.test(title + body))).toEqual([]);
    // An address keeps working.
    expect(drafts.at(-1)?.body).toContain('- https://x.com/%40someone\n');
    const links = drafts.flatMap(({ body }) => body.match(/https:\S+/g) ?? []);
    expect(links.filter((url) => url.includes('\u200b'))).toEqual([]);
  });

  it('finds the event page of most lives, and only on the official site', () => {
    expect(LIVES.filter(eventPageOf).length).toBeGreaterThan(60);
    const elsewhere = { kind: 'official', url: 'https://example.com/events/x/' } as const;
    expect(eventPageOf({ sources: [elsewhere] })).toBeNull();
  });
});

describe('checkIssuesIn', () => {
  const bot = { login: 'github-actions[bot]', type: 'Bot' };
  const issue = (over: object = {}) => ({
    ...draftIssue(live('one', '2027-01-01'), { kind: 'no-page' }),
    state: 'open',
    user: bot,
    author_association: 'NONE',
    ...over,
  });
  const slugs = (...issues: object[]) => [
    ...slugsIn(checkIssuesIn([issues]).map(({ body }) => body)),
  ];
  const owner = { user: { login: 'owner', type: 'User' }, author_association: 'OWNER' };

  it("knows the job's Issues on every page of the answer, open, closed or renamed", () => {
    const [open, closed] = checkIssuesIn([[issue()], [issue({ state: 'closed' })]]);
    expect([open.state, closed.state]).toEqual(['open', 'closed']);
    expect(slugs(issue({ title: 'renamed' }))).toEqual(['one']);
  });

  it('leaves out PRs, and Issues without a body or a marker', () => {
    expect(slugs(issue({ pull_request: {} }), issue({ body: null }), issue({ body: 'x' }))).toEqual(
      [],
    );
  });

  it('believes no marker from anyone else', () => {
    const stranger = { login: 'someone', type: 'User' };
    expect(slugs(issue({ user: stranger }))).toEqual([]);
    expect(slugs(issue({ user: stranger, author_association: 'CONTRIBUTOR' }))).toEqual([]);
    expect(slugs(issue({ user: null }))).toEqual([]);
    // Another app's bot, or a person with the job's name.
    expect(slugs(issue({ user: { login: 'other[bot]', type: 'Bot' } }))).toEqual([]);
    expect(slugs(issue({ user: { ...bot, type: 'User' } }))).toEqual([]);
  });

  it("counts the owner's only with the title, not one that quotes a marker", () => {
    expect(slugs(issue(owner))).toEqual(['one']);
    expect(slugs(issue({ ...owner, title: 'The setlist check quotes a marker' }))).toEqual([]);
  });

  it('fails on an answer that is not a list, rather than finding none', () => {
    expect(() => checkIssuesIn({ message: 'Not Found' })).toThrow('no list');
    expect(() => checkIssuesIn([{ message: 'Not Found' }])).toThrow('no list');
  });
});

describe('runCheck', () => {
  /** A repository that keeps the Issues between runs. */
  function setUp(lives: Live[], pages: Record<string, string> = {}) {
    const issues: { state: string; body: string }[] = [];
    const lines: string[] = [];
    const create = vi.fn((draft: IssueDraft) => {
      issues.push({ state: 'open', body: draft.body });
      return `issue ${issues.length}`;
    });
    const run = (over: Partial<Parameters<typeof runCheck>[0]> = {}) =>
      runCheck({
        lives,
        records: {},
        today: '2027-03-01',
        since: '2026-01-01',
        read: site(pages),
        issues: () => issues,
        create,
        log: (line) => lines.push(line),
        warn: (line) => lines.push(`warned ${line}`),
        ...over,
      });
    return { issues, lines, create, run };
  }
  const noPage = (slug: string, endDate = '2027-01-01') => live(slug, endDate, { sources: [] });

  it('opens one Issue for a live, however often it runs and even once that is closed', async () => {
    const { issues, lines, create, run } = setUp([noPage('one')]);
    await run();
    await run();
    expect(create).toHaveBeenCalledTimes(1);
    issues[0].state = 'closed';
    await run();
    expect(create).toHaveBeenCalledTimes(1);
    expect(lines.at(-1)).toBe('warned one: its Issue was closed without a record');
  });

  it('opens only a few in a run, the oldest first, and the rest in the next ones', async () => {
    const lives = Array.from({ length: 7 }, (_, i) => noPage(`l${i}`, `2027-01-0${7 - i}`));
    const { issues, create, run } = setUp(lives);
    await run();
    expect(create.mock.calls.map(([{ slug }]) => slug)).toEqual(['l6', 'l5', 'l4', 'l3', 'l2']);
    expect(issues).toHaveLength(MAX_ISSUES_PER_RUN);
    await run();
    expect(issues).toHaveLength(7);
  });

  it('opens nothing in a dry run', async () => {
    const { create, lines, run } = setUp([noPage('one')]);
    await run({ create: null });
    expect(create).not.toHaveBeenCalled();
    expect(lines.at(-1)).toContain('would open 「セットリストの確認: Live one（2027-01-01）」');
  });

  it('fails when a live could not be checked, after asking about the others', async () => {
    const { create, run } = setUp([live('rebellion', '2026-12-16'), noPage('one')]);
    await expect(run()).rejects.toThrow('1 live(s) could not be checked');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('opens nothing when it cannot see which Issues exist', async () => {
    const { create, run } = setUp([noPage('one')]);
    const issues = () => {
      throw new Error('gh failed');
    };
    await expect(run({ issues })).rejects.toThrow('gh failed');
    expect(create).not.toHaveBeenCalled();
  });
});
