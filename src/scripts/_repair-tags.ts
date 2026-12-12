/**
 * Pure logic for the tag-repair harness (`repair-tags.ts`) — issue #203.
 *
 * The historical backfill classified ~90k rows with the pre-#206 prompt, which
 * let announcement/after-talk/chat streams into `cover`/`original` (false
 * positives polluting the music slice and its song hubs) and left some real
 * releases without a music category (false negatives). The harness re-runs the
 * *hardened* extraction prompt over a candidate population and applies a
 * CONSERVATIVE diff: only category-level corrections (and pure sub-tag gains)
 * are written; everything else keeps its current tags, so LLM output churn can
 * never degrade rows that are already right.
 *
 * Everything here is deterministic and unit-tested; the CLI owns all I/O
 * (population query, Gemini calls, audit file, writes).
 */

import { normalizeTags, STREAM_CATEGORIES } from '@/domain/tag/tags';
import { musicKindOf } from '@/domain/video/music';
import { resolveGeminiModel } from '@/ingestion/extract';

// --------------------------------------------------------------------------
// Candidate population (Tier 1 signals)
// --------------------------------------------------------------------------

// The title release-signal vocabulary moved to `@/domain/music` so ingestion's
// duration guard can share it (#218); re-exported here for the existing
// harness/test import surface.
export {
  hasTitleMusicSignal,
  TITLE_MUSIC_SIGNAL_PATTERN,
  TITLE_MUSIC_SIGNALS,
} from '@/domain/video/music';

/**
 * Sub-tags that self-declare the video as a song release even though the
 * classifier forgot the `cover`/`original` category (measured: 42 rows).
 * Compared lowercase to tolerate the corpus's casing drift.
 */
export const MUSIC_SELF_TAGS: readonly string[] = [
  'オリジナル曲',
  'オリ曲',
  'original song',
  '歌ってみた',
  'カバー',
  '歌みた',
  'cover song',
  'オリジナルソング',
  'オリジナル楽曲',
];

// --------------------------------------------------------------------------
// Diff planning
// --------------------------------------------------------------------------

/** The row snapshot the planner reads (all persisted — no re-fetching). */
export interface RepairCandidate {
  id: string;
  title: string;
  /** Current canonical tags (may include normalize-tags aliases/series adds). */
  tags: readonly string[];
  /** Current raw tags (empty until the first normalize-tags snapshot). */
  rawTags: readonly string[];
}

/** Why a row is (or is not) being changed. */
export type RepairChange =
  /** Was cover/original, re-extraction says it is not a song release. */
  | 'category-removed'
  /** Was not music, re-extraction says it IS a song release (false negative). */
  | 'category-added'
  /** cover ↔ original flavor corrected. */
  | 'category-changed'
  /** Same music flavor; the row had no sub-tag and the re-extraction adds one. */
  | 'sub-tag-gained'
  /** Same music flavor and the row already has sub-tags — kept as-is. */
  | 'music-kept-conservative'
  /**
   * A dance cover the re-extraction relabelled with the `dance` category (#189) —
   * the sung category it wrongly carried is replaced rather than simply stripped.
   */
  | 'dance-recategorized'
  /**
   * A dance cover the re-extraction de-categorized WITHOUT emitting `dance`. The
   * title declares 踊ってみた (and no singing), so the repair is applied
   * deterministically instead of trusting the re-roll to have said so — otherwise
   * the row would silently lose its place in the music slice entirely (#189).
   */
  | 'dance-deterministic'
  /** Both old and new are non-music — out of scope, kept as-is. */
  | 'non-music-unchanged'
  /** Old and new tag sets are identical. */
  | 'unchanged';

export interface RepairDecision {
  id: string;
  title: string;
  action: 'apply' | 'keep';
  change: RepairChange;
  /** Current DB state, preserved for the audit trail / reversal. */
  before: { tags: string[]; rawTags: string[] };
  /** The re-extraction output (already boundary-normalized by the caller). */
  extracted: string[];
  /** The tag set to write (tags AND raw_tags) when `action === 'apply'`. */
  after?: string[];
  reason: string;
}

const CATEGORY_SET = new Set<string>(STREAM_CATEGORIES);

/**
 * An explicit 踊ってみた declaration in the title, with no sign of singing.
 *
 * Deliberately NARROW — the opposite of the broad signal this used to defer rows
 * with. A broad match was safe when its only effect was "keep the row untouched";
 * here the match *writes*, so it must be the high-precision phrase. 歌って(踊って)みた
 * is a sung cover that also dances and keeps its sung category, so it is excluded.
 */
