'use client';

import { usePathname } from 'next/navigation';

import { PageError } from '@/components/PageError/PageError';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';

/**
 * Route-level error boundary for the dashboard.
 *
 * With Cache Components, a serverless cache-miss re-runs the DB reads at request
 * time; a transient Postgres outage would otherwise surface as an unstyled
 * crash. This degrades gracefully and offers a retry. `retry` fetches the page again;
 * `reset` would only render the same failed answer.
 *
 * The locale comes from the URL, so it matches the surrounding `<html lang>`.
 */
export default function ErrorBoundary({ retry }: { error: unknown; retry: () => void }) {
  const seg = usePathname().split('/')[1] ?? '';
  return <PageError lang={isLocale(seg) ? seg : DEFAULT_LOCALE} onRetry={retry} />;
}
