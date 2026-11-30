/**
 * Removes *phantom* participants that the LLM read from a block of profile links
 * for the host's generation-mates (#336):
 *
 *   ↓↓↓ Support <unit> ↓↓↓                      (optional)
 *   【Aaa Bbb】
 *   • Twitter: https://twitter.com/aaabbb       (or "• Twitter:   / aaabbb")
 *   • Instagram: https://www.instagram.com/aaabbb/
 *   【Ccc Ddd】
 *   …
 *
 * A guest list can have the same shape, so this is as conservative as `_decollab`:
 * missing a phantom is acceptable, removing a real collab is not. Someone is
 * removed only when ALL of these hold:
 *
 *   1. They have an entry in a generation-mate block: a bracketed full name, then
 *      links to profiles on at least two different services.
 *   2. Everyone in the block is in the host's generation, and at least two of them
 *      aren't the host. Without a "Support <generation>" heading, the block must
 *      list EVERY other member, because a list of guests is usually partial.
 *   3. No guest, cast or collab heading applies to the block.
 *   4. The LLM could have read the entry's name (`PROMPT_DESCRIPTION_CHARS`).
 *   5. The title doesn't suggest a collab or name the group, and no line outside
 *      the block pairs the group with a word such as "with" or "collab".
 *   6. Nothing in the title, or in the description outside such blocks, could be
 *      their name, the start of it, or a handle from their entry.
 *
 * Only an eligible block's name headings, link lines and repeated channel names are
 * ignored in step 6. Everything else counts as evidence, even inside the block.
 *
 * Pure and linear-time: lines over `MAX_LINE` are never parsed as part of a block,
 * but they still count as evidence.
 */
import type { GenerationId } from '@/domain/types';

/**
 * How much of the description the prompt includes. This filter reads ALL of it,
 * because evidence can come later. But an entry that starts after this point can't
 * be why the LLM named someone.
 */
export const PROMPT_DESCRIPTION_CHARS = 4000;

/** What the filter needs to know about each talent. A `Talent` fits. */
export interface LinkBlockTalent {
  id: string;
  name: string;
  nameJp?: string | null;
  generation?: GenerationId;
}

const MAX_LINE = 300;
/** Longer lines are prose, not headings. */
const MAX_HEADING = 60;
/** Text lines allowed between a name and its links, or between two entries. */
const MAX_GAP_LINES = 3;

/** Names for each generation, as they look after `squash`. */
const UNIT_NAMES: Record<GenerationId, readonly string[]> = {
  gen0: [],
  gen1: [],
  gen2: [],
  gamers: ['gamers', 'ゲーマーズ'],
  gen3: ['ホロライブファンタジー', 'hololivefantasy'],
  gen4: ['ホロフォース', 'holoforce'],
  gen5: ['ねぽらぼ', 'nepolabo'],
  holox: ['holox', 'ホロックス'],
  regloss: ['regloss', 'リグロス'],
  flowglow: ['flowglow', 'フロウグロウ'],
  en_myth: ['myth'],
  en_promise: ['promise', 'council'],
  en_advent: ['advent'],
  en_justice: ['justice'],
  id_gen1: ['area15', 'id1'],
  id_gen2: ['holoro', 'id2'],
  id_gen3: ['holoh3ro', 'id3'],
};

/** Any generation, without its name. Deliberately not limited to the host's. */
const GROUP_WORD = /期生|同期|\bgen(?:s|erations?)?\b|\bgen\s?\d|\bgen-?\s?mates?|\bmy\s?gen/;

/** Headings that apply to every later block, unless a "Support" heading is just above it. */
const GUEST_HEADING =
  /guest|ゲスト|出演|共演|参加者|参加メンバー|演者|キャスト|\bcast\b|collab|コラボ|kolab|participant|performer|featuring|\bfeat\b|\bft\b|starring|co-?host|\bin th(?:is|e) (?:stream|video)|\btamu\b|peserta/;

/** Words that protect a block only when they are just above it, or inside it. */
const NEARBY_PARTICIPATION =
  /\bwith\b|\bw\/|\bmembers?\b|メンバー(?!シップ|限定|登録)|anggota|\bfriends?\b|友達|this stream|this video|today|本日|今日|今回|参加|一緒|together|bersama|\bplayers?\b|プレイヤー|\bteams?\b|チーム|相手|対戦|credit|クレジット|vocal|ボーカル|歌唱|\bsung\b|\bsingers?\b|special thanks|thanks to|illust|\bmix/;

