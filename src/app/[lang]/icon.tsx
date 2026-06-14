import { ImageResponse } from 'next/og';

import { brandIconElement } from '@/og/icon';

/**
 * Generated favicon (`/icon`) — the branded orbit mark via `next/og`, replacing
 * the default Create-Next-App `favicon.ico`. Statically optimized at build time.
 */
export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(brandIconElement(size.width, 7), { ...size });
}
