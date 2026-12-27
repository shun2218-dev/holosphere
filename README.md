# HoloSphere

ホロライブ（VTuber）の歌とファン向けデータを検索できるガイドです。曲のページ、
タレントのページ、コラボの画面があります。コラボの画面では、1人のタレントを中心に、
よく一緒に配信する人を周りに並べます。ほかに、全体のつながりを表す**軌道マップ**、
ブランチをまたぐコラボ、年ごとのコラボの割合も見られます。

Next.js 16（App Router + Cache Components）、React 19、Tailwind CSS v4、
Vercel Postgres + Drizzle ORM、TypeScript で作っています。

> **可視化について知りたいときは** [`docs/visualizations.md`](docs/visualizations.md)
> を見てください。コラボのグラフと、コラボ画面のマップの開発者向け仕様です。
>
> **UI の構造について知りたいときは** [`docs/OOUI_MODEL.md`](docs/OOUI_MODEL.md)
> を見てください。プロダクトを作るオブジェクト、それぞれのビュー、そのつながり方を
> まとめています。

## アーキテクチャ

基本の決まりは、**ドメインロジック**と**表示**をはっきり分けることです。

| 層 | 場所 | 役割 | テスト |
| --- | --- | --- | --- |
| ドメイン | `src/domain/` | フレームワークに依存しない、純粋な集計と幾何計算（React も DOM も使わない） | Vitest（`unit`、jsdom） |
| データ（フィクスチャ） | `src/data/` | 基準となるサンプルデータ。DB のシード、テスト、Storybook に使う | — |
| 永続化 | `src/db/` | Drizzle のスキーマと、Postgres の行をドメインモデルに変換するキャッシュ付き（`use cache`）の読み込み。Server Action による更新 | Vitest（DB はモック） |
| コンポーネント | `src/components/` | ドメインの出力を描く、薄くアクセシブルな SVG/DOM | Vitest RTL + Storybook の play テスト |
| ページ | `src/app/` | サーバーで組み立てるダッシュボード（Postgres から読む非同期 RSC） | Playwright E2E |

`src/domain/` は、各ビルダーが表す**オブジェクト**ごとに分けています
（`talent/`、`song/`、`video/`、`branch/`、`tag/`）。オブジェクトではなく、
*関係、時系列、幾何*を表すモジュールはルートに置きます。
[`docs/OOUI_MODEL.md`](docs/OOUI_MODEL.md) の §7 を見てください。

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

サイトは、作業や可視化ではなく、**オブジェクト**（タレント、曲、動画、ブランチ、タグ）
を中心に組み立てています。[`docs/OOUI_MODEL.md`](docs/OOUI_MODEL.md) が基準です
（オブジェクト、ビューの表、ナビゲーションのつながり、用語）。見えるオブジェクトは
すべて開けること（わかっている例外は同じ文書の §4 にあります）、どのオブジェクトにも
正式な URL が1つあることが決まりです。ホーム（`/`）は検索が中心です。カタログに送る
検索欄、グループとその件数、歌ったり踊ったりしたタレントが一番多い曲、再生数が
伸びている曲があります。キャッシュされたクエリしか読まないので、ホームはプリレンダー
されたままです。

**タレント**

- `/talents` — 名簿の**一覧**です。タレントごとのアバターを、ブランチごとに並べます。
  名前の検索と、ブランチへのリンクがあります。卒業した人と活動を終えた人は、最後の
  1つのセクションにまとめます。アバターとそのセクションは、確認済みのリストから
  作ります（`docs/UI_SPEC.md` §1.2）。曲のカタログと同じく、URL だけが状態を持つので
  （`?q=` `?branch=`）、絞り込んだ一覧を共有できます。各セクションの中の順番は編集上の
  もの（ブランチ → 期 → デビュー → 名簿ファイル）で、数値の順ではありません。
- `/talents?view=collab` — 1人を中心にしたコラボの画面です（#418）。タレントを選ぶと
  （`?talent=`）、一緒に多く配信した人が近い順に出ます。マップの横に一覧もあります。
  誰も選ばないときは、名簿全体のグラフをブランチで絞り込んで出します。その下に、
  日本時間の年ごとのブランチ間の表（毎晩のスナップショット）と、年ごとのコラボ配信の
  割合があります。順位はタレントを選んだときだけ出ます。誰も選ばないときは、
  タレントをまたいだ順位はありません。
- `/talents?view=activity` — ホロライブ全体で起きていることを、1列で読める画面です
  （#419）。今週のお祝い、伸びている動画と再び見られている動画、節目が近い動画、
  1日ごとの全体の再生数の伸び、配信が始まる時間、全員の配信時間（開くまで閉じて
  います）があります。お祝いは名簿から作ります。ほかのセクションはすべて、
  **毎晩あらかじめ集計した表**を読みます。v1.19.0 から、この画面は元の `streams`
  テーブルを読みません。
