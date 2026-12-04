/**
 * Core domain model for HoloSphere.
 *
 * These types are deliberately framework-agnostic — no React, no DOM. Every
 * visualization is derived from this model by the pure functions in this folder,
 * which keeps geometry/aggregation independently testable from rendering.
 */

/**
 * Canonical generation/unit identifiers across every hololive branch, ordered
 * branch-by-branch (JP → EN → ID), roughly by debut within each branch.
 * This order is also the orbital ring order in the visualization. Values are
 * Anglicized unit names; the JP block keeps its original order/values so existing
 * data and ring positions are stable.
 */
export const GENERATIONS = [
  // hololive JP
  'gen0',
  'gen1',
  'gen2',
  'gamers',
  'gen3',
  'gen4',
  'gen5',
  'holox',
  'regloss',
  'flowglow',
  'asobimawaritai',
  // hololive English
  'en_myth',
  'en_promise',
  'en_advent',
  'en_justice',
  // hololive Indonesia
  'id_gen1',
  'id_gen2',
  'id_gen3',
] as const;

export type GenerationId = (typeof GENERATIONS)[number];

/**
 * Top-level hololive branches, in the same JP → EN → ID order as the
 * generations above. Used as the coarse axis when filtering the collaboration
 * map (toggle a whole branch on/off at once).
 *
 * ReGLOSS and FLOW GLOW used to be a fourth branch, DEV_IS. They are part of JP
 * now. Its old URLs still work (`branch-param.ts`, `next.config.ts`).
 */
export const BRANCHES = ['JP', 'EN', 'ID'] as const;

export type BranchId = (typeof BRANCHES)[number];

/** Display labels for each branch. */
export const BRANCH_LABELS: Record<BranchId, string> = {
  JP: 'JP',
  EN: 'EN',
  ID: 'ID',
};

/**
 * Human-friendly labels for each generation/unit. Proper nouns, so they live here
 * rather than in the dictionaries. They are the same in every locale, except for
 * those in `GENERATION_LABELS_JA`. To show one, use `localizedGenerationLabel`.
 */
export const GENERATION_LABELS: Record<GenerationId, string> = {
  gen0: 'Gen 0',
  gen1: 'Gen 1',
  gen2: 'Gen 2',
  gamers: 'Gamers',
  gen3: 'Gen 3',
  gen4: 'Gen 4',
  gen5: 'Gen 5',
  holox: 'holoX',
  regloss: 'ReGLOSS',
  flowglow: 'FLOW GLOW',
  asobimawaritai: 'ASOBI★MAWARI-TAI!',
  en_myth: 'EN Myth',
  en_promise: 'EN Promise',
  en_advent: 'EN Advent',
  en_justice: 'EN Justice',
  id_gen1: 'ID Gen 1',
  id_gen2: 'ID Gen 2',
  id_gen3: 'ID Gen 3',
};

/**
 * Only the labels that are different in Japanese (#399). Numbered generations are
 * written 「0期生」, and hololive Indonesia's keep `ID` so they can't be taken for
 * the JP ones. holoX, ReGLOSS, FLOW GLOW and the EN units are written in Latin
 * letters on the official Japanese site too, so they aren't here.
 */
export const GENERATION_LABELS_JA: Partial<Record<GenerationId, string>> = {
  gen0: '0期生',
  gen1: '1期生',
  gen2: '2期生',
  gamers: 'ゲーマーズ',
  gen3: '3期生',
  gen4: '4期生',
  gen5: '5期生',
  asobimawaritai: 'アソビ★まわり隊！',
  id_gen1: 'ID 1期生',
  id_gen2: 'ID 2期生',
  id_gen3: 'ID 3期生',
};

/** Which branch each generation/unit belongs to. */
export const GENERATION_BRANCH: Record<GenerationId, BranchId> = {
  gen0: 'JP',
  gen1: 'JP',
  gen2: 'JP',
  gamers: 'JP',
  gen3: 'JP',
  gen4: 'JP',
  gen5: 'JP',
  holox: 'JP',
  regloss: 'JP',
  flowglow: 'JP',
  asobimawaritai: 'JP',
  en_myth: 'EN',
  en_promise: 'EN',
  en_advent: 'EN',
  en_justice: 'EN',
  id_gen1: 'ID',
  id_gen2: 'ID',
  id_gen3: 'ID',
};

export interface Talent {
  /** Stable unique id (kebab-case handle). */
  id: string;
  /** Display name (English romanization — the canonical, always-present name). */
  name: string;
  /**
   * Japanese display name (e.g. "白上フブキ"), shown when the active locale is
   * `ja`. `null`/absent when not localized — consumers fall back to `name`.
   */
  nameJp?: string | null;
  generation: GenerationId;
  /** ISO-8601 date (YYYY-MM-DD) of debut. */
  debutDate: string;
  /**
   * Character birthday as "MM-DD" (month-day only — VTuber birthdays carry no
   * year). `null` when unknown.
   */
  birthday: string | null;
  /** "#RRGGBB". `src/data/hololive.ts` says where the values come from. */
  color: string;
  /**
   * YouTube channel id (`UC…`) used to build the RSS feed and to backfill the
   * channel's uploads. Optional/`null` — the roster is filled in incrementally,
   * so most talents have no channel registered yet. Only talents with a channel
   * id are polled or backfilled.
   */
  youtubeChannelId?: string | null;
}

export type StreamKind = 'solo' | 'collab';

export interface Stream {
  id: string;
  title: string;
  /** Talent id of the channel that hosted the stream. */
  hostId: string;
  /** ISO-8601 datetime the stream started. */
  startedAt: string;
  durationMin: number;
  kind: StreamKind;
  /**
   * Talent ids of everyone on the stream, including the host. For a `solo`
   * stream this is exactly `[hostId]`.
   */
  participantIds: string[];
  tags: string[];
  /**
   * Raw YouTube description captured at ingestion. Persisted for **audit only**
   * — it is the evidence behind the LLM's `participantIds`/`kind` decision (see
   * the decollab work) and is never read by the dashboard. Optional: absent on
   * rows ingested before the column existed, and on domain objects built from a
   * DB read (which does not select it).
   */
  description?: string;
}

/**
 * A stream without its description, which can be most of its size. Enough for a
 * talent's profile. The title is optional: grouping collab videos into sessions reads
 * its hashtags when it is there (`collab/collab-sessions.ts`).
 */
export type StreamFacts = Omit<Stream, 'title' | 'description'> & { title?: string };

/** A self-contained dataset: the talents and their streams. */
export interface FandomDataset {
  talents: Talent[];
  streams: Stream[];
}
