import { BRANCH_PARAM } from '@/domain/branch/branch-param';
import { BRANCH_LABELS, BRANCHES } from '@/domain/types';
import { SITE_NAME } from '@/site';

/**
 * `/llms.txt` (#441): what the site is, where its numbers come from and what they
 * mean, for AI assistants and the people who read them. The format is the
 * llmstxt.org proposal: a `#` title, a `>` summary, then sections of links.
 *
 * Written in English with the Japanese terms the pages use, because the pages are
 * in both languages. It states only facts the site and its docs already state:
 * the number definitions are the ones the pages print in their notes.
 *
 * Static on purpose: no database read, so it never fails and costs nothing. The
 * freshness section says how often each kind of number is refreshed, not when it
 * last was; each page prints its own date.
 */
export function buildLlmsTxt(siteUrl: string): string {
  const origin = siteUrl.replace(/\/+$/, '');
  const page = (path: string) => `${origin}/en${path}`;
  const pageJa = (path: string) => `${origin}/ja${path}`;
  /** A link to the English page, its description, then the Japanese page. */
  const link = (name: string, path: string, text: string) =>
    `- [${name}](${page(path)}): ${text} (日本語: ${pageJa(path)})`;

  return `# ${SITE_NAME}

> ${SITE_NAME} is an unofficial fan site about hololive (hololive production) VTubers: their songs and covers, how their videos' views grow, and who they stream with. It is not affiliated with COVER Corporation or hololive production. Every number comes from public YouTube data, collected by scheduled jobs.

HoloSphere はファンが作った非公式サイトです。カバー株式会社・ホロライブプロダクションとは関係ありません。数字は YouTube の公開データを毎日集計したものです。

## Where the data comes from

- The YouTube Data API (videos, channels, playlist items) and the channels' public RSS feeds, read by scheduled background jobs. Pages read only the site's own database; nothing is fetched from YouTube when a page is viewed.
- The roster (names, branches, generations, debut dates) is kept by hand from the official site.
- Tags (games, song titles) are derived automatically from video titles and descriptions, so a video can be missing a tag or have a wrong one.

## What the numbers mean

- **Views (再生数)**: the view count YouTube reports for a video, as of the date the page shows ("再生数は{date}に更新" / "views updated {date}"). A hidden count is shown as unknown, never as 0.
- **Views gained on a talent's page (〜日間の再生 / Views gained over N days)**: how much the total views of the videos on their own channel grew from the first reading to the latest one; the label names the number of days. The chart below it splits the same growth into weeks; a week with no reading is shown as no record, not as zero growth. A fall in the total (a deleted or private video) counts as 0.
- **Views gained by a song (+N回)**: how much a song's videos gained over up to 7 days, ending at the song's latest reading. Only songs that gained views are listed.
- **Collabs (コラボ, 一緒に出た企画の回数)**: the number of collab events, not videos. When several talents streamed the same event on their own channels, that is one collab. Shorts are not counted.
- **Songs (曲)**: videos tagged as covers (歌ってみた) or originals, grouped by song title. Known alternate spellings of a title count as one song. Dance covers without singing (踊ってみた) are listed apart and do not count as songs. The music list (/music) leaves out karaoke streams (歌枠) and Shorts by default; its filters bring them in.
- **Streams and airtime (配信・動画, 配信時間)**: videos and live streams on a talent's own channel, and their length.

## How fresh the data is

- New videos: checked about every 2 hours.
- View counts: read about every 12 hours.
- Derived numbers (views gained, song lists, collab tables): rebuilt once a day.
- Each page prints the date its numbers are from. Pages are cached, so one can be up to about an hour behind the database.

## Main sections

${link('Home', '', 'search songs by title or talent; songs many talents have sung; songs gaining views.')}
${link('Music', '/music', 'every cover and original song video, searchable and filterable.')}
${link('Songs', '/music/songs', `every song, most widely covered first. Each song has a page with all its videos: ${page('/music/songs/{song}')}.`)}
${link('Talents', '/talents', `everyone, by branch and generation. Each talent has a page (${page('/talents/{id}')}), a music page (${page('/talents/{id}/music')}) and a page per collab partner (${page('/talents/{id}/with/{partner}')}).`)}
${link('Activity', '/talents?view=activity', 'what is happening across hololive this week.')}
${link('Collab map', '/talents?view=collab', 'who streams with whom.')}
${link('Lives', '/lives', 'solo lives, fes., group lives and tours, past and announced, kept by hand from official pages and reports; not every live is listed. Each has a page with its performers and, when confirmed, its setlist.')}
${link('Tags', '/tags', 'games and other stream tags.')}
${BRANCHES.map((branch) => link(`hololive ${BRANCH_LABELS[branch]}`, `/branches/${BRANCH_PARAM[branch]}`, "one branch's groups and members, next lives and newest songs.")).join('\n')}

## Optional

- [Sitemap](${origin}/sitemap.xml): the main lists, every talent and their music page, and every song, in both languages. Pair pages and single tags are not in it.
`;
}
