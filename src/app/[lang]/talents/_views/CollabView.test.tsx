// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { CollabView } from './CollabView';

const egoMode = vi.hoisted(() => ({ missing: false }));
/** What `getCollabSuggestions` returns: the sample dataset's last 30 days, or set here. */
const suggestionMode = vi.hoisted(() => ({
  list: null as null | { talentId: string; recent: number; total: number }[],
}));

vi.mock('server-only', () => ({}));
vi.mock('@/db/queries', async () => {
  const { buildCollabShare } = await import('@/domain/collab/collab-share');
  const { buildCollabActivity, latestStreamStart, rankCollabSuggestions, suggestionWindowEnd } =
    await import('@/domain/collab/collab-suggestions');
  const { localizeTalentNames } = await import('@/i18n/talent-name');
  const { buildTalentProfile } = await import('@/domain/talent/talent-profile');
  const { egoFromProfile } = await import('@/domain/collab/collab-snapshot');
  return {
    getTalents: async () => HOLOLIVE_DATASET.talents,
    getBranchMatrix: async () => ({ matrixByYear: null, computedAt: null }),
    getCollabShare: async () => buildCollabShare(HOLOLIVE_DATASET.streams),
    // As the live path builds it: the 30 days up to the sample's newest stream.
    getCollabSuggestions: async () =>
      suggestionMode.list ??
      rankCollabSuggestions(
        buildCollabActivity(
          HOLOLIVE_DATASET.talents,
          HOLOLIVE_DATASET.streams,
          suggestionWindowEnd(latestStreamStart(HOLOLIVE_DATASET.streams), new Date()),
        ),
      ),
    // As the cached read builds it (`queries.test.ts` compares that to the profile).
    getCollabEgo: async (talentId: string, locale: 'en' | 'ja') => {
      if (egoMode.missing) return null;
      const talents = localizeTalentNames(HOLOLIVE_DATASET.talents, locale);
      const talent = talents.find((candidate) => candidate.id === talentId);
      if (!talent) return null;
      const profile = buildTalentProfile(talent, talents, HOLOLIVE_DATASET.streams, {
        collaboratorsLimit: Number.POSITIVE_INFINITY,
      });
      return egoFromProfile(profile);
    },
  };
});

/** The page's HTML, without React's comments between pieces of text. */
const htmlOf = async (props: Parameters<typeof CollabView>[0]) => {
  const html = await renderToReadableStream(<CollabView {...props} />);
  await html.allReady;
  return (await new Response(html).text()).replaceAll('<!-- -->', '');
};

it('shows the chosen talent with their partners, and not the empty map (#490)', async () => {
  const html = await htmlOf({ locale: 'en', talent: 'pekora', from: 'marine' });
  expect(html).toContain('data-testid="collab-ego"');
  expect(html).toContain('data-testid="collab-ego-partner-marine"');
  expect(html).not.toContain('data-testid="collab-entry"');
  // 「選び直す」 goes back to nobody chosen (#491).
  expect(html).toMatch(/data-testid="collab-ego-reselect"[^>]*>Choose someone else</);
});

it('leaves the two of one channel off each other’s map, also when one came after the other (#541)', async () => {
  // The sample has a stream of the two together.
  const html = await htmlOf({ locale: 'ja', talent: 'mococo-abyssgard', from: 'fuwawa-abyssgard' });
  expect(html).toContain('data-testid="collab-ego"');
  expect(html).not.toContain('data-testid="collab-ego-partner-fuwawa-abyssgard"');
  expect(html).not.toContain('data-testid="collab-ego-from"');
});

/** The note on why the other one on their channel isn't on the map. */
const partnersNoteOf = (html: string) =>
  /data-testid="collab-ego-partners-note"[^>]*>([^<]*)</.exec(html)?.[1]?.replaceAll('&#x27;', "'");

it.each([
  [
    'ja',
    'fuwawa-abyssgard',
    'モココ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
  ],
  [
    'ja',
    'mococo-abyssgard',
    'フワワ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
  ],
  [
    'en',
    'fuwawa-abyssgard',
    "Fuwawa Abyssgard and Mococo Abyssgard share one channel, so streams they do together aren't counted as collabs.",
  ],
  [
    'en',
    'mococo-abyssgard',
    "Fuwawa Abyssgard and Mococo Abyssgard share one channel, so streams they do together aren't counted as collabs.",
  ],
] as const)('/%s: the map with %s in the middle says why the other isn’t on it (#541)', async (locale, talent, note) => {
  expect(partnersNoteOf(await htmlOf({ locale, talent }))).toBe(note);
});

