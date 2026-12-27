'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import { type LiveListChoice, livesPath } from '@/domain/live/live-url';
import { matchesTalentQuery } from '@/domain/talent/talent-directory';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

export interface FilterPerformer {
  id: string;
  /** In the page's language. */
  label: string;
  /** Both names are searched, whatever the page's language (`matchesTalentQuery`). */
  name: string;
  nameJp?: string | null;
  /** Their colour (hex). */
  color: string;
  picture?: TalentAvatarProps['picture'];
}

export interface LivePerformerFilterProps {
  /** Every talent in at least one live, in the roster's order. */
  performers: readonly FilterPerformer[];
  selected: FilterPerformer | null;
  /** What else is chosen, which choosing a performer keeps. */
  choice: Omit<LiveListChoice, 'talentId'>;
  /** `?q=`: a search sent before hydration. */
  initialQuery?: string;
  labels: Dictionary['lives']['filter'];
  locale: Locale;
}

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

/**
 * Choosing whose lives to show on `/lives` (#503). Typing a name lists the talents it
 * matches, each a link to `?talent=`. Once someone is chosen, their name takes the
 * field's place, with a link to undo it.
 *
 * Before hydration the search is a `GET` form, and the page reads `?q=` back as
 * `initialQuery`, so nothing typed early is lost. The next edit takes `?q=` out of the
 * address, so a copied address never holds a search that is no longer on the screen.
 */
export function LivePerformerFilter({
  performers,
  selected,
  choice,
  initialQuery = '',
  labels,
  locale,
}: LivePerformerFilterProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const hrefOf = (talentId: string | null) => livesPath(locale, { ...choice, talentId });

  const edit = (next: string) => {
    setQuery(next);
    const url = new URL(window.location.href);
    if (url.searchParams.has('q')) {
      url.searchParams.delete('q');
      window.history.replaceState(null, '', url);
    }
  };

  if (selected) {
    return (
      <div
        className="mt-5 flex min-h-[54px] items-center gap-3.5 border-accent border-b-2 md:mt-[30px] md:min-h-16"
        data-testid="live-performer-selected"
      >
        <TalentAvatar picture={selected.picture} color={selected.color} />
        <p
          className="min-w-0 flex-1 truncate font-light text-xl md:text-[28px]"
          style={{ color: talentNameColor(selected.color) ?? undefined }}
        >
          <span aria-hidden="true">{selected.label}</span>
          <span className="sr-only">{fillTemplate(labels.selected, { name: selected.label })}</span>
        </p>
        <Link
          href={hrefOf(null)}
          data-testid="live-performer-clear"
          className={`relative inline-flex min-h-11 min-w-11 items-center justify-end text-sm underline decoration-1 underline-offset-4 hover:text-accent ${FOCUS}`}
        >
          {labels.clear}
          <LinkPendingRing placement="corner" />
        </Link>
      </div>
    );
  }

  const searching = query.trim() !== '';
  const matches = searching ? performers.filter((one) => matchesTalentQuery(one, query)) : [];
  return (
    <div className="mt-5 md:mt-[30px]">
      <form
        method="GET"
        action={livesPath(locale)}
        role="search"
        aria-label={labels.label}
        onSubmit={(event) => {
          event.preventDefault();
          // Enter chooses when only one name is left; otherwise the list is there to pick from.
          if (matches.length === 1) router.push(hrefOf(matches[0].id));
        }}
        className="flex items-center gap-4 border-accent border-b-2"
        data-testid="live-performer-search"
      >
        {choice.kind ? <input type="hidden" name="kind" value={choice.kind} /> : null}
        {choice.view === 'calendar' ? <input type="hidden" name="view" value="calendar" /> : null}
        {choice.year ? <input type="hidden" name="year" value={choice.year} /> : null}
        <label htmlFor="live-performer-q" className="sr-only">
          {labels.label}
        </label>
        <input
          id="live-performer-q"
          type="search"
          name="q"
          value={query}
          onChange={(event) => edit(event.target.value)}
          placeholder={labels.label}
          autoComplete="off"
          className={`min-h-[52px] min-w-0 flex-1 appearance-none bg-transparent font-light text-ink text-xl placeholder:text-muted focus-visible:outline-offset-4 md:min-h-[62px] md:text-[28px] ${FOCUS}`}
          data-testid="live-performer-input"
        />
        <button
          type="submit"
          aria-label={labels.submit}
          className={`grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition hover:brightness-110 focus-visible:outline-offset-4 motion-reduce:transition-none ${FOCUS}`}
        >
          <Icon name="search" size="lg" />
        </button>
      </form>

      {matches.length > 0 ? (
        <ul
          aria-label={labels.matchesAria}
          className="mt-2 flex flex-wrap gap-x-6"
          data-testid="live-performer-matches"
        >
          {matches.map((one) => (
            <li key={one.id} className="min-w-0">
              <Link
                href={hrefOf(one.id)}
                data-testid={`live-performer-${one.id}`}
                className={`relative flex min-h-12 items-center gap-2.5 hover:underline ${FOCUS}`}
              >
                <TalentAvatar picture={one.picture} color={one.color} size="sm" />
                <span style={{ color: talentNameColor(one.color) ?? undefined }}>{one.label}</span>
                <LinkPendingRing />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {searching && matches.length === 0 ? (
        <p aria-hidden="true" className="mt-3 text-muted" data-testid="live-performer-none">
          {labels.noMatch}
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {!searching
          ? ''
          : matches.length === 0
            ? labels.noMatch
            : matches.length === 1
              ? labels.matchCountOne
              : fillTemplate(labels.matchCountOther, { count: matches.length })}
      </p>
    </div>
  );
}