const PURE_DANCE_TITLE_RE = /踊ってみた/;
const SUNG_TITLE_RE = /歌って/;

function declaresPureDance(row: RepairCandidate): boolean {
  return PURE_DANCE_TITLE_RE.test(row.title) && !SUNG_TITLE_RE.test(row.title);
}

/**
 * The tag set to carry sub-tags over from: `raw_tags` when the row has them (the
 * classifier's own output), else the canonical `tags`. Mirrors the sub-tag rule
 * further down, so a deterministic dance repair keeps the song name the row
 * already had instead of inheriting the re-roll's.
 */
function preferredTagsOf(row: RepairCandidate): readonly string[] {
  return row.rawTags.length > 0 ? row.rawTags : row.tags;
}

/** The topical (non-category) portion of a tag set, order-preserving. */
export function subTagsOf(tags: readonly string[]): string[] {
  return tags.filter((tag) => !CATEGORY_SET.has(tag));
}

const setEquals = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;

/**
 * Decide what to do with one row given its fresh extraction.
 *
 * The music-axis policy (#203): trust the hardened prompt for *category*
 * decisions in every direction, but never let it churn the sub-tags of a row
 * whose category it agrees with — those sub-tags survived #199/#200's
 * deterministic cleanup and are more trustworthy than a re-roll.
 */
export function planTagRepair(row: RepairCandidate, extracted: readonly string[]): RepairDecision {
  const before = { tags: [...row.tags], rawTags: [...row.rawTags] };
  const base = {
    id: row.id,
    title: row.title,
    before,
    extracted: [...extracted],
  };

  const oldKind = musicKindOf(row.tags);
  const newKind = musicKindOf(extracted);

  if (oldKind === null && newKind === null) {
    return {
      ...base,
      action: 'keep',
      change: 'non-music-unchanged',
      reason: 'both classifications agree the video is not a song release',
    };
  }

  if (oldKind !== null && newKind === null) {
    // #189: the prompt now has a `dance` category, so a 踊ってみた comes back
    // labelled rather than merely stripped of its (wrong) sung category.
    if (extracted.includes('dance')) {
      return {
        ...base,
        action: 'apply',
        change: 'dance-recategorized',
        after: [...extracted],
        reason: `re-extraction reclassified a dance cover: "${oldKind}" → "dance"`,
      };
    }
    // The re-roll dropped the category without saying "dance". When the TITLE
    // declares 踊ってみた and shows no singing, that is not a judgement call —
    // apply the relabel deterministically rather than letting the row fall out
    // of the music slice on an LLM omission.
    if (declaresPureDance(row)) {
      const after = normalizeTags(['dance', ...subTagsOf(preferredTagsOf(row))]);
      return {
        ...base,
        action: 'apply',
        change: 'dance-deterministic',
        after,
        reason: `title declares 踊ってみた with no singing — "${oldKind}" replaced by "dance"`,
      };
    }
    return {
      ...base,
      action: 'apply',
      change: 'category-removed',
      after: [...extracted],
      reason: `re-extraction removed "${oldKind}" — not a song release under the #206 rules`,
    };
  }

  if (oldKind === null && newKind !== null) {
    return {
      ...base,
      action: 'apply',
      change: 'category-added',
      after: [...extracted],
      reason: `re-extraction classified the video as "${newKind}" — false negative recovered`,
    };
  }

  // Both music from here on.
  if (setEquals(row.tags, extracted)) {
    return {
      ...base,
      action: 'keep',
      change: 'unchanged',
      reason: 'the re-extraction reproduced the current tags exactly',
    };
  }

  if (oldKind !== newKind) {
    // Only the cover → original direction is auto-applied. The reverse
    // (original → cover) is the suspicious one: ruling D8 already prefers
    // `original` on doubles, and the smoke run's sole downgrade was a re-roll
    // error (a talent performing her OWN song flipped to cover). Keep those
    // for the operator's plan review instead.
    if (oldKind === 'original' && newKind === 'cover') {
      return {
        ...base,
        action: 'keep',
        change: 'music-kept-conservative',
        reason: 'original → cover downgrade — suspicious re-roll direction, kept (D8)',
      };
    }
    return {
      ...base,
      action: 'apply',
      change: 'category-changed',
      after: [...extracted],
      reason: `music flavor corrected: ${oldKind} → ${newKind}`,
    };
  }

  if (subTagsOf(row.rawTags.length > 0 ? row.rawTags : row.tags).length === 0) {
    const gained = subTagsOf(extracted);
    if (gained.length > 0) {
      return {
        ...base,
        action: 'apply',
        change: 'sub-tag-gained',
        after: [...extracted],
        reason: `row had no sub-tag; gained [${gained.join(', ')}]`,
      };
    }
  }

  return {
    ...base,
    action: 'keep',
    change: 'music-kept-conservative',
    reason: 'category agrees — existing sub-tags kept over the re-roll',
  };
}

