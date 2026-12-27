'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';

/** The older rows, opened in place by a button. The focus goes on from the first of them. */
export function RestOfLives({ label, children }: { label: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // Only right after the press: the effect also runs when Next shows a kept page again,
  // and the focus would scroll a reader who pressed Back away from where they were.
  const wasPressed = useRef(false);

  useEffect(() => {
    if (!isOpen || !wasPressed.current) return;
    wasPressed.current = false;
    list.current?.querySelector('a')?.focus();
  }, [isOpen]);

  return (
    <>
      <ul ref={list} hidden={!isOpen}>
        {children}
      </ul>
      {isOpen ? null : (
        <button
          type="button"
          onClick={() => {
            wasPressed.current = true;
            setIsOpen(true);
          }}
          data-testid="song-lives-more"
          className="mt-4 inline-flex min-h-12 items-center border border-accent px-6 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
        >
          {label}
        </button>
      )}
    </>
  );
}
