import {
  getTalentMusicData,
  talentSongView,
} from '@/app/[lang]/talents/[talentId]/music/song-rows';
import {
  parseBatchStart,
  parseTalentMusicParams,
  ROWS_PER_LOAD,
} from '@/domain/talent/talent-music';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';

/**
 * `GET /api/talents/[talentId]/music-rows?lang=ja&tab=…&from=96` (#428): the next
 * batch of a talent's music page list, rows `[from, from + 96)` of the view the
 * other params name. The page sends the first batch itself; 「もっと見る」 past it
 * fetches the rest from here, one batch at a time, so no request carries more than
 * {@link ROWS_PER_LOAD} rows.
 *
 * Every read is a `use cache` query (the catalog, the roster, the talent's karaoke
 * streams), so this adds no database read of its own. It runs per request because
 * the view is in the query, like the page. `/api/` is outside the proxy and
 * disallowed in robots.txt.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ talentId: string }> },
): Promise<Response> {
  const url = new URL(request.url);
  const start = parseBatchStart(url.searchParams.get('from'));
  if (start === null) {
    return Response.json({ error: 'from must be a positive multiple of 96' }, { status: 400 });
  }
  let talentId: string;
  try {
    talentId = decodeURIComponent((await params).talentId);
  } catch {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }
  const data = await getTalentMusicData(talentId);
  if (!data) return Response.json({ error: 'Not found' }, { status: 404 });

  const lang = url.searchParams.get('lang') ?? '';
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const view = talentSongView(
    data,
    parseTalentMusicParams(Object.fromEntries(url.searchParams)),
    locale,
    dict,
  );
  const total = view.list.items.length;
  return Response.json({
    groups: start < total ? view.batch(start) : [],
    next: start + ROWS_PER_LOAD < total ? start + ROWS_PER_LOAD : null,
  });
}