/** A title with any of these may be a collab whose members aren't named. */
const TITLE_COLLAB =
  /[×✕╳✗]|\bwith\b|\bw\/|\bfeat\b|\bft\b|featuring|collab|コラボ|kolab|bersama|guest|ゲスト|出演|共演|合同|リレー|\brelay\b|全員|みんな|一緒|together|everyone|friends|メンバー(?!シップ|限定)|\bmembers\b(?! only)|\bteam\b|チーム|anniversary|周年/;

/** Outside a block, a group name counts only on a line with one of these. */
const GROUP_ACTIVITY =
  /\bwith\b|\bw\/|collab|コラボ|kolab|bersama|guest|ゲスト|出演|共演|参加|全員|みんな|一緒|together|everyone|\bfeat/;

const SUPPORT_WORD =
  /support|follow|subscribe|check\s?out|応援|フォロー|チャンネル登録|dukung|ikuti/;

/** Bracketed section titles that aren't a person. They end a block. */
const SECTION_TITLE =
  /official|公式|hololive|ホロライブ|social|sosial|sosmed|\bsns|media|link|リンク|profile|contact|account|アカウント|follow|support|\babout\b|\bmy\b|\bme\b|music|rule|ルール|merch|goods|グッズ|shop|playlist|メンバーシップ|\btags?\b|タグ/;

const BRACKETED =
  /^[^\p{L}\p{N}]*[【[「『〔〖《≪<]([^【】[\]]{1,80})[】\]」』〕〗》≫>][^\p{L}\p{N}]*$/u;

const SERVICES: Readonly<Record<string, string>> = {
  x: 'twitter',
  ig: 'instagram',
  fb: 'facebook',
  yt: 'youtube',
};

/**
 * A service label, then a URL, a handle, or YouTube's shortened " / handle".
 * Nothing may follow the target: "… (today's guest!)" isn't just a link.
 */
const LABELLED_LINK =
  /^[^\p{L}\p{N}/@]*(twitter|x|instagram|ig|tiktok|facebook|fb|youtube|yt|twitch)(?:[ /]?\(?(?:twitter|x|channel|ch\.?)\)?)?\s*[:|>→-]?\s*(?:https?:\/\/(\S+)|\/\s*(\S+)|@(\S+))$/u;

const BARE_LINK =
  /^[^\p{L}\p{N}/@]*https?:\/\/((?:www\.|m\.)?(twitter|x|instagram|tiktok|facebook|youtube|twitch)\.(?:com|tv)\/\S+)$/u;

/** A link to a video or a post can mean that they took part, unlike a profile. */
const NOT_A_PROFILE = /\/(?:watch|playlist|live|shorts|video|status|reel|p)(?:[/?]|$)/;

const normalize = (text: string): string => text.normalize('NFKC').toLowerCase();

/** Letters and digits only, so spaces, `・`, emoji and zero-width characters don't matter. */
const squash = (text: string): string => normalize(text).replace(/[^\p{L}\p{N}]+/gu, '');

/** Katakana to hiragana, so ペコ matches ぺこ. */
const foldKana = (text: string): string =>
  text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

interface Line {
  /** Normalised and trimmed. */
  text: string;
  /** False for lines too long to parse. */
  short: boolean;
  /** Where the line ends in the raw description. */
  end: number;
  hasText: boolean;
}

interface Link {
  service: string;
  handle: string;
  labelled: boolean;
}

interface Entry {
  /** `null` for a bracketed name that isn't in the roster. */
  id: string | null;
  heading: number;
  /** Index of the line after the entry. */
  next: number;
  /** The heading, the links, and repeats of the talent's channel name. */
  lines: number[];
  handles: string[];
  /** The text between the name and the links suggests that they took part. */
  participation: boolean;
}

type NameIndex = ReadonlyMap<string, string | null>;

function splitLines(description: string): Line[] {
  let offset = 0;
  return description.split('\n').map((raw) => {
    const end = offset + raw.length;
    offset = end + 1;
    const text = normalize(raw).trim();
    return { text, short: text.length <= MAX_LINE, end, hasText: /[\p{L}\p{N}]/u.test(text) };
  });
}

