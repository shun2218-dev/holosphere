import { SectionCard } from '@/components/SectionCard/SectionCard';
import type { IconName } from '@/components/ui/Icon';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { talentsHref } from '@/domain/talent/talent-url';
import { talentViewHref } from '@/domain/talent/talent-view';
import { musicCatalogHref } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import type { Dictionary } from '@/i18n/types';

interface PageParams {
  params: Promise<{ lang: string }>;
}

/**
 * The hub's signposts, in the order it presents them: people first (the most
 * common reason to visit), then their work, then two ways of looking at the
 * roster, then what they stream.
 *
 * Two of these are now **presentations of the talent collection** rather than
 * sections of their own (`?view=activity`, `?view=collab`) — the hub still
 * signposts them because they are what a visitor is looking for, even though
 * the IA underneath no longer gives them their own routes.
 *
 * Metadata stays out of the JSX so the ordering is one readable list.
 */
interface HubSection {
  icon: IconName;
  href: string;
  title: string;
  body: string;
}

function sections(locale: Locale, cards: Dictionary['home']['cards']): HubSection[] {
  return [
    {
      icon: 'star',
      href: talentsHref(locale),
      title: cards.talentsTitle,
      body: cards.talentsBody,
    },
    {
      icon: 'music-note',
      href: musicCatalogHref(locale),
      title: cards.musicTitle,
      body: cards.musicBody,
    },
    {
      icon: 'trending-up',
      href: talentViewHref(locale, 'activity'),
      title: cards.analyticsTitle,
      body: cards.analyticsBody,
    },
    {
      icon: 'sparkles',
      href: talentViewHref(locale, 'collab'),
      title: cards.orbitTitle,
      body: cards.orbitBody,
    },
    {
      icon: 'gamepad',
      href: `/${locale}/tags`,
      title: cards.tagsTitle,
      body: cards.tagsBody,
    },
  ];
}

/**
 * `/` — the home hub (epic #222, issue #225). HoloSphere has four surfaces, and
 * before this the home page was one of them (the collaboration orbit, now at
 * `/orbit`), which left the others reachable only through the nav. The hub is a
 * signpost instead: every section is one click away with a sentence saying what
 * is in it.
 *
 * Deliberately data-free — it reads no tables at all, so it prerenders
 * statically from the layout's `generateStaticParams` and is the cheapest page
 * on the site to serve.
 */
export default async function Home({ params }: PageParams) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.home;

  return (
    <PageContainer>
      <PageHeader
        title={
          <>
            Holo<span className="text-fuchsia-400">Sphere</span>
          </>
        }
        intro={t.tagline}
      />

      <section aria-label={t.sectionsAria}>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {sections(locale, t.cards).map((section) => (
            <li key={section.href}>
              <SectionCard
                href={section.href}
                title={section.title}
                body={section.body}
                icon={section.icon}
              />
            </li>
          ))}
        </ul>
      </section>
    </PageContainer>
  );
}
