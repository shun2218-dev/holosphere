import type { Locale } from '@/i18n/config';
import { sentenceGap } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';

import { type DirectionGroup, sharePercent, type TalentDirection } from '../talent/direction';
import { countOf, type SummaryPart, summaryOf } from './summary';

export type TalentSummaryLabels = Dictionary['summary']['talent'];

/** The kinds the summary may name: the clear ones, not Shorts or "other". */
const NAMED: readonly DirectionGroup[] = ['music', 'game', 'chatting'];
/** A kind is named only from this share on (percent, as the chart shows it). */
export const KIND_MIN = 15;

export interface TalentSummaryInput {
  name: string;
  /** 「hololive EN」, linked to the branch's page. */
  branch: { label: string; href: string };
  /**
   * 「Justice」「3期生」, each linked to the rest of the unit when `href` is set. Two for
   * someone in two groups (#654): 「1期生、ゲーマーズ」, "Gen 1 and Gamers".
   */
  units: readonly { label: string; href: string | null }[];
  /** Already formatted, as the page dates their debut. */
  debut: string;
  /** The year they debuted. */
  debutYear: number;
  /** The 配信の傾向 section's data; null when it isn't shown. */
  direction: TalentDirection | null;
  /** First of よく一緒に配信する相手: who, and how many collabs. Null when nobody. */
  partner: { name: string; sessions: number } | null;
  /**
   * They graduated or ended their activities (`ENDED_ACTIVITIES`): the sentence is
   * in the past, and doesn't say they are a member now. The page shows no end date,
   * so neither does the sentence.
   */
  ended?: boolean;
}

/**
 * Who the talent is (#445, HU-talent boards): their branch and unit, their debut,
 * what most of their videos were in the chart's last year, and who they stream with
 * most. It doesn't repeat the numbers right under it (views, streams, appearances).
 * The shares are the 配信の傾向 chart's, written the same way; the partner and count
 * are the first of よく一緒に配信する相手. For someone whose activity ended, the chart's
 * last year is their last one with videos, so its clause is in the past too.
 * The second sentence starts a new line (#540). English keeps the space before the
 * break, so copied or read text doesn't run together.
 */
export function buildTalentSummary(
  input: TalentSummaryInput,
  allLabels: TalentSummaryLabels,
  locale: Locale,
): SummaryPart[] {
  const labels = input.ended ? { ...allLabels, ...allLabels.ended } : allLabels;
  const number = new Intl.NumberFormat(locale);
  const introTemplate = labels.intro.replace(
    '{unit}',
    input.units.map((_, index) => `{unit${index}}`).join(labels.unitJoin),
  );
  const intro = summaryOf(introTemplate, {
    name: input.name,
    branch: { text: input.branch.label, href: input.branch.href, testId: 'talent-branch-link' },
    ...Object.fromEntries(
      input.units.map(({ label, href }, index) => [
        `unit${index}`,
        href ? { text: label, href, testId: 'talent-unit-link' } : label,
      ]),
    ),
    date: input.debut,
    // Japanese puts a space between Latin letters and kana (「EN の Justice のタレント」),
    // none otherwise (「JP の3期生のタレント」). English doesn't use these.
    before: /^[A-Za-z]/.test(input.units[0]?.label ?? '') ? ' ' : '',
    after: /[A-Za-z]$/.test(input.units.at(-1)?.label ?? '') ? ' ' : '',
  });

  const kinds = topKinds(input.direction);
  const percent = sharePercent(locale);
  const share = (value: number) => `${percent.format(value)}%`;
  const year = input.direction ? input.direction.years[input.direction.years.length - 1] : null;
  const period =
    year === null
      ? []
      : input.debutYear === year
        ? summaryOf(labels.sinceDebut, {})
        : summaryOf(labels.year, { year: String(year) });
  const partner = input.partner
    ? {
        partner: input.partner.name,
        count: countOf(input.partner.sessions, (n) => number.format(n), labels.partnerCount),
      }
    : null;

  const [a, b] = kinds.kinds;
  const values = {
    ...(a
      ? { a: labels.groups[a.group as keyof typeof labels.groups], aShare: share(a.share) }
      : {}),
    ...(b
      ? { b: labels.groups[b.group as keyof typeof labels.groups], bShare: share(b.share) }
      : {}),
    ...(partner ?? {}),
  };
  const template = a
    ? b
      ? partner
        ? labels.twoWithPartner
        : labels.two
      : partner
        ? kinds.largest
          ? labels.oneLargestWithPartner
          : labels.oneWithPartner
        : kinds.largest
          ? labels.oneLargest
          : labels.one
    : partner
      ? labels.partner
      : null;
  if (template === null) return intro;

  // The period is a run of parts (a link-free phrase), put where `{period}` is.
  const [before, after] = template.split('{period}');
  const second =
    after === undefined
      ? summaryOf(template, values)
      : [...summaryOf(before, values), ...period, ...summaryOf(after, values)];
  return [...intro, { text: sentenceGap(locale), lineBreak: true }, ...second];
}

/**
 * A share as the chart writes it: one decimal, rounded by the same `Intl` formatter
 * (`Math.round(x * 10) / 10` disagrees with it on some x.x5 floats, e.g. 283/2000).
 */
const SHOWN = sharePercent('en');
const shown = (share: number) => Number(SHOWN.format(share));

/**
 * The one or two kinds the sentence names, from the chart's last year: the largest of
 * 歌と踊り, ゲーム and 雑談, and the next, each only from {@link KIND_MIN}% as shown
 * (so never 「ゲーム（3.0%）が多い」 when Shorts are most of them). `largest` is
 * whether the first, as shown, is larger than every other row as shown, Shorts and
 * その他 included, so 「いちばん」 never contradicts the chart; a tie doesn't count.
 */
export function topKinds(direction: TalentDirection | null): {
  kinds: { group: DirectionGroup; share: number }[];
  largest: boolean;
} {
  if (!direction) return { kinds: [], largest: false };
  const last = (row: TalentDirection['rows'][number]) => row.shares[row.shares.length - 1] ?? 0;
  const sorted = direction.rows
    .filter((row) => NAMED.includes(row.group))
    .map((row) => ({ group: row.group, share: last(row) }))
    .filter((kind) => kind.share > 0)
    .sort((x, y) => y.share - x.share);
  const kinds = sorted.filter((kind, index) => index < 2 && shown(kind.share) >= KIND_MIN);
  const first = kinds[0];
  const largest =
    first !== undefined &&
    direction.rows.every(
      (row) => row.group === first.group || shown(last(row)) < shown(first.share),
    );
  return { kinds, largest };
}
