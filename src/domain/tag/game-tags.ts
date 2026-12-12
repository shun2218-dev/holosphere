/**
 * Curated allowlist of **major game tags**, counted for the Nth-game milestone
 * (`scripts/_milestones.ts`) and never read as an event hashtag
 * (`collab/collab-sessions.ts`), in their canonical (post-`normalize-tags`) spelling. Deliberately a *closed* allowlist
 * (spec §3.6's "small curated, defensible set"): it excludes the generic `game`
 * category tag and every non-game tag (talent names, events, songs, stream types),
 * so a milestone can never read "100th <talent-name> stream". Membership is tested
 * after NFKC normalization and the curated synonym seed (`normalizeTag` in
 * `scripts/_milestones.ts`, #383).
 *
 * Scope note: Japanese-script variants (e.g. "スプラトゥーン3" vs the canonical
 * "Splatoon 3") are intentionally *not* listed — folding spelling variants is the synonym
 * seed's job (`ingestion/tags.ts`), not this list's. Labels therefore follow the canonical
 * English tag.
 */
export const MAJOR_GAME_TAGS: ReadonlySet<string> = new Set(
  [
    'Minecraft',
    'Apex Legends',
    'Mario Kart 8 Deluxe',
    'Mario Kart',
    'ARK: Survival Evolved',
    'ARK',
    'RUST',
    'ELDEN RING',
    'Street Fighter 6',
    'Among Us',
    'Splatoon 3',
    'Splatoon 2',
    'Monster Hunter Rise',
    'Monster Hunter Wilds',
    'Monster Hunter: World',
    'Monster Hunter Rise: Sunbreak',
    'HoloCure',
    'Grand Theft Auto',
    'Grand Theft Auto V',
    'VALORANT',
    'R.E.P.O.',
    'Phasmophobia',
    '7 Days to Die',
    'Animal Crossing: New Horizons',
    'Fall Guys',
    'Getting Over It',
    'Palworld',
    'Dead by Daylight',
    'Lethal Company',
    'GeoGuessr',
    'Overwatch 2',
    'Stardew Valley',
    'Terraria',
    'Final Fantasy XIV',
    'Super Smash Bros. Ultimate',
  ].map((tag) => tag.normalize('NFKC')),
);

/**
 * Short spellings of games that titles use as hashtags (`#モンハン`, `#GTA`, `#スプラ`)
 * but that aren't canonical tags. Not counted for milestones; read only so collab
 * counting never takes a game for an event (`collab/collab-sessions.ts`). The full
 * names and the synonym seed's spellings are covered already.
 */
export const GAME_HASHTAG_SPELLINGS: readonly string[] = [
  'モンハン',
  'モンスターハンター',
  'mh',
  'mhw',
  'mhrise',
  'gta',
  'gta5',
  'gtav',
  'スプラ',
  'スプラトゥーン',
  'splatoon',
  'ポケモン',
  'pokemon',
  'スマブラ',
  'あつ森',
  'ark',
  'apex',
  'valorant',
  'ヴァロ',
  'ストグラ',
  'amongus',
  'among us',
  '7dtd',
  'リーサルカンパニー',
  'lethalcompany',
  'エルデンリング',
  'パルワールド',
  'holocure',
];