// --------------------------------------------------------------------------
// Audit aggregation
// --------------------------------------------------------------------------

export interface RepairSummary {
  scanned: number;
  applied: number;
  kept: number;
  byChange: Record<RepairChange, number>;
}

export function summarizeRepairPlan(decisions: readonly RepairDecision[]): RepairSummary {
  const byChange: Record<RepairChange, number> = {
    'category-removed': 0,
    'category-added': 0,
    'category-changed': 0,
    'sub-tag-gained': 0,
    'music-kept-conservative': 0,
    'dance-recategorized': 0,
    'dance-deterministic': 0,
    'non-music-unchanged': 0,
    unchanged: 0,
  };
  let applied = 0;
  for (const decision of decisions) {
    byChange[decision.change] += 1;
    if (decision.action === 'apply') applied += 1;
  }
  return {
    scanned: decisions.length,
    applied,
    kept: decisions.length - applied,
    byChange,
  };
}

// --------------------------------------------------------------------------
// Replaying an audited plan
// --------------------------------------------------------------------------

/** One row to write, taken from an audited plan file. */
export interface PlannedWrite {
  id: string;
  tags: string[];
}

export interface PlanSelection {
  writes: PlannedWrite[];
  /** Ids the operator excluded after auditing (kept for the run log). */
  excluded: string[];
  /** Entries that were not applicable (kept, or malformed) — counted, never written. */
  skipped: number;
}

/**
 * Select the writes from an audited plan file.
 *
 * Replaying a stored plan — rather than re-running the classifier at apply time — is what
 * makes the audit meaningful: the rows written are **exactly** the ones reviewed, not a
 * fresh re-roll that may have drifted. It is also the only way to finish a sweep whose
 * planning run hit the daily Gemini quota, since replay costs zero API calls.
 *
 * Malformed entries are skipped rather than trusted: this reads a file, and a plan that has
 * been hand-edited into the wrong shape must not write anything.
 */
export function selectPlannedWrites(
  decisions: readonly unknown[],
  options: { excludeIds?: readonly string[] } = {},
): PlanSelection {
  const exclude = new Set(options.excludeIds ?? []);
  const writes: PlannedWrite[] = [];
  const excluded: string[] = [];
  let skipped = 0;

  for (const entry of decisions) {
    if (entry === null || typeof entry !== 'object') {
      skipped += 1;
      continue;
    }
    const decision = entry as Partial<RepairDecision>;
    if (decision.action !== 'apply') {
      skipped += 1;
      continue;
    }
    if (
      typeof decision.id !== 'string' ||
      !Array.isArray(decision.after) ||
      decision.after.length === 0 ||
      !decision.after.every((tag): tag is string => typeof tag === 'string')
    ) {
      skipped += 1;
      continue;
    }
    if (exclude.has(decision.id)) {
      excluded.push(decision.id);
      continue;
    }
    writes.push({ id: decision.id, tags: [...decision.after] });
  }

  return { writes, excluded, skipped };
}

/** Where {@link pickRepairModel} found the model name. */
export type RepairModelSource = '--model' | 'env file' | 'shell' | 'default';

/**
 * The Gemini model for a repair run (#356). `--env` picks the target environment, so its
 * `GEMINI_MODEL` comes before the shell's: a run against production uses the model set
 * for production. `--model` still wins. A blank value is skipped, as in
 * `resolveGeminiModel`.
 */
export function pickRepairModel(names: { cli?: string; envFile?: string; shell?: string }): {
  model: string;
  source: RepairModelSource;
} {
  const ordered: Array<[RepairModelSource, string | undefined]> = [
    ['--model', names.cli],
    ['env file', names.envFile],
    ['shell', names.shell],
  ];
  for (const [source, name] of ordered) {
    if (name?.trim()) return { model: resolveGeminiModel(name), source };
  }
  return { model: resolveGeminiModel(), source: 'default' };
}
