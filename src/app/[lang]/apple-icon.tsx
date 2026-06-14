import { ImageResponse } from 'next/og';

import { brandIconElement } from '@/og/icon';

/**
 * Generated Apple touch icon (`/apple-icon`) at the standard 180×180. Full-bleed
 * (no corner radius) — iOS applies its own rounded mask.
 */
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(brandIconElement(size.width), { ...size });
}
