import 'server-only';

import type { Locale } from './config';
import type { Dictionary } from './types';

/**
 * Lazy, per-locale dictionary loaders. Because each dictionary is a dynamic
 * `import()`, the translation JSON is code-split and only the requested locale's
 * file is loaded — and it runs **only on the server**, so it never adds to the
 * client bundle (the resulting HTML is all the browser receives).
 *
 * Typing each loader as `Promise<Dictionary>` makes `ja.json` structurally
 * conform to the English source of truth: a missing/renamed key fails the build.
 */
const dictionaries: Record<Locale, () => Promise<Dictionary>> = {
  en: () => import('./dictionaries/en.json').then((module) => module.default),
  ja: () => import('./dictionaries/ja.json').then((module) => module.default),
};

export const getDictionary = (locale: Locale): Promise<Dictionary> => dictionaries[locale]();
