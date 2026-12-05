import { serializeJsonLd } from './json-ld';

/**
 * Structured data as an inline `<script type="application/ld+json">`, the way the
 * Next docs recommend (a plain `<script>`, not `next/script`). It renders nothing
 * visible, so it lives here rather than in `src/components` and has no story.
 */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: required for inline JSON-LD; payload escaped by serializeJsonLd.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
