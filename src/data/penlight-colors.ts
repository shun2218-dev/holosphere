/** The official colour names, in the order of the dictionaries. */
export const PENLIGHT_COLORS = [
  'RED',
  'BLUE',
  'WHITE',
  'ORANGE',
  'GREEN',
  'PURPLE',
  'PINK',
  'YELLOW',
  'LIGHT GREEN',
  'LIGHT BLUE',
  'LIGHT PINK',
  'VIOLET',
] as const;

export type PenlightColor = (typeof PENLIGHT_COLORS)[number];

/** The page with each hololive fes.'s official list, which is an image. Newest first. */
export const PENLIGHT_SOURCES = {
  '7th': 'https://hololivesuperexpo.hololivepro.com/2026/fes/cast',
  '6th': 'https://hololivesuperexpo2025.hololivepro.com/fes/cast',
  '5th': 'https://hololivesuperexpo2024.hololivepro.com/fes/cast',
} as const;

export type PenlightFes = keyof typeof PENLIGHT_SOURCES;

export interface PenlightEntry {
  /** `talents.id`. */
  talentId: string;
  color: PenlightColor;
  /** The newest fes. whose official list has them. */
  fes: PenlightFes;
}

/** The day every entry was last checked against the official lists. */
export const PENLIGHT_COLORS_REVIEWED_ON = '2026-12-02';

/**
 * Each talent's colour in the newest official hololive fes. list that has them. It
 * isn't always their current colour, so always show `fes` with it. If no list has
 * someone, leave them out. How to update this is in `docs/UI_SPEC.md` §1.3.
 */
