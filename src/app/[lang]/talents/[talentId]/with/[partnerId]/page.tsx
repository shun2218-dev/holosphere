import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';

import { TalentPair, type TalentPairPerson } from '@/components/TalentPair/TalentPair';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { getLatestStreamDate, getTalentPairStreams, getTalents } from '@/db/queries';
import {
  isCanonicalPair,
  type TalentPair as Pair,
  parsePairSearchParams,
  type RawPairSearchParams,
} from '@/domain/talent/talent-pair';
import { pairTheme } from '@/domain/talent/talent-theme';
import { talentPairPath } from '@/domain/talent/talent-url';
import type { Talent } from '@/domain/types';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import { fillTemplate } from '@/utils/template';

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

// No `generateStaticParams`, like the talent page: there are thousands of pairs.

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
  return {
    title: fillTemplate(dict.meta.talentPairTitle, names),
    description: fillTemplate(dict.meta.talentPairDescription, names),
    // Always the canonical order, so the swapped URL never competes with it.
    alternates: localeAlternates(
      locale,
      talentPairPath(locale, found.first.id, found.second.id).slice(`/${locale}`.length),
    ),
  };
}

/**
 * `/talents/[talentId]/with/[partnerId]` (#400): the streams two talents were both
 * in, linked from the talent page's collaborators.
 *
 * One URL per pair: the ids in code-unit order (`talent-pair.ts`). The swapped URL
 * gets a real 308 from `src/proxy.ts` before rendering; the redirect here is the
 * fallback for any request that reaches the page. An unknown id, or the same id
 * twice, is not found.
 */
export default function TalentPairPage({ params, searchParams }: PageProps) {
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

function person(talent: Talent, locale: Locale, nameColor: string): TalentPairPerson {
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
  if (!found) notFound();
  if (!isCanonicalPair(found.first.id, found.second.id)) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(rawQuery)) {
      for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
        query.append(key, v);
      }
    }
    const search = query.toString();
    const path = talentPairPath(locale, found.first.id, found.second.id);
    permanentRedirect(search ? `${path}?${search}` : path);
  }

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

  const theme = pairTheme(found.first.color, found.second.color);
  return (
    <TalentTheme theme={theme?.page ?? null} gradient={theme}>
      <PageContainer gap="md">
        <TalentPair
          first={person(found.first, locale, theme?.firstAccent ?? found.first.color)}
          second={person(found.second, locale, theme?.secondAccent ?? found.second.color)}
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
