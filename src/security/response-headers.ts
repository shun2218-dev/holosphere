/**
 * The response headers every address gets (`next.config.ts`, #562). HSTS is not here:
 * Vercel already sends it. Neither is a rule for scripts: that needs its own design,
 * since Next puts inline scripts in every prerendered page.
 */

/** Browser features no page uses. Sharing and copying a link are used, so not listed. */
const UNUSED_FEATURES = [
  'accelerometer',
  'camera',
  'geolocation',
  'gyroscope',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'usb',
];

const contentSecurityPolicy = (frameAncestors: string) =>
  `frame-ancestors ${frameAncestors}; base-uri 'self'; object-src 'none'; form-action 'self'`;

export const RESPONSE_HEADERS = [
  {
    source: '/:path*',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: UNUSED_FEATURES.map((feature) => `${feature}=()`).join(', '),
      },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Content-Security-Policy', value: contentSecurityPolicy("'none'") },
    ],
  },
  // Storybook shows each story in a frame of its own page, so there the same site may
  // frame it. The last rule that matches wins.
  {
    source: '/storybook/:path*',
    headers: [
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Content-Security-Policy', value: contentSecurityPolicy("'self'") },
    ],
  },
];
