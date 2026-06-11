'use server';

import { updateTag } from 'next/cache';
import { cookies } from 'next/headers';

import { GENERATIONS, type GenerationId } from '@/domain/types';

import { db } from './client';
import { talents } from './schema';
import { TALENTS_TAG } from './tags';

/**
 * Mutations live here as Server Actions (App Router only — no API routes, no
 * `getServerSideProps`). After writing, we call `updateTag` (not `revalidateTag`)
 * so the caller gets **read-your-writes** semantics: the talents cache is
 * expired and refreshed within the same request, and the next render reflects
 * the change immediately rather than serving stale data.
 */

export interface UpsertTalentInput {
  id: string;
  name: string;
  generation: GenerationId;
  debutDate: string;
  /** Character birthday as "MM-DD", or null if unknown. */
  birthday: string | null;
  color: string;
}

const GENERATION_SET: ReadonlySet<string> = new Set(GENERATIONS);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const BIRTHDAY = /^\d{2}-\d{2}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * Authorization gate for write actions. A `'use server'` function is a publicly
 * callable endpoint, so every mutation MUST establish trust itself — input
 * validation is not access control.
 *
 * This fails **closed**: with no admin session it throws, so the action is never
 * an open write endpoint. The role-cookie check follows the documented App
 * Router pattern and is the seam where a real auth/session system plugs in
 * during Phase 3.
 */
async function assertAdmin(): Promise<void> {
  const role = (await cookies()).get('role')?.value;
  if (role !== 'admin') {
    throw new Error('Unauthorized: admin role required');
  }
}

function validate(input: UpsertTalentInput): void {
  if (!input.id.trim()) throw new Error('Talent id is required');
  if (!input.name.trim()) throw new Error('Talent name is required');
  if (!GENERATION_SET.has(input.generation)) {
    throw new Error(`Invalid generation: ${input.generation}`);
  }
  if (!ISO_DATE.test(input.debutDate)) {
    throw new Error(`debutDate must be YYYY-MM-DD, got: ${input.debutDate}`);
  }
  if (input.birthday !== null && !BIRTHDAY.test(input.birthday)) {
    throw new Error(`birthday must be MM-DD or null, got: ${input.birthday}`);
  }
  if (!HEX_COLOR.test(input.color)) {
    throw new Error(`color must be a 6-digit hex string, got: ${input.color}`);
  }
}

/**
 * Insert a talent, or update it if the id already exists. Every value is bound
 * as a query parameter by Drizzle, so untrusted input cannot alter the SQL.
 */
export async function upsertTalent(input: UpsertTalentInput): Promise<void> {
  await assertAdmin();
  validate(input);

  await db
    .insert(talents)
    .values(input)
    .onConflictDoUpdate({
      target: talents.id,
      set: {
        name: input.name,
        generation: input.generation,
        debutDate: input.debutDate,
        birthday: input.birthday,
        color: input.color,
      },
    });

  updateTag(TALENTS_TAG);
}
