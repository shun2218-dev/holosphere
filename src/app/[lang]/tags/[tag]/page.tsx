import type { Metadata } from 'next';
import { Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { TagTalents } from '@/components/TagTalents/TagTalents';
import { TagVideos } from '@/components/TagVideos/TagVideos';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { loadingPlaceholder } from '@/components/ui/loading-placeholder';
import { getStreams, getTalents } from '@/db/queries';
import { tagFromParam, tagSegment } from '@/domain/tag/tag-url';
import { buildTagView } from '@/domain/tag/tag-view';
import { talentPath } from '@/domain/talent/talent-url';
import { talentRef, videoRef } from '@/domain/view/refs';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import { canonicalTagRedirect } from '@/ingestion/tags';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { cn } from '@/utils/cn';
import { displayTitleClass } from '@/utils/display-title';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string; tag: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, tag: rawTag } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const tag = tagFromParam(rawTag);
  if (!tag) return { title: dict.tags.title };

  return pageMetadata({
    locale,
    // Another spelling of a known tag is redirected by the proxy (#383); if it is ever
    // rendered anyway, its canonical link still names the canonical spelling.
    path: `/tags/${tagSegment(canonicalTagRedirect(tag) ?? tag)}`,
    title: fillTemplate(dict.tag.heading, { tag }),
    description: fillTemplate(dict.meta.tagDescription, { tag }),
  });
}

// Deliberately NO `generateStaticParams`: tags are free vocabulary, so the set
// is unbounded and changes with every ingest. Rendered on demand; the `use
// cache` reads below make that cheap.

const MAIN = 'mx-auto w-full max-w-[1280px] flex-1 text-ink';
const HEAD = 'px-5 pt-5 md:px-10 md:pt-8';

/**
 * `/tags/[tag]` — one tag's view: the streams carrying it and the talents who
 * stream it.
 *
 * The tag list and a talent's top games lead here (`docs/OOUI_MODEL.md` §3.5).
 * The newest video's picture is the backdrop.
 *
 * Data is the two cached slices the rest of the app already shares, filtered in
 * memory by a pure builder: no new query, no request-path fetching. The whole
 * body is `<Suspense>`-bound because the params only exist at request time
 * (Cache Components' blocking-route rule), and because the `getStreams()` read
 * is the heavy one — the frame paints while it resolves. The placeholder has no
 * links: the real ones replace it, so a link in it would lose keyboard focus.
 *
 * **No-shaming:** the talent list is in roster order and carries no rank. See
 * `buildTagView`'s ordering note.
 */
export default function TagPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <main className={MAIN} aria-busy="true" {...loadingPlaceholder}>
          <div className={HEAD}>
            <div className="h-5 w-40 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
            <div className="mt-5 h-16 w-72 max-w-full animate-pulse rounded bg-white/10 motion-reduce:animate-none md:h-28" />
          </div>
          <div className="mt-28 h-dvh animate-pulse bg-white/[0.04] motion-reduce:animate-none md:mt-36" />
        </main>
      }
    >
      <TagContent params={params} />
    </Suspense>
  );
}

async function TagContent({ params }: PageProps) {
  const { lang, tag: rawTag } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.tag;

  // A malformed segment is an empty tag, not a 404: tags are free vocabulary,
  // and "nobody has used this" is a real, renderable answer.
  const tag = tagFromParam(rawTag) ?? '';

  const [streams, roster] = await Promise.all([getStreams(), getTalents()]);
  const view = buildTagView(streams, roster, tag);
  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));

  // A host with no roster row keeps its id as its name. It has no page, so no link.
  const refFor = (talentId: string) => {
    const talent = talentsById.get(talentId);
    return talent
      ? talentRef(
          talentId,
          { name: localizedTalentName(talent, locale), color: talent.color },
          talentPath(locale, talentId),
        )
      : talentRef(talentId);
  };

  const number = new Intl.NumberFormat(locale);
  const count = (value: number, one: string, other: string) =>
    value === 1 ? one : fillTemplate(other, { count: number.format(value) });
  const summary = [
    count(view.streamCount, t.streamOne, t.streamOther),
    // Not `talents`: the videos can have hosts who aren't in the roster.
    count(view.hostCount, t.hostOne, t.hostOther),
  ].join(t.separator);
  const [newest] = view.recent;

  return (
    <main className={MAIN}>
      <JsonLd
        data={buildBreadcrumbJsonLd(getSiteUrl(), [
          { name: SITE_NAME, path: `/${locale}` },
          { name: dict.tags.title, path: `/${locale}/tags` },
          { name: fillTemplate(t.heading, { tag }), path: `/${locale}/tags/${tagSegment(tag)}` },
        ])}
      />
      {newest ? <Backdrop art={[{ videoId: newest.id, vertical: newest.vertical }]} /> : null}
      <div className={HEAD}>
        <Breadcrumb
          href={`/${locale}/tags`}
          label={t.backToTags}
          navLabel={dict.nav.breadcrumb}
          testId="back-to-tags"
        />
        <h1
          className={cn(
            'mt-5 font-light text-accent [overflow-wrap:anywhere]',
            displayTitleClass(tag || dict.tags.title, 'tag'),
          )}
        >
          {tag ? fillTemplate(t.heading, { tag }) : dict.tags.title}
        </h1>
        {newest ? (
          <p className="mt-3 text-[17px] tabular-nums" data-testid="tag-summary">
            {summary}
          </p>
        ) : (
          <p className="mt-6 pb-16 text-[17px]" data-testid="tag-empty">
            {t.empty}
          </p>
        )}
      </div>

      {newest ? (
        <div className="pt-9 pb-12 md:pt-12 md:pb-16">
          <TagVideos
            videos={view.recent.map((stream) => {
              const [talent, coOwner] = stream.ownerIds.map(refFor);
              return {
                ...videoRef(stream.id, stream.title),
                talent,
                ...(coOwner ? { coOwner } : {}),
                startedAt: stream.startedAt,
                durationMin: stream.durationMin,
              };
            })}
            locale={locale}
            labels={t.videos}
          />
          {view.talents.length > 0 ? (
            <div className="mx-5 mt-10 border-line border-t pt-8 md:mx-10 md:mt-16 md:pt-12">
              <TagTalents
                talents={view.talents.map(({ talentId, streamCount }) => ({
                  ...refFor(talentId),
                  streamCount,
                }))}
                hasOtherHosts={view.hostCount > view.talents.length}
                locale={locale}
                labels={t.talents}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
