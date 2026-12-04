/**
 * Replace `{token}` placeholders in a dictionary string with values from `vars`.
 * Unknown tokens resolve to an empty string.
 *
 * Shared by the analytics and talent pages, which previously each defined their
 * own identical copy (`fillTemplate` / `fill`).
 */
export function fillTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

/**
 * Fill a template around one token that the caller renders itself — a large number
 * in a sentence, say. Returns the filled text before and after the first `{token}`;
 * without it, everything is "before".
 */
export function fillAround(
  template: string,
  token: string,
  vars: Record<string, string | number>,
): [before: string, after: string] {
  const marker = `{${token}}`;
  const at = template.indexOf(marker);
  if (at === -1) return [fillTemplate(template, vars), ''];
  return [
    fillTemplate(template.slice(0, at), vars),
    fillTemplate(template.slice(at + marker.length), vars),
  ];
}
