import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { TalentPair, type TalentPairPerson } from '@/components/TalentPair/TalentPair';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { getLatestStreamDate, getTalentPairStreams, getTalents } from '@/db/queries';
import {
  canonicalPair,
  type TalentPair as Pair,
  parsePairSearchParams,
  type RawPairSearchParams,
} from '@/domain/talent/talent-pair';
import { pairNameColors, pairTheme, talentTheme } from '@/domain/talent/talent-theme';
import { canonicalTalentPairPath, talentPath, talentsHref } from '@/domain/talent/talent-url';
import type { Talent } from '@/domain/types';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { fillTemplate } from '@/utils/template';

import { SAMPLE_PARTNER_ID, SAMPLE_TALENT_ID } from '../../../sample-params';

interface PageProps {
  params: Promise<{ lang: string; talentId: string; partnerId: string }>;
  searchParams: Promise<RawPairSearchParams>;
}

/** The same pictures as on `/talents`, by talent id. */
const PICTURES = new Map(
  TALENT_PICTURES.map(({ talentId, videoId, crop }) => [talentId, { videoId, crop }]),
);

/** A path segment as the id it names; null when it can't be decoded. */
function decodeId(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Both talents, in the URL's order, or null when either isn't in the roster. */
async function findPair(
  rawFirst: string,
  rawSecond: string,
): Promise<{ first: Talent; second: Talent } | null> {
  const firstId = decodeId(rawFirst);
  const secondId = decodeId(rawSecond);
  if (firstId === null || secondId === null || firstId === secondId) return null;
  const roster = await getTalents();
  const first = roster.find((talent) => talent.id === firstId);
  const second = roster.find((talent) => talent.id === secondId);
  return first && second ? { first, second } : null;
}

// One pair per locale at build, not every pair: there are thousands. Every other
// pair is rendered on its first request (see `sample-params.ts`).
export function generateStaticParams() {
  return [{ talentId: SAMPLE_TALENT_ID, partnerId: SAMPLE_PARTNER_ID }];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, talentId, partnerId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const found = await findPair(talentId, partnerId);
  if (!found) return { title: dict.meta.talentNotFound };
  const names = {
    first: localizedTalentName(found.first, locale),
    second: localizedTalentName(found.second, locale),
  };
  return pageMetadata({
    locale,
    // Both orders are pages, but one of them is canonical (the ids in code-unit
    // order), so search engines see one page per pair.
    path: canonicalTalentPairPath(locale, found.first.id, found.second.id).slice(
      `/${locale}`.length,
    ),
    title: fillTemplate(dict.meta.talentPairTitle, names),
    description: fillTemplate(dict.meta.talentPairDescription, names),
    defaultImageAlt: dict.meta.rootTitle,
  });
}

/**
 * `/talents/[talentId]/with/[partnerId]` (#400): the streams two talents were both
 * in, linked from the talent page's collaborators.
 *
 * The URL's first id is whose page you came from (owner, 2026-12-03): their name
 * first, the gradient from their colour, the way back to them, their filter first.
 * Either order is a page, with the same streams and numbers from the same cache
 * entries; the code-unit order is the canonical URL. An unknown id, or the same id
 * twice, is not found. That is checked against the cached roster before anything
 * streams, so it gets a real 404 status (#284): once the response streams, the
 * status is fixed at 200.
 */
export default async function TalentPairPage({ params, searchParams }: PageProps) {
  const { talentId, partnerId } = await params;
  if (!(await findPair(talentId, partnerId))) notFound();
  return (
    <Suspense
      fallback={
        <PageContainer gap="md" aria-busy="true">
          <div className="h-5 w-40 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-64 animate-pulse rounded-2xl bg-white/[0.04] motion-reduce:animate-none" />
        </PageContainer>
      }
    >
      <TalentPairContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function person(talent: Talent, locale: Locale, nameColor: string | null): TalentPairPerson {
  return {
    id: talent.id,
    name: localizedTalentName(talent, locale),
    color: talent.color,
    nameColor,
    picture: PICTURES.get(talent.id),
  };
}

async function TalentPairContent({ params, searchParams }: PageProps) {
  const [{ lang, talentId, partnerId }, rawQuery] = await Promise.all([params, searchParams]);
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;

  const found = await findPair(talentId, partnerId);
  // Checked before streaming. This only matters if the roster changed in between.
  if (!found) notFound();

  const pair: Pair = { first: found.first.id, second: found.second.id };
  const asked = parsePairSearchParams(rawQuery, pair);
  const [dict, importedThrough, firstRead] = await Promise.all([
    getDictionary(locale),
    getLatestStreamDate(),
    getTalentPairStreams(pair, asked.host, asked.page),
  ]);
  // A filter with nothing in it (an old or hand-made link) shows every stream.
  const empty = asked.host !== null && firstRead.filteredCount === 0;
  const data = empty ? await getTalentPairStreams(pair, null, 1) : firstRead;
  const host = empty ? null : asked.host;

  // Both colours make the gradient. If one can't be used, the page has the first
  // one's colours (or the site's), and each name is coloured on its own.
  const theme = pairTheme(found.first.color, found.second.color);
  const names = pairNameColors(theme, found.first.color, found.second.color);
  // The breadcrumb follows the canonical URL (ids in code-unit order), so both orders
  // describe the same page the same way.
  const canonical = canonicalPair(found.first.id, found.second.id);
  const [canonicalFirst, canonicalSecond] =
    canonical.first === found.first.id ? [found.first, found.second] : [found.second, found.first];
  const firstName = localizedTalentName(canonicalFirst, locale);
  const secondName = localizedTalentName(canonicalSecond, locale);
  return (
    <TalentTheme theme={theme?.page ?? talentTheme(found.first.color)} gradient={theme}>
      <PageContainer gap="md">
        <JsonLd
          data={buildBreadcrumbJsonLd(getSiteUrl(), [
            { name: SITE_NAME, path: `/${locale}` },
            { name: dict.meta.talentsTitle, path: talentsHref(locale) },
            { name: firstName, path: talentPath(locale, canonicalFirst.id) },
            {
              name: fillTemplate(dict.meta.talentPairTitle, {
                first: firstName,
                second: secondName,
              }),
              path: canonicalTalentPairPath(locale, found.first.id, found.second.id),
            },
          ])}
        />
        <TalentPair
          first={person(found.first, locale, names.first)}
          second={person(found.second, locale, names.second)}
          summary={data.summary}
          importedThrough={importedThrough}
          host={host}
          filteredCount={data.filteredCount}
          page={data.page}
          totalPages={data.totalPages}
          rows={data.rows}
          labels={dict.talent.pair}
          locale={locale}
        />
      </PageContainer>
    </TalentTheme>
  );
}
