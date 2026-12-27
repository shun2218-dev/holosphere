'use client';

import { type ComponentProps, type RefObject, useEffect, useRef, useState } from 'react';

import { cn } from '@/utils/cn';

import { Icon } from './Icon';

export interface SearchFieldProps
  extends Omit<ComponentProps<'input'>, 'type' | 'onChange' | 'ref'> {
  /** The name of the × that empties the field. */
  clearLabel: string;
  /** For a field its parent controls with `value`. Emptying it calls this too. */
  onValueChange?: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}

/**
 * A search box with one × for every browser (#525). The browser's own is small,
 * the keyboard can't reach it, and Firefox has none.
 *
 * The × shows only while there is text, and only once the scripts run, so it is never
 * there without working. Until then this is a plain input in its `GET` form, with the
 * browser's own ×, which is hidden only while ours is there.
 */
export function SearchField({
  clearLabel,
  onValueChange,
  inputRef,
  className,
  ...input
}: SearchFieldProps) {
  const own = useRef<HTMLInputElement>(null);
  const field = inputRef ?? own;
  const [filled, setFilled] = useState(false);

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
          className,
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
    </div>
  );
}
