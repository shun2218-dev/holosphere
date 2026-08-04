import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { PlacedWord, TermLang, WordCloudLayout } from '@/domain/talent/word-cloud';
import type { Dictionary } from '@/i18n/types';

/**
 * Favourite-themes word cloud (UI_SPEC §3.2) — a Persona A, Talent-Detail view of
 * the talent's most-used title terms, sized by frequency and coloured by script
 * bucket. **Pure custom SVG, no charting library** (the spec is explicit), and a
 * plain Server Component: it renders the prebuilt {@link WordCloudLayout} from
 * `buildWordCloudLayout` and ships **zero client JS** — exactly what Persona A's
 * mobile glance wants.
 *
 * The binding §3.4 a11y contract is honoured three ways:
 *   - **Mobile degradation** — below `sm` the cloud is replaced by a ranked term
 *     list (a word cloud is unreadable on a phone), which is also fully keyboard /
 *     screen-reader navigable.
 *   - **Table fallback** — the desktop SVG is `role="img"` with a summary label,
 *     backed by an `sr-only` table (term · count · language) as the accessible
 *     source of truth. (The mobile list already plays that role below `sm`, so the
 *     table lives in the desktop-only branch to avoid double narration.)
 *   - **Reduced motion** — there is no animation in this phase, so the
 *     `prefers-reduced-motion` contract is satisfied by construction.
 *
 * Terms are compared **only within one talent** (never across talents), per the
 * no-shaming guardrail.
 */
export type WordCloudLabels = Dictionary['wordCloud'];

export interface WordCloudProps {
  /** Prebuilt layout from `buildWordCloudLayout`, computed on the server. */
  layout: WordCloudLayout;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: WordCloudLabels;
  className?: string;
}

const DEFAULT_LABELS: WordCloudLabels = {
  empty: "No recurring title themes yet — they'll appear as more streams are tagged.",
  ariaLabel: 'Word cloud of the most-used title words; larger words are used more often.',
  listLabel: 'Most-used title words',
  tableCaption: 'Most-used title words and how often they appear',
  colTerm: 'Word',
  colCount: 'Times used',
  colLang: 'Language',
  timesUsed: '{count}×',
  langJa: 'Japanese',
  langEn: 'English',
  langId: 'Indonesian',
  langOther: 'Other',
};

/** Brand-aligned hue per script bucket, legible on the dark surface. */
const LANG_COLORS: Record<TermLang, string> = {
  ja: '#e879f9', // fuchsia-400 (the brand accent)
  en: '#38bdf8', // sky-400
  id: '#fbbf24', // amber-400
  other: '#a3a3a3', // neutral-400
};

/** Render order for the legend, so it never reshuffles. */
const LANG_ORDER: TermLang[] = ['ja', 'en', 'id', 'other'];

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

function langLabel(labels: WordCloudLabels, lang: TermLang): string {
  switch (lang) {
    case 'ja':
      return labels.langJa;
    case 'en':
      return labels.langEn;
    case 'id':
      return labels.langId;
    default:
      return labels.langOther;
  }
}

export function WordCloud({ layout, labels = DEFAULT_LABELS, className }: WordCloudProps) {
  const { words } = layout;

  if (words.length === 0) {
    return (
      <figure className={className} data-testid="word-cloud">
        <p className="py-8 text-center text-sm text-white/50" data-testid="word-cloud-empty">
          {labels.empty}
        </p>
      </figure>
    );
  }

  // Which buckets actually appear, in canonical order — drives the legend.
  const presentLangs = LANG_ORDER.filter((lang) => words.some((w) => w.lang === lang));
  const countText = (w: PlacedWord) => fill(labels.timesUsed, { count: w.count });

  return (
    <figure className={className} data-testid="word-cloud">
      {/* Mobile (< sm): a ranked term list — a word cloud is unreadable on a phone
          (§3.4 mobile degradation), and this is keyboard/screen-reader navigable. */}
      <ol className="flex flex-col gap-1.5 sm:hidden" aria-label={labels.listLabel}>
        {words.map((w) => (
          <li key={w.term} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: LANG_COLORS[w.lang] }}
            />
            <span className="flex-1 truncate text-white/85">{w.term}</span>
            <span className="shrink-0 tabular-nums text-white/45">{countText(w)}</span>
          </li>
        ))}
      </ol>

      {/* Desktop (≥ sm): the SVG cloud + an sr-only table as the accessible
          source of truth (the mobile list plays that role below sm). */}
      <div className="hidden sm:block">
        <svg
          role="img"
          aria-label={labels.ariaLabel}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          preserveAspectRatio="xMidYMid meet"
          className="mx-auto h-auto w-full"
          style={{ maxHeight: 360 }}
          data-testid="word-cloud-svg"
        >
          {words.map((w) => (
            <text
              key={w.term}
              x={w.x}
              y={w.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={w.fontSize}
              fontWeight={600}
              fill={LANG_COLORS[w.lang]}
            >
              {w.term}
            </text>
          ))}
        </svg>

        <VisuallyHidden>
          <table>
            <caption>{labels.tableCaption}</caption>
            <thead>
              <tr>
                <th scope="col">{labels.colTerm}</th>
                <th scope="col">{labels.colCount}</th>
                <th scope="col">{labels.colLang}</th>
              </tr>
            </thead>
            <tbody>
              {words.map((w) => (
                <tr key={w.term}>
                  <th scope="row">{w.term}</th>
                  <td>{w.count}</td>
                  <td>{langLabel(labels, w.lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </VisuallyHidden>
      </div>

      {/* Legend — which colour is which script bucket (both layouts). */}
      {presentLangs.length > 1 && (
        <ul
          className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-white/60"
          aria-hidden="true"
        >
          {presentLangs.map((lang) => (
            <li key={lang} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: LANG_COLORS[lang] }}
              />
              {langLabel(labels, lang)}
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