- `/talents/[talentId]` — 1人のタレントのページで、その人の色で表示します。
  アートワークと次のお祝い、画面上部に固定される目次、（広い画面では）まとめの列が
  あります。続いて、再生数の多い曲と最近のオリジナル曲、週ごとに増えた再生数、
  伸びた動画、最近の動画、自分の年ごとの動画の種類の変化、ゲームと話題、一緒に配信
  するタレントがあります。まだ動画がないタレントは、そう書いた短いページになります。
- `/talents/[talentId]/with/[partnerId]` — 2人がどちらも出た配信です。件数（タレントの
  ページの「一緒に配信する人」と同じ数）、年ごとの配信数、一覧があります。一覧は、
  誰のチャンネルの配信かで絞り込めます。背景は2人の色のグラデーションです。
  移動元のページの人を先に表示します。正式な URL では ID を並べ替えます。
- `/talents/[talentId]/music` — そのタレントの曲です。件数、歌のあゆみ、タブ
  （歌 / 踊ってみた / Shorts / 歌枠）に分けた一覧があります。再生数で並べるときは、
  そのタレント自身の曲どうしだけで比べます（no-shaming の決まり）。

**ライブ**

- `/lives` — ソロライブ、fes.、グループの公演、ツアーの一覧です。「これから」を先頭に、
  年ごとに並べます。種類（`?kind=`）と出演者（`?talent=`）で絞り込めます。
  `?view=calendar` は、1年分のカレンダーです。
- `/lives/[slug]` — 1つのライブです。日程、会場、ゲスト、出演者、セットリスト、確認に
  使ったページがあります。データは `src/data/lives.ts` と `src/data/live-setlists.ts` に
  手で書き、データベースには入れません（曲のページへのリンクだけ、曲のカタログを読みます）。

**ブランチとタグ**

- `/branches/[branch]` — 1つのブランチです。メンバー（名簿の順で、タレントごとの
  数値はありません）と、ブランチ全体の配信量があります。ブランチの*コレクション*の
  画面は、わざと作っていません。ブランチは3つしかないからです。
- `/tags` — タグの概要です。反応の割合が高いタグ（それぞれのページへのリンク付き）と、
  配信の種類の割合の変化があります。
- `/tags/[tag]` — 1つのタグです。そのタグが付いた配信（新しい順）と、そのタグの配信を
  するタレント（名簿の順。タグのページはランキングではありません）があります。

表示方法が独自のルートになることはありません。`?view=` で選び、既定の表示は
コレクションの URL そのものになります。`/analytics`、`/orbit`、
`/music/talents/[id]` は v1.18.0 より前のルートで、今はオブジェクト中心の
アドレスへ **308 でリダイレクト**します（最後のものはクエリ文字列も引き継ぎます）。

