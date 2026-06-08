'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Orbit' },
  { href: '/analytics', label: 'Analytics' },
] as const;

/**
 * Slim, sticky top navigation shared across routes. The brand wordmark is plain
 * text (the page's own `<h1>` is the real heading); the tabs switch between the
 * Orbit homepage and the Analytics dashboard, with `aria-current` marking the
 * active section.
 */
export function SiteNav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0b14]/80 backdrop-blur">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-6xl items-center gap-6 px-6 py-3"
      >
        <span className="text-sm font-bold tracking-tight text-white">
          Holo<span className="text-fuchsia-400">Sphere</span>
        </span>
        <ul className="flex items-center gap-1">
          {LINKS.map((link) => {
            const active = link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  data-testid={`nav-${link.label.toLowerCase()}`}
                  className={`rounded-full px-3 py-1 text-sm transition ${
                    active ? 'bg-white/10 text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
