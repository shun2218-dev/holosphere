import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { SECTION_NAMES } from '@/i18n/section-names';

import { PageHeader } from './PageHeader';
import { SectionTitle } from './SectionTitle';

describe('SectionTitle', () => {
  it('has both words in the one heading on the Japanese site', () => {
    render(
      <PageHeader title={<SectionTitle section="music" locale="ja" label={ja.music.title} />} />,
    );
    const heading = screen.getByRole('heading', { level: 1, name: 'Music 楽曲' });
    expect(heading.textContent).toBe('Music 楽曲');
    expect(screen.getByText('Music')).toHaveAttribute('lang', 'en');
  });

  it('has the English word alone on the English site', () => {
    render(
      <PageHeader title={<SectionTitle section="lives" locale="en" label={en.lives.title} />} />,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lives');
    expect(screen.getByText('Lives')).not.toHaveAttribute('lang');
  });

  it('has only letters that are in the font', () => {
    for (const word of Object.values(SECTION_NAMES)) expect(word).toMatch(/^[A-Za-z]+$/);
  });

  it('uses the English site’s own words', () => {
    expect(SECTION_NAMES).toEqual({
      music: en.music.title,
      talents: en.talents.heading,
      lives: en.lives.title,
      tags: en.tags.title,
    });
  });
});
