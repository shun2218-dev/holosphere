# 取り込みとデータの運用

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
スキーマの検証に失敗したときと、名簿にいないタレントを指しているときは `422`、
保存に失敗したときは `500` です。

## 本番の差分取り込み

**今動いているのは AWS 版で、GitHub のワークフローは無効です。** 両方をオンにしないで
ください。どのジョブがどこで動き、何が承認されているかは
[AWS のガイド](./AWS_SCHEDULED_JOBS.md) にあります。

この節は、戻すときのために残している GitHub Actions での設定を説明します。
スケジュールがオンのときは、新しく終わった配信を **GitHub Actions のスケジューラー**
（[`incremental-ingest.yml`](../.github/workflows/incremental-ingest.yml)、2時間ごと）が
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
[`scripts/jobs/incremental-ingest.sh`](../scripts/jobs/incremental-ingest.sh) です。
ワークフローを消すまでは、両方に共通する上限やメッセージを変えるときは、両方を
変えてください。AWS 版には、ワークフローにはない、より厳しいチェックもあります。
Gemini の答えについての2つのチェック（#355）もその1つです。スクリプトの最初に
一覧があります。

> スケジュールされたワークフローは、リポジトリの**デフォルトブランチ**からしか動きません。
> cron が動き始めるには、ワークフローのファイルがそこに入っている必要があります。

### 必要なシークレットと変数（GitHub → Settings → Secrets and variables → Actions）

これは GitHub のワークフロー用です。AWS はシークレットを SSM Parameter Store に
置きます（[入れ方](./AWS_SCHEDULED_JOBS.md#5-enter-the-secrets)）。

| 名前 | 使うもの | 値 |
| --- | --- | --- |
| `INGEST_API_KEY`（シークレット） | incremental-ingest。refresh-analytics（任意） | 取り込みのエンドポイントが受け付ける Bearer トークン（Vercel の env と同じ値）。 |
| `APP_URL`（シークレットか変数） | incremental-ingest。refresh-analytics（任意） | デプロイのオリジン。例: `https://holosphere.example.com`。末尾のスラッシュは要りません。 |
| `YOUTUBE_API_KEY`（シークレット） | catchup-sweep、refresh-metrics | YouTube Data API のキー。 |
| `GEMINI_API_KEY`（シークレット） | catchup-sweep | バックフィル CLI 用の Gemini API のキー。 |
| `GEMINI_MODEL`（変数、任意） | catchup-sweep | Gemini のモデル。Vercel で設定しているときは、同じ値にします（#356）。 |
| `PROD_POSTGRES_URL`（シークレット） | catchup-sweep、refresh-metrics、refresh-analytics、normalize-tags | 本番の Postgres の接続文字列（スクリプトは TCP で書き込みます）。 |

### キャッチアップ（RSS の範囲）

poll エンドポイントが見るのは、各チャンネルの RSS の最新約15件だけです。そのため、
投稿が続いたときや、プレミア公開が長く終わらないときは、終わる前に範囲から外れることが
あります。[`catchup-sweep.yml`](../.github/workflows/catchup-sweep.yml) は、こうした抜けを
**毎週**埋めるためのものです（GitHub でも AWS でも**無効**で、実行は承認されていません。
[AWS のガイド](./AWS_SCHEDULED_JOBS.md)を見てください）。今あるバックフィルの CLI を、全チャンネルの全履歴に対してもう一度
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
[AWS のガイド](./AWS_SCHEDULED_JOBS.md#unusable-answers-and-the-answer-check-355)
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

[`src/data/shared-channel.ts`](../src/data/shared-channel.ts) が、動画ごとに誰のものかを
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
- 取り込んだ最新の配信の日付は、コラボの画面の注記などに出ます。最後に成功した実行を
  出す画面はありません。GitHub ではステップサマリー、AWS ではビルドのログで確かめます。

### 一連の流れを最初から最後まで確かめる

> **今はこの手順を実行しないでください。** GitHub Actions を使いますが、差分取り込みが
> 承認されているのは AWS でだけです。キャッチアップはどこでも承認されていません。AWS で
> 確かめるときは、条件も手順も [AWS のガイド](./AWS_SCHEDULED_JOBS.md#7-turn-github-off-then-run-a-job-once)に
> 従ってください。この手順は、1回の流れがどう動くかの参考として残しています。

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

## セットリストの確認（週1回、GitHub Actions）

[`setlist-check.yml`](../.github/workflows/setlist-check.yml) は、毎週月曜 10:23（日本時間）に、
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
