import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { videoRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { formatEta, type NearMilestoneVideo, NearMilestoneVideos } from './NearMilestoneVideos';

const row = (
  id: string,
  targetMilestone: number,
  soonest: number,
  latest: number,
): NearMilestoneVideo => ({
  video: videoRef(id, `video ${id}`),
  talent: { id: 'pekora', name: '兎田ぺこら', color: '#88D2FF', href: '/ja/talents/pekora' },
  targetMilestone,
  etaDaysSoonest: soonest,
  etaDaysLatest: latest,
});

describe('formatEta', () => {
  const t = ja.activity.milestones;

  it('never says 0, and says 「約」 for a single value', () => {
    expect(formatEta(0.4, 1, t)).toBe('あと約1日');
    expect(formatEta(2, 2, t)).toBe('あと約2日');
  });

  it('says within when the soonest end is now or past (#419 review)', () => {
    expect(formatEta(0, 2, t)).toBe('あと2日以内');
    expect(formatEta(-1.5, 0.3, t)).toBe('あと1日以内');
    expect(formatEta(-1, 2.2, en.activity.milestones)).toBe('within 3 days');
    expect(formatEta(-1, 0.5, en.activity.milestones)).toBe('within 1 day');
  });

  it('keeps the range, coarsened with distance', () => {
    expect(formatEta(1, 3, t)).toBe('あと1〜3日');
    expect(formatEta(21, 40, t)).toBe('あと3〜6週間');
    expect(formatEta(95, 140, t)).toBe('あと3〜5か月');
  });

  it('never overstates the soonest end: under one unit, it says within (#419 review)', () => {
    expect(formatEta(2, 15, t)).toBe('あと3週間以内');
    expect(formatEta(10, 100, t)).toBe('あと4か月以内');
    expect(formatEta(10, 100, en.activity.milestones)).toBe('within 4 months');
  });

  it('uses the singular in English only for one', () => {
    expect(formatEta(0.5, 1, en.activity.milestones)).toBe('in about 1 day');
    expect(formatEta(2, 2, en.activity.milestones)).toBe('in about 2 days');
  });
});

describe('<NearMilestoneVideos />', () => {
  const rows = Array.from({ length: 12 }, (_, index) => row(`v${index}`, 1_000_000, 0.5, 1));

  it('shows six, then all, with the milestone and the estimate', () => {
    render(<NearMilestoneVideos rows={rows} labels={ja.activity.milestones} locale="ja" />);
    expect(screen.getAllByTestId(/^near-milestone-tile-/)).toHaveLength(6);
    expect(screen.getByTestId('near-milestone-tile-v0')).toHaveTextContent('100万回まで あと約1日');
    fireEvent.click(screen.getByTestId('near-milestone-videos-show-all'));
    expect(screen.getAllByTestId(/^near-milestone-tile-/)).toHaveLength(12);
  });

  it('draws no progress rings', () => {
    const { container } = render(
      <NearMilestoneVideos rows={rows.slice(0, 1)} labels={ja.activity.milestones} locale="ja" />,
    );
    expect(container.querySelector('circle')).toBeNull();
  });

  it('says so when there is nothing', () => {
    render(<NearMilestoneVideos rows={[]} labels={ja.activity.milestones} locale="ja" />);
    expect(screen.getByTestId('near-milestone-videos-empty')).toHaveTextContent(
      ja.activity.milestones.empty,
    );
  });
});
