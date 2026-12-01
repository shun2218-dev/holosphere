import { TALENTS } from './hololive';

/**
 * Each talent's position in the roster file. It only decides the order of people who
 * debuted on the same day. On 2026-12-02, it matched the official list for everyone in
 * the same generation who debuted on the same day and could be compared. Some can't be:
 * the list shows people who have graduated, for example, in a separate part at the end.
 *
 * Only for server code: importing it in a Client Component would send the whole roster
 * to the browser.
 */
export const ROSTER_ORDER: ReadonlyMap<string, number> = new Map(
  TALENTS.map(({ id }, index) => [id, index]),
);
