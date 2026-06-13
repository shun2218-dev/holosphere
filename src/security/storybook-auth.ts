import { timingSafeStringEqual } from './timing-safe-equal';

/**
 * HTTP Basic Auth gate for the static Storybook served under `/storybook`. This
 * module is intentionally free of Next.js imports — it only reads the standard
 * `Authorization` header off a `Request`, so it is trivial to unit-test and is
 * composed into the locale proxy in `src/proxy.ts`.
 *
 * Basic Auth is a *soft* gate (a shared credential, base64-encoded — not
 * encryption). It is acceptable for an internal design system **only over HTTPS**
 * (Vercel is HTTPS-only) and must not be reused as an identity system. See
 * `docs/ARCHITECTURE.md` §5.
 */

/** Realm advertised in the `WWW-Authenticate` challenge (and the browser prompt). */
export const STORYBOOK_BASIC_AUTH_REALM = 'HoloSphere Storybook';

/**
 * Parse an `Authorization: Basic <base64(user:pass)>` header into its parts, or
 * `null` when the header is absent or malformed. The credentials are split on the
 * **first** colon only, since RFC 7617 allows a password to contain colons.
 */
function parseBasicCredentials(header: string | null): { user: string; pass: string } | null {
  if (!header?.startsWith('Basic ')) return null;

  const decoded = Buffer.from(header.slice('Basic '.length).trim(), 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  if (separator === -1) return null;

  return { user: decoded.slice(0, separator), pass: decoded.slice(separator + 1) };
}

/**
 * Returns `true` when the request may access `/storybook`.
 *
 * - **Configured** (both env vars set): the request must carry matching Basic Auth
 *   credentials, compared in constant time so a correct username can't be inferred
 *   from response timing.
 * - **Fully unconfigured in local dev** (`NODE_ENV !== 'production'`, neither var
 *   set): the gate is left open so a locally-built Storybook is reachable without
 *   configuring secrets. Production is never affected — the bypass is keyed on
 *   `NODE_ENV`.
 * - **Otherwise** (unset in production, or only one of the pair set anywhere): the
 *   gate **fails closed** and rejects every request, mirroring `isIngestAuthorized`.
 *   A partial configuration is treated as a misconfiguration so the mistake
 *   surfaces instead of silently opening the gate.
 */
export function isStorybookAuthorized(request: Request): boolean {
  const expectedUser = process.env.STORYBOOK_BASIC_AUTH_USER;
  const expectedPass = process.env.STORYBOOK_BASIC_AUTH_PASSWORD;

  if (!expectedUser || !expectedPass) {
    const fullyUnconfigured = !expectedUser && !expectedPass;
    if (fullyUnconfigured && process.env.NODE_ENV !== 'production') return true;

    console.warn(
      '[storybook-auth] STORYBOOK_BASIC_AUTH_USER/STORYBOOK_BASIC_AUTH_PASSWORD are not fully configured — rejecting all /storybook requests',
    );
    return false;
  }

  const credentials = parseBasicCredentials(request.headers.get('authorization'));
  if (!credentials) return false;

  // Evaluate both fields before combining so the result isn't short-circuited on
  // a username mismatch (which would reintroduce a timing side-channel).
  const userMatches = timingSafeStringEqual(credentials.user, expectedUser);
  const passMatches = timingSafeStringEqual(credentials.pass, expectedPass);
  return userMatches && passMatches;
}
