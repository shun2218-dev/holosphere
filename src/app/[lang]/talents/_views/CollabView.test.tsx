// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { CollabView } from './CollabView';

vi.mock('server-only', () => ({}));
vi.mock('@/db/queries', async () => {
  const { buildCollabShare } = await import('@/domain/collab/collab-share');
  const { buildCollaborationGraph } = await import('@/domain/graph-build');
  const { localizeTalentNames } = await import('@/i18n/talent-name');
  return {
    getTalents: async () => HOLOLIVE_DATASET.talents,
    getBranchMatrix: async () => ({ matrixByYear: null, computedAt: null }),
    getCollabShare: async () => buildCollabShare(HOLOLIVE_DATASET.streams),
    getCollaborationGraph: async (locale: 'en' | 'ja') =>
      buildCollaborationGraph(
        localizeTalentNames(HOLOLIVE_DATASET.talents, locale),
        HOLOLIVE_DATASET.streams,
      ),
    getCollabEgo: async () => null,
  };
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
