'use client';

import {
  type ComponentProps,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { cn } from '@/utils/cn';

import { Icon } from './Icon';
import { StatusMessage } from './StatusMessage';
import { SEARCH_INPUT, SEARCH_INPUT_BOXED } from './search-line';

export interface SearchFieldProps
  extends Omit<ComponentProps<'input'>, 'type' | 'onChange' | 'ref' | 'className'> {
  /** In a small box with its own border. Any other form has `SEARCH_LINE`. */
  boxed?: boolean;
  /** The name of the × that empties the field. */
  clearLabel: string;
  /** For a field its parent controls with `value`. Emptying it calls this too. */
  onValueChange?: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  /**
   * What the search found (「動画 12本」), read out when a search or a filter changes it in the
   * same page. Its title stays the same, so nothing else tells a screen reader.
   */
  result?: string;
}

/**
 * A search box with one × for every browser (#525). The browser's own is small,
 * the keyboard can't reach it, and Firefox has none.
 *
 * The × shows only while there is text, and only once the scripts run, so it is never
 * there without working. Until then this is a plain input in its `GET` form, with the
 * browser's own ×, which is hidden only while ours is there.
 *
 * A search in the same page (`next/form`, #618) keeps this box, with its focus, so it
 * follows the address itself: `defaultValue` is the search the page shows, and after back,
 * forward or a link that clears the search the box has that text. What someone types, or
 * empties, while the results load is left alone.
 */
export function SearchField({
  boxed = false,
  clearLabel,
  onValueChange,
  inputRef,
  result,
  ...input
}: SearchFieldProps) {
  const own = useRef<HTMLInputElement>(null);
  const field = inputRef ?? own;
  const [filled, setFilled] = useState(false);
  const controlled = onValueChange !== undefined;
  const shown = String(input.defaultValue ?? '');
  const lastShown = useRef(shown);
  const said = useRef({ shown, result });
  /** The text last sent, and whether its results are still to come. */
  const sent = useRef<string | null>(null);
  const waiting = useRef(false);
  const [news, setNews] = useState<{ turn: number; text?: string }>({ turn: 0 });

  // Before the paint, so the old text never shows over the new results.
  useLayoutEffect(() => {
    const box = field.current;
    const before = lastShown.current;
    if (controlled || !box || before === shown) return;
    lastShown.current = shown;
    const text = sent.current?.trim() ?? '';
    // The page may shorten a long search, so the start is enough.
    const arrived = waiting.current && (shown === '' ? text === '' : text.startsWith(shown));
    waiting.current = false;
    const edited = arrived
      ? box.value !== sent.current
      : // Back, forward or a link: an emptied box has nothing to lose.
        document.activeElement === box && !['', before, sent.current].includes(box.value);
    if (!edited) box.value = shown;
  }, [controlled, field, shown]);

  useEffect(() => {
    if (said.current.shown === shown && said.current.result === result) return;
    said.current = { shown, result };
    setNews(({ turn }) => ({ turn: turn + 1, text: result }));
  }, [result, shown]);

  useEffect(() => {
    const box = field.current;
    const form = box?.form;
    if (controlled || !form) return;
    const onSubmit = () => {
      sent.current = box.value;
      waiting.current = true;
      // On a touch screen the keyboard would stay open over the results.
      if (window.matchMedia?.('(pointer: coarse)').matches) box.blur();
    };
    form.addEventListener('submit', onSubmit);
    return () => form.removeEventListener('submit', onSubmit);
  }, [controlled, field]);

  // After every render, from the field itself: text typed before the scripts ran, or
  // put back by the browser, isn't in any prop.
  useEffect(() => setFilled(Boolean(field.current?.value)));

  return (
    <div className="flex min-w-0 flex-1 items-center">
      <input
        {...input}
        ref={field}
        type="search"
        onChange={(event) => {
          onValueChange?.(event.target.value);
          setFilled(event.target.value !== '');
        }}
        className={cn(
          'min-w-0 flex-1 appearance-none bg-transparent',
          filled && '[&::-webkit-search-cancel-button]:hidden',
          boxed ? SEARCH_INPUT_BOXED : SEARCH_INPUT,
        )}
      />
      {filled ? (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={() => {
            const box = field.current;
            if (!box) return;
            if (onValueChange) onValueChange('');
            else box.value = '';
            setFilled(false);
            box.focus();
          }}
          className="grid size-11 shrink-0 place-items-center text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          data-testid="search-clear"
        >
          <Icon name="close" size="lg" />
        </button>
      ) : null}
      {result === undefined ? null : (
        <StatusMessage turn={news.turn} className="sr-only" data-testid="search-result">
          {news.text ?? null}
        </StatusMessage>
      )}
    </div>
  );
}
