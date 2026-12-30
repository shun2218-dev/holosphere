/**
 * How good the rules of `repair-phantom-mates.ts` (#336) are, measured with entries that a
 * person labelled: which entries to look at, the files for it, and the score of a plan. An
 * entry is one stored generation-mate on one video. No I/O here.
 */
import {
  asHostVideo,
  type OverlapSign,
  type OwnVideo,
  overlapNote,
  overlapSigns,
  provesCollab,
} from './_phantom-mate-overlap';
import {
  DAY_IN_JAPAN,
  type Decision,
  fingerprint,
  hasNicknames,
  labelOf,
  matesOn,
  REASONS,
  type RosterTalent,
  type SavedStream,
  titleSign,
} from './_repair-phantom-mates';

export interface Entry {
  stream: SavedStream;
  mate: RosterTalent;
  /** What the title rule says, from the saved title. */
  title: ReturnType<typeof titleSign>;
  overlap: OverlapSign | null;
  /** Whether a preview would have to go on to the description, and maybe to Gemini. */
  open: boolean;
}

/** Everyone a preview decides about, with what the database alone says. */
export const entriesOf = (
  streams: readonly SavedStream[],
  roster: readonly RosterTalent[],
  ownVideos: readonly OwnVideo[],
): Entry[] =>
  streams.flatMap((stream) => {
    const mates = matesOn(stream, roster);
    const overlaps = overlapSigns(asHostVideo(stream), mates, roster, ownVideos);
    return mates.map((mate) => {
      const title = titleSign(stream, mate, roster);
      const overlap = overlaps.get(mate.id) ?? null;
      const open = hasNicknames(mate.id) && title.reason === null && !overlap?.reason;
      return { stream, mate, title, overlap, open };
    });
  });

const isLikelyReal = ({ overlap }: Entry): boolean => overlap !== null && provesCollab(overlap);

const byTime = (a: Entry, b: Entry): number =>
  a.stream.startedAt < b.stream.startedAt ? -1 : a.stream.startedAt > b.stream.startedAt ? 1 : 0;

/** Sample (a): their own video shows that they probably took part. */
export const likelyReal = (entries: readonly Entry[]): Entry[] =>
  entries.filter(isLikelyReal).sort(byTime);

const monthOf = ({ stream }: Entry): string =>
  DAY_IN_JAPAN.format(new Date(stream.startedAt)).slice(0, 7);

/**
 * Sample (b): every entry has the same chance, and hosts and months have their share of it.
 * The entries are sorted by host and month, in a random order within, and then taken at
 * equal steps from a random start. The same seed and entries always give the same sample,
 * in whatever order the entries come.
 */
