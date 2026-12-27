/**
 * The response headers every address gets (`next.config.ts`, #562). The CSP covers who
 * may frame a page, the base address, plugins and where forms go. Vercel sends HSTS.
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

const headersWith = (frameOptions: string, frameAncestors: string) => [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: UNUSED_FEATURES.map((feature) => `${feature}=()`).join(', '),
  },
  { key: 'X-Frame-Options', value: frameOptions },
  { key: 'Content-Security-Policy', value: contentSecurityPolicy(frameAncestors) },
];

/**
 * Exactly one rule matches each address, so nothing depends on how a host joins two.
 * Storybook shows each story in a frame of its own page, so the same site may frame it.
 */
export const RESPONSE_HEADERS = [
  { source: '/:path((?!storybook(?:/|$)).*)', headers: headersWith('DENY', "'none'") },
  { source: '/storybook/:path*', headers: headersWith('SAMEORIGIN', "'self'") },
];
