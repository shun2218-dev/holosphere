import Link from 'next/link';
import type { CSSProperties } from 'react';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import { EGO_BOX, EGO_CENTRE, type EgoMap, type EgoPartner } from '@/domain/collab/ego-map';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentPairPath, talentPath } from '@/domain/talent/talent-url';
import { talentCollabHref, talentViewHref } from '@/domain/talent/talent-view';
import type { Locale } from '@/i18n/config';
import { sentenceGap } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

import { labelSide, placePhoneLabels } from './phone-labels';

export type CollabEgoLabels = Dictionary['collabView']['ego'];

export interface EgoPerson {
  /** `talents.id`. */
  id: string;
  /** In the page's language. */
  name: string;
  /** Their colour (hex): the avatar's ring, and their name made readable. */
  color: string;
  /** The same picture as on `/talents`. Leave out when they have none. */
  picture?: TalentAvatarProps['picture'];
}

export interface CollabEgoProps {
  centre: EgoPerson & {
    /** 「JP 0期生」, "JP Gen 0": from `affiliationLabel`, in the page's language. */
    affiliation: string;
    /** Streams on someone else's channel they were on (`guestAppearanceCount`). */
    guestAppearances: number;
    /** Streams on their own channel (`hostedStreamCount`). */
    hostedStreams: number;
  };
  /** From `buildEgoMap`, each partner with their name, colour and picture. */
  map: Omit<EgoMap, 'partners'> & { partners: (EgoPartner & EgoPerson)[] };
  /**
   * Who was in the middle before a partner on the map was chosen (`?from=`), and the
   * two's collabs (回): a row above the map links to the two's page and back (#430,
   * design HPL). Left out when nobody was, or the two have none.
   */
  from?: { person: EgoPerson; sessions: number } | null;
  /**
   * Why someone isn't on the map: for two talents on one channel, that they aren't each
   * other's collab partner (#541). The same text as under the intro on their pages.
   */
  partnersNote?: string | null;
  labels: CollabEgoLabels;
  locale: Locale;
  className?: string;
}

/** Rows a phone shows before 「8人をすべて見る」. */
const PHONE_ROWS = 5;

const pct = (units: number): string => `${(units / EGO_BOX) * 100}%`;

const LINK =
  'underline decoration-1 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

const nameStyle = (color: string): CSSProperties => ({
  color: talentNameColor(color) ?? undefined,
});

/** The ring round an avatar: a gap in the page's colour, then theirs. */
const ring = (color: string, width: number): CSSProperties => ({
  boxShadow: `0 0 0 2px var(--color-page), 0 0 0 ${2 + width}px ${color}`,
});

const LABEL_PLACE = {
  // On sm and up, the count's 44px link below the pill already leaves the gap.
  above: 'bottom-full mb-0.5 sm:mb-0',
  below: 'top-full mt-0.5 sm:mt-1.5',
} as const;

/** Long names get a smaller heading, so they stay on one or two lines. */
const headingSize = (name: string): string =>
  name.length > 9
    ? 'text-[28px] lg:text-[40px] tracking-[-0.02em]'
    : 'text-4xl lg:text-[56px] tracking-[-0.03em]';

/**
 * The collab view with one talent chosen (#418): them in the middle, the people they
 * stream with most around them — nearer, larger and with a thicker line the more
 * collabs the two shared (回, #426) — and the same people as a list with the counts. The
 * geometry is `buildEgoMap`'s; this only places it, in percentages, so the map
 * scales with its column.
 *
 * A Server Component with no client code of its own. One place, one meaning (#430,
 * design HPL, L-B): a partner's アバター and name on the map put them in the middle
 * (`?talent=`, with `?from=` the one before); a row's name in the list opens their
 * page; every count (「361回」, on the map from `sm` and in the list) opens the two's
 * page (`/talents/[centre]/with/[partner]`).
 */
