/**
 * 「もうすぐ大台」 on the activity view (#419): the estimate counted from now, not from
 * the reading it was made from.
 *
 * The nightly job estimates in days from the video's newest reading
 * (`latestCapturedAt`), which can be up to a week old. Shown as is, 「あと1〜3日」 from
 * a reading five days ago would already be past. Pure: "now" comes in.
 */

const MS_PER_DAY = 86_400_000;

export interface MilestoneEta {
  /** The soonest end, in days from now. 0 or less: it may already be there. */
  etaDaysSoonest: number;
  /** The latest end, in days from now. Always more than 0. */
  etaDaysLatest: number;
}

/**
 * Take the days since `latestCapturedAt` off both ends of the range. Null when even
 * the latest end has passed, as the video has probably reached the milestone, or when
 * the reading's time can't be read.
 */
export function etaFromNow(
  etaDaysSoonest: number,
  etaDaysLatest: number,
  latestCapturedAt: string,
  now: Date,
): MilestoneEta | null {
  const measured = Date.parse(latestCapturedAt);
  if (Number.isNaN(measured)) return null;
  // A reading stamped a little after now (clock skew) doesn't push the estimate out.
  const elapsed = Math.max(0, (now.getTime() - measured) / MS_PER_DAY);
  const latest = etaDaysLatest - elapsed;
  if (latest <= 0) return null;
  return { etaDaysSoonest: etaDaysSoonest - elapsed, etaDaysLatest: latest };
}
