# HoloSphere

ホロライブの歌、タレント、ライブを探せるサイトです。**非公式のファンサイトです。**
カバー株式会社とホロライブプロダクションとは関係ありません。サイトは、GitHub の
このリポジトリの About にあるリンクから開けます。

## 見られるもの

- **曲** — 歌ってみたとオリジナル曲の検索、1つの曲のすべての動画、再生数が伸びている曲
- **タレント** — 名簿、1人ずつのページ、よく一緒に配信する人、全体の最近の動き
- **ライブ** — これからの公演と過去の公演の日程、出演者、セットリスト
- **タグ** — ゲームや話題ごとの配信
- **ブランチ** — JP、EN、ID それぞれのメンバーと配信量

ページごとの説明は [`docs/PAGES.md`](docs/PAGES.md) にあります。

## 使っている技術

Next.js 16（App Router + Cache Components）、React 19、Tailwind CSS v4、
Postgres（Neon）+ Drizzle ORM、TypeScript。

| フォルダー | 中身 |
| --- | --- |
| `src/app/` | ページと API |
| `src/components/` | 画面の部品と、その Storybook |
| `src/domain/` | 集計などの計算 |
| `src/db/`、`drizzle/` | データベースの読み書き、スキーマ、マイグレーション |
| `src/data/` | 手で管理するデータ（名簿、ライブなど） |
| `src/ingestion/`、`src/scripts/` | YouTube からの取り込み、運用のスクリプト |
| `infra/aws/`、`.github/workflows/` | 定期実行のジョブと CI |

## 始め方

Node.js 24（CI と同じ）と Docker を使います。

1. パッケージを入れ、push を守るフックを設定します。

   ```bash
   npm install
   bash scripts/setup-hooks.sh   # sets core.hooksPath=.githooks
   ```

2. `.env.local` を作ります。これはローカルのコンテナ用の値です。

   ```bash
   POSTGRES_URL=postgres://postgres:postgres@localhost:5432/holosphere
   INGEST_API_KEY=replace-with-a-long-random-secret
   ```

3. データベースを用意して、起動します。

   ```bash
   docker compose up -d     # start Postgres (:5432) and n8n (:5678)
   npm run db:migrate       # apply the schema
   npm run db:seed          # wipe the local data, then load the sample data
   npm run dev
   ```

http://localhost:3000 で開けます。サンプルのデータは少ないので、空の欄があります。
止め方や、集計の欄を埋める方法は
[開発ガイド](docs/DEVELOPMENT.md#ローカルのデータベースと開発)にあります。

## よく使うコマンド

| コマンド | すること |
| --- | --- |
| `npm run dev` | 開発用サーバー |
| `npm run storybook` | Storybook（:6006） |
| `npm run lint` | Lint と整形の確認 |
| `npm run lint:fix` | Lint と整形を直す |
| `npx tsc --noEmit` | 型チェック |
| `npm test` | ユニットとコンポーネントのテスト |
| `npm run test:stories` | ストーリーのテスト |
| `npm run test:e2e` | E2E テスト |

残りは[開発ガイド](docs/DEVELOPMENT.md#スクリプト)にあります。

## 変更の進め方

- `main` と `develop` に直接 push しません。
- Issue を作り、`develop` から分けたブランチで直し、`develop` への PR を出します。
- 手順とリリースのしかたは [`docs/WORKFLOW_RULES.md`](docs/WORKFLOW_RULES.md) に従います。

## ドキュメントの地図

**開発する人**

- [`DEVELOPMENT.md`](docs/DEVELOPMENT.md) — コードの構成、コマンド、ローカルの環境、CI
- [`PAGES.md`](docs/PAGES.md) — 各ページの内容と、読むデータ
- [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) — 全体の設計、キャッシュ、性能
- [`WORKFLOW_RULES.md`](docs/WORKFLOW_RULES.md) — Issue からリリースまでの決まり
- [`YOUTUBE_API_RULES.md`](docs/YOUTUBE_API_RULES.md) — YouTube API を使うときの決まり
- [`AI_ROLES_PLAYBOOK.md`](docs/AI_ROLES_PLAYBOOK.md) — AI の役割分担
- [`CHANGELOG.md`](CHANGELOG.md) — 版ごとの変更

**画面を作る人**

- [`OOUI_MODEL.md`](docs/OOUI_MODEL.md) — オブジェクト、URL、用語の基準
- [`UI_SPEC.md`](docs/UI_SPEC.md) — 画面と見た目の仕様
- [`UX_STRATEGY.md`](docs/UX_STRATEGY.md) — 使う人の像と、大事にすること
- [`visualizations.md`](docs/visualizations.md) — コラボの画面の仕様

**運用する人**

- [`DATA_OPERATIONS.md`](docs/DATA_OPERATIONS.md) — 取り込み、失敗した動画、監視、セットリストの確認
- [`ROSTER_SYNC.md`](docs/ROSTER_SYNC.md) — データベースのタレントの更新
- [`AWS_SCHEDULED_JOBS.md`](docs/AWS_SCHEDULED_JOBS.md) — 定期実行のジョブの今の状態と手順

**設計と検討の記録**（今の動きと違うことがあります）

- [`incremental-ingestion-design.md`](docs/incremental-ingestion-design.md) — 差分取り込みの設計
- [`YOUTUBE_ANALYTICS_SPEC.md`](docs/YOUTUBE_ANALYTICS_SPEC.md) — 数字を集める仕組みの設計。タレントを順位で比べない決まりは今も使う
- [`planning/`](docs/planning/)、[`spikes/`](docs/spikes/) — 過去の検討の記録
