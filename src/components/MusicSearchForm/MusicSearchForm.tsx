import { Icon } from '@/components/ui/Icon';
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
  /** `lg` is the home page's main field. */
  size?: 'md' | 'lg';
  className?: string;
}

export const DEFAULT_LABELS: MusicSearchFormLabels = {
  label: 'Search music',
  placeholder: 'Song or talent',
  submit: 'Search',
};

export function MusicSearchForm({
  lang,
  filter = {},
  basePath,
  labels = DEFAULT_LABELS,
  size = 'md',
  className,
}: MusicSearchFormProps) {
  const inputId = 'music-search-q';

  return (
    <form
      method="GET"
      action={basePath ?? `/${lang}/music`}
      role="search"
      aria-label={labels.label}
      className={cn('flex w-full items-center gap-4 border-accent border-b-2', className)}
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
        className={cn(
          'min-w-0 flex-1 appearance-none bg-transparent pt-2 pb-3 font-light text-[30px] text-ink leading-tight tracking-[-0.03em] placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4',
          size === 'lg' ? 'md:text-[60px]' : 'md:text-[44px]',
        )}
        data-testid="music-search-input"
      />
      <button
        type="submit"
        aria-label={labels.submit}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 motion-reduce:transition-none"
      >
        <Icon name="search" size="lg" />
      </button>
    </form>
  );
}
