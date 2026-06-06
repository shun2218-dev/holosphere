import 'server-only';

import type { Stream } from '@/domain/types';

import { transaction } from './client';
import { upsertStreamTx } from './ingest-core';

/**
 * Persist an ingested stream and its participation edges, atomically.
 *
 * This is the trust-boundary entry point used by the ingestion webhook: it opens
 * a real database transaction (see `transaction` for the serverless-driver
 * caveat it works around) and delegates the actual writes to `upsertStreamTx`.
 * Keeping the write logic in the `server-only`-free `./ingest-core` lets standalone
 * Node scripts (e.g. `src/scripts/seed-historical.ts`) reuse the exact same UPSERT
 * without dragging in the `server-only` client, so the two paths can never drift.
 *
 * The caller is responsible for having validated `input` (see `streamIngestSchema`).
 */
export async function ingestStream(input: Stream): Promise<void> {
  await transaction((tx) => upsertStreamTx(tx, input));
}
