import Form from 'next/form';

import { SearchButton } from '@/components/ui/SearchButton';
import { SearchField } from '@/components/ui/SearchField';
import type { MusicFilter } from '@/domain/video/music';
import { musicHiddenFormParams } from '@/domain/video/video-url';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * The catalog's free-text search (issue #155) — a `GET` form that
 * works without JavaScript (only the × that empties the box needs it): submitting
 * navigates to `/{lang}/music?q=…`, so the URL stays the single source of truth and the
 * browser back button / share links just work. `next/form` goes there as a link does, so
 * the page being left stays until the results are ready (#618).
 *
 * State-preservation rules (pinned by the URL-codec unit tests):
 *   - Every *other* active dimension (type/mode/shorts/karaoke/branch) rides
 *     along as a hidden input, so searching never silently clears the facets.
 *   - `page` is deliberately NOT preserved — a new query restarts at page 1
 *     (the page-reset rule).
 */
export type MusicSearchFormLabels = Dictionary['music']['search'];

export interface MusicSearchFormProps {
  /** Locale segment for the form's action target. */
  lang: string;
  /** Current URL state; `q` prefills the input, the rest become hidden inputs. */
  filter?: MusicFilter;
  /**
   * Form action target. Defaults to the catalog (`/{lang}/music`).
   */
  basePath?: string;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicSearchFormLabels;
  /** `lg` is the home page's main field. */
  size?: 'md' | 'lg';
  /** What the search found, read out when it changes (`SearchField`). */
  result?: string;
  className?: string;
}

export const DEFAULT_LABELS: MusicSearchFormLabels = {
  label: 'Search music',
  placeholder: 'Song or talent',
  submit: 'Search',
  clearText: 'Clear the text',
};

export function MusicSearchForm({
  lang,
  filter = {},
  basePath,
  labels = DEFAULT_LABELS,
  size = 'md',
  result,
  className,
}: MusicSearchFormProps) {
  return (
    <Form
      action={basePath ?? `/${lang}/music`}
      role="search"
      aria-label={labels.label}
      className={cn('flex w-full items-center gap-3 border-accent border-b-2', className)}
      data-testid="music-search-form"
    >
      {musicHiddenFormParams(filter).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {/* No <label> with an id: Next keeps the page just left in the document, hidden. After
          a search from the home page two of these forms are there, and a label finds the
          first box with its id. */}
      <SearchField
        name="q"
        aria-label={labels.label}
        defaultValue={filter.q ?? ''}
        placeholder={labels.placeholder}
        clearLabel={labels.clearText}
        result={result}
        className={cn(
          'pt-2 pb-3 font-light text-[30px] text-ink leading-tight tracking-[-0.03em] placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4',
          size === 'lg' ? 'md:text-[60px]' : 'md:text-[44px]',
        )}
        data-testid="music-search-input"
      />
      <SearchButton label={labels.submit} />
    </Form>
  );
}