function parseLink(line: Line): Link | null {
  if (!line.short) return null;
  const labelled = LABELLED_LINK.exec(line.text);
  const bare = labelled ? null : BARE_LINK.exec(line.text);
  const label = labelled?.[1] ?? bare?.[2];
  if (label === undefined) return null;
  const target = labelled?.[2] ?? labelled?.[3] ?? labelled?.[4] ?? bare?.[1] ?? '';
  if (NOT_A_PROFILE.test(target)) return null;
  const path = target.split(/[?#]/)[0].split('/').filter(Boolean);
  return {
    service: SERVICES[label] ?? label,
    handle: squash(path.at(-1) ?? ''),
    labelled: labelled !== null,
  };
}

const bracketed = (line: Line): string | null =>
  line.short ? (BRACKETED.exec(line.text)?.[1] ?? null) : null;

/** Full names only, in either language or both. A name two people share maps to null. */
function buildNameIndex(roster: readonly LinkBlockTalent[]): NameIndex {
  const index = new Map<string, string | null>();
  for (const { id, name, nameJp } of roster) {
    const en = squash(name);
    const jp = squash(nameJp ?? '');
    for (const key of new Set([en, jp, en + jp, jp + en])) {
      if (key === '') continue;
      const known = index.get(key);
      index.set(key, known === undefined || known === id ? id : null);
    }
  }
  return index;
}

/** The talent whose full name is all of `text`, apart from "Ch. hololive-ID" and the like. */
function resolveName(text: string, index: NameIndex): string | null {
  const key = squash(text);
  const exact = index.get(key);
  if (exact !== undefined) return exact;
  const base = key.replace(
    /(?:channel|ch)?(?:official)?(?:hololive(?:id|en|indonesia|english)?)?$/,
    '',
  );
  return index.get(base) ?? null;
}

/** The entry whose heading is at `heading`, or null when it isn't clearly one. */
function parseEntry(lines: readonly Line[], heading: number, index: NameIndex): Entry | null {
  const name = bracketed(lines[heading]);
  if (name === null) return null;

  const id = resolveName(name, index);
  const entry: Entry = {
    id,
    heading,
    next: heading + 1,
    lines: [heading],
    handles: [],
    participation: false,
  };
  const services = new Set<string>();
  let gap = 0;
  let afterBlank = false;

  for (let i = heading + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.hasText) {
      afterBlank = true;
      continue;
    }
    const link = parseLink(line);
    if (link) {
      // The same service twice, or an unlabelled link after a blank line, may be
      // about someone else. It isn't part of this entry, so it counts as evidence.
      if (services.has(link.service)) break;
      if (services.size > 0 && afterBlank && !link.labelled) break;
      services.add(link.service);
      entry.lines.push(i);
      if (link.handle !== '') entry.handles.push(link.handle);
      entry.next = i + 1;
    } else {
      if (services.size > 0 || bracketed(line) !== null) break;
      gap += 1;
      if (gap > MAX_GAP_LINES) break;
      if (id !== null && line.short && resolveName(line.text, index) === id) {
        entry.lines.push(i);
      } else if (GUEST_HEADING.test(line.text) || NEARBY_PARTICIPATION.test(line.text)) {
        entry.participation = true;
      }
    }
    afterBlank = false;
  }

  return services.size >= 2 ? entry : null;
}

/** Consecutive entries, with at most a few neutral lines between them. */
function findBlocks(lines: readonly Line[], index: NameIndex): Entry[][] {
  const blocks: Entry[][] = [];
  let block: Entry[] = [];
  let gap = 0;
  const close = (): void => {
    if (block.length > 0) blocks.push(block);
    block = [];
    gap = 0;
  };

  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    const entry = line.hasText ? parseEntry(lines, i, index) : null;
    if (entry && (entry.id !== null || !SECTION_TITLE.test(line.text))) {
      block.push(entry);
      gap = 0;
      i = entry.next;
      continue;
    }
    if (line.hasText) {
      gap += 1;
      if (
        gap > MAX_GAP_LINES ||
        bracketed(line) !== null ||
        parseLink(line) !== null ||
        line.text.endsWith(':') ||
        SUPPORT_WORD.test(line.text) ||
        GUEST_HEADING.test(line.text) ||
        NEARBY_PARTICIPATION.test(line.text)
      ) {
        close();
      }
    }
    i += 1;
  }
  close();
  return blocks;
}

function namesGroup(text: string, generation: GenerationId): boolean {
  if (GROUP_WORD.test(normalize(text))) return true;
  const squashed = squash(text);
  return UNIT_NAMES[generation].some((unit) => squashed.includes(unit));
}

type HeadingKind = 'guest' | 'support' | 'none';

