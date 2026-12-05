export interface EndedActivity {
  /** `talents.id`. */
  talentId: string;
  /** The last day in the Japanese announcement (`YYYY-MM-DD`). */
  endedOn: string;
  /** The official announcement that gives that day. */
  source: string;
}

/** The day everyone in the roster was last checked against official sources. */
export const ENDED_ACTIVITIES_REVIEWED_ON = '2026-11-30';

/**
 * Who is in the last section of `/talents`: people who, by an official announcement,
 * have graduated (卒業) or ended their streaming activities (配信活動終了). COVER
 * calls the second one a form of the first, but these people are still affiliated:
 * https://note.cover-corp.com/n/ne3a8b7a553c0
 *
 * Who can be added is in `docs/UI_SPEC.md` §1.2. Never record a reason.
 */
export const ENDED_ACTIVITIES: readonly EndedActivity[] = [
  {
    talentId: 'minato-aqua',
    endedOn: '2024-08-28',
    source: 'https://shop.hololivepro.com/blogs/news/minatoaqua_notice',
  },
  {
    talentId: 'murasaki-shion',
    endedOn: '2025-04-26',
    source: 'https://shop.hololivepro.com/blogs/news/murasakishion_notice',
  },
  {
    talentId: 'kanata',
    endedOn: '2025-12-27',
    source: 'https://shop.hololivepro.com/blogs/news/amanekanata_notice',
  },
  {
    talentId: 'kiryu-coco',
    endedOn: '2021-07-01',
    source: 'https://cover-corp.com/news/detail/20210609a',
  },
  // 配信活動終了.
  {
    talentId: 'sakamata-chloe',
    endedOn: '2025-01-26',
    source: 'https://hololivepro.com/news/20241129-01-200/',
  },
  {
    talentId: 'hiodoshi-ao',
    endedOn: '2025-10-03',
    source: 'https://shop.hololivepro.com/blogs/news/hiodoshiao_notice',
  },
  {
    talentId: 'gawr-gura',
    endedOn: '2025-05-01',
    source: 'https://shop.hololivepro.com/blogs/news/gawrgura_notice',
  },
  // 配信活動終了. The English announcement says September 30.
  {
    talentId: 'watson-amelia',
    endedOn: '2024-10-01',
    source: 'https://hololivepro.com/news/20240920-01-183/',
  },
  {
    talentId: 'tsukumo-sana',
    endedOn: '2022-07-31',
    source:
      'https://shop.hololivepro.com/en/blogs/news/notice-regarding-the-graduation-of-tsukumo-sana-and-related-merchandise',
  },
  {
    talentId: 'ceres-fauna',
    endedOn: '2025-01-04',
    source: 'https://shop.hololivepro.com/blogs/news/ceresfauna_notice',
  },
  {
    talentId: 'nanashi-mumei',
    endedOn: '2025-04-28',
    source: 'https://shop.hololivepro.com/blogs/news/nanashimumei_notice',
  },
];

/**
 * The IDs in {@link ENDED_ACTIVITIES}. Everyone else counts as active: the roster's
 * branch counts (`branchCounts`, `buildBranchView`) count only active people, so a
 * branch tab, its heading and its branch page say the same number (#429).
 */
export const ENDED_IDS: ReadonlySet<string> = new Set(
  ENDED_ACTIVITIES.map((entry) => entry.talentId),
);
