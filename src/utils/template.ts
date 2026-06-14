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
