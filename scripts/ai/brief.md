HoloSphere is a Next.js 16 (Cache Components) + Drizzle/Postgres fan site for hololive: a music catalog (covers, originals, song hubs) plus per-talent activity data, in Japanese and English.
Next.js 16 differs from older versions: check node_modules/next/dist/docs when it exists, otherwise say what you could not verify.
Hard rules: never call the YouTube API on the request path, never call search.list, never rank talents against each other (docs/OOUI_MODEL.md section 6). Rank songs, not people.
Large files (CHANGELOG.md, drizzle/, *.log, tag-repair-*.txt, src/data/hololive.ts): read with grep. Never touch the production database, .env files or drizzle/ migrations.
The README lists every document in docs/ with one line each.
