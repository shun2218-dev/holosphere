import type { MetadataRoute } from 'next';
import { describe, expect, it } from 'vitest';

import robots, { AI_SEARCH_BOTS, AI_TRAINING_BOTS } from './robots';

type Rule = Extract<MetadataRoute.Robots['rules'], readonly unknown[]>[number];

const list = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** The one group a crawler follows: the group naming it, or else `*`. */
function groupFor(agent: string): Rule {
  const rules = robots().rules as Rule[];
  const named = rules.find((rule) => list(rule.userAgent).includes(agent));
  const group = named ?? rules.find((rule) => list(rule.userAgent).includes('*'));
  if (!group) throw new Error(`no group for ${agent}`);
  return group;
}

describe('robots.txt (#441)', () => {
  it('lets everyone read the site and the share cards, but not the API or Storybook', () => {
    for (const agent of ['Googlebot', 'Bingbot', '*']) {
      const group = groupFor(agent);
      expect(list(group.allow)).toEqual(['/', '/api/og/']);
      expect(list(group.disallow)).toEqual(['/api/', '/storybook']);
    }
  });

  it('lets AI search crawlers read the site under the same rules', () => {
    expect([...AI_SEARCH_BOTS]).toEqual([
      'OAI-SearchBot',
      'ChatGPT-User',
      'PerplexityBot',
      'Perplexity-User',
      'Claude-SearchBot',
      'Claude-User',
    ]);
    for (const agent of AI_SEARCH_BOTS) {
      const group = groupFor(agent);
      expect(list(group.allow)).toEqual(['/', '/api/og/']);
      expect(list(group.disallow)).toEqual(['/api/', '/storybook']);
    }
  });

  it('turns AI training crawlers away from the whole site', () => {
    expect([...AI_TRAINING_BOTS]).toEqual([
      'GPTBot',
      'ClaudeBot',
      'Google-Extended',
      'CCBot',
      'Applebot-Extended',
      'meta-externalagent',
      'Bytespider',
    ]);
    for (const agent of AI_TRAINING_BOTS) {
      const group = groupFor(agent);
      expect(list(group.disallow)).toEqual(['/']);
      expect(group.allow).toBeUndefined();
    }
  });

  it('keeps search crawlers out of the training list', () => {
    const training = new Set<string>(AI_TRAINING_BOTS);
    expect(AI_SEARCH_BOTS.filter((agent) => training.has(agent))).toEqual([]);
  });

  it('points to the sitemap', () => {
    expect(robots().sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