export function randomSample(entries: readonly Entry[], size: number, seed: string): Entry[] {
  const random = (...parts: string[]): string => fingerprint(JSON.stringify([seed, ...parts]));
  const sorted = entries
    .map((entry) => ({
      entry,
      key: [entry.stream.hostId, monthOf(entry), random(entry.stream.id, entry.mate.id)].join('|'),
    }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map(({ entry }) => entry);
  if (sorted.length <= size) return sorted;
  const step = sorted.length / size;
  const start = (Number.parseInt(random('start').slice(0, 8), 16) / 2 ** 32) * step;
  return Array.from({ length: size }, (_, i) => sorted[Math.floor(start + i * step)]);
}

// ---- The files to label --------------------------------------------------------------

export type SampleKind = 'overlap' | 'random';

/** One cell. A spreadsheet would run a title that starts with "=" as a formula. */
const cell = (text: string): string => {
  const plain = text.replace(/\s+/g, ' ').trim();
  return /^[=+\-@"]/.test(plain) ? `'${plain}` : plain;
};

/**
 * A table with an empty `label` column. Only sample (a) says why an entry is in it: whoever
 * labels the random one shouldn't know what the tool thinks. There is no column with only
 * the video id, because some start with "-" and a spreadsheet would change them.
 */
export function sampleTable(
  kind: SampleKind,
  entries: readonly Entry[],
  roster: readonly RosterTalent[],
): string {
  const evidence = kind === 'overlap';
  const header = ['sample', 'label', 'url', 'mate', 'mate_name', 'host', 'date'];
  const rows = entries.map(({ stream, mate, title, overlap }) => [
    kind,
    '',
    `https://www.youtube.com/watch?v=${stream.id}`,
    mate.id,
    labelOf(mate.id, roster),
    labelOf(stream.hostId, roster),
    DAY_IN_JAPAN.format(new Date(stream.startedAt)),
    title.reason === 'title-names-them' ? 'yes' : 'no',
    stream.title,
    ...(evidence ? [overlap?.detail ?? '', overlap ? overlapNote(overlap) : ''] : []),
  ]);
  return [
    [...header, 'title_names_mate', 'title', ...(evidence ? ['evidence', 'own_video'] : [])],
    ...rows,
  ]
    .map((row) => `${row.map(cell).join('\t')}\n`)
    .join('');
}

/** The counts of the whole window, for the screen and a file. */
export function measureReport(
  entries: readonly Entry[],
  roster: readonly RosterTalent[],
): string[] {
  const count = (list: readonly Entry[], is: (entry: Entry) => boolean): number =>
    list.filter(is).length;
  const line = (list: readonly Entry[]): string => {
    const real = list.filter(isLikelyReal);
    const named = count(real, ({ title }) => title.reason === 'title-names-them');
    return [
      `動画 ${new Set(list.map(({ stream }) => stream.id)).size}本`,
      `${list.length}件`,
      `題名の規則で残る ${count(list, ({ title }) => title.reason !== null)}件`,
      `本人の動画から本当のコラボらしい ${real.length}件（うち題名に名前がある ${named}件）`,
      `同じ企画かもしれない ${count(list, ({ overlap }) => overlap?.reason === 'overlap-unclear')}件`,
      `同じころに別の動画 ${count(list, ({ overlap }) => overlap !== null && overlap.reason === null)}件`,
      `まだ決まらない ${count(list, ({ open }) => open)}件`,
    ].join('、');
  };
  const group = (keyOf: (entry: Entry) => string): string[] =>
    [...new Set(entries.map(keyOf))].sort().map((key) => {
      const mine = entries.filter((entry) => keyOf(entry) === key);
      return `  ${labelOf(key, roster)}: ${line(mine)}`;
    });
  return [
    `全体: ${line(entries)}`,
    '配信者ごと:',
    ...group(({ stream }) => stream.hostId),
    '同期ごと:',
    ...group(({ mate }) => mate.id),
  ];
}

// ---- The score -----------------------------------------------------------------------

/** `real`: they took part. `wrong`: they didn't. `unclear`: the person can't tell. */
export type Label = 'real' | 'wrong' | 'unclear';

export interface LabelledEntry {
  sample: SampleKind;
  streamId: string;
  talentId: string;
  titleNamesMate: boolean;
  /** `null`: not labelled yet. */
  label: Label | null;
}

const LABELS: readonly string[] = ['real', 'wrong', 'unclear'] satisfies Label[];

/** Reads a labelled table back. Errors have the line's number, and never its text. */
export function parseLabels(text: string): LabelledEntry[] {
  const cellsOf = (line: string): string[] =>
    line.split('\t').map((value) => value.trim().replace(/^"(.*)"$/, '$1'));
  const [first = '', ...lines] = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const header = cellsOf(first);
  const at = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`The labelled file has no column "${name}".`);
    return index;
  };
  const columns = {
    sample: at('sample'),
    label: at('label'),
    url: at('url'),
    mate: at('mate'),
    named: at('title_names_mate'),
  };
  const seen = new Set<string>();
  const entries = lines.flatMap((line, i): LabelledEntry[] => {
    if (line.trim() === '') return [];
    const refuse = (why: string): never => {
      throw new Error(`Line ${i + 2} of the labelled file ${why}.`);
    };
    const cells = cellsOf(line);
    const label = (cells[columns.label] ?? '').toLowerCase();
    const sample = cells[columns.sample];
    const named = cells[columns.named];
    const talentId = cells[columns.mate] ?? '';
    const streamId = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]+)$/.exec(
      cells[columns.url] ?? '',
    )?.[1];
    if (!streamId) return refuse('has no address of a video');
    if (talentId === '') return refuse('has no talent');
    if (sample !== 'overlap' && sample !== 'random') return refuse('has an unknown sample');
    if (named !== 'yes' && named !== 'no') return refuse('needs yes or no in title_names_mate');
    if (label !== '' && !LABELS.includes(label)) {
      return refuse(`has an unknown label: use ${LABELS.join(', ')}, or nothing`);
    }
    const key = `${streamId} ${talentId}`;
    if (seen.has(key)) return refuse('is about the same person and video as an earlier one');
    seen.add(key);
    return [
      {
        sample,
        streamId,
        talentId,
        titleNamesMate: named === 'yes',
        label: label === '' ? null : (label as Label),
      },
    ];
  });
  if (entries.length === 0) throw new Error('The labelled file has no entries.');
  return entries;
}

