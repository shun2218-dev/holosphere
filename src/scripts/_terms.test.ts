import { describe, expect, it } from 'vitest';

import {
  accumulateTerms,
  extractTerms,
  JA_STOPWORDS,
  normalizeTitle,
  type TermCount,
  topTerms,
} from './_terms';

/** Contains any Hiragana / Katakana / Han character. */
const hasCjk = (s: string): boolean => /[぀-ヿ㐀-鿿々]/u.test(s);

describe('normalizeTitle', () => {
  it('NFKC-folds full-width Latin and lower-cases', () => {
    // Full-width "ＡＰＥＸ" → ASCII, then lower-cased.
    expect(normalizeTitle('ＡＰＥＸ')).toBe('apex');
  });

  it('strips URLs (so their letters never become terms)', () => {
    expect(normalizeTitle('watch https://youtu.be/AbC now').includes('youtu')).toBe(false);
  });

  it('strips #hashtags and 【bracket】 segments entirely', () => {
    const out = normalizeTitle('【歌枠】karaoke #cover time');
    expect(out.includes('歌枠')).toBe(false); // bracket *content* removed
    expect(out.includes('cover')).toBe(false); // hashtag removed
    expect(out.includes('karaoke')).toBe(true);
  });

  it('strips emoji', () => {
    expect(normalizeTitle('happy 🎉🎂 birthday').replace(/\s+/g, ' ').trim()).toBe(
      'happy birthday',
    );
  });
});

describe('extractTerms — Latin (deterministic word boundaries)', () => {
  it('splits English on word boundaries, lower-cases, drops stopwords', () => {
    // 'the' / 'new' / 'stream' are stopwords; '!!' is a boundary.
    const terms = extractTerms('The New Minecraft Stream!!', 'en');
    expect(terms).toEqual([{ term: 'minecraft', lang: 'en' }]);
  });

  it('labels Latin terms by the host branch language (id)', () => {
    const terms = extractTerms('Main Minecraft bareng teman', 'id');
    expect(terms.every((t) => t.lang === 'id')).toBe(true);
    const words = terms.map((t) => t.term);
    expect(words).toContain('minecraft');
    expect(words).toContain('bareng');
    expect(words).toContain('teman');
    expect(words).not.toContain('main'); // ID stopword
  });

  it('folds English function words out of Indonesian titles too', () => {
    // ID terms check the combined ID∪EN stopword set.
    const terms = extractTerms('the game and fun', 'id').map((t) => t.term);
    expect(terms).toEqual(['game', 'fun']);
  });

  it('drops pure numbers but keeps alphanumeric tokens', () => {
    const terms = extractTerms('apex2024 season 100', 'en').map((t) => t.term);
    expect(terms).toContain('apex2024');
    expect(terms).toContain('season');
    expect(terms).not.toContain('100');
  });

  it('drops single characters', () => {
    expect(extractTerms('a I x', 'en')).toEqual([]);
  });
});

describe('extractTerms — Japanese (Intl.Segmenter, spaceless)', () => {
  it('segments spaceless Japanese into word-like terms, all tagged ja', () => {
    const terms = extractTerms('日本語が好き', 'en');
    expect(terms.length).toBeGreaterThan(0);
    expect(terms.every((t) => t.lang === 'ja')).toBe(true);
    expect(terms.some((t) => t.term === '日本語')).toBe(true); // dictionary word kept whole
    expect(terms.some((t) => t.term === 'が')).toBe(false); // single particle dropped
  });

  it('removes stream boilerplate regardless of how it segments', () => {
    // Whether ICU keeps 歌枠/配信 whole (stopword) or splits to single chars
    // (single-char filter), the result is empty either way.
    expect(extractTerms('歌枠', 'en')).toEqual([]);
    expect(extractTerms('配信', 'en')).toEqual([]);
  });

  it('filters common Japanese grammatical particles/auxiliaries (word-cloud noise)', () => {
    // Regression for the iterate-from-output pass (spec R6): these dominated early
    // output by frequency and must stay filtered.
    for (const w of ['って', 'ない', 'たい', 'てる', 'でした']) {
      expect(JA_STOPWORDS.has(w)).toBe(true);
    }
    // …and they are dropped end-to-end whether or not ICU isolates them.
    expect(extractTerms('フレアとして歌いたい', 'en').map((t) => t.term)).not.toContain('たい');
  });

  it('separates Japanese from adjacent Latin runs', () => {
    // The Latin run is segmented from the CJK run: 'apex' is a clean en token and
    // the Japanese run a separate ja term (content word, not a stopword).
    const terms = extractTerms('apex日本語', 'en');
    expect(terms.some((t) => t.term === 'apex' && t.lang === 'en')).toBe(true);
    expect(terms.some((t) => t.lang === 'ja' && hasCjk(t.term))).toBe(true);
  });
});

describe('extractTerms — other scripts', () => {
  it('labels non-JA / non-Latin script as "other" (defensive bucket)', () => {
    // Korean is not in the roster, but the schema allows 'other'; a Hangul run is
    // kept whole (only CJK runs are dictionary-segmented) and tagged 'other'.
    const terms = extractTerms('안녕하세요 apex', 'en');
    expect(terms.some((t) => t.term === 'apex' && t.lang === 'en')).toBe(true);
    expect(terms.some((t) => t.lang === 'other')).toBe(true);
  });
});

describe('accumulateTerms + topTerms', () => {
  it('counts per occurrence across titles and orders by count then term', () => {
    const counts = new Map<string, TermCount>();
    accumulateTerms(counts, 'Minecraft Minecraft survival', 'en');
    accumulateTerms(counts, 'Minecraft building', 'en');
    const top = topTerms(counts, 10);
    expect(top[0]).toEqual({ term: 'minecraft', lang: 'en', count: 3 });
    // 'building' and 'survival' both count 1 → tie broken alphabetically.
    expect(top.map((t) => t.term)).toEqual(['minecraft', 'building', 'survival']);
  });

  it('respects the top-N cap', () => {
    const counts = new Map<string, TermCount>();
    accumulateTerms(counts, 'alpha bravo charlie delta echo', 'en');
    expect(topTerms(counts, 2)).toHaveLength(2);
  });

  it('is deterministic (stable order on equal counts) for idempotent rebuilds', () => {
    const a = new Map<string, TermCount>();
    const b = new Map<string, TermCount>();
    accumulateTerms(a, 'charlie bravo alpha', 'en');
    accumulateTerms(b, 'alpha charlie bravo', 'en');
    expect(topTerms(a, 10)).toEqual(topTerms(b, 10));
  });
});
