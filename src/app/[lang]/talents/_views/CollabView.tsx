import { GradientBackdrop } from '@/components/Backdrop/GradientBackdrop';
import { BranchMatrix } from '@/components/BranchMatrix/BranchMatrix';
import { CollabEgo, type CollabEgoProps } from '@/components/CollabEgo/CollabEgo';
import { CollabEntry, type CollabSuggestedPerson } from '@/components/CollabEntry/CollabEntry';
import { CollabPicker, type PickerTalent } from '@/components/CollabPicker/CollabPicker';
import { CollabShare } from '@/components/CollabShare/CollabShare';
import { LIST_SEARCH } from '@/components/ui/list-page';
import { ROSTER_ORDER } from '@/data/roster-order';
import { isSharedChannelOwner } from '@/data/shared-channel';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import {
  getBranchMatrix,
  getCollabEgo,
  getCollabShare,
  getCollabSuggestions,
  getTalents,
} from '@/db/queries';
import { emptyBranchMatrixByYear } from '@/domain/branch/branch-matrix';
import type { CollabEgoData } from '@/domain/collab/collab-snapshot';
import { buildEgoMap, EGO_PARTNER_LIMIT, parseEgoTalent } from '@/domain/collab/ego-map';
import { groupTalentsByBranch } from '@/domain/talent/talent-directory';
import { GENERATION_BRANCH, type Talent } from '@/domain/types';
import { talentAffiliationLabel } from '@/i18n/affiliation-label';
import type { Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { joinSentences } from '@/i18n/sentences';
import { localizeTalentNames, sharedChannelNote } from '@/i18n/talent-name';
import { fillTemplate } from '@/utils/template';

const PICTURES = new Map(
  TALENT_PICTURES.map((picture) => [
    picture.talentId,
    { videoId: picture.videoId, crop: picture.crop },
  ]),
);

const SECTION_HEADING =
  'font-light text-[28px] leading-[1.2] tracking-[-0.02em] md:text-[44px] md:tracking-[-0.03em]';

export interface CollabViewProps {
  locale: Locale;
  /** `?talent=`: who goes in the middle of the map. Checked against the roster here. */
  talent?: string | string[];
  /** `?q=`: a search sent without JavaScript. */
  query?: string | string[];
  /** `?all=1`: the picker's 「すべて見る」, followed without JavaScript. */
  all?: string | string[];
  /** `?from=`: who was in the middle before a partner on the map was chosen (#430). */
  from?: string | string[];
}

/**
 * The **collaboration** presentation of the talent collection (#418): choose a
 * talent, and the map puts them in the middle with the people they stream with
 * most around them. With nobody chosen, the same map with an empty middle, people who
 * did many collabs in the last 30 days round it in roster order, and the picker beside it (#491,
 * design B-1). Then how often the branches meet, and the share of collabs each year.
 *
 * The page has the title and the view switch above it (#641).
 *
 * Lived at `/orbit` until the OOUI restructure; `/orbit` now 308s to
 * `/talents?view=collab` (`docs/OOUI_MODEL.md` §3.1).
 *
 * Every number comes from the nightly analytics job's snapshots: who to suggest, the
 * collab share and the chosen talent's partners (#490, `domain/collab/collab-snapshot.ts`), and
 * `branch_matrix`. Before the job has written them for today's roster, the reads build
 * the same numbers from the whole dataset instead (`src/db/queries.ts`). Nothing is
 * fetched from YouTube. Client components
 * receive small aggregates only, never the stream rows: props to a client component
 * are serialized into the page, and at ~70k streams the raw rows once made it ~26MB.
 */
export async function CollabView({
  locale,
  talent: talentParam,
  query,
  all,
  from: fromParam,
}: CollabViewProps) {
  const dict = await getDictionary(locale);
  const t = dict.collabView;

  const [roster, branchMatrix, share] = await Promise.all([
    getTalents(),
    getBranchMatrix(),
    getCollabShare(),
  ]);
  // Display names for this locale (the cached aggregates below localize the same way).
  const talents = localizeTalentNames(roster, locale);
  const byId = new Map(talents.map((talent) => [talent.id, talent]));
  const selectedId = parseEgoTalent(talentParam, new Set(byId.keys()));
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const fromId = parseEgoTalent(fromParam, new Set(byId.keys()));
  const from = fromId && fromId !== selectedId ? byId.get(fromId) : undefined;
  // Only the one the page shows: the chosen talent's partners, or who to suggest. The
  // cached reads refresh apart, so for a moment after a talent joins, their entry may
  // not know them yet: show the empty map then, to choose again, not an empty space.
  const ego = selected ? await getCollabEgo(selected.id, locale) : null;
  // Who did many collabs lately, NOT a ranking (docs/OOUI_MODEL.md §6.1): the owner
  // approved picking the eight by their 30-day collab count (2026-12-13), and this view
  // is behind an explicit view switch, but they are shown in the default collection's
  // order (branch → generation → debut → roster file), with no count and no rank.
  const suggestedIds = new Set(
    ego ? [] : (await getCollabSuggestions()).map((suggestion) => suggestion.talentId),
  );
  const suggestions: CollabSuggestedPerson[] = groupTalentsByBranch(
    talents.filter((talent) => suggestedIds.has(talent.id)),
    ROSTER_ORDER,
  ).flatMap((group) =>
    group.talents.map((person) => ({
      id: person.id,
      name: person.name,
      color: person.color,
      picture: PICTURES.get(person.id),
    })),
  );

  const pickerTalents: PickerTalent[] = roster.map((talent) => ({
    id: talent.id,
    label: byId.get(talent.id)?.name ?? talent.name,
    name: talent.name,
    nameJp: talent.nameJp,
    color: talent.color,
    branch: GENERATION_BRANCH[talent.generation],
    picture: PICTURES.get(talent.id),
  }));

  const pickerProps = {
    talents: pickerTalents,
    selectedId,
    initialQuery: typeof query === 'string' ? query : '',
    initialExpanded: (Array.isArray(all) ? all[0] : all) === '1',
    labels: t.picker,
    locale,
  };

  const importedDate = share.latest
    ? new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'Asia/Tokyo',
      }).format(new Date(share.latest))
    : null;

  return (
    <div className={LIST_SEARCH}>
      <GradientBackdrop />

      {selected && ego ? (
        <>
          <CollabPicker {...pickerProps} intro={t.intro} />
          <CollabEgo
            className="mt-9 lg:mt-16"
            locale={locale}
            labels={t.ego}
            {...egoProps(selected, ego, locale, from)}
            // Why the other one on their channel isn't on the map (#541).
            partnersNote={
              isSharedChannelOwner(selected.id)
                ? sharedChannelNote(dict.talent.frame.notCollab, roster, locale, selected.id)
                : null
            }
          />
        </>
      ) : (
        <CollabEntry
          suggestions={suggestions}
          picker={<CollabPicker {...pickerProps} compact />}
          labels={t.entry}
          locale={locale}
        />
      )}

      {/* What a count is (#426), and that who was on a stream is read from its text:
        said wherever the counts are. */}
      <p className="mt-5 text-muted text-xs md:text-[13px]" data-testid="collab-note">
        {joinSentences(
          locale,
          t.countNote,
          t.estimateNote,
          importedDate ? fillTemplate(t.importedVideos, { date: importedDate }) : null,
        )}
      </p>

      <section className="mt-16 md:mt-[120px]" aria-labelledby="collab-cross-branch">
        <h2 id="collab-cross-branch" className={SECTION_HEADING}>
          {t.crossBranch.heading}
        </h2>
        <BranchMatrix
          className="mt-2 md:mt-3.5"
          matrixByYear={branchMatrix.matrixByYear ?? emptyBranchMatrixByYear()}
          waitingForRecount={branchMatrix.waitingForRecount}
          labels={t.crossBranch}
          locale={locale}
          computedAt={branchMatrix.computedAt}
        />
      </section>

      <section className="mt-16 md:mt-[120px]" aria-labelledby="collab-share">
        <h2 id="collab-share" className={SECTION_HEADING}>
          {t.share.heading}
        </h2>
        <CollabShare className="mt-2 md:mt-3.5" share={share} labels={t.share} locale={locale} />
      </section>
    </div>
  );
}

