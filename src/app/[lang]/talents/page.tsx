import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { TalentCard } from '@/components/TalentCard/TalentCard';
import { TalentDirectoryFilters } from '@/components/TalentDirectoryFilters/TalentDirectoryFilters';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENT_PICTURES, TALENTS_BACKDROP } from '@/data/talent-pictures';
import { getTalents } from '@/db/queries';
import {
  branchCounts,
  filterTalents,
  groupTalentsByBranch,
} from '@/domain/talent/talent-directory';
import { parseTalentSearchParams, talentPath } from '@/domain/talent/talent-url';
import {
  parseTalentView,
  TALENT_VIEWS,
  type TalentView,
  talentViewHref,
} from '@/domain/talent/talent-view';
import { BRANCH_LABELS } from '@/domain/types';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';
import { ActivityView } from './_views/ActivityView';
import { CollabView } from './_views/CollabView';

const PICTURES = new Map(TALENT_PICTURES.map((picture) => [picture.talentId, picture]));

/** Two rows on a PC, and four on a phone. */
const EAGER_PICTURES = 12;

/** For everything except the pictures, which reach the edges. */
const GUTTER = 'px-5 md:px-10';

/** Three, four, then six in a row. */
const GRID =
  'grid grid-cols-3 gap-x-0.5 gap-y-[18px] sm:grid-cols-4 sm:gap-x-1 sm:gap-y-8 lg:grid-cols-6';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

interface PageProps {
  params: Promise<{ lang: string }>;
  searchParams: SearchParams;
}

/**
 * Metadata branches on the presentation: `?view=collab` and `?view=activity`
 * absorbed two routes that each had their own title and description, and
 * inheriting the collection's would have thrown that away. Alternates always
 * point at the canonical collection path — a presentation is not a separate
 * page to a crawler (`docs/OOUI_MODEL.md` §3.1).
 */
export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ lang }, sp] = await Promise.all([params, searchParams]);
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const view = parseTalentView(sp.view);

  const byView: Record<TalentView, { title: string; description: string }> = {
    roster: { title: dict.meta.talentsTitle, description: dict.meta.talentsDescription },
    collab: { title: dict.meta.orbitTitle, description: dict.meta.orbitDescription },
    activity: { title: dict.meta.analyticsTitle, description: dict.meta.analyticsDescription },
  };

  return {
    ...byView[view],
    alternates: localeAlternates(locale, '/talents'),
  };
}

/**
 * `/talents` — the roster directory (epic #222, issue #224), the entry point the
 * Talents section was missing: before this, a talent's detail page was only
 * reachable by drilling in from a dashboard board.
 *
 * A Server Component. The pictures are client components, to replace one that fails.
 * The search is a `GET` form and the branches are `<Link>`s, so `?q=`/`?branch=`
 * in the URL is the only view state (shareable, back-button-correct). Data is the
 * single cached `getTalents()` read the rest of the app already shares — no new
 * query, no request-path fetching.
 *
 * Rendering: everything that reads the search params is under `<Suspense>`, so the
 * rest is prerendered. That includes the names of the views, but not their links.
 * The heading and the backdrop depend on the view, so they stream with the content.
 *
 * **No-shaming:** the default presentation groups talents by branch and orders
 * them by generation and debut date. Nothing there is sorted by a metric, and
 * the cards carry none. The metric-ordered boards live behind an explicit view
 * switch, which is exactly the shape `docs/OOUI_MODEL.md` §6.1 requires.
 *
 * The pictures come from the reviewed list in `src/data/talent-pictures.ts`
 * (`docs/UI_SPEC.md` §1.2). The page is at most 1280px wide, because wider pictures
 * would look blurry. They reach its edges, so the roster doesn't use
 * `PageContainer`, which has padding.
 *
 * `?view=` selects the presentation: the directory (default), the collaboration
 * map (was `/orbit`), or the activity dashboard (was `/analytics`). Both old
 * routes 308 here.
 */
export default async function TalentsDirectoryPage({ params, searchParams }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);

  return (
    <main className="flex w-full flex-1 flex-col text-ink">
      <div className="mx-auto w-full max-w-[1280px] px-5 pt-1.5 md:px-10 md:pt-7">
        <Suspense fallback={<ViewSwitchFallback dict={dict} />}>
          <SelectedViewSwitch locale={locale} dict={dict} searchParams={searchParams} />
        </Suspense>
      </div>
      {/* Empty, to suit every view, and a full screen tall, as most of them are. */}
      <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
        <SelectedView locale={locale} dict={dict} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

interface ViewProps {
  locale: Locale;
  dict: Dictionary;
  searchParams: SearchParams;
}

async function SelectedViewSwitch({ locale, dict, searchParams }: ViewProps) {
  const { view } = await searchParams;
  return <ViewSwitch locale={locale} dict={dict} active={parseTalentView(view)} />;
}

async function SelectedView({ locale, dict, searchParams }: ViewProps) {
  const sp = await searchParams;
  const view = parseTalentView(sp.view);

  if (view !== 'roster') {
    return (
      <PageContainer as="div" gap="md">
        {view === 'collab' ? <CollabView locale={locale} /> : <ActivityView locale={locale} />}
      </PageContainer>
    );
  }
  return (
    <>
      <Backdrop art={[TALENTS_BACKDROP]} />
      <h1 className="sr-only">{dict.talents.heading}</h1>
      <Suspense fallback={<DirectoryFallback />}>
        <TalentDirectory locale={locale} dict={dict} filter={parseTalentSearchParams(sp)} />
      </Suspense>
    </>
  );
}

/** The same heights as the search, the branches and the first heading, then the first pictures. */
function DirectoryFallback() {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-[1280px]" aria-busy="true">
      <div className={cn(GUTTER, 'pt-2.5 pb-6 md:pt-3 md:pb-11')}>
        <div className="h-[61px] border-accent border-b-2 md:h-[100px]" />
        <div className="mt-3 h-11" />
      </div>
      <div className="h-[48px] md:h-[63px]" />
      <div className={GRID}>
        {Array.from({ length: EAGER_PICTURES }, (_, index) => `picture-${index}`).map((id) => (
          <div
            key={id}
            className="aspect-square animate-pulse bg-surface motion-reduce:animate-none sm:aspect-[3/4]"
          />
        ))}
      </div>
    </div>
  );
}

