/**
 * Size classes for a page's large name. Short names are very large; long ones
 * step down so they stay within a few lines. Full-width characters count as one
 * and half-width ones as about half.
 */
export function displayTitleClass(name: string): string {
  let width = 0;
  for (const char of name) width += (char.codePointAt(0) ?? 0) < 0x2000 ? 0.55 : 1;
  if (width <= 5) return 'text-[64px] md:text-[104px] leading-none tracking-[-0.05em]';
  if (width <= 9) return 'text-[44px] md:text-[72px] leading-[1.05] tracking-[-0.04em]';
  if (width <= 18) return 'text-[34px] md:text-[52px] leading-[1.15] tracking-[-0.03em]';
  return 'text-[26px] md:text-[36px] leading-tight tracking-[-0.02em]';
}
