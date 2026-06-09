import type en from './dictionaries/en.json';

/**
 * The dictionary shape, derived from the English source of truth (`en.json`).
 * `ja.json` is checked against this in `get-dictionary.ts`, so a missing or
 * mistyped key is a compile-time error rather than a runtime `undefined`.
 *
 * Consumers import this as `import type { Dictionary }`, so the JSON value import
 * below is erased and never reaches the client bundle.
 */
export type Dictionary = typeof en;
