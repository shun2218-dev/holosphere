import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import en from '@/i18n/dictionaries/en.json';

import TagsPage from './page';

vi.mock('@/i18n/get-dictionary', () => ({ getDictionary: async () => en }));
vi.mock('@/db/queries', () => ({
  getCategoryTrends: async () => ({ trends: null }),
  getAnalyticsSnapshots: async () => ({
    tagEngagement: {
      metric: 'median_engagement_density',
      formula: '(likeCount + commentCount) / viewCount',
      minSampleSize: 5,
      tags: ['Anya', 'アーニャ・メルフィッサ', 'Okami'].map((tag) => ({
        tag,
        medianDensity: 0.2,
        sampleSize: 5,
      })),
    },
    activityHeatmap: null,
    computedAt: null,
  }),
}));

it('leaves talents’ names out of the list, and keeps the other tags', async () => {
  render(await TagsPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByTestId('engagement-tag-Okami')).toBeInTheDocument();
  expect(screen.queryByTestId('engagement-tag-Anya')).toBeNull();
  expect(screen.queryByTestId('engagement-tag-アーニャ・メルフィッサ')).toBeNull();
});