const VIEW_SWITCH = 'flex flex-wrap gap-x-6';

/** The padding makes 「一覧」 wide enough to tap, without widening the gaps. */
const VIEW_LINK = '-mx-1.5 inline-flex min-h-11 min-w-11 items-center justify-center px-1.5';

/**
 * The prerendered picker: it looks the same as the real one, but has no links. The
 * real one replaces it when it streams in, so a link with keyboard focus would lose
 * it. It's hidden from screen readers, which get the real one.
 */
function ViewSwitchFallback({ dict }: { dict: Dictionary }) {
  return (
    <div aria-hidden="true" className={VIEW_SWITCH}>
      {TALENT_VIEWS.map((view) => (
        <span key={view} className={VIEW_LINK}>
          {dict.talents.views[view]}
        </span>
      ))}
    </div>
  );
}

/** The presentation picker: `<Link>`s, so each view has a URL to share. */
function ViewSwitch({
  locale,
  dict,
  active,
}: {
  locale: Locale;
  dict: Dictionary;
  active: TalentView;
}) {
  return (
    <nav
      aria-label={dict.talents.viewSwitchAria}
      className={VIEW_SWITCH}
      data-testid="talent-view-switch"
    >
      {TALENT_VIEWS.map((view) => (
        <Link
          key={view}
          href={talentViewHref(locale, view)}
          aria-current={view === active ? 'true' : undefined}
          data-testid={`talent-view-${view}`}
          className={cn(
            VIEW_LINK,
            'hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
            view === active && 'text-accent underline decoration-1 underline-offset-8',
          )}
        >
          {dict.talents.views[view]}
        </Link>
      ))}
    </nav>
  );
}

async function TalentDirectory({
  locale,
  dict,
  filter,
}: {
  locale: Locale;
  dict: Dictionary;
  filter: ReturnType<typeof parseTalentSearchParams>;
}) {
  const t = dict.talents;

  // Names are resolved per talent (not via `localizeTalentNames`) because the
  // search must match the Japanese name in either locale — see `matchesTalentQuery`.
  const roster = await getTalents();
  const matches = filterTalents(roster, filter);
  const groups = groupTalentsByBranch(matches);
  const counts = branchCounts(roster, filter);

  // Counted across branches, so a short first branch doesn't cost the second its early rows.
  const eagerIds = new Set(
    groups
      .flatMap((group) => group.talents)
      .slice(0, EAGER_PICTURES)
      .map((talent) => talent.id),
  );
  const number = new Intl.NumberFormat(locale);

  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <TalentDirectoryFilters
        lang={locale}
        filter={filter}
        counts={counts}
        labels={t.filters}
        locale={locale}
        className={cn(GUTTER, 'pt-2.5 pb-6 md:pt-3 md:pb-11')}
      />

      {groups.length === 0 ? (
        <p className={cn(GUTTER, 'pb-16 text-muted')} data-testid="talent-directory-empty">
          {t.empty}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-9 md:gap-14">
            {groups.map((group) => (
              <section key={group.branch} aria-labelledby={`branch-${group.branch}`}>
                <h2
                  id={`branch-${group.branch}`}
                  className={cn(
                    GUTTER,
                    'pb-3 font-light text-[28px] leading-[1.3] tracking-[-0.03em] md:pb-4 md:text-4xl',
                  )}
                >
                  {BRANCH_LABELS[group.branch]}{' '}
                  <span className="ml-1 font-normal text-[15px] text-muted tracking-normal">
                    {group.talents.length === 1
                      ? t.countOne
                      : fillTemplate(t.countOther, { count: number.format(group.talents.length) })}
                  </span>
                </h2>
                <ul className={GRID}>
                  {group.talents.map((talent) => (
                    <li key={talent.id} className="min-w-0">
                      <TalentCard
                        talent={{
                          id: talent.id,
                          name: localizedTalentName(talent, locale),
                          generation: talent.generation,
                          color: talent.color,
                        }}
                        href={talentPath(locale, talent.id)}
                        picture={PICTURES.get(talent.id)}
                        eager={eagerIds.has(talent.id)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p
            className={cn(
              GUTTER,
              'pt-9 pb-10 text-[13px] text-muted leading-[1.7] md:pt-12 md:pb-14',
            )}
            data-testid="talent-directory-note"
          >
            {t.note}
          </p>
        </>
      )}
    </div>
  );
}
