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

[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#アーキテクチャ) にあります。各ページの説明は [`docs/PAGES.md`](docs/PAGES.md) です。

## スクリプト

[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#スクリプト) にあります。

## Lint と整形

[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#lint-と整形) にあります。

## ローカルのデータベースと開発

[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#ローカルのデータベースと開発) にあります。

### データベースのタレントを更新する

[`docs/ROSTER_SYNC.md`](docs/ROSTER_SYNC.md) にあります。

## 取り込み用 webhook

[`docs/DATA_OPERATIONS.md`](docs/DATA_OPERATIONS.md#取り込み用-webhook) にあります。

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

[`docs/DATA_OPERATIONS.md`](docs/DATA_OPERATIONS.md#セットリストの確認週1回github-actions) にあります。

## 本番の差分取り込み

[`docs/DATA_OPERATIONS.md`](docs/DATA_OPERATIONS.md#本番の差分取り込み) にあります。

## Git の進め方

ブランチの保護、`pre-push` フック、CI は [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#ブランチと-ci) にあります。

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
