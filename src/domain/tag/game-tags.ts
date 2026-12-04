/**
 * Curated allowlist of **major game tags**, counted for the Nth-game milestone
 * (`scripts/_milestones.ts`) and never read as an event hashtag
 * (`collab/collab-sessions.ts`), in their canonical (post-`normalize-tags`) spelling. Deliberately a *closed* allowlist
 * (spec §3.6's "small curated, defensible set"): it excludes the generic `game`
 * category tag and every non-game tag (talent names, events, songs, stream types),
 * so a milestone can never read "100th <talent-name> stream". Membership is tested
 * after NFKC normalization (`normalizeTag` in `scripts/_milestones.ts`).
 *
 * Scope note: Japanese-script variants that slipped tag normalization (e.g.
 * "スプラトゥーン3" vs the canonical "Splatoon 3") are intentionally *not* listed —
 * folding spelling variants is `normalize-tags.ts`'s job, not this feature's. Labels
 * therefore follow the canonical English tag.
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
