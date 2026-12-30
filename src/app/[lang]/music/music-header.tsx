import { type ReactNode, Suspense } from 'react';

import { OnlyInServerHtml } from '@/components/PageLoading/OnlyInServerHtml';
import { PageCount, PageCountFallback, PageHeader } from '@/components/ui/PageHeader';
import { ViewSwitch } from '@/components/ui/ViewSwitch';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

/**
 * The top of `/music` and `/music/songs` (#641): the same title, and the videos or the songs.
 * `count` waits for the data, so it streams in beside the title.
 */
export function MusicHeader({
  locale,
  dict,
  view,
  count,
  intro,
}: {
  locale: Locale;
  dict: Dictionary;
  view: 'videos' | 'songs';
  count: ReactNode;
  intro?: string;
}) {
  const { title, views } = dict.music;
  return (
    <PageHeader
      title={title}
      intro={intro}
      count={
        <Suspense
          fallback={
            <OnlyInServerHtml>
              <PageCountFallback />
            </OnlyInServerHtml>
          }
        >
          {count}
        </Suspense>
      }
      views={
        <ViewSwitch
          views={[
            { id: 'videos', label: views.videos, href: `/${locale}/music` },
            { id: 'songs', label: views.songs, href: `/${locale}/music/songs` },
          ]}
          active={view}
          label={views.aria}
          testId="music-view"
        />
      }
    />
  );
}

/** 「2,380本」. In English a phone shows only the number: the switch beside it names the things. */
export function MusicCount({
  count,
  one,
  other,
  locale,
}: {
  count: number;
  one: string;
  other: string;
  locale: Locale;
}) {
  const number = new Intl.NumberFormat(locale).format(count);
  return (
    <PageCount
      label={count === 1 ? one : fillTemplate(other, { count: number })}
      phoneLabel={locale === 'en' ? number : undefined}
    />
  );
}
