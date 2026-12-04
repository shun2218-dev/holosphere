import { describe, expect, it, vi } from 'vitest';

const permanentRedirect = vi.fn();
vi.mock('next/navigation', () => ({
  permanentRedirect: (url: string) => permanentRedirect(url),
}));

import LegacyTalentMusicPage from './page';

/** Runs the redirect the page wraps in `<Suspense>`. */
const run = async (
  talentId: string,
  searchParams: Record<string, string | string[]> = {},
  lang = 'ja',
) => {
  const page = LegacyTalentMusicPage({
    params: Promise.resolve({ lang, talentId }),
    searchParams: Promise.resolve(searchParams),
  });
  const redirect = page.props.children;
  await redirect.type(redirect.props);
};

describe('legacy /music/talents/[talentId]', () => {
  it('redirects to the talent’s music sub-view', async () => {
    await run('pekora');
    expect(permanentRedirect).toHaveBeenCalledWith('/ja/talents/pekora/music');
  });

  it('keeps the view state — a shared, filtered URL must not silently reset', async () => {
    await run('pekora', { q: 'phony', type: 'cover', page: '3' });
    expect(permanentRedirect).toHaveBeenCalledWith(
      '/ja/talents/pekora/music?q=phony&type=cover&page=3',
    );
  });

  it('keeps repeated params', async () => {
    await run('pekora', { tag: ['a', 'b'] });
    expect(permanentRedirect).toHaveBeenCalledWith('/ja/talents/pekora/music?tag=a&tag=b');
  });

  it('preserves the locale it was reached in', async () => {
    await run('marine', {}, 'en');
    expect(permanentRedirect).toHaveBeenCalledWith('/en/talents/marine/music');
  });

  it('falls back to the default locale for an unknown lang segment', async () => {
    await run('marine', {}, 'zz');
    expect(permanentRedirect).toHaveBeenCalledWith('/en/talents/marine/music');
  });

  it('re-encodes an id that arrived percent-encoded', async () => {
    await run(encodeURIComponent('a b'));
    expect(permanentRedirect).toHaveBeenCalledWith('/ja/talents/a%20b/music');
  });
});