function classifyHeading(text: string, generation: GenerationId): HeadingKind {
  if (text.length > MAX_HEADING) return 'none';
  if (GUEST_HEADING.test(text)) return 'guest';
  if (SUPPORT_WORD.test(text) && namesGroup(text, generation)) {
    // "Support the Gen 3 members" is fine. "Support today's Gen 3 members" is unclear.
    const rest = text.replace(/\bmembers?\b|メンバー/g, '');
    return NEARBY_PARTICIPATION.test(rest) ? 'guest' : 'support';
  }
  return NEARBY_PARTICIPATION.test(text) ? 'guest' : 'none';
}

/** What the headings above say about the block that starts at each of `starts`. */
function headingKinds(
  lines: readonly Line[],
  starts: ReadonlySet<number>,
  generation: GenerationId,
): Map<number, HeadingKind> {
  const kinds = new Map<number, HeadingKind>();
  let guestAbove = false;
  /** The last two text lines, newest first. A link line clears them. */
  let recent: HeadingKind[] = [];

  for (const [i, line] of lines.entries()) {
    if (starts.has(i)) {
      const nearest = recent.find((kind) => kind !== 'none');
      kinds.set(i, nearest ?? (guestAbove ? 'guest' : 'none'));
    }
    if (!line.hasText) continue;
    if (parseLink(line)) {
      recent = [];
      continue;
    }
    const kind = classifyHeading(line.text, generation);
    if (kind === 'guest' && GUEST_HEADING.test(line.text)) guestAbove = true;
    recent = [kind, ...recent].slice(0, 2);
  }
  return kinds;
}

/**
 * "… 【<host> / hololive ID 3rd Gen】" at the end of a title is the host's own
 * affiliation, so it says nothing about who took part. Without the host's name
 * just before it ("… /ホロライブ４期生"), it could mean either, so it's left in.
 */
function withoutHostAffiliation(title: string, host: LinkBlockTalent): string {
  const squashed = squash(title);
  for (const name of [host.name, host.nameJp ?? '']) {
    const key = squash(name);
    const at = key === '' ? -1 : squashed.lastIndexOf(key);
    if (at < 0) continue;
    const rest = squashed.slice(at + key.length);
    const isAffiliation =
      rest.length <= 40 &&
      /^(?:hololive|ホロライブ)(?:indonesia|english|id|en|jp|\d|st|nd|rd|th|generation|gen|期生)*$/.test(
        rest,
      );
    // Cut the original title, not the squashed one: `GROUP_WORD` needs its spaces.
    if (isAffiliation) return title.slice(0, affiliationStart(title, rest));
  }
  return title;
}

/** Where the last letters and digits of `title`, as many as in `rest`, start. */
function affiliationStart(title: string, rest: string): number {
  let at = title.length;
  while (at > 0 && squash(title.slice(at)).length < rest.length) at -= 1;
  return at;
}

/** Text to search for evidence, prepared once for everyone. */
interface Evidence {
  squashed: string;
  /** ASCII words, such as "kae" in "kae & me". */
  words: ReadonlySet<string>;
  /** The first four letters of each word. */
  wordStarts: ReadonlySet<string>;
  /** Every @handle and #hashtag, squashed. */
  tags: string;
}

