import { describe, expect, it } from 'vitest';

import { HTML_LIMITED_BOTS } from './html-limited-bots';

describe('HTML_LIMITED_BOTS', () => {
  it("keeps Next's default bots", () => {
    for (const ua of [
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      'Twitterbot/1.0',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'facebookexternalhit/1.1',
      'Mozilla/5.0 (compatible; AdsBot-Google; +http://www.google.com/adsbot.html)',
    ]) {
      expect(HTML_LIMITED_BOTS.test(ua)).toBe(true);
    }
  });

  it('adds the AI crawlers and fetchers', () => {
    for (const ua of [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
      'Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
      'Mozilla/5.0 (compatible; Claude-SearchBot/1.0)',
      'Mozilla/5.0 (compatible; Claude-User/1.0)',
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
      'Mozilla/5.0 (compatible; Perplexity-User/1.0)',
    ]) {
      expect(HTML_LIMITED_BOTS.test(ua)).toBe(true);
    }
  });

  it('leaves a browser on streaming metadata', () => {
    expect(
      HTML_LIMITED_BOTS.test(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      ),
    ).toBe(false);
  });
});
