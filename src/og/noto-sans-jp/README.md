# Noto Sans JP

The font of the song card (`/api/og/song`) and the milestone card (`/api/og/milestone`), read by `src/og/fonts.ts`.

**Noto Sans JP** (Copyright 2014-2021 Adobe, with Reserved Font Name 'Source'), weights Regular and Bold, version 2.004, as Google Fonts serves it. The files are whole and unmodified: these cards draw song titles and talent names from the URL, so they can't be subset to fixed words like the root card's font (`src/og/card-fonts/`).

The licence is the SIL Open Font License 1.1, in `OFL.txt`. `scripts/brand/fetch-og-fonts.ts` downloads the files again.
