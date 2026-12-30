/**
 * How good the rules of `repair-phantom-mates.ts` (#336) are, measured with entries that a
 * person labelled: which entries to look at, the files for it, and the score of a plan. An
 * entry is one stored generation-mate on one video. No I/O here.
 */
import { createHash } from 'node:crypto';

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
  fingerprint,
  hasNicknames,
  labelOf,
  type MateRecord,
  matesOn,
  REASONS,
  type Reason,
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

/**
 * Sample (c): only from those whom the database leaves open. Only they can be removed, so
 * this one shows best how many real collabs a preview would lose. It is a simple random
 * sample, without shares for hosts and months, because `upperBound` is only right for that.
 * It is in a random order too, so also the first rows alone are such a sample.
 */
export const openSample = (entries: readonly Entry[], size: number, seed: string): Entry[] =>
  entries
    .filter(({ open }) => open)
    .map((entry) => ({
      entry,
      key: createHash('sha256')
        .update(JSON.stringify([seed, 'open', entry.stream.id, entry.mate.id]))
        .digest('hex'),
    }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .slice(0, size)
    .map(({ entry }) => entry);

// ---- The files to label --------------------------------------------------------------

/** `random` is from everyone, and `open` from those the database leaves open. */
export type SampleKind = 'overlap' | 'random' | 'open';

/** One cell. A spreadsheet would run a title that starts with "=" as a formula. */
const cell = (text: string): string => {
  const plain = text.replace(/\s+/g, ' ').trim();
  return /^[=+\-@"]/.test(plain) ? `'${plain}` : plain;
};

/**
 * A table with an empty `label` column. Only sample (a) says why an entry is in it, or what
 * the title rule does: whoever labels the random ones shouldn't know what the tool thinks.
 * There is no column with only the video id, because some start with "-" and a spreadsheet
 * would change them.
 */
export function sampleTable(
  kind: SampleKind,
  entries: readonly Entry[],
  roster: readonly RosterTalent[],
  window: string,
): string {
  const evidence = kind === 'overlap';
  const header = ['sample', 'label', 'url', 'mate', 'mate_name', 'host', 'date', 'window', 'title'];
  const rows = entries.map(({ stream, mate, title, overlap }) => [
    kind,
    '',
    `https://www.youtube.com/watch?v=${stream.id}`,
    mate.id,
    labelOf(mate.id, roster),
    labelOf(stream.hostId, roster),
    DAY_IN_JAPAN.format(new Date(stream.startedAt)),
    window,
    stream.title,
    ...(evidence
      ? [
          title.reason === 'title-names-them' ? 'yes' : 'no',
          overlap?.detail ?? '',
          overlap ? overlapNote(overlap) : '',
        ]
      : []),
  ]);
  return [[...header, ...(evidence ? ['title_names_mate', 'evidence', 'own_video'] : [])], ...rows]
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
  /** The talent and the days of the `--measure` run. */
  window: string;
  line: number;
  /** `null`: not labelled yet. */
  label: Label | null;
}

const LABELS: readonly string[] = ['real', 'wrong', 'unclear'] satisfies Label[];

const isSample = (text: string | undefined): text is SampleKind =>
  text === 'overlap' || text === 'random' || text === 'open';

/**
 * Reads a labelled table back. Errors have the line's number, and never its text. A table
 * with only its header is fine: a sample can be empty.
 */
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
    window: at('window'),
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
    const talentId = cells[columns.mate] ?? '';
    const streamId = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]+)$/.exec(
      cells[columns.url] ?? '',
    )?.[1];
    if (!streamId) return refuse('has no address of a video');
    if (talentId === '') return refuse('has no talent');
    if (!isSample(sample)) return refuse('has an unknown sample');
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
        window: cells[columns.window] ?? '',
        line: i + 2,
        label: label === '' ? null : (label as Label),
      },
    ];
  });
  return entries;
}

/**
 * All tables together. An entry in two samples counts once in each; a table given twice
 * counts once. The same entry can't be both real and wrong, whatever table says so.
 */
export function mergeLabels(tables: ReadonlyArray<readonly LabelledEntry[]>): LabelledEntry[] {
  const labels = new Map<string, { label: Label; where: string }>();
  const merged = new Map<string, LabelledEntry>();
  for (const [i, table] of tables.entries()) {
    for (const entry of table) {
      const who = `${entry.streamId} ${entry.talentId}`;
      const where = `line ${entry.line} of labelled file ${i + 1}`;
      const before = labels.get(who);
      if (entry.label !== null) {
        if (before && before.label !== entry.label) {
          throw new Error(`${where} has another label than ${before.where}, for the same entry.`);
        }
        labels.set(who, before ?? { label: entry.label, where });
      }
      const key = `${entry.sample} ${who}`;
      const same = merged.get(key);
      if (!same || same.label === null) merged.set(key, entry);
    }
  }
  return [...merged.values()];
}

