import type { MusicFilter } from '@/domain/video/music';
import { musicHiddenFormParams } from '@/domain/video/video-url';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * The catalog's free-text search (issue #155) — a plain `GET` form, zero client
 * JS: submitting navigates to `/{lang}/music?q=…`, so the URL stays the single
 * source of truth and the browser back button / share links just work.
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
   * Form action target. Defaults to the catalog (`/{lang}/music`); the
   * talent-music page (#157) passes its own path so searching stays scoped.
   */
  basePath?: string;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicSearchFormLabels;
  className?: string;
}

export const DEFAULT_LABELS: MusicSearchFormLabels = {
  label: 'Search music',
  placeholder: 'Search by song or talent…',
  submit: 'Search',
};

export function MusicSearchForm({
  lang,
  filter = {},
  basePath,
  labels = DEFAULT_LABELS,
  className,
}: MusicSearchFormProps) {
  const inputId = 'music-search-q';

  return (
    <form
      method="GET"
      action={basePath ?? `/${lang}/music`}
      role="search"
      aria-label={labels.label}
      className={cn('flex w-full max-w-xl items-center gap-2', className)}
      data-testid="music-search-form"
    >
      {musicHiddenFormParams(filter).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {/* A plain sr-only <label> (not the VisuallyHidden wrapper, whose props
          don't carry htmlFor) — labels are inline and clip safely. */}
      <label htmlFor={inputId} className="sr-only">
        {labels.label}
      </label>
      <input
        id={inputId}
        type="search"
        name="q"
        defaultValue={filter.q ?? ''}
        placeholder={labels.placeholder}
        className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/90 placeholder:text-white/40 focus:border-fuchsia-400/60 focus:outline-none focus:ring-1 focus:ring-fuchsia-400/40"
        data-testid="music-search-input"
      />
      <button
        type="submit"
        className="shrink-0 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-sm font-medium text-white/80 transition hover:bg-white/15 hover:text-white motion-reduce:transition-none"
      >
        {labels.submit}
      </button>
    </form>
  );
}
