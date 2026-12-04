import Link from 'next/link';
import type { CSSProperties } from 'react';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import { EGO_BOX, EGO_CENTRE, type EgoMap, type EgoPartner } from '@/domain/collab/ego-map';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentPath } from '@/domain/talent/talent-url';
import { talentCollabHref, talentViewHref } from '@/domain/talent/talent-view';
import type { Locale } from '@/i18n/config';
import { sentenceGap } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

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
  labels: CollabEgoLabels;
  locale: Locale;
  className?: string;
}

/** Rows a phone shows before 「8人すべて」. */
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

/** Where a partner's name goes: away from the middle, so it never covers it. */
const labelSide = (p: EgoPartner): 'above' | 'below' => (p.y < EGO_CENTRE ? 'above' : 'below');

const LABEL_PLACE = {
  above: 'bottom-full mb-0.5 sm:mb-1.5',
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
 * streams the two shared — and the same people as a list with the counts. The
 * geometry is `buildEgoMap`'s; this only places it, in percentages, so the map
 * scales with its column.
 *
 * A Server Component with no client code of its own: every partner on the map is a
 * link that puts them in the middle (`?talent=`), and every row of the list links to
 * their page (never straight to the two's streams: that page is reached from the
 * talent page, #417).
 */
export function CollabEgo({ centre, map, labels, locale, className }: CollabEgoProps) {
  const number = new Intl.NumberFormat(locale);
  const count = (value: number) => `${number.format(value)}${labels.countUnit}`;
  const headingId = 'collab-ego-heading';
  const { partners } = map;

  return (
    <section
      aria-labelledby={headingId}
      data-testid="collab-ego"
      className={cn(
        'grid grid-cols-1 gap-y-3 lg:grid-cols-[minmax(0,720px)_minmax(320px,1fr)] lg:gap-x-14 lg:gap-y-0',
        className,
      )}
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
        <p className="mt-0 text-[13px] text-muted lg:mt-1.5 lg:text-[15px]">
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
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-[13px] text-muted">{label}</dt>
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

          {partners.map((p) => (
            <Link
              key={p.talentId}
              href={talentCollabHref(locale, p.id)}
              aria-label={fillTemplate(
                p.sharedStreams === 1 ? labels.partnerLinkOne : labels.partnerLink,
                {
                  name: p.name,
                  count: number.format(p.sharedStreams),
                },
              )}
              data-testid={`collab-ego-partner-${p.id}`}
              // At least 44px to tap, even where the avatar is drawn smaller (`after:`).
              className="group absolute block w-[calc(var(--s)*0.13%)] -translate-x-1/2 -translate-y-1/2 rounded-full after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 sm:w-[calc(var(--s)*0.1%)]"
              style={{ left: pct(p.x), top: pct(p.y), '--s': p.size } as CSSProperties}
            >
              <span className="block aspect-square rounded-full" style={ring(p.color, 1)}>
                <TalentAvatar picture={p.picture} color={p.color} size="fill" />
              </span>
              {/* Below the avatar in the lower half, above it in the upper half:
                  never towards the middle, so near-equal partners can't cover it. */}
              <span
                aria-hidden="true"
                className={cn(
                  'absolute left-1/2 flex -translate-x-1/2 flex-col items-center',
                  LABEL_PLACE[labelSide(p)],
                )}
                data-label-side={labelSide(p)}
              >
                <span
                  className="max-w-[6em] truncate text-[10px] sm:max-w-[8em] leading-[1.3] group-hover:underline sm:text-[13px]"
                  style={nameStyle(p.color)}
                >
                  {p.name}
                </span>
                <span className="hidden whitespace-nowrap text-muted text-xs tabular-nums sm:block">
                  {count(p.sharedStreams)}
                </span>
              </span>
            </Link>
          ))}

          <span
            className="absolute top-1/2 left-1/2 block w-[19%] -translate-x-1/2 -translate-y-1/2 rounded-full sm:w-[16.7%]"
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
              rowClass={(index) => (index >= PHONE_ROWS ? 'hidden lg:grid' : 'grid')}
              testId="collab-ego-partners"
              rowTestId="collab-ego-row"
            />
            {partners.length > PHONE_ROWS ? (
              <details className="group lg:hidden" data-testid="collab-ego-more">
                {/* Stays in both states: 「8人すべて」 to open, 「閉じる」 to close. */}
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
        <p className="mt-4 text-[13px] text-muted lg:mt-7">
          {/* How to read the map, only when there is one to read. */}
          {partners.length > 0 ? labels.note + sentenceGap(locale) : null}
          <Link
            href={talentViewHref(locale, 'collab')}
            className={cn(LINK, 'text-ink')}
            data-testid="collab-ego-whole-map"
          >
            {labels.wholeMap}
          </Link>
        </p>
      </div>
    </section>
  );
}

function PartnerRows({
  partners,
  locale,
  number,
  unit,
  rowClass,
  testId,
  rowTestId,
}: {
  partners: CollabEgoProps['map']['partners'];
  locale: Locale;
  number: Intl.NumberFormat;
  /** After each count: 「回」, or nothing. */
  unit: string;
  rowClass: (index: number) => string;
  testId?: string;
  /** Each row's `data-testid`, before `-{id}`. The two lists can show the same person. */
  rowTestId: string;
}) {
  return (
    <ol data-testid={testId}>
      {partners.map((p, index) => (
        <li key={p.talentId} className={cn('border-line border-t', rowClass(index))}>
          <Link
            href={talentPath(locale, p.id)}
            data-testid={`${rowTestId}-${p.id}`}
            className="group grid min-h-[52px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus lg:grid-cols-[40px_minmax(0,1fr)_auto] lg:gap-3.5 lg:py-2.5"
          >
            <span className="block size-9 lg:size-10">
              <TalentAvatar picture={p.picture} color={p.color} size="fill" />
            </span>
            <span className="min-w-0">
              <span
                className="block truncate text-sm group-hover:underline lg:text-[15px]"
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
            <span className="whitespace-nowrap font-light text-lg tabular-nums lg:text-xl">
              {number.format(p.sharedStreams)}
              <span className="text-xs lg:text-[13px]">{unit}</span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