/** How far a decision got. Only `rules` says anything about the description and Gemini. */
type Stage = 'title-name' | 'title' | 'overlap' | 'unavailable' | 'rules' | 'other';

const STAGE_OF = {
  removed: 'rules',
  'on-owner-list': 'other',
  'title-names-them': 'title-name',
  'title-names-other': 'title',
  'title-collab-word': 'title',
  'overlap-names-host': 'overlap',
  'overlap-same-event': 'overlap',
  'overlap-unclear': 'overlap',
  'description-names-them': 'rules',
  'description-collab-word': 'rules',
  'description-names-other': 'rules',
  'block-is-guest-list': 'rules',
  'gemini-names-them': 'rules',
  'no-nicknames': 'other',
  'video-missing': 'unavailable',
  'youtube-failed': 'unavailable',
  'other-channel': 'unavailable',
  'not-finished': 'unavailable',
  'times-differ': 'unavailable',
  'too-few-to-compare': 'rules',
  'block-heading-changes': 'rules',
  'block-not-links': 'rules',
  'description-too-long': 'rules',
  'gemini-blocked': 'rules',
  'gemini-bad-answer': 'rules',
  'gemini-failed': 'rules',
  stopped: 'other',
} as const satisfies Record<Reason, Stage>;

/** With fewer real collabs than this, even no loss at all proves too little. */
export const MIN_TESTED = 30;

/**
 * The highest true rate that still fits `lost` of `n`, with 95% confidence on one side:
 * the exact (Clopper-Pearson) bound. About 3/n when nothing was lost.
 */
export function upperBound(lost: number, n: number): number {
  if (n === 0 || lost >= n) return 1;
  /** The logarithm of the chance of at most `lost`. The chance itself can be too small. */
  const logChance = (rate: number): number => {
    const odds = Math.log(rate) - Math.log1p(-rate);
    let term = n * Math.log1p(-rate);
    let sum = term;
    for (let k = 1; k <= lost; k += 1) {
      term += Math.log((n - k + 1) / k) + odds;
      const larger = Math.max(sum, term);
      sum = larger + Math.log1p(Math.exp(Math.min(sum, term) - larger));
    }
    return sum;
  };
  let [low, high] = [lost / n, 1];
  for (let i = 0; i < 60; i += 1) {
    const middle = (low + high) / 2;
    if (logChance(middle) > Math.log(0.05)) low = middle;
    else high = middle;
  }
  return high;
}

export interface SampleScore {
  sample: SampleKind;
  labelled: number;
  unlabelled: number;
  unclear: { total: number; removed: number };
  /** Labelled, but the plan never decided about them. */
  notInPlan: number;
  /** Those in the plan, by how far they got. `lost` can only be among `rules` and `other`. */
  real: { total: number; lost: number; stages: Record<Stage, number>; rulesLost: number };
  wrong: { total: number; removed: number; left: number };
  /** Only for `random`: the share of wrong entries among all real and wrong ones. */
  before: { wrong: number; entries: number };
  /** The same after the plan. The `missing` ones aren't in it, so it leaves them too. */
  after: { wrong: number; entries: number; missing: number };
}

export interface Score {
  samples: SampleScore[];
  warnings: string[];
}

export function scorePlan(
  { decisions, window }: Pick<MateRecord, 'decisions' | 'window'>,
  labels: readonly LabelledEntry[],
): Score {
  const decided = new Map(decisions.map((d) => [`${d.streamId} ${d.talentId}`, d]));
  const all = labels.map((entry) => {
    const reason = decided.get(`${entry.streamId} ${entry.talentId}`)?.reason;
    return { ...entry, reason, removed: reason ? REASONS[reason].outcome === 'remove' : false };
  });
  const scoreOf = (sample: SampleKind): SampleScore => {
    const mine = all.filter((entry) => entry.sample === sample);
    const planned = mine.filter(({ reason }) => reason !== undefined);
    const by = (list: typeof all, label: Label | null) => list.filter((e) => e.label === label);
    const removed = (list: typeof all): number => list.filter((e) => e.removed).length;
    const [real, wrong] = [by(planned, 'real'), by(planned, 'wrong')];
    const stage = (name: Stage) => real.filter(({ reason }) => reason && STAGE_OF[reason] === name);
    const known = by(mine, 'real').length + by(mine, 'wrong').length;
    const labelled = mine.filter(({ label }) => label !== null);
    return {
      sample,
      labelled: labelled.length,
      unlabelled: mine.length - labelled.length,
      unclear: { total: by(mine, 'unclear').length, removed: removed(by(mine, 'unclear')) },
      notInPlan: labelled.filter(({ reason }) => reason === undefined).length,
      real: {
        total: real.length,
        lost: removed(real),
        stages: {
          'title-name': stage('title-name').length,
          title: stage('title').length,
          overlap: stage('overlap').length,
          unavailable: stage('unavailable').length,
          rules: stage('rules').length,
          other: stage('other').length,
        },
        rulesLost: removed(stage('rules')),
      },
      wrong: { total: wrong.length, removed: removed(wrong), left: wrong.length - removed(wrong) },
      before: { wrong: by(mine, 'wrong').length, entries: known },
      after: {
        wrong: by(mine, 'wrong').length - removed(wrong),
        entries: known - removed(real) - removed(wrong),
        missing: known - real.length - wrong.length,
      },
    };
  };
  const samples = (['open', 'random', 'overlap'] as const)
    .filter((sample) => all.some((entry) => entry.sample === sample))
    .map(scoreOf);

  const warnings: string[] = [];
  const labelled = all.filter(({ label }) => label !== null);
  const missing = labelled.filter(({ reason }) => reason === undefined).length;
  if (missing * 2 > labelled.length) {
    warnings.push(
      `ラベルを付けた${labelled.length}件のうち${missing}件が、この計画にない。別の期間の計画か、別の見本かもしれない`,
    );
  }
  if (window === undefined) warnings.push('計画に期間がないので、見本と同じ期間か確かめられない');
  else if (labels.some((entry) => entry.window !== window)) {
    warnings.push(`見本と計画の、タレントか期間が違う（計画: ${window}）`);
  }
  return { samples, warnings };
}