export const PENLIGHT_ENTRIES: readonly PenlightEntry[] = [
  // In the order of the 7th fes. list.
  { talentId: 'sora', color: 'BLUE', fes: '7th' },
  { talentId: 'roboco', color: 'PINK', fes: '7th' },
  { talentId: 'azki', color: 'PINK', fes: '7th' },
  { talentId: 'miko', color: 'LIGHT PINK', fes: '7th' },
  { talentId: 'hoshimachi-suisei', color: 'BLUE', fes: '7th' },
  { talentId: 'aki-rosenthal', color: 'LIGHT GREEN', fes: '7th' },
  { talentId: 'fubuki', color: 'WHITE', fes: '7th' },
  { talentId: 'natsuiro-matsuri', color: 'ORANGE', fes: '7th' },
  { talentId: 'nakiri-ayame', color: 'RED', fes: '7th' },
  { talentId: 'yuzuki-choco', color: 'PINK', fes: '7th' },
  { talentId: 'oozora-subaru', color: 'YELLOW', fes: '7th' },
  { talentId: 'mio', color: 'GREEN', fes: '7th' },
  { talentId: 'nekomata-okayu', color: 'PURPLE', fes: '7th' },
  { talentId: 'pekora', color: 'LIGHT BLUE', fes: '7th' },
  { talentId: 'flare', color: 'ORANGE', fes: '7th' },
  { talentId: 'noel', color: 'WHITE', fes: '7th' },
  { talentId: 'marine', color: 'RED', fes: '7th' },
  { talentId: 'watame', color: 'YELLOW', fes: '7th' },
  { talentId: 'towa', color: 'VIOLET', fes: '7th' },
  { talentId: 'himemori-luna', color: 'LIGHT PINK', fes: '7th' },
  { talentId: 'lamy', color: 'LIGHT BLUE', fes: '7th' },
  { talentId: 'momosuzu-nene', color: 'ORANGE', fes: '7th' },
  { talentId: 'botan', color: 'WHITE', fes: '7th' },
  { talentId: 'omaru-polka', color: 'RED', fes: '7th' },
  { talentId: 'laplus', color: 'PURPLE', fes: '7th' },
  { talentId: 'takane-lui', color: 'RED', fes: '7th' },
  { talentId: 'hakui-koyori', color: 'LIGHT PINK', fes: '7th' },
  { talentId: 'kazama-iroha', color: 'LIGHT GREEN', fes: '7th' },
  { talentId: 'ayunda-risu', color: 'LIGHT PINK', fes: '7th' },
  { talentId: 'moona-hoshinova', color: 'PURPLE', fes: '7th' },
  { talentId: 'airani-iofifteen', color: 'GREEN', fes: '7th' },
  { talentId: 'kureiji-ollie', color: 'RED', fes: '7th' },
  { talentId: 'anya-melfissa', color: 'YELLOW', fes: '7th' },
  { talentId: 'pavolia-reine', color: 'BLUE', fes: '7th' },
  { talentId: 'vestia-zeta', color: 'WHITE', fes: '7th' },
  { talentId: 'kaela-kovalskia', color: 'RED', fes: '7th' },
  { talentId: 'kobo-kanaeru', color: 'LIGHT BLUE', fes: '7th' },
  { talentId: 'mori-calliope', color: 'LIGHT PINK', fes: '7th' },
  { talentId: 'takanashi-kiara', color: 'ORANGE', fes: '7th' },
  { talentId: 'ninomae-inanis', color: 'VIOLET', fes: '7th' },
  { talentId: 'irys', color: 'PINK', fes: '7th' },
  { talentId: 'ouro-kronii', color: 'BLUE', fes: '7th' },
  { talentId: 'hakos-baelz', color: 'RED', fes: '7th' },
  { talentId: 'shiori-novella', color: 'WHITE', fes: '7th' },
  { talentId: 'koseki-bijou', color: 'PURPLE', fes: '7th' },
  { talentId: 'nerissa-ravencroft', color: 'BLUE', fes: '7th' },
  { talentId: 'fuwawa-abyssgard', color: 'LIGHT BLUE', fes: '7th' },
  { talentId: 'mococo-abyssgard', color: 'LIGHT PINK', fes: '7th' },
  { talentId: 'elizabeth-rose-bloodflame', color: 'RED', fes: '7th' },
  { talentId: 'gigi-murin', color: 'ORANGE', fes: '7th' },
  { talentId: 'cecilia-immergreen', color: 'GREEN', fes: '7th' },
  { talentId: 'raora-panthera', color: 'PINK', fes: '7th' },
  { talentId: 'otonose-kanade', color: 'YELLOW', fes: '7th' },
  { talentId: 'ichijou-ririka', color: 'PINK', fes: '7th' },
  { talentId: 'juufuutei-raden', color: 'GREEN', fes: '7th' },
  { talentId: 'todoroki-hajime', color: 'PURPLE', fes: '7th' },
  { talentId: 'isaki-riona', color: 'PINK', fes: '7th' },
  { talentId: 'koganei-niko', color: 'RED', fes: '7th' },
  { talentId: 'mizumiya-su', color: 'LIGHT BLUE', fes: '7th' },
  { talentId: 'rindo-chihaya', color: 'LIGHT GREEN', fes: '7th' },
  { talentId: 'kikirara-vivi', color: 'LIGHT PINK', fes: '7th' },

  // Not in the 7th. In the order of the 6th fes. list.
  { talentId: 'akai-haato', color: 'RED', fes: '6th' },
  { talentId: 'murasaki-shion', color: 'PURPLE', fes: '6th' },
  { talentId: 'korone', color: 'YELLOW', fes: '6th' },
  { talentId: 'kanata', color: 'LIGHT BLUE', fes: '6th' },
  { talentId: 'gawr-gura', color: 'BLUE', fes: '6th' },
  { talentId: 'nanashi-mumei', color: 'LIGHT GREEN', fes: '6th' },
  { talentId: 'hiodoshi-ao', color: 'BLUE', fes: '6th' },

  // Not in the 7th or 6th. In the order of the 5th fes. list.
  { talentId: 'minato-aqua', color: 'LIGHT PINK', fes: '5th' },
  { talentId: 'sakamata-chloe', color: 'RED', fes: '5th' },
  { talentId: 'watson-amelia', color: 'YELLOW', fes: '5th' },
  { talentId: 'ceres-fauna', color: 'LIGHT GREEN', fes: '5th' },
];

/** Null when no official list has them. */
export function findPenlight(talentId: string): PenlightEntry | null {
  return PENLIGHT_ENTRIES.find((entry) => entry.talentId === talentId) ?? null;
}
