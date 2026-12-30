# 取り込みとデータの運用

## 取り込み用 webhook

`POST /api/ingest` は、外部の自動化ツール（n8n）から、構造化された `Stream` を1件受け取ります。固定の Bearer トークン（`INGEST_API_KEY`）で守られています。本文は `zod` でドメインモデルに厳密に照らして検証します。配信とその参加者のつながりは、1つの Drizzle トランザクションで UPSERT します。そのあと、ダッシュボードの配信のキャッシュを古いものとして印を付けます（`revalidateTag(…, 'max')`）。次の訪問者には前のページをすぐ返し、そこで裏の更新が始まるので、新しいデータはその次の訪問から出ます。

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

レスポンス: 成功は `200`、認証できないときは `401`、JSON が壊れているときは `400`、スキーマの検証に失敗したときと、名簿にいないタレントを指しているときは `422`、保存に失敗したときは `500` です。

## 本番の差分取り込み

どのジョブがどこで動き、何が承認されているかは [AWS のガイド](./AWS_SCHEDULED_JOBS.md) にあります。GitHub と AWS の両方をオンにしないでください。

この節は、戻すときのために残している GitHub Actions での設定を説明します。スケジュールがオンのときは、新しく終わった配信を **GitHub Actions のスケジューラー**（[`incremental-ingest.yml`](../.github/workflows/incremental-ingest.yml)、2時間ごと）が自動で取り込みます。`/api/ingestion/channels` を GET し、名簿の約77チャンネルそれぞれに `/api/ingestion/poll` を **1つずつ順番に** POST します（並列にすると、Vercel Hobby の関数の上限と、Postgres の接続プールに一気に負荷がかかります）。

実際の処理（RSS で重複を除く → 詳細を取る → Gemini で抽出 → 検証 → upsert → キャッシュの再検証）は、すべてサーバー側の poll エンドポイントで行います。ワークフローは呼び出すだけの薄いもので、開発用の n8n の設計図（`n8n/incremental-poll.workflow.json`）と同じ動きをします。ワークフローと違い、設計図の POST ノードには、エラーのあとも続ける設定がありません。そのため、無効なフィードによる 502 など、poll が1回失敗すると、残りのチャンネルが止まることがあります。

Hobby プランでは1日1回までなので、Vercel Cron は使いません。

このジョブの AWS 版は [`scripts/jobs/incremental-ingest.sh`](../scripts/jobs/incremental-ingest.sh) です。ワークフローを消すまでは、両方に共通する上限やメッセージを変えるときは、両方を変えてください。AWS 版には、ワークフローにはない、より厳しいチェックもあります。Gemini の答えについての2つのチェック（#355）もその1つです。スクリプトの最初に一覧があります。

> スケジュールされたワークフローは、リポジトリの**デフォルトブランチ**からしか動きません。cron が動き始めるには、ワークフローのファイルがそこに入っている必要があります。

### 必要なシークレットと変数（GitHub → Settings → Secrets and variables → Actions）

