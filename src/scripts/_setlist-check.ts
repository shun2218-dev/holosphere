/**
 * The logic of the weekly setlist check (#533), apart from the network and GitHub: which
 * past lives nobody has checked yet, whether the official page has a report now, and the
 * Issue that asks a person to look. Nothing here writes a setlist or a `none` record.
 *
 * Text from a page is only searched, never kept: no title, song or sentence from it gets
 * into an Issue, a log or a command.
 */
import { type Live, livePhase, type SetlistRecord } from '@/domain/live/live';
import { CHECK_AFTER_DAYS, daysSince } from '@/domain/live/setlist-check';
import { japanToday } from '@/domain/talent/next-celebration';

export const EVENTS_SITEMAP = 'https://hololive.hololivepro.com/wp-sitemap-posts-events-1.xml';
/**
 * Only lives whose last day is this or later. The 55 before it had no setlist when the
 * job was added, and #506 goes through those, so the first run doesn't open 55 Issues.
 */
export const FIRST_LAST_DAY = '2026-12-28';
/** A live without an official event page can't be watched, so a person looks after a week. */
export const NO_PAGE_AFTER_DAYS = 7;
/** The rest wait for the next week's run. */
export const MAX_ISSUES_PER_RUN = 5;

const EVENT_PAGE = /^https:\/\/hololive\.hololivepro\.com\/(?:en\/)?events\/[\w%-]+\/$/;

/** `day` plus `days`, both as YYYY-MM-DD. */
function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The live's page on the official site, which gets the report later. */
export function eventPageOf({ sources }: Pick<Live, 'sources'>): string | null {
  return sources.find(({ url }) => EVENT_PAGE.test(url))?.url ?? null;
}

/** The past lives with neither a setlist nor a `none` record, the oldest first. */
export function uncheckedLives(
  lives: readonly Live[],
  records: Readonly<Record<string, SetlistRecord | undefined>>,
  { today, since }: { today: string; since: string },
): Live[] {
  return lives
    .filter(
      (live) =>
        live.endDate >= since &&
        livePhase(live, today) === 'past' &&
        !Object.hasOwn(records, live.slug),
    )
    .toSorted((a, b) => a.endDate.localeCompare(b.endDate) || a.slug.localeCompare(b.slug));
}

/**
 * The day in Japan each event page last changed, by URL. Throws on anything it doesn't
 * expect: a sitemap we can't read must never look like "nothing has changed".
 */
export function parseSitemap(xml: string): Map<string, string> {
  if (!/<urlset[\s>]/.test(xml) || !xml.trimEnd().endsWith('</urlset>')) {
    throw new Error('the sitemap is not a complete <urlset>');
  }
  const pages = new Map<string, string>();
  for (const [index, entry] of xml.split('<url>').slice(1).entries()) {
    const url = /<loc>([^<]+)<\/loc>/.exec(entry)?.[1];
    const changed = Date.parse(/<lastmod>([^<]+)<\/lastmod>/.exec(entry)?.[1] ?? '');
    if (!url || Number.isNaN(changed)) {
      throw new Error(`entry ${index + 1} of the sitemap has no address or no date`);
    }
    pages.set(url, japanToday(new Date(changed)));
  }
  if (pages.size === 0) throw new Error('the sitemap is empty');
  return pages;
}

/** What a report's captions (「M4「…」」) say about its songs: only numbers. */
export interface Report {
  captions: number;
  highest: number;
}

/**
 * The report on an event page, or null when there is none yet. Every event page has a
 * "content detail" part, and one with a report also has a "content report" part. Throws
 * when it has neither, because the site has changed and "no report" could be wrong.
 */
export function findReport(html: string): Report | null {
  const numbers = new Set(
    [...html.matchAll(/>\s*M(\d{1,3})\s*[「『]/g)].map(([, number]) => Number(number)),
  );
  if (html.includes('<!--content report-->') || numbers.size > 0) {
    return { captions: numbers.size, highest: Math.max(0, ...numbers) };
  }
  if (!html.includes('<!--content detail-->')) throw new Error('not the event page we know');
  return null;
}

export type Reason =
  | { kind: 'report'; page: string; changedOn: string; report: Report }
  | { kind: 'no-page' }
  | { kind: 'final'; page: string | null };

export const markerOf = (slug: string) => `<!-- setlist-check: ${slug} -->`;

/** The lives these Issue bodies are for. */
export function slugsIn(bodies: readonly string[]): Set<string> {
  return new Set(
    bodies.flatMap((body) =>
      [...body.matchAll(/<!-- setlist-check: ([a-z0-9-]+) -->/g)].map(([, slug]) => slug),
    ),
  );
}

export interface IssueDraft {
  slug: string;
  reason: Reason['kind'];
  title: string;
  body: string;
}

function explain(reason: Reason): string {
  if (reason.kind === 'no-page') {
    return '公式のイベントページが `lives.ts` にないので、ジョブではレポートの有無を確かめられません。人が探してください。';
  }
  if (reason.kind === 'final') {
    const found = reason.page
      ? '公式のイベントページにレポートは見つかっていません'
      : '公式のイベントページが `lives.ts` にないので、ジョブでは確かめられていません';
    return `最終日から${CHECK_AFTER_DAYS}日以上たちましたが、${found}。最後の確認をしてください。`;
  }
  const { captions, highest } = reason.report;
  const songs =
    captions > 0
      ? `番号付きの曲名が${captions}件あり、いちばん大きい番号は M${highest} です。`
      : '番号付きの曲名は見つかりませんでした。';
  return `公式のイベントページに、公演のレポートが載ったようです（${reason.changedOn} 更新）: ${reason.page}\n${songs}`;
}

