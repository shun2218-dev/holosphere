import { rawSearchParamsOf } from '@/domain/search-params';
import {
  parseBatchStart,
  parseTalentMusicParams,
  ROWS_PER_LOAD,
} from '@/domain/talent/talent-music';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';

import { getTalentMusicData, talentSongView } from '../song-rows';

/** Shared caches keep a batch for 5 minutes, and serve a stale one for an hour. */
const CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=3600';

const notFound = () =>
  Response.json({ error: 'Not found' }, { status: 404, headers: { 'X-Robots-Tag': 'noindex' } });

/**
 * `GET /{lang}/talents/{talentId}/music/rows?tab=…&from=96` (#428): the next batch
 * of a talent's music page list, rows `[from, from + 96)` of the view the other
 * params name. The page sends the first batch itself; 「もっと見る」 past it fetches
 * the rest from here, one batch at a time, so no response carries more than
 * {@link ROWS_PER_LOAD} rows.
 *
 * It lives under `[lang]` on purpose. `next.config.ts` rewrites every path whose
 * first segment isn't a locale to the 404 page before dynamic routes match, so a
 * dynamic route under `/api/` never runs. The proxy passes locale paths through.
 *
 * Every read is a `use cache` query (the roster, and what the talent's page needs of
 * their videos), so this adds no database read of its own. An unknown talent is a 404,
 * checked before the per-talent read.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ lang: string; talentId: string }> },
): Promise<Response> {
  const { lang, talentId: rawId } = await params;
  if (!isLocale(lang)) return notFound();
  const url = new URL(request.url);
  const start = parseBatchStart(url.searchParams.get('from'));
  if (start === null) {
    return Response.json(
      { error: 'from must be a positive multiple of 96' },
      { status: 400, headers: { 'X-Robots-Tag': 'noindex' } },
    );
  }
  let talentId: string;
  try {
    talentId = decodeURIComponent(rawId);
  } catch {
    return notFound();
  }
  const data = await getTalentMusicData(talentId);
  if (!data) return notFound();

  const dict = await getDictionary(lang);
  const view = talentSongView(
    data,
    parseTalentMusicParams(rawSearchParamsOf(url.searchParams)),
    lang,
    dict,
  );
  const total = view.list.items.length;
  return Response.json(
    {
      groups: start < total ? view.batch(start) : [],
      next: start + ROWS_PER_LOAD < total ? start + ROWS_PER_LOAD : null,
      // The list as it is now: it can have grown since the page was sent.
      total,
    },
    { headers: { 'Cache-Control': CACHE_CONTROL, 'X-Robots-Tag': 'noindex' } },
  );
}
