import Link from 'next/link';

import type { TalentRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

export type TagTalentsLabels = Dictionary['tag']['talents'];

export interface TagTalentItem extends TalentRef {
  /** How many of their streams have the tag. Never used to sort. */
  streamCount: number;
}

export interface TagTalentsProps {
  /** In roster order (debut date, then roster file), which this keeps. */
  talents: readonly TagTalentItem[];
  /** Someone who isn't in the roster hosted too, so a note says they're left out. */
  hasOtherHosts?: boolean;
  locale: Locale;
  labels: TagTalentsLabels;
}

/** How many show before the rest are asked for. */
export const TALENTS_SHOWN = 20;

const HEADING = 'font-light text-2xl leading-normal tracking-[-0.02em]';

/**
 * Every talent who has streamed a tag, in debut order, then roster file order. It's
 * **not a ranking**: the counts are only information, and every name looks the same
 * (`docs/OOUI_MODEL.md` §6.1).
 *
 * `<details>` opens the rest without JavaScript. Its button stays in place and keeps
 * focus, so the next Tab goes to the first new name. While it's closed, Next doesn't
 * preload their pages.
 *
 * With no known talent, it says so, without 「0人」 or the note on the order (#529).
 */
export function TagTalents({ talents, hasOtherHosts = false, locale, labels }: TagTalentsProps) {
  const number = new Intl.NumberFormat(locale);
  const rest = talents.slice(TALENTS_SHOWN);

  if (talents.length === 0) {
    return (
      <section aria-labelledby="tag-talents" data-testid="tag-talents">
        <h2 id="tag-talents" className={HEADING}>
          {labels.heading}
        </h2>
        <p className="mt-4 text-muted text-sm" data-testid="tag-talents-empty">
          {labels.empty}
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="tag-talents" data-testid="tag-talents">
      <h2 id="tag-talents" className={HEADING}>
        {labels.heading}{' '}
        {talents.length === 1
          ? labels.countOne
          : fillTemplate(labels.countOther, { count: number.format(talents.length) })}
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        {labels.sub}
        {hasOtherHosts ? labels.otherHosts : null}
      </p>
      <Names
        talents={talents.slice(0, TALENTS_SHOWN)}
        number={number}
        labels={labels}
        testId="tag-talent-list"
      />
      {rest.length > 0 ? (
        <details className="group mt-3" data-testid="tag-talents-more">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center border border-accent px-5 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">
              {rest.length === 1
                ? labels.showMoreOne
                : fillTemplate(labels.showMoreOther, { count: number.format(rest.length) })}
            </span>
            <span className="hidden group-open:inline">{labels.showLess}</span>
          </summary>
          <Names talents={rest} number={number} labels={labels} testId="tag-talent-rest" />
        </details>
      ) : null}
    </section>
  );
}

function Names({
  talents,
  number,
  labels,
  testId,
}: {
  talents: readonly TagTalentItem[];
  number: Intl.NumberFormat;
  labels: TagTalentsLabels;
  testId: string;
}) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-6 tabular-nums md:gap-x-7" data-testid={testId}>
      {talents.map(({ id, name, href, streamCount }) => {
        const count = number.format(streamCount);
        const body = (
          <>
            <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>{' '}
            <span className="shrink-0 text-[13px] text-muted">
              <span aria-hidden="true">{count}</span>
              <span className="sr-only">
                {streamCount === 1 ? labels.streamOne : fillTemplate(labels.streamOther, { count })}
              </span>
            </span>
          </>
        );
        const layout = 'flex min-h-11 min-w-11 items-center gap-2';
        return (
          <li key={id} className="min-w-0 max-w-full">
            {href ? (
              <Link
                href={href}
                className={`${layout} transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none`}
              >
                {body}
              </Link>
            ) : (
              <span className={layout}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
