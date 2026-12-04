import { HTML_LIMITED_BOT_UA_RE } from 'next/dist/shared/lib/router/utils/html-bots';

/**
 * AI crawlers and fetchers that read only the raw HTML (#440, #441). Next streams a
 * page's metadata after `<head>` unless the user agent matches `htmlLimitedBots`,
 * and its default list doesn't name these. Matched, they get the metadata in
 * `<head>`, as Bingbot and Twitterbot do.
 *
 * This is about how they read the page, not whether they may: robots.txt decides
 * that, and its AI-crawler policy waits for the owner.
 */
export const AI_HTML_BOTS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
] as const;

/**
 * Next's own list, which a custom `htmlLimitedBots` replaces, plus the AI crawlers.
 * Next reads the pattern's source and matches it case-insensitively.
 */
export const HTML_LIMITED_BOTS = new RegExp(
  `${HTML_LIMITED_BOT_UA_RE.source}|${AI_HTML_BOTS.join('|')}`,
  'i',
);
