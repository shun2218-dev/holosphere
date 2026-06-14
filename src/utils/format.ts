/**
 * Format a whole-minute duration as a compact `Hh Mm` string:
 * `45` → `45m`, `90` → `1h 30m`, `120` → `2h`.
 *
 * Used by the talent dashboard's airtime stats (hosted minutes, average, etc.).
 */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}
