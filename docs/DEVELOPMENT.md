# 開発ガイド

## アーキテクチャ

基本の決まりは、**ドメインロジック**と**表示**をはっきり分けることです。

| 層 | 場所 | 役割 | テスト |
| --- | --- | --- | --- |
| ドメイン | `src/domain/` | フレームワークに依存しない、純粋な集計と幾何計算（React も DOM も使わない） | Vitest（`unit`、jsdom） |
| データ（フィクスチャ） | `src/data/` | 基準となるサンプルデータ。DB のシード、テスト、Storybook に使う | — |
| 永続化 | `src/db/` | Drizzle のスキーマと、Postgres の行をドメインモデルに変換するキャッシュ付き（`use cache`）の読み込み | Vitest（DB はモック） |
| コンポーネント | `src/components/` | ドメインの出力を描く、薄くアクセシブルな SVG/DOM | Vitest RTL + Storybook の play テスト |
| ページ | `src/app/` | サーバーで組み立てるダッシュボード（Postgres から読む非同期 RSC） | Playwright E2E |

`src/domain/` は、各ビルダーが表す**オブジェクト**ごとに分けています
（`talent/`、`song/`、`video/`、`branch/`、`tag/`）。オブジェクトではなく、
*関係、時系列、幾何*を表すモジュールはルートに置きます。
[`docs/OOUI_MODEL.md`](./OOUI_MODEL.md) の §7 を見てください。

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

幾何計算と集計はすべて純粋で、毎回同じ結果になります。そのため、壊れやすい
スナップショットに頼らず、ユニットテストで細かく確かめられます。

## スクリプト

```bash
npm run dev            # Next dev server
npm run build          # Production build
npm test               # Unit + component tests (Vitest, jsdom)
npm run test:stories   # Storybook story interaction tests (browser)
npm run test:all       # Both Vitest projects
npm run coverage       # Unit coverage
npm run test:e2e       # Playwright E2E (builds + serves on :3100)
npm run lint           # Biome lint + format check (CI gate)
npm run lint:fix       # Biome: apply safe fixes + organize imports
npm run format         # Biome: format in place
npm run storybook      # Storybook dev server on :6006
npm run db:generate    # Generate a Drizzle migration from the schema
npm run db:migrate     # Apply migrations
npm run db:seed        # Seed the DB from the fixture
```

`npm install` / `npm ci`（と、`prebuild` を通して `npm run build`）は
`scripts/patch-next-chunk-size.mjs` を実行します。このスクリプトは、Next の app-page
ランタイムの中にある React Fizz の既定の `progressiveChunkSize` を 1 MiB に上げます。
これがないと、12,800 バイトを超えるプリレンダーのシェルで、PPR の再開時に `S:n` の ID が
重なります。その結果、内容が2回出たり、JavaScript なしでは隠れたままになったりします
（#459）。Next 16.5.3 では ID は重なりませんが、ナビが隠れたままになるので、まだ必要です。
パターンがファイルごとにちょうど1回見つからないと、インストールが失敗します
（Next を上げたあとなど）。そのときは、新しい Next でこの不具合がまだあるかを確かめてから、
スクリプトを直してください。

## Lint と整形

Lint と整形には [Biome](https://biomejs.dev) を使います（設定は
[`biome.json`](../biome.json)）。CI では型チェックの前に `npm run lint` が動きます。
対象は `src/`、`e2e/`、`.storybook/` と、ルートの設定ファイルです。設定はこの
リポジトリの書き方（シングルクォート、セミコロン、2スペース、末尾のカンマ）に
合わせています。

推奨ルールのうち、2つはわざと無効にしています。

- `style/noNonNullAssertion` — ここでは、管理された non-null アサーションは普通の
  書き方です（例: 同じスコープで `set` した直後の `Map` の値を読むとき）。
- `a11y/useSemanticElements` — `<svg>`/`<g>` の ARIA ロールを指摘しますが、手書きの
  SVG のグラフではそれが正しい書き方です。グラフは `role="img"` + `aria-label` と、
  見た目には隠したデータの `<table>` でアクセシブルにしています。

## ローカルのデータベースと開発

本番は **Vercel Postgres** を使います。ローカルの開発では、[`compose.yaml`](../compose.yaml)
が2つのコンテナを用意します。**Postgres** のデータベースと、取り込みの流れに使う
セルフホストの **n8n** です。`docker compose up -d` 1回で両方が起動します。

```bash
docker compose up -d     # start Postgres (:5432) and n8n (:5678)
npm run db:migrate       # apply the schema
npm run db:seed          # load the fixture (78 talents / 15 streams)
npm run dev
```

起動すると、n8n には **http://localhost:5678** で入れます。[取り込み用 webhook](./DATA_OPERATIONS.md#取り込み用-webhook) に
POST するワークフローを、ここで作って動かします。ワークフローのデータは名前付き
ボリューム `n8n_data` に保存され、コンテナを再起動しても残ります。

接続文字列と取り込み用のシークレットを書いた `.env.local` を作ります。

```bash
POSTGRES_URL=postgres://postgres:postgres@localhost:5432/holosphere
INGEST_API_KEY=replace-with-a-long-random-secret
```

止めるときは `docker compose down` です（データは名前付きボリュームに残ります。
`-v` を付けると消えます。このとき、Postgres のデータと保存した n8n のワークフローの
**両方**が消えます）。Vercel では `@vercel/postgres` のサーバーレスドライバーを使い、
ローカルと CI では TCP で `node-postgres` を使います。どちらも同じ `POSTGRES_URL` に
つなぎます。

[`vercel.json`](../vercel.json) は、関数を本番のデータベースと同じシンガポール
（`sin1`）のリージョンで動かします。データベースを移すときは、これも変えてください。
Hobby プランで使えるリージョンは1つだけです。

## ブランチと CI

**`main` と `develop` への直接の push は禁止です。** 変更はすべて、レビューした
プルリクエストで入れます。

> GitHub は、管理者も含めて、両方のブランチを保護しています。変更には、`verify` の
> チェックが通った PR が必要です。承認は要りません。force push と削除はできません。
> リポジトリで管理している `pre-push` フックも、直接の push を手元で止めます。
> クローンしたら、次を実行してください。
>
> ```bash
> bash scripts/setup-hooks.sh   # sets core.hooksPath=.githooks
> ```

流れ: `feature/*`、`fix/*`、`chore/*` のブランチ → `develop` への PR → レビュー →
マージ（[`docs/WORKFLOW_RULES.md`](./WORKFLOW_RULES.md)）。

CI（`.github/workflows/ci.yml`）は、`main` か `develop` への PR ごとに、lint、型チェック、
ユニットとコンポーネントのテスト、テスト用データベースでのマイグレーション、シード、
集計のジョブ、Storybook のストーリーのテスト、本番ビルド、Playwright E2E を実行します。
