# 開発ガイド

## アーキテクチャ

基本の決まりは、**ドメインロジック**と**表示**をはっきり分けることです。

- **ドメイン**（`src/domain/`）— フレームワークに依存しない、純粋な集計と幾何計算（React も DOM も使わない）。テストは Vitest（`unit`、jsdom）
- **データ**（`src/data/`）— 手で管理するデータ（名簿、ライブ、セットリスト、写真など）と、シード、テスト、Storybook に使うサンプルの配信。テストは Vitest
- **永続化**（`src/db/`）— Drizzle のスキーマと、Postgres の行をドメインモデルに変換するキャッシュ付き（`use cache`）の読み込み。テストは Vitest（DB はモック）
- **コンポーネント**（`src/components/`）— ドメインの出力を描く、薄くアクセシブルな SVG/DOM。テストは Vitest RTL + Storybook の play テスト
- **ページ**（`src/app/`）— サーバーで組み立てるダッシュボード（Postgres から読む非同期 RSC）。テストは Playwright E2E

`src/domain/` は、各ビルダーが表す**オブジェクト**ごとに分けています（`talent/`、`song/`、`video/`、`branch/`、`tag/`、`live/`）。コラボという*関係*は `collab/`、ページの短いまとめの文は `summary/`、画面に渡す形は `view/` です。ほかの*関係と時系列*のモジュールはルートに置きます。[`docs/OOUI_MODEL.md`](./OOUI_MODEL.md) の §7 を見てください。

主なドメインモジュール:

- `graph-build.ts` — `buildCollaborationGraph(talents, streams)` → 向きのない重み付きグラフ。
- `collab/collab-suggestions.ts` — 誰も選んでいないときに出す、この30日でコラボが多い8人（#491）。
- `collab/ego-map.ts` — `buildEgoMap` → 1人のタレントの相手を、その周りに並べる（#418）。
- `collab/collab-share.ts` — `buildCollabShare` → 年ごとのコラボ配信の割合。
- `heatmap.ts` — `buildActivityHeatmap` → 曜日 × 時間帯の表（日本時間）。
- `branch/branch-matrix.ts` — `buildBranchMatrixByYear` → ブランチ間のコラボの表。
- `talent/leaderboard.ts` — `buildAirtimeLeaderboard` → ホストした配信時間でタレントを並べる。
- `talent/calendar.ts` — `buildCelebrationCalendar` → 近づいている誕生日とデビュー記念日。
- `talent/talent-theme.ts` — `talentTheme` → タレントのページの色。読みやすいコントラストにする。
- `talent/direction.ts` — `buildDirection` → タレント自身の動画で、種類ごとの年ごとの割合。
- `talent/music-highlights.ts` — `buildMusicHighlights` → タレントのページに出す曲と画像。

幾何計算と集計はすべて純粋で、毎回同じ結果になります。そのため、壊れやすいスナップショットに頼らず、ユニットテストで細かく確かめられます。

## スクリプト

```bash
npm run dev              # Next dev server
npm run build            # Production build
npm start                # Serve the production build
npm run start:local      # The same, with VERCEL unset (uses the TCP database driver)
npm test                 # Unit + component tests (Vitest, jsdom)
npm run test:stories     # Storybook story interaction tests (browser)
npm run test:watch       # Unit + component tests, watching for changes
npm run test:all         # Both Vitest projects
npm run coverage         # Unit coverage
npm run test:e2e         # Playwright E2E (builds + serves on :3100)
npm run lint             # Biome lint + format check (CI gate)
npm run lint:fix         # Biome: apply safe fixes + organize imports
npm run format           # Biome: format in place
npm run storybook        # Storybook dev server on :6006
npm run build-storybook  # Build Storybook
npm run db:generate      # Generate a Drizzle migration from the schema
npm run db:migrate       # Apply migrations
npm run db:migrate:prod  # Migrate production (see below)
npm run db:push          # Push the schema to the DB without a migration
npm run db:seed          # Wipe the local DB, then seed it from the fixture
```

`npm run db:migrate:prod` は本番のデータベースに書き込みます。リリースのときだけ、毎回オーナーの承認をもらってから、[`WORKFLOW_RULES.md`](./WORKFLOW_RULES.md) §3.5 の手順で実行してください。

