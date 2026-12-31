import type { Locale } from '@/i18n/config';
import { formatCount } from '@/utils/format';

import { Icon } from './Icon';
import { VisuallyHidden } from './VisuallyHidden';

export interface ViewCountProps {
  /** Said before the number, for screen readers. */
  label: string;
  /** Null when the count is hidden. */
  value: number | null;
  /** Said instead of a hidden count. */
  hiddenLabel: string;
  locale: Locale;
  testId: string;
}

/** A video's views, short. A hidden count is "—" with a note for screen readers, never 0. */
export function ViewCount({ label, value, hiddenLabel, locale, testId }: ViewCountProps) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" data-testid={testId}>
      <Icon name="eye" size="xs" />
      <VisuallyHidden as="span">{label}</VisuallyHidden>
      {value == null ? (
        <>
          <span aria-hidden="true">—</span>
          <VisuallyHidden as="span">{hiddenLabel}</VisuallyHidden>
        </>
      ) : (
        formatCount(value, locale)
      )}
    </span>
  );
}
