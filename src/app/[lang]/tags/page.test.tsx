import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import en from '@/i18n/dictionaries/en.json';

import TagsPage from './page';

const stored = vi.hoisted(() => ({ tags: [] as string[] }));

vi.mock('@/i18n/get-dictionary', () => ({ getDictionary: async () => en }));
vi.mock('@/db/queries', () => ({
  getCategoryTrends: async () => ({ trends: null }),
  getAnalyticsSnapshots: async () => ({
    tagEngagement: {
      metric: 'median_engagement_density',
      formula: '(likeCount + commentCount) / viewCount',
      minSampleSize: 5,
      tags: stored.tags.map((tag) => ({
        tag,
        medianDensity: 0.2,
        sampleSize: 5,
      })),
    },
    activityHeatmap: null,
    computedAt: null,
  }),
}));

beforeEach(() => {
  stored.tags = ['Anya', 'アーニャ・メルフィッサ', 'Okami'];
});

it('leaves talents’ names out of the list, and keeps the other tags', async () => {
  render(await TagsPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByTestId('engagement-tag-Okami')).toBeInTheDocument();
  expect(screen.queryByTestId('engagement-tag-Anya')).toBeNull();
  expect(screen.queryByTestId('engagement-tag-アーニャ・メルフィッサ')).toBeNull();
});

it('doesn’t ask for more numbers when every tag was a name', async () => {
  stored.tags = ['Anya', 'アーニャ・メルフィッサ'];
  render(await TagsPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByTestId('engagement-empty').textContent).toBe(
    'No tags meet the conditions yet.',
  );
});