/** Everything in it comes from `lives.ts` and from numbers, never from a page's text. */
export function draftIssue(live: Live, reason: Reason): IssueDraft {
  const dates =
    live.startDate === live.endDate ? live.startDate : `${live.startDate}～${live.endDate}`;
  const links = [
    ...new Set([...live.sources.map(({ url }) => url), ...(live.siteUrl ? [live.siteUrl] : [])]),
  ];
  // A zero-width space, so that no title or address can notify anyone.
  const quiet = (text: string) => text.replaceAll('@', '@\u200b');
  return {
    slug: live.slug,
    reason: reason.kind,
    title: quiet(`セットリストの確認: ${live.title}（${dates}）`),
    body: `${markerOf(live.slug)}
${quiet(explain(reason))}

- 公演: ${quiet(live.title)}（${dates}、\`${live.slug}\`）
${links.map((url) => `- ${quiet(url)}`).join('\n')}

## 手順

1. 公式のページ、本人かレーベルの告知、報道を見る。setlist.fm と LiveFans は使わない。
2. 曲が分かったら、\`src/data/live-setlists.ts\` に出典と一緒に書く。全曲と曲順がそろっていれば \`full\`、そうでなければ \`partial\`。番号が飛んでいるレポートだけでは \`full\` にしない。
3. どこにもなければ、${addDays(live.endDate, CHECK_AFTER_DAYS)} 以降に見た日と、見たページを \`none\` で書く。それより前は、この Issue を開いたままにする。

レポートの文章と写真は、サイトにも Issue にも写さない。記録がデータに入るまで閉じない（同じ公演の Issue は、もう作られない）。

週1回のジョブ（\`.github/workflows/setlist-check.yml\`、#533）が作成。
`,
  };
}

export interface CheckDeps {
  /** The text at an official address. Throws when it can't be read. */
  read: (url: string) => Promise<string>;
}

export interface CheckResult {
  drafts: IssueDraft[];
  /** Nothing to ask yet: these are looked at again next week. */
  waiting: string[];
  /** Nobody can tell whether these have a report, so the run must fail. */
  failed: { slug: string; error: string }[];
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Look at every live once, one page at a time. A live that can't be read is `failed`, not
 * "no report", and doesn't stop the others. An unreadable sitemap stops the run.
 */
export async function checkLives(
  lives: readonly Live[],
  today: string,
  { read }: CheckDeps,
): Promise<CheckResult> {
  const result: CheckResult = { drafts: [], waiting: [], failed: [] };
  const sitemap = lives.some(eventPageOf) ? parseSitemap(await read(EVENTS_SITEMAP)) : new Map();
  for (const live of lives) {
    const days = daysSince(live, today);
    const page = eventPageOf(live);
    let reason: Reason | null = null;
    if (page) {
      try {
        const changedOn: string | undefined = sitemap.get(page);
        if (!changedOn) throw new Error('its page is not in the sitemap');
        // A page that hasn't changed since the last day can't have a report.
        const report = changedOn > live.endDate ? findReport(await read(page)) : null;
        if (report) reason = { kind: 'report', page, changedOn, report };
      } catch (error) {
        result.failed.push({ slug: live.slug, error: message(error) });
        continue;
      }
    }
    if (!reason && days >= CHECK_AFTER_DAYS) reason = { kind: 'final', page };
    if (!reason && !page && days >= NO_PAGE_AFTER_DAYS) reason = { kind: 'no-page' };
    if (reason) result.drafts.push(draftIssue(live, reason));
    else result.waiting.push(live.slug);
  }
  return result;
}

export interface CheckIssue {
  state: string;
  body: string;
}

export interface RunOptions extends CheckDeps {
  lives: readonly Live[];
  records: Readonly<Record<string, SetlistRecord | undefined>>;
  today: string;
  since: string;
  /** Every Issue the job has opened, closed ones too. */
  issues: () => CheckIssue[];
  /** Opens one and returns its address. Null in a dry run, which only prints. */
  create: ((draft: IssueDraft) => string) | null;
  log: (line: string) => void;
}

/**
 * One run: at most one Issue per live, ever, and `MAX_ISSUES_PER_RUN` in a run. Throws at
 * the end when a live couldn't be checked, after asking about the others.
 */
export async function runCheck({
  lives,
  records,
  today,
  since,
  read,
  issues,
  create,
  log,
}: RunOptions): Promise<void> {
  log(`${create ? 'Create' : 'Dry run'}: ${today} in Japan, lives that ended from ${since}`);
  const unchecked = uncheckedLives(lives, records, { today, since });
  if (unchecked.length === 0) log('- no live to check');

  const existing = issues();
  const asked = slugsIn(existing.map(({ body }) => body));
  const open = slugsIn(existing.filter(({ state }) => state === 'open').map(({ body }) => body));
  for (const { slug } of unchecked) {
    if (open.has(slug)) log(`- ${slug}: its Issue is open`);
    else if (asked.has(slug)) log(`- ${slug}: WARNING, its Issue was closed without a record`);
  }

  const { drafts, waiting, failed } = await checkLives(
    unchecked.filter(({ slug }) => !asked.has(slug)),
    today,
    { read },
  );
  for (const slug of waiting) log(`- ${slug}: nothing yet, looked at again next week`);
  for (const { slug, error } of failed) log(`- ${slug}: FAILED, ${error}`);
  for (const [index, draft] of drafts.entries()) {
    const result =
      index >= MAX_ISSUES_PER_RUN
        ? `over ${MAX_ISSUES_PER_RUN} in one run, left for next week`
        : create
          ? `opened ${create(draft)}`
          : `would open 「${draft.title}」`;
    log(`- ${draft.slug} (${draft.reason}): ${result}`);
  }
  if (failed.length > 0) throw new Error(`${failed.length} live(s) could not be checked`);
}