export interface Score {
  labelled: number;
  unlabelled: number;
  unclear: number;
  /** Labelled, but the plan never decided about them. They count nowhere else. */
  notInPlan: number;
  real: {
    total: number;
    removed: number;
    /** Kept by the title anyway, so they show nothing about the other rules. */
    titleNamed: number;
    /** Kept by the very signal that chose sample (a): no evidence either. */
    keptByOverlap: number;
    /** The rest. Only these test the description rules and Gemini. */
    tested: number;
    testedRemoved: number;
  };
  wrong: { total: number; removed: number; left: number };
  /** Share of wrong entries, only from the random sample. `null` without any. */
  random: { before: number | null; after: number | null; entries: number; left: number };
}

export function scorePlan(decisions: readonly Decision[], labels: readonly LabelledEntry[]): Score {
  const decided = new Map(decisions.map((d) => [`${d.streamId} ${d.talentId}`, d]));
  const all = labels.map((entry) => ({
    ...entry,
    decision: decided.get(`${entry.streamId} ${entry.talentId}`),
  }));
  const known = all.flatMap(({ decision, ...entry }) =>
    decision && (entry.label === 'real' || entry.label === 'wrong')
      ? [
          {
            ...entry,
            reason: decision.reason,
            removed: REASONS[decision.reason].outcome === 'remove',
          },
        ]
      : [],
  );
  const real = known.filter(({ label }) => label === 'real');
  const wrong = known.filter(({ label }) => label === 'wrong');
  const removed = (list: typeof known): number => list.filter((entry) => entry.removed).length;
  const isTitleNamed = (entry: (typeof known)[number]): boolean =>
    entry.titleNamesMate || entry.reason === 'title-names-them';
  const byOverlap = (entry: (typeof known)[number]): boolean =>
    !isTitleNamed(entry) && entry.reason.startsWith('overlap-');
  const tested = real.filter((entry) => !isTitleNamed(entry) && !byOverlap(entry));
  const random = known.filter(({ sample }) => sample === 'random');
  const left = random.filter((entry) => !entry.removed);
  const wrongShare = (list: typeof known): number | null =>
    list.length === 0 ? null : list.filter(({ label }) => label === 'wrong').length / list.length;
  return {
    labelled: all.filter(({ label }) => label !== null).length,
    unlabelled: all.filter(({ label }) => label === null).length,
    unclear: all.filter(({ label }) => label === 'unclear').length,
    notInPlan: all.filter(({ label, decision }) => label !== null && !decision).length,
    real: {
      total: real.length,
      removed: removed(real),
      titleNamed: real.filter(isTitleNamed).length,
      keptByOverlap: real.filter(byOverlap).length,
      tested: tested.length,
      testedRemoved: removed(tested),
    },
    wrong: {
      total: wrong.length,
      removed: removed(wrong),
      left: wrong.length - removed(wrong),
    },
    random: {
      before: wrongShare(random),
      after: wrongShare(left),
      entries: random.length,
      left: left.length,
    },
  };
}

const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;
const ratio = (part: number, whole: number): string =>
  whole === 0 ? `${part}/${whole}` : `${part}/${whole}（${percent(part / whole)}）`;

export function scoreReport(score: Score): string[] {
  const { real, wrong, random } = score;
  return [
    `ラベルあり ${score.labelled}件（うち「unclear」${score.unclear}件、計画にない ${score.notInPlan}件）、ラベルなし ${score.unlabelled}件`,
    `本当のコラボ: ${real.total}件。消してしまう: ${ratio(real.removed, real.total)}`,
    `  題名に名前があり、題名の規則で残るもの: ${real.titleNamed}件（ほかの規則の証拠にはならない）`,
    `  本人の動画から残したもの: ${real.keptByOverlap}件（ほかの規則の証拠にはならない）`,
    `  それ以外（説明文の規則と Gemini を試せるもの）: ${real.tested}件。消してしまう: ${ratio(real.testedRemoved, real.tested)}`,
    `誤り: ${wrong.total}件。消す: ${ratio(wrong.removed, wrong.total)}、残る: ${wrong.left}件`,
    ...(random.before === null
      ? ['誤りの割合は、無作為の見本（sample が random）でだけ計算する']
      : [
          `誤りの割合（無作為の見本だけ）: 直す前 ${percent(random.before)}（${random.entries}件中） → 直したあと ${random.after === null ? '残る件なし' : `${percent(random.after)}（${random.left}件中）`}`,
        ]),
  ];
}