/**
 * The chosen talent and their partners (`getCollabEgo`): the talent page's own builder
 * and its `collaborators`, so the counts and the order are worked out the same way as on
 * their page (and the collab graph's edges — `ego-map.test.ts` — but for the two who
 * share a channel, #541). They are as of the
 * last nightly analytics run (#490, like `branch_matrix`), so for a few hours after new
 * videos come in, their page can be ahead. With `from`, the two's count from the same
 * list (all of it, not only the map's eight), worked out as on the pair page.
 */
function egoProps(
  talent: Talent,
  profile: CollabEgoData,
  locale: Locale,
  from: Talent | undefined,
): Pick<CollabEgoProps, 'centre' | 'map' | 'from'> {
  const collaborators = profile.collaborators.slice(0, EGO_PARTNER_LIMIT);
  const map = buildEgoMap(collaborators);
  const byId = new Map(collaborators.map((c) => [c.talentId, c]));
  const fromSessions = from
    ? (profile.collaborators.find((c) => c.talentId === from.id)?.sessions ?? 0)
    : 0;
  return {
    from: from
      ? {
          person: {
            id: from.id,
            name: from.name,
            color: from.color,
            picture: PICTURES.get(from.id),
          },
          sessions: fromSessions,
        }
      : null,
    centre: {
      id: talent.id,
      name: talent.name,
      color: talent.color,
      picture: PICTURES.get(talent.id),
      affiliation: talentAffiliationLabel(talent, locale),
      guestAppearances: profile.guestAppearanceCount,
      hostedStreams: profile.hostedStreamCount,
    },
    map: {
      ...map,
      partners: map.partners.map((partner) => {
        const collaborator = byId.get(partner.talentId);
        return {
          ...partner,
          id: partner.talentId,
          name: collaborator?.name ?? partner.talentId,
          color: collaborator?.color ?? '#94a3b8',
          picture: PICTURES.get(partner.talentId),
        };
      }),
    },
  };
}