`npm install` / `npm ci`（と、`prebuild` を通して `npm run build`）は `scripts/patch-next-chunk-size.mjs` を実行します。このスクリプトは、Next の app-page ランタイムの中にある React Fizz の既定の `progressiveChunkSize` を 1 MiB に上げます。これがないと、12,800 バイトを超えるプリレンダーのシェルで、PPR の再開時に `S:n` の ID が重なります。その結果、内容が2回出たり、JavaScript なしでは隠れたままになったりします（#459）。Next 16.5.3 では ID は重なりませんが、ナビが隠れたままになるので、まだ必要です。パターンがファイルごとにちょうど1回見つからないと、インストールが失敗します（Next を上げたあとなど）。そのときは、新しい Next でこの不具合がまだあるかを確かめてから、スクリプトを直してください。

## Lint と整形

Lint と整形には [Biome](https://biomejs.dev) を使います（設定は [`biome.json`](../biome.json)）。CI では型チェックの前に `npm run lint` が動きます。対象は `src/`、`e2e/`、`.storybook/`、`scripts/` の一部、ルートの設定ファイルです。設定はこのリポジトリの書き方（シングルクォート、セミコロン、2スペース、末尾のカンマ）に合わせています。

推奨ルールのうち、2つはわざと無効にしています。

- `style/noNonNullAssertion` — ここでは、管理された non-null アサーションは普通の書き方です（例: 同じスコープで `set` した直後の `Map` の値を読むとき）。
- `a11y/useSemanticElements` — `<svg>`/`<g>` の ARIA ロールを指摘しますが、手書きの SVG のグラフではそれが正しい書き方です。グラフは `role="img"` + `aria-label` と、見た目には隠したデータの `<table>` でアクセシブルにしています。

## ローカルのデータベースと開発

起動の手順と `.env.local` の中身は [README](../README.md#始め方) にあります。本番のデータベースは Neon の Postgres です。ローカルでは、[`compose.yaml`](../compose.yaml) が2つのコンテナを用意します。**Postgres** のデータベースと、取り込みの流れに使うセルフホストの **n8n** です。

n8n には **http://localhost:5678** で入れます。[取り込み用 webhook](./DATA_OPERATIONS.md#取り込み用-webhook) に POST するワークフローを、ここで作って動かします。ワークフローのデータは名前付きボリューム `n8n_data` に保存され、コンテナを再起動しても残ります。

毎晩のジョブが作る表は、シードのあとも空です。集計の欄を埋めるときは、次を実行します（`.env.local` のデータベースに書き込みます）。

```bash
npx tsx src/scripts/refresh-analytics.ts
```

止めるときは `docker compose down` です（データは名前付きボリュームに残ります。`-v` を付けると消えます。このとき、Postgres のデータと保存した n8n のワークフローの**両方**が消えます）。Vercel では `@vercel/postgres` のサーバーレスドライバーを使い、ローカルと CI では TCP で `node-postgres` を使います。どちらも `POSTGRES_URL` につなぎます。

[`vercel.json`](../vercel.json) は、関数を本番のデータベースと同じシンガポール（`sin1`）のリージョンで動かします。データベースを移すときは、これも変えてください。Hobby プランで使えるリージョンは1つだけです。

## ブランチと CI

GitHub は、管理者も含めて、`main` と `develop` を保護しています。変更には、`verify` のチェックが通った PR が必要です。承認は要りません。force push と削除はできません。リポジトリで管理している `pre-push` フック（[README](../README.md#始め方) の手順1で設定）も、直接の push を手元で止めます。PR の進め方は [`WORKFLOW_RULES.md`](./WORKFLOW_RULES.md) にあります。

CI（`.github/workflows/ci.yml`）は、`main` か `develop` への PR とマージごとに、lint、型チェック、ユニットとコンポーネントのテスト、テスト用データベースでのマイグレーション、シード、集計のジョブ、Storybook のストーリーのテスト、本番ビルド、Playwright E2E を実行します。次の3つは同時に動き、`verify` が全部の合格を確かめます（#672）。

- `static`：lint、型チェック、ユニットとコンポーネントのテスト
- `stories`：Storybook のストーリーのテスト
- `e2e`：データベース、本番ビルド、Playwright E2E。3つに分けて動かす

すでに CI が通ったものとファイルがすべて同じなら、テストを省いて合格にします（`scripts/ci/verified-tree.mjs`）。マージした後や、リリースを `develop` に戻すときがこれに当たります。使うのは、CI の仕組み（`ci.yml` と `scripts/ci/`）が今と同じコミットの記録だけです。記録は3日で消えます。同じファイルでもう一度全部動かしたいときは、GitHub の「Re-run all jobs」を使います。ジョブを足したら、`verify` の `needs` にも足してください。