export function CollabEgo({
  centre,
  map,
  from,
  partnersNote = null,
  labels,
  locale,
  className,
}: CollabEgoProps) {
  const number = new Intl.NumberFormat(locale);
  const count = (value: number) => `${number.format(value)}${labels.countUnit}`;
  const headingId = 'collab-ego-heading';
  const { partners } = map;
  // On a phone, a name that would reach over the next アバター slides sideways (#422).
  const phoneLabels = placePhoneLabels(partners);
  const pairLabel = (partner: EgoPerson, sessions: number) =>
    fillTemplate(sessions === 1 ? labels.pairLinkOne : labels.pairLink, {
      name: centre.name,
      partner: partner.name,
      count: number.format(sessions),
    });
  // Their page in the middle's order: whose map you came from first.
  const pairHref = (partner: EgoPerson) => talentPairPath(locale, centre.id, partner.id);

  return (
    <div className={className}>
      {from && from.sessions > 0 ? (
        <FromRow centre={centre} from={from} labels={labels} locale={locale} number={number} />
      ) : null}
      <section
        aria-labelledby={headingId}
        data-testid="collab-ego"
        className="grid grid-cols-1 gap-y-3 lg:grid-cols-[minmax(0,720px)_minmax(320px,1fr)] lg:gap-x-14 lg:gap-y-0"
      >
        {/* Who: before the map on a phone, beside it on a PC. */}
        <div className="lg:col-start-2 lg:row-start-1">
          <h2
            id={headingId}
            className={cn(
              'break-keep font-light leading-[1.15] [overflow-wrap:anywhere]',
              headingSize(centre.name),
            )}
            style={nameStyle(centre.color)}
            data-testid="collab-ego-name"
          >
            {centre.name}
          </h2>
          {/* Two lines at 320px: they break after 「・」 or a space, never before 「本」. */}
          <p className="mt-0 text-balance break-keep text-[13px] text-muted [overflow-wrap:anywhere] lg:mt-1.5 lg:text-[15px]">
            <span className="lg:hidden">
              {fillTemplate(labels.profilePhone, {
                affiliation: centre.affiliation,
                count: number.format(centre.guestAppearances),
              })}
            </span>
            <span className="hidden lg:inline">
              {fillTemplate(labels.profile, {
                affiliation: centre.affiliation,
              })}
            </span>
          </p>
          <dl
            aria-label={fillTemplate(labels.statsLabel, { name: centre.name })}
            className="mt-6 hidden gap-10 lg:flex"
          >
            {[
              [labels.guestAppearances, centre.guestAppearances, labels.guestUnit],
              [labels.hostedStreams, centre.hostedStreams, labels.hostedUnit],
            ].map(([label, value, unit]) => (
              <div key={label} className="flex flex-col-reverse justify-end">
                <dt className="break-keep text-[13px] text-muted">{label}</dt>
                <dd className="font-light text-4xl tabular-nums tracking-[-0.02em]">
                  {number.format(value as number)}
                  {unit ? <span className="ml-0.5 text-[15px] tracking-normal">{unit}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* The map. Its labels may reach past the sides; they never widen the page. */}
        <div className="overflow-x-clip pb-2 sm:pb-10 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:pb-12">
          <div
            // With nobody to place, the map is only their avatar: no group to name.
            {...(partners.length > 0 && {
              role: 'group',
              'aria-label': fillTemplate(labels.mapAria, {
                name: centre.name,
                count: number.format(partners.length),
              }),
            })}
            className="relative mx-auto aspect-square w-full max-w-[720px]"
            data-testid="collab-ego-map"
          >
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${EGO_BOX} ${EGO_BOX}`}
              className="absolute inset-0 size-full overflow-visible"
            >
              {map.rings.map((r) => (
                <circle
                  key={r.count}
                  cx={EGO_CENTRE}
                  cy={EGO_CENTRE}
                  r={r.radius}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {partners.map((p) => (
                <line
                  key={p.talentId}
                  x1={EGO_CENTRE}
                  y1={EGO_CENTRE}
                  x2={p.x}
                  y2={p.y}
                  // Each partner's colour, at the lightness their name is written in, so a
                  // pale colour still shows on the dark page (UI_SPEC §1.2, approved 2026-12-04).
                  style={{ stroke: talentNameColor(p.color) ?? 'var(--color-accent)' }}
                  strokeOpacity={0.55}
                  strokeWidth={p.lineWidth}
                  strokeLinecap="round"
                />
              ))}
            </svg>

            {map.rings.map((r) => (
              <span
                key={r.count}
                aria-hidden="true"
                data-testid="collab-ego-ring"
                // On a phone the names above the avatars would cover these, so the
                // counts are written under the map instead.
                className="absolute hidden -translate-x-1/2 -translate-y-full whitespace-nowrap sm:block pb-0.5 text-[10px] text-muted/75 tabular-nums sm:text-[11px]"
                style={{ left: '50%', top: pct(EGO_CENTRE - r.radius) }}
              >
                {fillTemplate(labels.ringLabel, { count: number.format(r.count) })}
              </span>
            ))}

            {partners.map((p, index) => {
              const recentre = talentCollabHref(locale, p.id, centre.id);
              const { shift } = phoneLabels[index];
              return (
                <div
                  key={p.talentId}
                  data-nav-person=""
                  data-nav-solid=""
                  // The page's colour, for while the page dims: the line behind stays hidden.
                  className="group absolute rounded-full bg-page w-[calc(var(--s)*0.13%)] -translate-x-1/2 -translate-y-1/2 sm:w-[calc(var(--s)*0.1%)]"
                  style={{ left: pct(p.x), top: pct(p.y), '--s': p.size } as CSSProperties}
                >
                  <Link
                    href={recentre}
                    aria-label={fillTemplate(
                      p.sessions === 1 ? labels.partnerLinkOne : labels.partnerLink,
                      {
                        name: p.name,
                        count: number.format(p.sessions),
                      },
                    )}
                    data-testid={`collab-ego-partner-${p.id}`}
                    // At least 44px to tap, even where the avatar is drawn smaller (`after:`).
                    className="relative block rounded-full after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
                  >
                    <span className="block aspect-square rounded-full" style={ring(p.color, 1)}>
                      <TalentAvatar picture={p.picture} color={p.color} size="fill" />
                    </span>
                    {/* While their map loads (#490). */}
                    <LinkPendingRing placement="avatar" />
                  </Link>
                  {/* Below the avatar in the lower half, above it in the upper half:
                    never towards the middle, so near-equal partners can't cover it. On
                    a phone, slid sideways where it would cover the next avatar. */}
                  <span
                    className={cn(
                      'absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5',
                      LABEL_PLACE[labelSide(p.y)],
                      shift !== 0 && 'max-sm:translate-x-(--label-x)',
                    )}
                    style={
                      shift !== 0
                        ? ({ '--label-x': `${Math.round((shift - 0.5) * 100)}%` } as CSSProperties)
                        : undefined
                    }
                    data-label-side={labelSide(p.y)}
                    data-label-shift={shift}
                  >
                    {/* The name puts them in the middle too; the avatar's link says so. */}
                    <Link
                      href={recentre}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="max-w-[6em] truncate text-[10px] leading-[1.3] hover:underline group-hover:underline sm:max-w-[8em] sm:text-[13px]"
                      style={nameStyle(p.color)}
                    >
                      {p.name}
                      <LinkPendingRing placement="none" />
                    </Link>
                    {/* The two's page (HPL-pc). A phone's map has no counts: the list has.
                        Its 44px to tap is in the layout, so it never reaches over the
                        name's link (#448); the box is drawn inside it. */}
                    <Link
                      href={talentPairPath(locale, centre.id, p.id)}
                      aria-label={pairLabel(p, p.sessions)}
                      data-testid={`collab-ego-pair-${p.id}`}
                      className="hidden min-h-11 items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus sm:inline-flex"
                    >
                      <span className="inline-flex items-center gap-0.5 whitespace-nowrap bg-white/8 px-2 text-muted text-xs tabular-nums leading-6 group-hover:bg-ink group-hover:text-on-accent">
                        {count(p.sessions)}
                        <Icon name="caret-right" />
                      </span>
                    </Link>
                  </span>
                </div>
              );
            })}

            <span
              data-nav-solid=""
              className="absolute top-1/2 left-1/2 block w-[19%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-page sm:w-[16.7%]"
              data-testid="collab-ego-centre"
            >
              <span
                className="block aspect-square rounded-full"
                style={{
                  // The ring and the glow in their colour (UI_SPEC §1.2, approved 2026-12-04).
                  boxShadow: `0 0 0 3px var(--color-page), 0 0 0 5px ${centre.color}, 0 0 60px color-mix(in srgb, ${centre.color} 35%, transparent)`,
                }}
              >
                <TalentAvatar picture={centre.picture} color={centre.color} size="fill" />
              </span>
            </span>
          </div>
          {map.rings.length > 0 ? (
            <p
              className="mt-7 text-center text-[11px] text-muted tabular-nums sm:hidden"
              data-testid="collab-ego-rings-caption"
            >
              {fillTemplate(labels.ringsCaption, {
                counts: map.rings
                  .map((r) => fillTemplate(labels.ringLabel, { count: number.format(r.count) }))
                  .join(labels.ringsJoin),
              })}
            </p>
          ) : null}
        </div>

        {/* Who they stream with most, and where to go next. */}
        <div className="lg:col-start-2 lg:row-start-2 lg:pt-9">
          {partners.length === 0 ? (
            <p className="text-muted" data-testid="collab-ego-none">
              {fillTemplate(labels.noPartners, { name: centre.name })}
            </p>
          ) : (
            <>
              <h3 className="mb-1 font-medium text-sm lg:mb-2 lg:text-[15px]">
                {labels.partnersHeading}
              </h3>
              <PartnerRows
                partners={partners}
                locale={locale}
                number={number}
                unit={labels.countUnit}
                pairHref={pairHref}
                pairLabel={pairLabel}
                rowClass={(index) => (index >= PHONE_ROWS ? 'hidden lg:grid' : 'grid')}
                testId="collab-ego-partners"
                rowTestId="collab-ego-row"
              />
              {partners.length > PHONE_ROWS ? (
                <details className="group lg:hidden" data-testid="collab-ego-more">
                  {/* Stays in both states: 「8人をすべて見る」 to open, 「閉じる」 to close. */}
                  <summary
                    className={cn(
                      LINK,
                      'mt-3 inline-flex min-h-11 cursor-pointer list-none items-center text-sm [&::-webkit-details-marker]:hidden',
                    )}
                    data-testid="collab-ego-more-toggle"
                  >
                    <span className="group-open:hidden">
                      {fillTemplate(labels.partnersAll, { count: number.format(partners.length) })}
                    </span>
                    <span className="hidden group-open:inline">{labels.partnersClose}</span>
                  </summary>
                  <PartnerRows
                    partners={partners.slice(PHONE_ROWS)}
                    locale={locale}
                    number={number}
                    unit={labels.countUnit}
                    pairHref={pairHref}
                    pairLabel={pairLabel}
                    rowClass={() => 'grid'}
                    rowTestId="collab-ego-more-row"
                  />
                </details>
              ) : null}
            </>
          )}
          <p className="mt-3 lg:mt-5">
            <Link
              href={talentPath(locale, centre.id)}
              className={cn(LINK, 'inline-flex min-h-11 items-center gap-1 text-sm lg:text-base')}
              data-testid="collab-ego-talent-page"
            >
              {fillTemplate(labels.talentPage, { name: centre.name })}
              <Icon name="arrow-right" />
            </Link>
          </p>
          <p className="mt-4 text-[13px] text-muted lg:mt-7" data-testid="collab-ego-note">
            {/* How to read the map and the list, only when there is one to read. A phone's
              map has no counts, so it says what the list's do (HPL-sp). */}
            {partners.length > 0 ? (
              <>
                <span className="lg:hidden">{labels.notePhone}</span>
                <span className="hidden lg:inline">{labels.note}</span>
                {sentenceGap(locale)}
              </>
            ) : null}
            {/* Back to nobody chosen, to choose again (#491). */}
            <Link
              href={talentViewHref(locale, 'collab')}
              className={cn(LINK, 'text-ink')}
              data-testid="collab-ego-reselect"
            >
              {labels.reselect}
            </Link>
          </p>
          {partnersNote ? (
            <p className="mt-2 text-[13px] text-muted" data-testid="collab-ego-partners-note">
              {partnersNote}
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}

/**
 * After a partner on the map was chosen: the one before and the one now, how many
 * collabs the two had, and links to their page and back (HPL-pc, HPL-sp).
 */
function FromRow({
  centre,
  from,
  labels,
  locale,
  number,
}: {
  centre: EgoPerson;
  from: { person: EgoPerson; sessions: number };
  labels: CollabEgoLabels;
  locale: Locale;
  number: Intl.NumberFormat;
}) {
  const { person } = from;
  return (
    <div
      className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg bg-white/6 px-4 py-3 lg:mb-10 lg:max-w-[730px] lg:px-5 lg:py-4"
      data-testid="collab-ego-from"
    >
      <span aria-hidden="true" className="flex flex-none">
        {[person, centre].map((p, index) => (
          <span
            key={p.id}
            className={cn('block size-9 rounded-full lg:size-10', index > 0 && '-ml-2.5')}
            style={ring(p.color, 1)}
          >
            <TalentAvatar picture={p.picture} color={p.color} size="fill" />
          </span>
        ))}
      </span>
      <Link
        href={talentPairPath(locale, person.id, centre.id)}
        data-testid="collab-ego-from-pair"
        className="group flex min-h-11 min-w-0 flex-1 flex-col justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
      >
        <span className="flex flex-wrap items-baseline gap-x-1.5 text-[15px] lg:text-lg">
          <span style={nameStyle(person.color)}>{person.name}</span>
          <span className="text-muted text-sm">{labels.fromAnd}</span>
          <span style={nameStyle(centre.color)}>{centre.name}</span>
          <span className="ml-2 font-light text-xl tabular-nums lg:text-2xl">
            {number.format(from.sessions)}
            <span className="text-[13px]">{labels.countUnit}</span>
          </span>
        </span>
        <span className="text-[13px] underline underline-offset-4 group-hover:text-accent">
          {labels.fromPair}
          {/* Stays with the last word where the label wraps on a phone. */}
          <span className="whitespace-nowrap">
            {'\u2060'}
            <Icon name="arrow-right" className="ml-1" />
          </span>
        </span>
      </Link>
      <Link
        href={talentCollabHref(locale, person.id)}
        data-testid="collab-ego-from-back"
        className={cn(
          LINK,
          'inline-flex min-h-11 items-center gap-1 text-[13px] text-muted no-underline',
        )}
      >
        <Icon name="arrow-left" />
        {fillTemplate(labels.fromBack, { name: person.name })}
      </Link>
    </div>
  );
}

function PartnerRows({
  partners,
  locale,
  number,
  unit,
  pairHref,
  pairLabel,
  rowClass,
  testId,
  rowTestId,
}: {
  partners: CollabEgoProps['map']['partners'];
  locale: Locale;
  number: Intl.NumberFormat;
  /** After each count: 「回」, or nothing. */
  unit: string;
  /** The two's page, and what its link says. */
  pairHref: (partner: EgoPerson) => string;
  pairLabel: (partner: EgoPerson, sessions: number) => string;
  rowClass: (index: number) => string;
  testId?: string;
  /** Each row's `data-testid`, before `-{id}`. The two lists can show the same person. */
  rowTestId: string;
}) {
  return (
    <ol data-testid={testId}>
      {partners.map((p, index) => (
        <li
          key={p.talentId}
          className={cn(
            'min-h-[52px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-line border-t py-1.5 lg:gap-3.5',
            rowClass(index),
          )}
        >
          {/* The name: their own page. */}
          <Link
            href={talentPath(locale, p.id)}
            data-testid={`${rowTestId}-${p.id}`}
            className="group grid min-h-11 grid-cols-[36px_minmax(0,1fr)] items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus lg:grid-cols-[40px_minmax(0,1fr)] lg:gap-3.5"
          >
            <span className="block size-9 lg:size-10">
              <TalentAvatar picture={p.picture} color={p.color} size="fill" />
            </span>
            <span className="min-w-0">
              <span
                className="block truncate text-sm underline decoration-1 underline-offset-4 group-hover:decoration-2 lg:text-[15px]"
                style={nameStyle(p.color)}
              >
                {p.name}
              </span>
              <span
                aria-hidden="true"
                className="mt-1 block h-[3px] rounded-[2px] bg-accent lg:mt-1.5"
                style={{ width: `${p.share * 100}%` }}
              />
            </span>
          </Link>
          {/* The count: the two's page. */}
          <Link
            href={pairHref(p)}
            aria-label={pairLabel(p, p.sessions)}
            data-testid={`${rowTestId}-pair-${p.id}`}
            className="inline-flex min-h-11 min-w-[88px] items-center justify-end gap-1 whitespace-nowrap bg-white/8 px-3 font-light text-lg tabular-nums hover:bg-white/16 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus lg:min-w-[110px] lg:text-xl"
          >
            {number.format(p.sessions)}
            <span className="text-xs lg:text-[13px]">{unit}</span>
            <Icon name="caret-right" className="ml-1 text-muted text-xs" />
          </Link>
        </li>
      ))}
    </ol>
  );
}
