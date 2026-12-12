// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { CollabView } from './CollabView';

const egoMode = vi.hoisted(() => ({ missing: false }));

vi.mock('server-only', () => ({}));
vi.mock('@/db/queries', async () => {
  const { buildCollabShare } = await import('@/domain/collab/collab-share');
  const { buildCollaborationGraph } = await import('@/domain/graph-build');
  const { localizeTalentNames } = await import('@/i18n/talent-name');
  const { buildTalentProfile } = await import('@/domain/talent/talent-profile');
  return {
    getTalents: async () => HOLOLIVE_DATASET.talents,
    getBranchMatrix: async () => ({ matrixByYear: null, computedAt: null }),
    getCollabShare: async () => buildCollabShare(HOLOLIVE_DATASET.streams),
    getCollaborationGraph: async (locale: 'en' | 'ja') =>
      buildCollaborationGraph(
        localizeTalentNames(HOLOLIVE_DATASET.talents, locale),
        HOLOLIVE_DATASET.streams,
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
      return {
        collaborators: profile.collaborators,
        guestAppearanceCount: profile.guestAppearanceCount,
        hostedStreamCount: profile.hostedStreamCount,
      };
    },
  };
});

/** The page's HTML, without React's comments between pieces of text. */
const htmlOf = async (props: Parameters<typeof CollabView>[0]) => {
  const html = await renderToReadableStream(<CollabView {...props} />);
  await html.allReady;
  return (await new Response(html).text()).replaceAll('<!-- -->', '');
};

it('shows the chosen talent with their partners, and not the whole graph (#490)', async () => {
  const html = await htmlOf({ locale: 'en', talent: 'pekora', from: 'marine' });
  expect(html).toContain('data-testid="collab-ego"');
  expect(html).toContain('data-testid="collab-ego-partner-marine"');
  expect(html).not.toContain('data-testid="collab-whole-map"');
});

it('shows the whole graph when nobody is chosen', async () => {
  const html = await htmlOf({ locale: 'en' });
  expect(html).toContain('data-testid="collab-whole-map"');
  expect(html).not.toContain('data-testid="collab-ego"');
});

it('falls back to the whole graph while the cached partners don’t know the talent yet', async () => {
  egoMode.missing = true;
  try {
    const html = await htmlOf({ locale: 'en', talent: 'pekora' });
    expect(html).toContain('data-testid="collab-whole-map"');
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