これは GitHub のワークフロー用です。AWS はシークレットを SSM Parameter Store に置きます（[入れ方](./AWS_SCHEDULED_JOBS.md#5-enter-the-secrets)）。

- `INGEST_API_KEY`（シークレット） — 取り込みのエンドポイントが受け付ける Bearer トークン（Vercel の env と同じ値）。使うもの: incremental-ingest。refresh-analytics（任意）
- `APP_URL`（シークレットか変数） — デプロイのオリジン。例: `https://holosphere.example.com`。末尾のスラッシュは要りません。使うもの: incremental-ingest。refresh-analytics（任意）
- `YOUTUBE_API_KEY`（シークレット） — YouTube Data API のキー。使うもの: catchup-sweep、refresh-metrics
- `GEMINI_API_KEY`（シークレット） — バックフィル CLI 用の Gemini API のキー。使うもの: catchup-sweep
- `GEMINI_MODEL`（変数、任意） — Gemini のモデル。Vercel で設定しているときは、同じ値にします（#356）。使うもの: catchup-sweep
- `PROD_POSTGRES_URL`（シークレット） — 本番の Postgres の接続文字列（スクリプトは TCP で書き込みます）。使うもの: catchup-sweep、refresh-metrics、refresh-analytics、normalize-tags

### キャッチアップ（RSS の範囲）

poll エンドポイントが見るのは、各チャンネルの RSS の最新約15件だけです。そのため、投稿が続いたときや、プレミア公開が長く終わらないときは、終わる前に範囲から外れることがあります。[`catchup-sweep.yml`](../.github/workflows/catchup-sweep.yml) は、こうした抜けを**毎週**埋めるためのものです（GitHub でも AWS でも**無効**で、実行は承認されていません。[AWS のガイド](./AWS_SCHEDULED_JOBS.md)を見てください）。今あるバックフィルの CLI を、全チャンネルの全履歴に対してもう一度実行します（`seed-historical.ts --all`、`--force` なし）。重複のチェックで、取り込み済みの行はすべて飛ばし（Gemini の費用はかかりません）、本当の抜けだけをもう一度試します。YouTube の `videos.list` が失敗した新しい動画が `MAX_YOUTUBE_FAILED`（既定は1）件になったとき、またはチャンネルが1つでも失敗したときは、残りのチャンネルを終えてから終了コード1で終わります（[#324](https://github.com/shun2218-dev/holosphere/issues/324)）。それまでに保存した動画は残るので、もう一度実行しても安全です。

下の隔離と答えのチェックも、poll と同じように使います（[#376](https://github.com/shun2218-dev/holosphere/issues/376)）。隔離された動画は飛ばし（`skippedQuarantined`）、ブロック、空、使えない答えは `ingestion_failures` に記録します。印を読み取れなかったとき、保存できなかったとき、チェックが失敗したときは、スイープ全体を止めます。途中で止まった実行（`ABORTED`）は、理由にかかわらず終了コード1です。`MAX_GEMINI_FAILED`（既定は10）、`MAX_QUOTA_EXHAUSTED`（1）、`MAX_DB_FAILED`（1）に達したとき、チェックが失敗したとき、Gemini で2件以上失敗して保存も `invalid` もなかったときも、終了コード1で終わります。上限の名前と既定値は incremental ingest と同じです。

### 隔離（失敗し続ける動画）と手動での登録

Gemini はときどき、安全のために抽出をブロックします。ブロックは内容によるもので、**毎回同じになるとは限りません**。そのため、抽出はまず段階的に試し直します（説明文を除いて試し、そのあとそのまま試し直す）。ブロック、空、使えない答え（途中で切れた、JSON や形が違う）で終わるたびに、poll は `ingestion_failures`（動画ごとに1行）のその動画の `attempts` を1増やします。**失敗が5回記録されると、その動画は隔離されます。** `/api/ingestion/poll` はその動画を飛ばします（まとめの `skippedQuarantined`）。あとで成功すると、印は消えます。通信と割り当てのエラーは数えません。

**形式が変わると、すべての答えが使えなくなるおそれがあるので、失敗した動画はチェックなしでは試し直しません**（[#355](https://github.com/shun2218-dev/holosphere/issues/355)）。動画の最初の試行にはチェックは要りません。印のある動画を試し直す前と、ブロック、空、使えない答えのあとに、poll は固定の架空の動画を Gemini に送ります。新しい失敗は、チェックの前に保存します。保存できなかったときや、チェックがどんな理由でも失敗したときは、リクエストを止め、残りはあとの poll に回します（`deferred`）。チェックはチャンネルのリクエストごとに1回までで、結果は使い回します。印のない動画が先です。レスポンスの `answerCheck` は `not-needed`、`ok`、`failed` のどれかです。

**これですべてを抑えられるわけではありません。** チェックには追加の費用がかかり、障害中の合計に上限はありません。5回の数に入らず、試行の上限もない失敗もあります。422 以外の Gemini の 4xx エラーや、こちらのコードのエラーです。一部だけの障害でも正常な動画が隔離されることがあり、待っている動画が RSS フィードから外れることもあります。正確な上限と公開の手順は [AWS のガイド](./AWS_SCHEDULED_JOBS.md#unusable-answers-and-the-answer-check-355) にあります。

失敗し続ける動画を強制的に入れるには（YouTube の決まった項目、ホストだけの参加者、運用者が付けるタグ。Gemini は使いません）、下のスクリプトを使います。隔離の行も消します。**ホストだけを参加者として保存するので、コラボではほかの参加者が消えます。** 障害のあとで正常な動画を戻すためには使わないでください。

```bash
npx tsx src/scripts/ingest-video-override.ts --video <videoId> --host <talentId> \
  --tags game,Minecraft            # ENV_FILE=.env.production to target prod
```

### 2人で1つのチャンネル（フワワとモココ）

[`src/data/shared-channel.ts`](../src/data/shared-channel.ts) が、動画ごとに誰のものかを決めます。順番は、手で管理する一覧（`SHARED_CHANNEL_VIDEOS`）、題名のはっきりした印（`【FUWAWA SOLO】`、`- MOCOCO ver.` など）、どちらもなければ2人です。新しい動画には取り込みのときに効きます。一覧を変えたら、保存済みの動画を下のスクリプトで直します。

```bash
# --env .env.production for prod
# Writes only a plan file:
npx tsx src/scripts/repair-shared-channel.ts
# Makes exactly those changes:
npx tsx src/scripts/repair-shared-channel.ts --apply <plan file>
# Shows the undo; --write does it:
npx tsx src/scripts/repair-shared-channel.ts --revert <apply file>
```

実行するたびに、変更の前と後の値を別々の JSON ファイルに残します。本番では、最初の実行で出たファイルをオーナーに見てもらい、承認されたファイルを `--apply` に渡します。データがそのあと変わっていて同じ変更にならないときは、何も書かずに止まります。`--revert` は、直したときのままの動画だけを元に戻します。タレントごとの再生数などは、次の夜の集計で変わります。

### 間違って登録された同期（#336）

説明文に並ぶ同期の SNS リンクのせいで、出ていない同期が参加者として登録された動画があります。`repair-phantom-mates.ts` は、その人を**外すだけ**で、だれも足しません。最初の対象は、2022年8月1日（日本時間）以降に、佐命が参加者として登録された、ほかの人の動画です。日付は動画を選ぶために使います。人を外す判断に使うのは、下の「佐命だけの規則」だけです。その動画にいる、配信者のほかの同期も、1人ずつ別に調べます。フワワとモココの共有チャンネルの動画は対象外です。

次の対象は、佐命が活動していた2021年8月22日から2022年7月31日まで（日本時間）の、同じような動画です。本当のコラボもある時期なので、書き込む前に、下の「見本で測る」で、本当のコラボを消さないかを確かめます。

外すのは、次の3つがそろった人だけです。どれかがはっきりしないときは残します。

1. 題名に名前（愛称も）がなく、グループやコラボを表す言葉も、ほかのタレントの名前（どの期でも、愛称も）もない。
   - いっしょに遊ぶことの多いゲーム（Minecraft、HoloCure、Rust、Overwatch など）、サーバー、open VC、holoEN や EN、歌やカバー、お披露目なども、コラボを表す言葉として数える。迷う言葉は、人を残すために足す。
   - **数えないハッシュタグ:** 「#holoCouncil」は、1人の配信にも付いているので、それだけでは残す理由にしない。題名でも、説明文でも、本人の動画の題名でも同じ。ただし、リンクの一覧の見出しと、そのすぐ上では、一覧の人を紹介する言葉かもしれないので、今までどおり数える。「#」のない「Council」、もっと長いタグ、ほかの期のタグは今までどおり数える。
   - **佐命だけの規則:** 佐命は2022年7月31日に卒業した。8月1日（日本時間）からの動画では、題名の「with」、誕生日、ゲームやサーバーの言葉だけは、佐命を残す理由にしない。期やユニット、歌やカバー、周年、デビュー、コラボ、ゲスト、佐命の名前は、今までどおり残す（前に録った声が、あとから出ることがあるため）。説明文と Gemini の条件も変わらない。日付と理由は `_phantom-mate-names.ts` の `AFTER_GRADUATION` にあり、ほかの人には使わない。この規則を使うのは、保存した日時と YouTube の日時の両方が8月1日以降のときだけ。この規則で外れる人には、一覧に、数えなかった言葉を出す。
   - **本人の動画:** 同じころに本人のチャンネルにあった動画も、データベースだけで調べる（見るのは `streams` の題名、説明文、開始時刻、長さ）。その題名か、説明文の定型文ではない所に配信者の名前があるとき、どちらかの説明文にもう一方へのリンクがあるとき、時間が重なる動画の題名で、かっこの中（ゲーム名など）が同じときは残す。「collab」などの言葉しかないとき、定型文か分からないときも、判断できないので変えない。1人でも本人の動画から出演したと分かれば、その動画のほかの同期も変えない（題名にほかの人の名前があるときと同じ）。「同じころ」は前後1時間まで（ちょうど1時間も入る）で、長さが分からない動画は12時間、時刻がちょうど0時（日本時間か UTC）の動画は前後1日まで広く見る。配信者の動画の開始時刻か長さが、保存した値と YouTube の今の値で5分より大きく違うとき、どちらかにないときは、いつの動画か決められないので、その動画のだれも変えない（理由は「保存した開始時刻か長さが、YouTube の今の値と違う」）。5分は、長さを分に丸めて保存するときの差や、YouTube が少し短くする分の余裕。
   - 本人の動画がないことや、別の内容だったことは、**外す理由にはしない**。別の内容の動画は、一覧の根拠に出すだけにする。本人の動画に登録された参加者は、同じまちがいがあるので使わない。例外は、フワワとモココの共有チャンネルの動画がどちらのものかを見るときだけ（#663）。2人の動画は、配信者として登録されたのがどちらでも、2人それぞれの本人の動画として数える。片方だけの動画は、もう片方の動画には数えない。
2. 説明文に名前がないか、同じ配信者のほかの動画でもくり返される、**リンクの一覧の中にだけ**ある。
   - くり返しと見なすのは、日付の近い対象動画（最大20本）のうち5本以上、かつ半分以上に、14日以上にわたって、続いた3行以上がまったく同じ形であるときだけです。
   - 名前の上に「Support …」「リンク」など、リンクの一覧だとはっきり分かる見出しがあり、名前のすぐ下にその人のページへのリンクがあり、見出しの1行上からそこまでが、くり返されている必要があります。見出しが分からない、動画ごとに違う、「メンバー」や「今日の」などが入っている、のどれかなら外しません。
   - 見出しがなくても、**同期のリンクの一覧の形**なら認めます。名前だけの行と、リンクだけの行（その人の Twitter/X を含む）の組が、配信者のちがう同期4人以上について、間にほかの文を入れずに続く形です。一覧の上は、「Twitter」のように**サイト名やリンクの言葉だけの見出し**、配信者自身の Twitter/X へのリンク、配信者のハンドルだけの行（なくてもよい）の順でなければなりません。見出しの1行上から一覧の最後までが、くり返されている必要もあります。見出しの上の、くり返される4行目まで（リンクと絵文字だけの行は数えない）に、参加、グループ、「Starring」「今日の」などの言葉や、ほかの人の名前があれば外しません。その間にある、その動画だけの行も同じように見ます。もっと上や、一覧より下にあっても、**その動画だけの行**に「Starring」「Voices」「Talents:」「Performers:」「Lineup」など、人を紹介する言葉があれば外しません（「今日の」などの言葉は、見出しの近くでだけ数えます）。この確認は、「Support …」などの見出しがある一覧でも同じです。一覧にいない同期がいてもかまいません。
   - 「その人のページ」は、チャンネル ID が同じか、アカウント名が**ローマ字の氏名そのもの**か、そのあとに所属（`en`、`id`、`jp`）だけが付いたものです。`kaela_fans` や `kaelakovalskia_clips` は認めません。`irys` のように1語の名前は、所属も必要です。確かめたアカウントの一覧はないので、形のちがう本物のアカウントも認めず、その人を残します。
   - 比べるのは、その配信者のチャンネルが投稿した動画だけです。
   - そのほかの行に、グループやコラボを表す言葉か、ほかのタレントの名前があれば外しません。ゲストなどを表す言葉は、くり返される行にあっても外しません。ただし、権利の断り書きの決まった形（「This game is being streamed … after confirming with …」「confirmed with ©」「with permission」「in accordance with」など）の「with」だけは、会社や権利を表す言葉が同じ行にあるときに限り、数えません。同じ行のほかの言葉は数えます。通話を表す言葉（VC、voice chat、in the call など）は、説明文でも、佐命も含めて残す理由になります。
3. 取り込みと同じ指示で Gemini に2回聞き、2回とも出演者に入らない。答えに配信者がいない、名簿にない人や文字ではない値がある、説明文が4,000文字を超えて Gemini が最後まで読めない、のどれかなら外しません。

見つからない、非公開、ブロックされた、失敗した、判断できない、のどれかなら変えません。Gemini が説明文つきの質問をブロックしたときも、説明文なしで聞き直さず、変えません。

オーナーが自分のターミナルで、上から順に実行します。**承認は手順ごとに別々です。**

```bash
# 1. Approval: read production. Counts only; asks neither YouTube nor Gemini, writes nothing.
#    Note the number of Gemini requests it shows: step 2 needs it.
#    Other days: add --from <date> --to <date> here and in step 2 (both days included).
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production

# 2. Approval: read production, and use YouTube and Gemini. Writes only local files.
#    <n>: the number from step 1, plus about 20% for retries.
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production --preview --max-gemini <n>

# 3. No command: read phantom-mates-plan.….txt. Put whoever must stay in
#    phantom-mates-veto.txt, one a line: "<video id>" or "<video id> <talent id>".

# 4. Approval: write to production. Exactly the reviewed plan, minus the veto list.
#    <plan number>: from the top of the list you read in step 3. The screen never shows it.
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production \
  --apply phantom-mates-plan.<…>.json --number <plan number> --veto phantom-mates-veto.txt

# Only if it must be undone. The first shows it; the second needs approval to write:
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production --revert phantom-mates-apply.<…>.json
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production --revert phantom-mates-apply.<…>.json --write
```

`--apply` には、読んだ一覧のいちばん上にある「計画の番号」を `--number` で渡します。番号がないとき、計画のファイルと違うときは、データベースにつなぐ前に止まります。別の計画をまちがって書き込まないためです。番号は画面には出さず、一覧にだけ書きます。

残したい人がいなければ、`--veto` を付けずに実行します。一覧に、計画にない動画や人が書かれていると、書きまちがいと見て止まります。だれも書かれていない一覧や、空の `--veto` でも止まります。

#### 見本で測る

書き込む前に、人が確かめた見本と計画を比べます。`--measure` はデータベースを読むだけで、YouTube と Gemini には聞きません。

```bash
# 1. Approval: read production. Writes only local files.
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production \
  --from 2021-08-22 --to 2022-07-31 --measure

# 2. No command: open the three .tsv files, watch the videos, and fill in the "label" column:
#    real (took part), wrong (didn't), unclear (can't tell). Empty means not looked at yet.
#    Start with measure-open: it shows best how many real collabs would be lost.

# 3. No approval needed: after a --preview of the same days. Reads only these files.
npx tsx src/scripts/repair-phantom-mates.ts \
  --score phantom-mates-plan.<…>.json \
  --labels phantom-mates-measure-open.<…>.tsv \
  --labels phantom-mates-measure-random.<…>.tsv \
  --labels phantom-mates-measure-overlap.<…>.tsv
```

- **`phantom-mates-measure-overlap.….tsv`:** 本人の動画から、本当のコラボらしいと分かったものすべて。根拠と、題名に本人の名前があるか（`title_names_mate`）も出します。
- **`phantom-mates-measure-random.….tsv`:** 全体から無作為に選んだ100件（`--sample`）。1件は、1本の動画の1人です。どの件も同じ確率で選び、配信者と月にはそれぞれの割合で散らばります。同じ `--seed`（ふつうは `336`）とデータなら、いつも同じ見本になります。先入観を持たないように、1件ごとの道具の判断は書きません。
- **`phantom-mates-measure-open.….tsv`:** データベースだけの確認（題名と本人の動画）では決まらないものから、無作為に選んだ100件。配信者や月の割合は合わせず、並びも無作為です（途中まででも無作為の見本になるので、上から順に見ます）。外される可能性があるのはこの中だけなので、**本当のコラボをどれだけ消すかは、これで測ります**。列は上の表と同じです。
- **`phantom-mates-measure.….txt`:** 配信者ごと、同期ごとの件数と、プレビューで使う Gemini の回数の上限。画面にも出ます。
- **`--score`:** 見本ごとに分けて出し、合わせた割合は出しません。`--labels` は表の数だけ付けます。
  - **本当のコラボを消す割合:** 説明文の規則か Gemini まで進んだ本当のコラボだけで計算します。題名や本人の動画で残ったもの、動画を調べられなかったものは、別の行に数えます。open の見本では、件数（n）と、95%の上限（片側、Clopper-Pearson）も出します。random の見本は配信者と月に散らしてあり、この計算に合わないので、割合だけを参考に出します。n が30より少ないと「証拠として足りない」と出ます。1件も消していなくても、n が30なら、本当の割合は9.5%まであり得ます。同じ動画の人どうしは結果が似るので、実際の証拠はこれより少し弱くなります。
  - 本人の動画から選んだ見本（overlap）は、選んだ手がかりそのもので残るので、割合を出しません。
  - **誤りの割合:** 全体からの見本（random）でだけ計算します。直す前は、ラベルを付けた全部が対象です。計画にないものは、変わらないものとして前と後の両方に数え、その件数を出します。
  - **「unclear」なのに外すもの**の件数も出します。0件でなければ、1件ずつ見直します。
  - ラベルを付けたものの半分より多くが計画にないとき、見本と計画のタレントか期間が違うときは、最初に注意を出します。
  - 同じ件が2つの見本にあれば、それぞれで1回ずつ数えます。片方だけにラベルがあっても、もう片方には写しません。ラベルが食い違うときは止まります。
- 表計算ソフトで開いたら、タブ区切り（TSV）のまま保存します。列の名前は変えません。

#### オーナーの一覧から佐命だけを外す

上の3つの条件では決められなかった動画から、オーナーが確認した一覧のとおりに、**佐命だけ**を外します。題名と説明文の規則は使わず、YouTube と Gemini にも聞きません。env ファイルに要るのは `POSTGRES_URL` だけです。

一覧はテキストファイルで、1行に動画 ID を1つ書きます。`#` から後ろはメモで、空の行があってもかまいません。リポジトリには入れません。

```bash
# 1. Approval: read production. Writes only local files (the plan and the list to read).
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production --preview-list <list file>

# 2. No command: read phantom-mates-plan.….txt, also its last two parts (see below).

# 3. Approval: write to production. --veto works as above, and so does --revert.
npx tsx src/scripts/repair-phantom-mates.ts --env .env.production \
  --apply phantom-mates-plan.<…>.json --number <plan number>
```

- **外せるのは佐命だけ:** 2022年8月1日（日本時間）からの、ほかの人の動画に限ります。配信者はどの期の人でもかまいません。根拠は佐命の卒業（`AFTER_GRADUATION`）だけなので、ほかの人には使えません。計画を手で書きかえても断ります。ほかの参加者は残ります。
- **止まるとき:** 動画 ID ではない行、同じ ID が2回、ID が1つもない一覧。
- **計画に入れなかった動画:** データベースにない、佐命自身の動画、2022年7月31日以前、佐命がもう参加者ではない、のどれかです。止まらずに、理由ごとの本数と動画を出します。
- **一覧にない動画:** 佐命が残っている、ほかの動画もすべて出します（変えません）。残すと決めた動画のほかに、入れ忘れがないかを確かめます。上の手順では対象外の、フワワとモココの共有チャンネルの動画もここに出ます。

#### 上限、書き込み、元に戻すとき

- **上限:** YouTube は50単位（`--max-youtube`）、Gemini は1,000回（`--max-gemini`）で、再試行も数えます。Gemini には、題名と説明文で決まらなかった動画1本につき2回聞きます。手順1の回数が1,000に近いか超えるときは、`--max-gemini` を上げます。足りないと途中で止まり、使った分はむだになります。上限か割り当てに達すると止まります。そのときのファイルは名前に `PARTIAL-not-for-apply` が付き、`--apply` に渡しても断られます。
- **計画の版:** 計画には規則の版（`RULES_VERSION`）が入ります。規則を変える前に作った計画は `--apply` で断られるので、プレビューからやり直します。書き込んだあとの `--revert` は、版に関係なく使えます。
- **書き込み:** 1つのトランザクションで書きます。その間は、ほかの処理がその動画と参加者を変えられません。オーナーが見た一覧と中身が違う計画、あとから書きかえられた計画、別のデータベースやテーブルの計画は断ります。題名、配信日時、長さ、保存してある説明文、配信者、参加者、`kind` のどれかがプレビューのあとで1本でも変わっていたら、何も書かずに止まります。書く直前に、本人の動画の手がかりもデータベースから読み直し、外す人を残す理由（判断できない、も含む）が1件でも見つかれば、何も書かずに止まります。プレビューのときに YouTube の説明文がリンクしていた動画も、計画に残した動画 ID で確かめます（`--apply` は YouTube に聞かないため）。リンクの形ではなく、動画 ID だけが書かれていたものは残しません。プレビューからやり直します。書いたあと、確定する直前にもう一度読み、見つかればすべて取り消します。本人の動画はロックしないので、最後の確認から確定までの一瞬に保存されたものだけは見つけられません。`--preview-list` の計画だけは、この読み直しをしません。オーナーが卒業後の動画を1本ずつ選んだもので、もともと規則を使っていないためです。題名や長さなどが変わっていないかの確認は、この計画でも同じです。配信者だけが残る動画は `solo` になります。
- **元に戻す:** 書き込む前に、変更の前と後の値を `phantom-mates-apply.….json` に残します。このファイルはあとから変えません。`--revert` は、その実行が最後に書いた行だけを戻します。書き込みが完了しなかったときや、あとで `streams` の行が更新された動画（タグの正規化なども含む）は、そのまま残して一覧に出します。
- **同時に動かさない:** `--apply` と `--revert --write` は、`copy-local-to-prod.ts` や、参加者を変えるほかの直し（`repair-collab.ts`、`repair-shared-channel.ts` など）と同時に動かしません。同じ動画を変えると、互いに待ち合って片方が取り消されること（デッドロック）があります。
- **`--revert` の限界:** 戻すなら、書き込みのあと早めに行い、`--write` を付けない実行の一覧を先に見ます。次の2つは見分けられません。
  - 書き込みのあとに、参加者だけが変えられ、また同じ形に戻った動画。`streams` の行は変わらないので、あとの直しを打ち消して、外した人を戻してしまいます。
  - とても古いファイル。行に残る番号は約43億回の書き込みでひと回りするので、別の書き込みと同じ番号に見えることがあります。
- **ファイル:** `phantom-mates-*` は `.gitignore` に入っています。説明文も、データベースのホスト名も入れません（変わったかを見るためのハッシュと、YouTube の説明文がリンクしていた動画の ID だけです）。画面にも、ホスト名、IP アドレス、API の返事の中身は出しません。
- タレントごとの数などは、次の夜の集計で変わります。
- **エラーのコード:** データベースや通信のエラーは、コードだけを出します。どれも、途中まで書かれることはありません。ただし、書き込みの最後に接続が切れたときは、終わったかどうかが分かりません。`--write` を付けない `--revert` で確かめます。

  | コード | 意味 | すること |
  |---|---|---|
  | `55P03` | ほかの処理が30秒以内に終わらず、待つのをやめた | ほかの処理が終わってから、やり直す |
  | `40P01` | デッドロック | ほかの処理が終わってから、やり直す |
  | `25006` | 読み取り専用の接続で書こうとした | 接続先を確かめる |
  | `28P01` | パスワードが違う | env ファイルを確かめる |
  | `42P01`、`42703` | テーブルや列がない | 接続先と、マイグレーションを確かめる |
  | `ENOTFOUND`、`ECONNREFUSED`、`ETIMEDOUT` | つながらない | ネットワークと接続先を確かめる |

- **理由の内訳:** 「リンクの一覧だとはっきり分からない」は、見出しと本人へのリンクのどちらが足りないかも数えます。「題名にほかのタレントの名前がある」は、当たった名前ごとに数えます。題名と説明文の「グループやコラボを表す言葉」も、当たった言葉ごとに数えます。出すのは一覧にある言葉だけで、説明文の行は出しません。名前は名簿から部分ごとに取るので、ふつうの言葉にも当たります（`Towa` と toward、`Shion` と fashion、`Luna` と lunar、`Rose`、`Marine`、「まつり」など）。当たっても人を残すだけです。条件をゆるめるかは、この内訳を見てから決めます。
- ほかの期に使うときは `--talent`、`--from`、`--to` で選びます。愛称の一覧（`_phantom-mate-names.ts`）にない人は、外しません。

### ほかのチャンネルが投稿した動画

チャンネルの RSS には、ほかのチャンネルが投稿したコラボ動画が入ることがあります。poll と `seed-historical.ts` は、見つけた場所ではなく、**投稿したチャンネル**（`videos.list` の `snippet.channelId`）のタレントを配信者として保存します（[#583](https://github.com/shun2218-dev/holosphere/issues/583)）。

- 投稿したチャンネルが名簿にないときは保存せず、`skippedOtherChannel` に数えます。失敗ではないので、ジョブは失敗しません。RSS に残っている間は、poll のたびにまた数えます。
- YouTube がチャンネル ID を返さなかった動画は、だれのものか決められないので保存しません。`youtubeFailed` に数えるので、AWS のジョブは失敗し、次の poll でまた試します。
- `ingest-video-override.ts` は、`--host` が投稿したチャンネルのタレントでなければ止まります。

#583 より前に間違えて保存した動画がないかは、下のスクリプトで調べます。データベースには書き込みません。結果は画面と JSON ファイルに出ます。

```bash
# --env .env.production for prod. Only shows how much YouTube quota a check would use:
npx tsx src/scripts/find-wrong-hosts.ts
# Asks YouTube (1 unit per 50 videos) and lists the wrong ones:
npx tsx src/scripts/find-wrong-hosts.ts --check
```

### 監視

- スケジューラーの各実行は、チャンネルごとのまとめの行を出し、**合計**（ingested / skippedQuarantined / geminiFailed / quotaExhausted / invalid / dbFailed）を実行のステップサマリーに書きます。名簿にないチャンネルの動画の数（`skippedOtherChannel`）も出ますが、しきい値はありません。poll のレスポンスには `youtubeFailed` もあります。YouTube の `videos.list` で詳細を取れなかった新しい動画と、サイトが待つのをやめる前（約30秒後）に返ってこなかった新しい動画の数です。
- `youtubeFailed` を確かめるのは AWS 版のジョブだけです。数が1以上のとき、値がないとき、poll のレスポンスが失われて数がわからないとき（タイムアウト、クラッシュ、ルート自身の印がないゲートウェイのエラー）に失敗します。どれかのチャンネルの RSS フィードを読めないときや、どのフィードにも動画がないとき（`candidates`。保存済みの動画も含む）も失敗します。答えのチェックが1つでも失敗したとき、有効な `answerCheck` のないレスポンスがあるとき、Gemini で失敗した動画（`geminiFailed`）が2件以上あって、実行全体で保存も `invalid` も1件もないときも失敗します。
- 合計がしきい値を超えると、実行は**失敗**します。これで GitHub の、スケジュールされたワークフローの失敗通知が届きます（ワークフローの `MAX_*` の env を見てください）。しきい値は、割り当ての上限に1回でも達したとき、DB の失敗が1回でもあったとき、Gemini の失敗が急に増えたとき、チャンネルの poll が HTTP で5回以上失敗したときです。
- 毎週のキャッチアップには**生存チェック**があります。差分取り込みのワークフローに、直近2時間で成功した実行がないと失敗します。これはスケジュールの間隔1回分なので、実行が遅れただけでも失敗することがあります。スケジュールが知らないうちに無効になったことに気づくためのものです（GitHub は、リポジトリに約60日動きがないと cron を無効にします）。GitHub の実行しか見ないので、AWS での取り込みには使えません（#314）。
- 取り込んだ最新の配信の日付は、コラボの画面の注記などに出ます。最後に成功した実行を出す画面はありません。GitHub ではステップサマリー、AWS ではビルドのログで確かめます。

### 一連の流れを最初から最後まで確かめる

> **今はこの手順を実行しないでください。** GitHub Actions を使いますが、差分取り込みが承認されているのは AWS でだけです。キャッチアップはどこでも承認されていません。AWS で確かめるときは、条件も手順も [AWS のガイド](./AWS_SCHEDULED_JOBS.md#7-turn-github-off-then-run-a-job-once)に従ってください。この手順は、1回の流れがどう動くかの参考として残しています。

1. 上のシークレットを設定し、**Actions → Incremental ingest → Run workflow** を実行します。すべてのチャンネルに poll するはずです。新しく終わった VOD は、ステップサマリーに ID 付きの `ingested` として出ます。
2. すぐにもう一度実行します。合計は `ingested: 0` になり、すべて `skippedExisting` に入るはずです。重複のチェックが効いていて、Gemini の費用はもう一度かかりません。
3. 新しい配信がダッシュボードに出ることを確かめます。ページは2回開き、2回目で判断します（取り込みは配信のキャッシュを古いものとして印を付けるだけなので、1回目は前のページが出て、裏の更新が始まります。#310）。
4. 必要なら、同じように **Catch-up sweep** を実行します。本当の抜けがなければ、`upserted=0` と、大きな `skippedExisting` の数で終わるはずです。

## セットリストの確認（週1回、GitHub Actions）

[`setlist-check.yml`](../.github/workflows/setlist-check.yml) は、毎週月曜 10:23（日本時間）に、終わった公演のうち `src/data/live-setlists.ts` に記録がないものを見ます（#533）。人に確認を頼む Issue を作るだけで、サイトのデータは変えません。DB、YouTube API、シークレットは使いません。

- 公式のイベントページに公演のレポートが載ったら、Issue を作ります。
- 公式のイベントページがない公演は、最終日から7日で Issue を作ります。
- 35日たってもレポートがなければ、最後の確認を頼む Issue を作ります。
- Issue は1つの公演に1つだけで、閉じても作り直しません。1回の実行で作るのは5件までです。
- 対象は、最終日が 2026-11-23 以降の公演です。それより前の公演は #506 で見ます。
- サイトを読めないときや、ページが途中で切れているか別の形のときは、実行が失敗して通知が届きます。記録がないまま閉じた Issue があると、実行の画面に警告が出ます。

手動の実行（**Actions → Setlist check → Run workflow**）は、初めは作る予定の Issue を表示するだけです。手元では `npx tsx src/scripts/check-setlists.ts` で同じ確認ができます（手元から Issue は作れません）。GitHub は、リポジトリに約60日動きがないとスケジュールを止めます。そのときは Actions の画面で有効に戻してください。