const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;

const SAMPLE_TEXT: Readonly<Record<SampleKind, string>> = {
  open: 'まだ決まらないものからの無作為の見本（open）',
  random: '全体からの無作為の見本（random）',
  overlap: '本人の動画から選んだ見本（overlap）',
};

/** The rate of real collabs lost, with how little or much it proves. */
function lossLine(sample: SampleKind, { rulesLost, stages }: SampleScore['real']): string {
  const n = stages.rules;
  if (n === 0) return '本当のコラボを消す割合: 調べられた本当のコラボがなく、何も言えない';
  const rate = `本当のコラボを消す割合: ${rulesLost}/${n} = ${percent(rulesLost / n)}`;
  // Sample (b) is spread over hosts and months, and the bound isn't right for that.
  if (sample !== 'open') return `${rate}（参考。上限は open の見本でだけ計算する）`;
  const enough =
    n < MIN_TESTED ? `。証拠として足りない（${MIN_TESTED}件以上が必要、今は${n}件）` : '';
  return `${rate}（n=${n}、95%の上限 ${percent(upperBound(rulesLost, n))}）${enough}`;
}

function sampleReport(score: SampleScore): string[] {
  const { sample, real, wrong, unclear, before, after } = score;
  const { stages } = real;
  const lines = [
    '',
    `■ ${SAMPLE_TEXT[sample]}`,
    `ラベルあり ${score.labelled}件（うち計画にない ${score.notInPlan}件）、ラベルなし ${score.unlabelled}件`,
    `※ 「unclear」で、計画が外すもの: ${unclear.removed}件（unclear は全部で${unclear.total}件）${unclear.removed > 0 ? '。1件ずつ見直す' : ''}`,
    // Chosen by the very signal that keeps them, so a rate would say nothing.
    sample === 'overlap'
      ? `本当のコラボを消す件数: ${real.lost}件（この見本からは割合を出さない）`
      : lossLine(sample, real),
    `本当のコラボ（計画にあるもの）: ${real.total}件`,
    `  説明文の規則か Gemini まで進んだ: ${stages.rules}件（うち消す ${real.rulesLost}件）`,
    `  題名に本人の名前があって残る: ${stages['title-name']}件`,
    `  題名のほかの言葉や名前で残る: ${stages.title}件`,
    `  本人かほかの同期の動画から残る: ${stages.overlap}件`,
    `  動画を調べられず残る: ${stages.unavailable}件`,
    ...(stages.other > 0
      ? [
          `  そのほか（規則を使っていない）: ${stages.other}件（うち消す ${real.lost - real.rulesLost}件）`,
        ]
      : []),
    `誤り（計画にあるもの）: ${wrong.total}件。消す ${wrong.removed}件、残る ${wrong.left}件`,
  ];
  if (sample !== 'random' || before.entries === 0) return lines;
  const share = (part: { wrong: number; entries: number }): string =>
    part.entries === 0
      ? '残る件なし'
      : `${percent(part.wrong / part.entries)}（${part.wrong}/${part.entries}）`;
  return [
    ...lines,
    `誤りの割合: 直す前 ${share(before)} → 直したあと ${share(after)}` +
      (after.missing > 0 ? `。計画にない${after.missing}件は、変わらないものとして数えた` : ''),
  ];
}

export const scoreReport = ({ samples, warnings }: Score): string[] => [
  ...warnings.map((text) => `※※ 注意: ${text}`),
  ...(samples.length === 0 ? ['見本に1件も入っていない'] : samples.flatMap(sampleReport)),
];