すべての配信を読むのは、`/talents?view=collab`、`/tags/[tag]`、`/branches/[branch]`
だけです（`getStreams()`、1時間ごとの `use cache`）。ブランチのページはプリレンダー
され、1時間ごとに更新されます。ほかの2つはリクエストごとに動きます。Vercel では
キャッシュがリクエストの間で残らないことが多いので、テーブル全体をまた読むことが
あります（[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §3.2）。タレントのページは、
タレントごとの読み込みと、キャッシュした名簿を使います。

**曲のページ**（`/music`）は、曲とその動画を扱います。データベースしか読まないので、
**YouTube API の割り当てを使いません**。

- `getMusicCatalog()` は、すべての音楽動画をまとめて読む、キャッシュ付きの読み込みです。
  ホーム、`/music`、曲のページ、タレントの曲のページは、これをメモリ上で検索、絞り込み、
  グループ分けします（`src/domain/{video,song}/`）。
- `/music/songs` と、ホームの「すべての曲」の件数は、毎晩作る `music_songs` テーブルを
  読みます。そのため、新しい動画は次の実行まで反映されず、曲のページと数が違うことが
  あります。別の表記で保存された行だけは、カタログの内容に置き換えます。`/music` の
  「歌い継がれた曲」の表はカタログから作ります。
- `src/domain/song/song-tags.ts` は、タグがどの曲を指すかを決めます。ページと毎晩の
  ジョブは、別の表記のリストを渡します（`canonicalTagForSongKey`）。
- ホームと `/music` の伸びている曲の表は、毎晩作る `music_rankings` のスナップショットを
  読みます。`/music` を検索している間は、`/music` の「伸びている曲」と「歌い継がれた曲」の
  2つの表を出しません（ホームは検索の影響を受けません）。
- タレント自身のページの曲は、タレントごとの読み込み `getTalentMusic()` から来ます。

ページ:

- `/music` — 検索と絞り込みができるカタログです（種類 / ソロ・コラボ / ブランチ /
  Shorts / 歌枠）。検索すると、動画の上に一致する曲とタレントが出ます。URL だけが状態を
  持つので、検索と絞り込みにクライアントの JS は要りません（GET のフォームと `<Link>`
  のチップ）。どの表示も共有できます。
- `/music/songs` — **曲**のコレクションで、動画の多い順です。並べるのは*作品*で、人では
  ありません。ここでは歌った人の名前を出さず、並べもしません（曲のページは動画を投稿順に
  並べます）。
- `/music/songs/[songKey]` — 1つの曲の**すべての動画**です。曲名のタグでまとめ、投稿順に
  並べます（「再生数順」は選んだときだけで、ランキングにはしません）。種類で絞り込めます。
  Shorts と歌枠も含みます。古い `?shorts=` / `?karaoke=` のリンクは同じ意味のまま
  使えます。**踊ってみた**もその曲に含まれ、ここに専用のラベル付きで出ます。`/music` の
  一覧には出しません。あの一覧は*歌われた*曲を扱うからです。

タレント自身の曲の一覧は、タレントの側の `/talents/[talentId]/music` にあります。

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
[`biome.json`](biome.json)）。CI では型チェックの前に `npm run lint` が動きます。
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

本番は **Vercel Postgres** を使います。ローカルの開発では、[`compose.yaml`](compose.yaml)
が2つのコンテナを用意します。**Postgres** のデータベースと、取り込みの流れに使う
セルフホストの **n8n** です。`docker compose up -d` 1回で両方が起動します。

```bash
docker compose up -d     # start Postgres (:5432) and n8n (:5678)
npm run db:migrate       # apply the schema
npm run db:seed          # load the fixture (78 talents / 15 streams)
npm run dev
```

起動すると、n8n には **http://localhost:5678** で入れます。下の取り込み用 webhook に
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

### データベースのタレントを更新する

**サイトに出る名前と色は、`src/data/hololive.ts` ではなく、データベースのものです。**
このファイルの名前や色を変えてリリースしても、本番の名前や色は変わりません。
ファイルから来て、データベースを変えずにリリースと一緒に変わるのは2つだけです。
同じ日にデビューした人の並び順と、`/tags` が出さない名前のタグです。名前、色、
新しいタレントは、変更をマージしたあと、その変更を含むチェックアウトから
[`sync-roster.ts`](src/scripts/sync-roster.ts) を使って反映します。`--apply` を
付けない限り読むだけで、タレントを消すことはありません。本番では、最初の手順の前と、
`--apply` の前に、それぞれオーナーの承認をもらってください。

```bash
# 1. Show every difference. --remote is needed for any database that isn't local.
npx tsx src/scripts/sync-roster.ts --env .env.production --remote
# 2. Choose what to write. This shows the changes, a plan ID and the undo SQL.
npx tsx src/scripts/sync-roster.ts --env .env.production --remote --columns color
# 3. Check and save that output, then write exactly that plan.
npx tsx src/scripts/sync-roster.ts --env .env.production --remote --columns color \
  --apply --plan <id>
```

`--columns` には `color`、`name`、`name_jp` を指定できます。`--insert <id>,<id>` で
新しいタレントを追加します。手順2のあとで、対象のデータベースか、書き込む内容の
どれかが変わっていたら、何も書き込みません。元に戻すときは、保存した SQL を同じ
データベースで実行します。各ブロックは、すべて変えるか何も変えないかのどちらかで、
対象の行がどれか1つでも変わっていたら止まります。新しいタレントのブロックは、ほかの
テーブルの行がそのタレントを指しているときも止まります。タレントを消すと、その行も
一緒に消えるからです（`ON DELETE CASCADE`）。確かめられるのは、ちょうど `talents.id`
を指す外部キーだけなので、ほかの種類の外部キーがあると止まります。ロックを10秒より
長く待ったとき（マイグレーション中など）も、何も消さずに止まります。あとでもう一度
実行できます。手順はすべて `--help` にあります。

URL にはデータベース名が必要で、ユーザー名とパスワードは URL エンコードしてください。
**env ファイルでは引用符で囲んでください。** 囲まないと、スペースのあとの `#` から先が
コメントになり、URL の残りが失われます。`urlFromEnvFile` でデータベースの URL を読む
スクリプトはすべて、前にスペースのない `#` で URL が切れていたら止まります。
`sync-roster.ts` は、渡された URL を pg が読み違えるおそれがあるときも、接続する前に、
URL を一切表示せずに止まります。ソケットには対応していません。

**サイトに出るまで。** スクリプトはサイトのキャッシュを更新できません。元に戻す SQL も
同じなので、元に戻したときも、変更と同じだけ時間がかかります。名簿の読み込みが使う
`TALENTS_TAG` を更新するルートはありません。`/api/revalidate-analytics` が更新するのは
`ANALYTICS_TAG` だけで、取り込みのルートは `STREAMS_TAG` だけです。**色を更新するために
取り込みを実行しないでください。** 新しくデプロイしない場合は、次のようになります。

- キャッシュしたデータ（`cacheLife('hours')`）は、1時間を過ぎて最初の訪問で、裏で
  更新されます。その訪問には古いデータが返ります。訪問がなければ1日で期限が切れ、
  次の訪問は新しいデータを待ちます。
- サーバーのインスタンスとプリレンダーしたページには、それぞれ別のキャッシュがあります。
  そのため、しばらくは古い色と新しい色が混ざって出ることがあります。よく見られる
  ページでは1〜2時間を見込んでください。正確な上限はありません。あまり見られない
  ページでは1日以上古い色が出ることがあり、開いたままのタブは再読み込みするまで
  古いままです。

新しいビルドで新しくデプロイすると、サーバーのキャッシュは空から始まるので、変更は
すぐに出ます。色と名前は、リリースの前後どちらにデータベースを更新しても安全です。
サイトはデータベースのものを出し、古いコードも新しいコードも、古い値と新しい値の
どちらでも動くからです。**リリースもするなら、リリース PR をマージする直前に更新して
ください。** そうすれば、新しいビルドが新しい値を読みます。それまでに古いサイトに
出ることはあります。リリースのあとで更新したなら、待つか、新しいビルドで
デプロイし直してください。新しいタレントも同じです。ただし、そのタレントの期が
新しい場合は違います。

**新しい期の新しいタレントは、リリースのあとにだけ追加してください。** コードが
知らない期のタレントがデータベースに1人でもいると、名簿を読み直す必要が出た時点で、
ページがエラーページになります。新しいタレントだけでなく、全員のページです。
多くは 200 を返したままなので、ステータスだけでなく、ページに何が出ているかを
確かめてください。そのコードのビルドも失敗します。順番は次のとおりです。

1. 期を追加するマイグレーションを、リリース PR をマージする前に適用します。その期を
   使うタレントがいない限り、古いコードはそのまま動きます。色と名前もこのときに
   更新します（`--insert` は付けません）。
2. マージします。新しいバージョンが公開されたら確かめます。新しいタレントがいなくても
   動きます。このデータベースで古いコードを使うページやビルドがなくなるまで待ちます。
   古いデプロイへのアクセス（そのデプロイ専用の URL はまだ使えます）と、ほかのブランチの
   ビルドを確かめてください。
3. 新しいタレントについて、確認だけの実行と `--insert` を行い、元に戻す SQL を保存します。
   `copy-local-to-prod.ts` でも追加されてしまうので、**この手順より前に実行しないで
   ください。** これ以降、新しい期を含まないブランチのビルドは、このデータベースを使うと
   失敗します。古いブランチを push する前に、この変更をマージしてください。
4. すぐに表示したいときは、**新しい**バージョンを新しいビルドでデプロイし直します。
   そうしない場合は待ちます。早すぎる時期に開かれた新しいタレントのページは、古い
   データと同じだけの間、「見つかりません」のままになることがあります。

**その期を知らないバージョンに戻すときは、先に新しいタレントの元に戻す SQL を実行して
ください。** タレントが消えたことを確かめてから戻します。ページがまだ動いていても
こうしてください。古いバージョンのキャッシュが、しばらく問題を隠すことがあるからです。
その動画など、そのタレントを指す行があると、元に戻す SQL は止まります。その場合は、
そのバージョンには戻さず、新しいリリースで直してください。期は enum に残して
かまいません。害はありません。Postgres では1つの値だけを消すことはできません。

**ローカルのデータベースも更新してください**（`--env .env.local` で、同じ選び方で）。
本番にすでにいるタレントについて、`copy-local-to-prod.ts` は `id` と `name_jp` 以外の
すべての列を上書きします。いないタレントは、`name_jp` を含むすべての列で追加します。
そのため、古いローカルのデータベースを使うと、本番の色が古いものに戻ります。また、
本番にすでにいるタレントの `name_jp` を直すには `sync-roster.ts` が必要です。
`copy-prod-to-local.ts` はローカルの色を本番の色で置き換えるので、2つの更新の間には
使わないでください。

**本番で元に戻したら、`copy-local-to-prod.ts` を使う前に、ローカルでも元に戻して
ください。** そうしないと、コピーで、元に戻した色と名前が本番に戻ります（すでにいる
タレントの `name_jp` は戻りません）。元に戻した新しいタレントも、また追加されます。
**ローカル**で実行したときに保存した、元に戻す SQL を使ってください。古い値が違うことが
あるので、本番の SQL をローカルで実行しないでください。ローカルの SQL がない場合や、
それが止まった場合は、**コピーしないでください**。

[`vercel.json`](vercel.json) は、関数を本番のデータベースと同じシンガポール
（`sin1`）のリージョンで動かします。データベースを移すときは、これも変えてください。
Hobby プランで使えるリージョンは1つだけです。

## 取り込み用 webhook

`POST /api/ingest` は、外部の自動化ツール（n8n）から、構造化された `Stream` を1件
受け取ります。固定の Bearer トークン（`INGEST_API_KEY`）で守られています。本文は
`zod` でドメインモデルに厳密に照らして検証します。配信とその参加者のつながりは、
1つの Drizzle トランザクションで UPSERT します。そのあと、ダッシュボードの配信の
キャッシュを古いものとして印を付けます（`revalidateTag(…, 'max')`）。次の訪問者には
前のページをすぐ返し、そこで裏の更新が始まるので、新しいデータはその次の訪問から出ます。

```bash
curl -X POST http://localhost:3000/api/ingest \
  -H "Authorization: Bearer $INGEST_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "s-100", "title": "Collab Minecraft", "hostId": "pekora",
    "startedAt": "2024-03-04T11:00:00Z", "durationMin": 180, "kind": "collab",
    "participantIds": ["pekora", "marine"], "tags": ["minecraft"]
  }'
```

レスポンス: 成功は `200`、認証できないときは `401`、JSON が壊れているときは `400`、
スキーマの検証に失敗したときは `422` です。

## 定期実行ジョブ: GitHub Actions と AWS

**メトリクスと集計は AWS で動いています**（EventBridge Scheduler → CodeBuild）。
メトリクスは 2026-12-02 01:23 JST から、集計は同じ日の 13:24 JST からです。
GitHub のワークフロー（`refresh-metrics.yml`、`refresh-analytics.yml`）は無効です。
**差分取り込みは AWS で動いています**。2026-12-04 から2時間ごとです（オーナーが承認）。
GitHub のワークフローは無効のままです。キャッチアップとタグの正規化は、GitHub Actions
では無効で、AWS のスケジュールもオフです。AWS へは1つずつ移します。AWS の2つの
スタックは 2026-12-01 に作りました（今の状態は #322 にあります）。**メトリクスと集計**は
承認済みです。**差分取り込み**も承認済みですが、AWS でだけ、かつ #308 と #323 の修正が
公開され、Gemini のモデル変更（#349）が終わってからです。スケジュールは、#325 と #355 の
修正が公開されるまでオフのままにしてください。`main` に #355 のスクリプトが入ったら、
テスト実行も、#355 を含むサイトが公開されるまで待ちます。キャッチアップとタグの正規化は
承認されていません。ジョブを移すときは、GitHub のワークフローをオフにし、GitHub に
終わっていない実行がなくなるまで待ち、AWS で1回テストしてから、AWS のスケジュールを
オンにします。両方をオンのままにしないでください。ワークフローのファイルは、戻すときの
ために残しています。設定、ジョブの移し方、戻し方は
[`docs/AWS_SCHEDULED_JOBS.md`](docs/AWS_SCHEDULED_JOBS.md) に従ってください。
取り込みをオンにしても、すべての抜けが埋まるわけではありません。理由はそのガイドに
あります。

### セットリストの確認（週1回、GitHub Actions）

[`setlist-check.yml`](.github/workflows/setlist-check.yml) は、毎週月曜 10:23（日本時間）に、
終わった公演のうち `src/data/live-setlists.ts` に記録がないものを見ます（#533）。人に確認を
頼む Issue を作るだけで、サイトのデータは変えません。DB、YouTube API、シークレットは使いません。

- 公式のイベントページに公演のレポートが載ったら、Issue を作ります。
- 公式のイベントページがない公演は、最終日から7日で Issue を作ります。
- 35日たってもレポートがなければ、最後の確認を頼む Issue を作ります。
- Issue は1つの公演に1つだけで、閉じても作り直しません。1回の実行で作るのは5件までです。
- 対象は、最終日が 2026-11-23 以降の公演です。それより前の公演は #506 で見ます。
- サイトを読めないときや、ページが途中で切れているか別の形のときは、実行が失敗して通知が
  届きます。記録がないまま閉じた Issue があると、実行の画面に警告が出ます。

手動の実行（**Actions → Setlist check → Run workflow**）は、初めは作る予定の Issue を
表示するだけです。手元では `npx tsx src/scripts/check-setlists.ts` で同じ確認ができます（手元から Issue は作れません）。
GitHub は、リポジトリに約60日動きがないとスケジュールを止めます。そのときは Actions の
画面で有効に戻してください。

## 本番の差分取り込み

この節は GitHub Actions での設定を説明します。スケジュールがオンのときは、新しく
終わった配信を **GitHub Actions のスケジューラー**
（[`incremental-ingest.yml`](.github/workflows/incremental-ingest.yml)、2時間ごと）が
自動で取り込みます。`/api/ingestion/channels` を GET し、名簿の約77チャンネルそれぞれに
`/api/ingestion/poll` を **1つずつ順番に** POST します（並列にすると、Vercel Hobby の
関数の上限と、Postgres の接続プールに一気に負荷がかかります）。実際の処理（RSS で
重複を除く → 詳細を取る → Gemini で抽出 → 検証 → upsert → キャッシュの再検証）は、
すべてサーバー側の poll エンドポイントで行います。ワークフローは呼び出すだけの薄い
もので、開発用の n8n の設計図（`n8n/incremental-poll.workflow.json`）と同じ動きを
します。ワークフローと違い、設計図の POST ノードには、エラーのあとも続ける設定が
ありません。そのため、無効なフィードによる 502 など、poll が1回失敗すると、残りの
チャンネルが止まることがあります。Hobby プランでは1日1回までなので、Vercel Cron は
使いません。このジョブの AWS 版は
[`scripts/jobs/incremental-ingest.sh`](scripts/jobs/incremental-ingest.sh) です。
ワークフローを消すまでは、両方に共通する上限やメッセージを変えるときは、両方を
変えてください。AWS 版には、ワークフローにはない、より厳しいチェックもあります。
Gemini の答えについての2つのチェック（#355）もその1つです。スクリプトの最初に
一覧があります。

> スケジュールされたワークフローは、リポジトリの**デフォルトブランチ**からしか動きません。
> cron が動き始めるには、ワークフローのファイルがそこに入っている必要があります。

### 必要なシークレットと変数（GitHub → Settings → Secrets and variables → Actions）

これは GitHub のワークフロー用です。AWS はシークレットを SSM Parameter Store に
置きます（[入れ方](docs/AWS_SCHEDULED_JOBS.md#5-enter-the-secrets)）。

| 名前 | 使うもの | 値 |
| --- | --- | --- |
| `INGEST_API_KEY`（シークレット） | incremental-ingest。refresh-analytics（任意） | 取り込みのエンドポイントが受け付ける Bearer トークン（Vercel の env と同じ値）。 |
| `APP_URL`（シークレットか変数） | incremental-ingest。refresh-analytics（任意） | デプロイのオリジン。例: `https://holosphere.example.com`。末尾のスラッシュは要りません。 |
| `YOUTUBE_API_KEY`（シークレット） | catchup-sweep、refresh-metrics | YouTube Data API のキー。 |
| `GEMINI_API_KEY`（シークレット） | catchup-sweep | バックフィル CLI 用の Gemini API のキー。 |
| `PROD_POSTGRES_URL`（シークレット） | catchup-sweep、refresh-metrics、refresh-analytics、normalize-tags | 本番の Postgres の接続文字列（スクリプトは TCP で書き込みます）。 |

### キャッチアップ（RSS の範囲）

poll エンドポイントが見るのは、各チャンネルの RSS の最新約15件だけです。そのため、
投稿が続いたときや、プレミア公開が長く終わらないときは、終わる前に範囲から外れることが
あります。[`catchup-sweep.yml`](.github/workflows/catchup-sweep.yml) は、こうした抜けを
**毎週**埋めるためのものです（GitHub でも AWS でも**無効**で、実行は承認されていません。
上を見てください）。今あるバックフィルの CLI を、全チャンネルの全履歴に対してもう一度
実行します（`seed-historical.ts --all`、`--force` なし）。重複のチェックで、取り込み済みの
行はすべて飛ばし（Gemini の費用はかかりません）、本当の抜けだけをもう一度試します。
YouTube の `videos.list` が失敗した新しい動画が `MAX_YOUTUBE_FAILED`（既定は1）件に
なったとき、またはチャンネルが1つでも失敗したときは、残りのチャンネルを終えてから
終了コード1で終わります（[#324](https://github.com/shun2218-dev/holosphere/issues/324)）。
それまでに保存した動画は残るので、もう一度実行しても安全です。

下の隔離と答えのチェックも、poll と同じように使います
（[#376](https://github.com/shun2218-dev/holosphere/issues/376)）。隔離された動画は飛ばし
（`skippedQuarantined`）、ブロック、空、使えない答えは `ingestion_failures` に記録します。
印を読み取れなかったとき、保存できなかったとき、チェックが失敗したときは、スイープ全体を
止めます。途中で止まった実行（`ABORTED`）は、理由にかかわらず終了コード1です。
`MAX_GEMINI_FAILED`（既定は10）、`MAX_QUOTA_EXHAUSTED`（1）、`MAX_DB_FAILED`（1）に
達したとき、チェックが失敗したとき、Gemini で2件以上失敗して保存も `invalid` も
なかったときも、終了コード1で終わります。上限の名前と既定値は incremental ingest と
同じです。

### 隔離（失敗し続ける動画）と手動での登録

Gemini はときどき、安全のために抽出をブロックします。ブロックは内容によるもので、
**毎回同じになるとは限りません**。そのため、抽出はまず段階的に試し直します（説明文を
除いて試し、そのあとそのまま試し直す）。ブロック、空、使えない答え（途中で切れた、
JSON や形が違う）で終わるたびに、poll は `ingestion_failures`（動画ごとに1行）の
その動画の `attempts` を1増やします。**失敗が5回記録されると、その動画は隔離されます。**
`/api/ingestion/poll` はその動画を飛ばします（まとめの `skippedQuarantined`）。
あとで成功すると、印は消えます。通信と割り当てのエラーは数えません。

**形式が変わると、すべての答えが使えなくなるおそれがあるので、失敗した動画はチェック
なしでは試し直しません**（[#355](https://github.com/shun2218-dev/holosphere/issues/355)）。
動画の最初の試行にはチェックは要りません。印のある動画を試し直す前と、ブロック、空、
使えない答えのあとに、poll は固定の架空の動画を Gemini に送ります。新しい失敗は、
チェックの前に保存します。保存できなかったときや、チェックがどんな理由でも失敗した
ときは、リクエストを止め、残りはあとの poll に回します（`deferred`）。チェックは
チャンネルのリクエストごとに1回までで、結果は使い回します。印のない動画が先です。
レスポンスの `answerCheck` は `not-needed`、`ok`、`failed` のどれかです。

**これですべてを抑えられるわけではありません。** チェックには追加の費用がかかり、
障害中の合計に上限はありません。5回の数に入らず、試行の上限もない失敗もあります。
422 以外の Gemini の 4xx エラーや、こちらのコードのエラーです。一部だけの障害でも
正常な動画が隔離されることがあり、待っている動画が RSS フィードから外れることも
あります。正確な上限と公開の手順は
[AWS のガイド](docs/AWS_SCHEDULED_JOBS.md#unusable-answers-and-the-answer-check-355)
にあります。

失敗し続ける動画を強制的に入れるには（YouTube の決まった項目、ホストだけの参加者、
運用者が付けるタグ。Gemini は使いません）、下のスクリプトを使います。隔離の行も
消します。**ホストだけを参加者として保存するので、コラボではほかの参加者が消えます。**
障害のあとで正常な動画を戻すためには使わないでください。

```bash
npx tsx src/scripts/ingest-video-override.ts --video <videoId> --host <talentId> \
  --tags game,Minecraft            # ENV_FILE=.env.production to target prod
```

### 2人で1つのチャンネル（フワワとモココ）

[`src/data/shared-channel.ts`](src/data/shared-channel.ts) が、動画ごとに誰のものかを
決めます。順番は、手で管理する一覧（`SHARED_CHANNEL_VIDEOS`）、題名のはっきりした印
（`【FUWAWA SOLO】`、`- MOCOCO ver.` など）、どちらもなければ2人です。新しい動画には
取り込みのときに効きます。一覧を変えたら、保存済みの動画を下のスクリプトで直します。

```bash
# --env .env.production for prod
npx tsx src/scripts/repair-shared-channel.ts                          # writes only a plan file
npx tsx src/scripts/repair-shared-channel.ts --apply <plan file>      # makes exactly those changes
npx tsx src/scripts/repair-shared-channel.ts --revert <apply file>    # shows the undo; --write does it
```

実行するたびに、変更の前と後の値を別々の JSON ファイルに残します。本番では、最初の
実行で出たファイルをオーナーに見てもらい、承認されたファイルを `--apply` に渡します。
データがそのあと変わっていて同じ変更にならないときは、何も書かずに止まります。
`--revert` は、直したときのままの動画だけを元に戻します。タレントごとの再生数などは、次の夜の集計で変わります。

### 監視

- スケジューラーの各実行は、チャンネルごとのまとめの行を出し、**合計**（ingested /
  skippedQuarantined / geminiFailed / quotaExhausted / invalid / dbFailed）を実行の
  ステップサマリーに書きます。poll のレスポンスには `youtubeFailed` もあります。
  YouTube の `videos.list` で詳細を取れなかった新しい動画と、サイトが待つのをやめる前
  （約30秒後）に返ってこなかった新しい動画の数です。これを確かめるのは AWS 版の
  ジョブだけです。数が1以上のとき、値がないとき、poll のレスポンスが失われて数が
  わからないとき（タイムアウト、クラッシュ、ルート自身の印がないゲートウェイのエラー）に
  失敗します。どれかのチャンネルの RSS フィードを読めないときや、どのフィードにも動画が
  ないとき（`candidates`。保存済みの動画も含む）も失敗します。答えのチェックが1つでも
  失敗したとき、有効な `answerCheck` のないレスポンスがあるとき、Gemini で失敗した動画
  （`geminiFailed`）が2件以上あって、実行全体で保存も `invalid` も1件もないときも
  失敗します。
- 合計がしきい値を超えると、実行は**失敗**します。これで GitHub の、スケジュールされた
  ワークフローの失敗通知が届きます（ワークフローの `MAX_*` の env を見てください）。
  しきい値は、割り当ての上限に1回でも達したとき、DB の失敗が1回でもあったとき、
  Gemini の失敗が急に増えたとき、チャンネルの poll が HTTP で5回以上失敗したときです。
- 毎週のキャッチアップには**生存チェック**があります。差分取り込みのワークフローに、
  直近2時間で成功した実行がないと失敗します。これはスケジュールの間隔1回分なので、
  実行が遅れただけでも失敗することがあります。スケジュールが知らないうちに無効に
  なったことに気づくためのものです（GitHub は、リポジトリに約60日動きがないと cron を
  無効にします）。GitHub の実行しか見ないので、AWS での取り込みには使えません（#314）。
- ダッシュボードに「データの最終更新」（`started_at` の最大値、最後に成功した実行）を
  出すことは、今後の作業としてありえます。今はステップサマリーで運用に足りています。

### 一連の流れを最初から最後まで確かめる

> **今はこの手順を実行しないでください。** GitHub Actions を使いますが、差分取り込みは
> そこではオフのままにする必要があります。承認されているのは AWS でだけで、
> [`docs/AWS_SCHEDULED_JOBS.md`](docs/AWS_SCHEDULED_JOBS.md) の条件（#349 を含む）を
> 満たしてからです。スケジュールには #325 と #355 も必要です。`main` に #355 の
> スクリプトが入ったら、テスト実行も、#355 を含むサイトが公開されるまで待ちます。
> そこで確かめるときは、そのガイドに従ってください。キャッチアップはどこでも承認されて
> いません。この手順は、1回の流れがどう動くかの参考として残しています。

1. 上のシークレットを設定し、**Actions → Incremental ingest → Run workflow** を
   実行します。すべてのチャンネルに poll するはずです。新しく終わった VOD は、
   ステップサマリーに ID 付きの `ingested` として出ます。
2. すぐにもう一度実行します。合計は `ingested: 0` になり、すべて `skippedExisting` に
   入るはずです。重複のチェックが効いていて、Gemini の費用はもう一度かかりません。
3. 新しい配信がダッシュボードに出ることを確かめます。ページは2回開き、2回目で判断します
   （取り込みは配信のキャッシュを古いものとして印を付けるだけなので、1回目は前のページが
   出て、裏の更新が始まります。#310）。
4. 必要なら、同じように **Catch-up sweep** を実行します。本当の抜けがなければ、
   `upserted=0` と、大きな `skippedExisting` の数で終わるはずです。

## Git の進め方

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
マージ（[`docs/WORKFLOW_RULES.md`](docs/WORKFLOW_RULES.md)）。

CI（`.github/workflows/ci.yml`）は、`main` か `develop` への PR ごとに、lint、型チェック、
ユニットとコンポーネントのテスト、テスト用データベースでのマイグレーション、シード、
集計のジョブ、Storybook のストーリーのテスト、本番ビルド、Playwright E2E を実行します。

### リリースの流れ

`main` は本番のブランチです。Vercel はこれをデプロイし、スケジュールされたワークフローは
ここからしか動かず、AWS のジョブはこの最新のコミットを実行します。リリースは
リリースブランチを通します。

1. `develop` から `release/vX.Y.Z` を作ります。
2. そのブランチで `npm version X.Y.Z --no-git-tag-version` を実行し、
   [`CHANGELOG.md`](CHANGELOG.md) にたまった **Unreleased** の項目を、新しい
   バージョンの見出しの下に移します。`chore(release): vX.Y.Z` としてコミットします。
3. `release/vX.Y.Z` → `main` の PR を作ります。
4. **リリースにマイグレーションが含まれるときは**（`git diff --name-only main...release/vX.Y.Z
   -- drizzle/` が空でないとき）、リリースブランチをチェックアウトし、CI が通った状態で、
   マージの**前に** `npm run db:migrate:prod` で本番の Neon に適用します。マージすると
   すぐにデプロイされるので、あとからスキーマを適用すると、新しいコードが古いスキーマに
   当たる時間ができます。
5. CI が通ったらマージします。Vercel がマージから本番をデプロイします。そのあと
   スモークチェックをします。新しい画面をそれぞれ開き、新しいルートと廃止したルートは
   `curl -I` で確かめます（ブラウザーはリダイレクトをたどるので、308 が 200 で返って
   きても気づけません）。毎晩のジョブが埋める派生テーブルは、そのジョブが動くまで
   空です。
6. マージコミットに `vX.Y.Z` のタグを付け、changelog のその節をノートにした GitHub
   Release を公開します。公開すると `.github/workflows/close-released-issues.yml` が動き、
   リリースに入った PR が closing keyword（`Closes #n`）で挙げた issue を閉じます。
   デフォルトブランチが `main` なので、`develop` に PR をマージしたときには GitHub は
   閉じません。keyword は行頭に書いたものだけを読みます。そのあとも `gh issue list` で、
   リリースしたのに開いたままの issue（keyword のない PR のもの）がないか確かめ、あれば
   手で閉じます。
7. 本番に問題がないことを確かめたら、リリースブランチを `develop` に戻す PR を作ります。
   バージョンの更新と changelog を `develop` にも入れるためです。

ふだんは、動きを変える `develop` への PR ごとに、`CHANGELOG.md` の **Unreleased** に
1行足してください。

## 既知の制限

- **タイムラインの軸は順序だけを表し、時間の長さには比例しません。** 空いた期間は
  省くので、数週間の空きも1目盛りになります。観測された活動を詰めて見せるためです。
  時間に比例する軸は今後の作業です。
- **ソロとコラボは色で分けています**（凡例付き）。模様やテクスチャでも分けると、
  色覚の多様性への対応がよくなります。
- **グラフのノードのラベル**は、ごちゃつかないように、ホバーか選択したときだけ
  出します。そのため、目で見る人には常には見えません（すべてのデータは各ノードの
  `aria-label` にあります）。