function prepareEvidence(text: string): Evidence {
  const normalized = normalize(text);
  const words = normalized.match(/[a-z0-9]+/g) ?? [];
  return {
    squashed: foldKana(squash(normalized)),
    words: new Set(words),
    wordStarts: new Set(words.map((word) => word.slice(0, 4))),
    tags: (normalized.match(/[@#][^\s@#]+/g) ?? []).map(squash).join(' '),
  };
}

const HONORIFICS = ['ちゃん', 'さん', 'たん', 'くん', 'せんぱい', '先輩', 'さま', '様'];

/** Parts of a Japanese name that could refer to the talent. `nicknames` are short
 *  enough that a description must have an honorific after them. */
function japaneseParts(nameJp: string): { parts: string[]; nicknames: string[] } {
  const name = nameJp.normalize('NFKC');
  const segments = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (segments.length > 1) {
    // ワトソン・アメリア: アメ would be too common in a description, as ファ is in
    // ファンアート, but アメちゃん isn't.
    return {
      parts: segments.map((segment) => foldKana(segment.slice(0, 3))),
      nicknames: segments.map((segment) => foldKana(segment.slice(0, 2))),
    };
  }
  // 兎田ぺこら is 兎田 and ぺこら. さくらみこ and 一条莉々華 don't show where the
  // given name starts, so use every pair of letters.
  const byScript = name.match(/[\p{sc=Han}々]+|\p{sc=Hiragana}+|[\p{sc=Katakana}ー]+/gu) ?? [];
  const parts =
    byScript.length > 1
      ? byScript.map((part) => part.slice(0, 2))
      : Array.from({ length: Math.max(name.length - 1, 1) }, (_, i) => name.slice(i, i + 2));
  return { parts: parts.map(foldKana), nicknames: [] };
}

/** True when anything could refer to `talent`. Errs towards true. */
function isSupported(
  talent: LinkBlockTalent,
  handles: readonly string[],
  title: Evidence,
  outside: Evidence,
): boolean {
  const texts = [title, outside];
  const includes = (part: string): boolean =>
    texts.some((text) => text.squashed.includes(foldKana(part)));

  const tokens = normalize(talent.name)
    .replace(/['’`]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  for (const token of tokens) {
    if (includes(token)) return true;
    const start = token.slice(0, 4);
    if (start.length === 4) {
      if (texts.some((t) => t.wordStarts.has(start) || t.tags.includes(start))) return true;
    }
    // "Bae" for Baelz, "Ame" for Amelia.
    const short = token.slice(0, 3);
    if (short.length === 3 && texts.some((t) => t.words.has(short))) return true;
  }

  if (talent.nameJp) {
    const { parts, nicknames } = japaneseParts(talent.nameJp);
    if (parts.some(includes)) return true;
    if (nicknames.some((nickname) => title.squashed.includes(nickname))) return true;
    if (nicknames.some((n) => HONORIFICS.some((h) => outside.squashed.includes(n + h)))) {
      return true;
    }
  }

  return handles.some((handle) => handle.length >= 3 && includes(handle));
}

/**
 * Return `participantIds` without the generation-mates whose only trace is a block
 * of profile links. The rule is at the top of this file. The host always stays, the
 * order doesn't change, and the input is never mutated.
 *
 * `roster` must be the whole roster, with generations. It shows whether a block
 * lists every generation-mate, and whether it names anyone else. If the host or
 * their generation is missing from it, nothing is removed.
 */
export function stripGenerationLinkPhantoms(
  title: string,
  description: string | null | undefined,
  hostId: string,
  participantIds: readonly string[],
  roster: readonly LinkBlockTalent[],
): string[] {
  const unchanged = [...participantIds];
  if (!description) return unchanged;

  const byId = new Map(roster.map((talent) => [talent.id, talent]));
  const host = byId.get(hostId);
  const generation = host?.generation;
  if (!host || !generation) return unchanged;
  const mates = new Set(
    roster.filter((t) => t.generation === generation && t.id !== hostId).map((t) => t.id),
  );
  if (!participantIds.some((id) => mates.has(id))) return unchanged;

  if (TITLE_COLLAB.test(normalize(title))) return unchanged;
  if (namesGroup(withoutHostAffiliation(title, host), generation)) return unchanged;

  const lines = splitLines(description);
  const blocks = findBlocks(lines, buildNameIndex(roster));
  const kinds = headingKinds(lines, new Set(blocks.map(([first]) => first.heading)), generation);

  const eligible = blocks.filter((block) => {
    const kind = kinds.get(block[0].heading);
    if (kind === 'guest' || block.some((entry) => entry.participation)) return false;
    if (block.some(({ id }) => id === null || (id !== hostId && !mates.has(id)))) return false;
    if (block.some(({ heading }) => lines[heading].end > PROMPT_DESCRIPTION_CHARS)) return false;
    const listed = new Set(block.map(({ id }) => id).filter((id) => id !== hostId));
    return listed.size >= 2 && (kind === 'support' || listed.size === mates.size);
  });
  if (eligible.length === 0) return unchanged;

  const ignored = new Set<number>();
  const handlesById = new Map<string, string[]>();
  for (const entry of eligible.flat()) {
    for (const line of entry.lines) ignored.add(line);
    if (entry.id === null) continue;
    handlesById.set(entry.id, [...(handlesById.get(entry.id) ?? []), ...entry.handles]);
  }

  const outsideLines = lines.filter((_, i) => !ignored.has(i)).map((line) => line.text);
  if (outsideLines.some((text) => GROUP_ACTIVITY.test(text) && namesGroup(text, generation))) {
    return unchanged;
  }

  const titleEvidence = prepareEvidence(title);
  const outside = prepareEvidence(outsideLines.join('\n'));
  return participantIds.filter((id) => {
    const talent = byId.get(id);
    const handles = handlesById.get(id);
    if (id === hostId || !talent || !handles) return true;
    return isSupported(talent, handles, titleEvidence, outside);
  });
}