it.each(['ja', 'en'] as const)('/%s: no such note for anyone else (#541)', async (locale) => {
  // One with the two among possible partners, one without, and nobody chosen.
  for (const talent of ['koseki-bijou', 'pekora', undefined]) {
    const html = await htmlOf({ locale, talent });
    expect(html).toContain(talent ? 'data-testid="collab-ego"' : 'data-testid="collab-entry"');
    expect(partnersNoteOf(html)).toBeUndefined();
  }
});

it('with nobody chosen, shows the empty middle, the suggestions and the picker (#491)', async () => {
  const html = await htmlOf({ locale: 'ja' });
  expect(html).toContain('data-testid="collab-entry"');
  expect(html).toContain('data-testid="collab-entry-centre"');
  expect(html).toContain('この30日でコラボが多いタレント');
  expect(html).toContain('data-testid="collab-picker"');
  expect(html).not.toContain('data-testid="collab-ego"');
  // No whole-roster graph any more.
  expect(html).not.toContain('graph-node-');
  const suggested = [...html.matchAll(/data-testid="collab-entry-suggestion-([^"]+)"/g)];
  expect(suggested.map((match) => match[1])).toHaveLength(8);
  // Each one is the picker's own link.
  expect(html).toContain(`href="/ja/talents?view=collab&amp;talent=${suggested[0][1]}"`);
});

it('shows them in roster order, not by count, with no counts (OOUI_MODEL §6.1)', async () => {
  // Most collabs first, as `getCollabSuggestions` returns them.
  suggestionMode.list = [
    { talentId: 'marine', recent: 9, total: 10 },
    { talentId: 'pekora', recent: 3, total: 40 },
    { talentId: 'miko', recent: 2, total: 5 },
  ];
  try {
    const html = await htmlOf({ locale: 'en' });
    const ids = [...html.matchAll(/data-testid="collab-entry-suggestion-([^"]+)"/g)].map(
      (match) => match[1],
    );
    // Branch, generation, debut, as on the roster: Miko (gen 0), then Pekora and Marine (gen 3).
    expect(ids).toEqual(['miko', 'pekora', 'marine']);
    expect(html).toContain('Put Houshou Marine in the middle');
    expect(html).not.toMatch(/\d+ collabs? in the last 30 days/);
  } finally {
    suggestionMode.list = null;
  }
});

it('with nobody to suggest, says so over the empty middle, beside the picker (#529)', async () => {
  suggestionMode.list = [];
  try {
    const html = await htmlOf({ locale: 'ja' });
    expect(html).toContain('data-testid="collab-entry-centre"');
    expect(html).toContain('>この30日のコラボは確認できませんでした。<');
    expect(html).not.toContain('data-testid="collab-entry-caption"');
    expect(html).not.toContain('data-testid="collab-entry-suggestion-');
    expect(html).toContain('data-testid="collab-picker"');
  } finally {
    suggestionMode.list = null;
  }
});

it('shows the empty map while the cached partners don’t know the talent yet', async () => {
  egoMode.missing = true;
  try {
    const html = await htmlOf({ locale: 'en', talent: 'pekora' });
    expect(html).toContain('data-testid="collab-entry"');
    expect(html).not.toContain('data-testid="collab-ego"');
  } finally {
    egoMode.missing = false;
  }
});

/** The text of the note under the counts, without React's comments between pieces of text. */
const noteOf = async (locale: 'en' | 'ja') => {
  const html = await renderToReadableStream(<CollabView locale={locale} />);
  await html.allReady;
  const text = (await new Response(html).text()).replaceAll('<!-- -->', '');
  return /data-testid="collab-note">([^<]*)</.exec(text)?.[1];
};

it('puts a space between the sentences of the note in English (#431)', async () => {
  const note = await noteOf('en');
  expect(note).toMatch(
    /^Counts are collabs: one event streamed from several people(?:'|&#x27;)s channels counts once, and Shorts don(?:'|&#x27;)t count\. Who was on a stream is read from its title and description, so it can be wrong\. Videos imported up to \w+ \d+, \d{4}\.$/,
  );
});

it('puts nothing between them in Japanese', async () => {
  const note = await noteOf('ja');
  expect(note).toMatch(/。\S/);
  expect(note).not.toMatch(/。 /);
});
