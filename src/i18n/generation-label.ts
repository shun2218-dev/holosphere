import { GENERATION_LABELS, GENERATION_LABELS_JA, type GenerationId } from '@/domain/types';
import type { Locale } from './config';

/** The generation's label in `locale`. Most are the same in both languages. */
export function localizedGenerationLabel(generation: GenerationId, locale: Locale): string {
  return (
    (locale === 'ja' ? GENERATION_LABELS_JA[generation] : undefined) ??
    GENERATION_LABELS[generation]
  );
}
