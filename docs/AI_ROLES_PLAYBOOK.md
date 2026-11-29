# 3つのAIの役割分担プレイブック（Claude Code・Codex・Antigravity）

どのプロジェクトにも置ける版です（2026-11-28、keiba-ai での試験をもとに作成）。
Claude Code が主担当です。Codex（OpenAI）と Antigravity（Google Gemini）は、Claude Code が
決まった節目に呼ぶ「別の目」として使います。

**導入の手順**（§6 で詳しく説明します）:
1. §5 のスクリプトを `scripts/ai/ask.sh` として置く
2. `scripts/ai/brief.md` にプロジェクトの説明を数行書く
3. §7 の文章を CLAUDE.md に貼る
4. §8 の試験で、そのプロジェクトでの得意不得意を確かめる

---

## 1. 前提

- **プラン**: Claude は Max プランで余裕があります。Codex と Gemini は Plus プランで、使いすぎるとすぐ止まります。
  そのため、量のある仕事は Claude に寄せ、Codex と Gemini は節目の数回に絞ります。
- **モデルの選び方**: 各モデルは、メーカー公式の説明どおりの用途に使います（§2）。
  同じ製品の中でもモデルによって得意分野が変わるので、「Codex に聞く」ではなく「どのモデルに聞くか」で決めます。
- **作業フォルダ**: ライブの作業ツリーに触れるのは Claude Code だけです。ほかの2つは毎回、使い捨てのクローンの中で動かします。
  同じフォルダで別のセッションが学習やコミットをしていても、ぶつかりません。
- **指摘の扱い**: ほかの2つの指摘は仮説として扱います。Claude がコードか数字で確かめてから採用します。
  keiba-ai の試験では、Gemini の4件中1件が外れ、Gemini 3.8 Flash は2件外しました。

## 2. モデルごとの役（公式の説明 → 用途 → effort）

| 製品 | モデル | 公式の説明 | 用途 | effort |
|---|---|---|---|---|
| Claude | **Opus 5.5** | 迷ったらまずこれ。ほとんどの仕事の出発点 | 主担当。設計・実装・実行・測定・コミット・報告 | 既定（high まで可） |
| Claude | **Fable 5.2** | 一般公開で最も能力が高い。Opus を高い effort にしても足りないときに | 最も難しい仕事。結論前の穴探し（サブエージェント）、設計の判断 | high〜max |
| Claude | **Sonnet 5.5** | 範囲と指示がはっきりした仕事向け | 範囲の決まった下調べや実装のサブエージェント | medium |
| Claude | **Haiku 5.5** | 短く狭い仕事、量が多く速さが要る仕事（分類・抽出・振り分け） | 大量のファイルや出力の仕分け、抜き出し | low〜medium |
| Codex | **gpt-6.2-astra** | 最も能力が高い。複雑なコーディングと専門的な仕事向け | 採用・リリースの前の穴探し、大きな差分のマージ前レビュー | medium（採用前の穴探しだけ high） |
| Codex | **gpt-6.2-sol** | 速い定番。コーディングとふだんの仕事向け | 小さな差分のレビュー、小さな修正の下書き | low〜medium |
| Codex | **gpt-6.1-terra** | 効率的。画像の理解とコンピュータ操作が得意 | 画面やグラフのスクリーンショットの確認 | low〜medium |
| Codex | **gpt-6-luna** | 速くて安い。易しい仕事向け | 易しい定型の質問だけ。穴探しには使わない | low |
| Gemini | **4 Hydrogen** | 速さと効率。ふだんのコーディング・エージェント・道具の呼び出し向け | Gemini に聞くときの既定 | low〜medium |
| Gemini | **4 Neon** | Carbon 由来。最前線に近い推論を、回数の多い仕事向けに速く安く。文脈 100 万トークン | リポジトリ全体や長い記録を読む仕事（未試行の切り口の洗い出し、記録との突き合わせ） | medium〜high |
| Gemini | **4 Carbon / Argon** | 最前線。長くかかる最も難しい仕事向け | 本番に出す前の最後の念入りな穴探しだけ | medium〜high |
| Gemini | **3.8 Flash** | （公式の説明は未確認） | 使わない | — |

**effort の決まり**:
- Codex と Gemini は、既定を `medium` にします（スクリプトの既定）
- `high` は、採用・リリースの判断の前だけにします
- `xhigh`・`max`・`ultra` は、オーナーに頼まれたときだけ使います
- Claude の effort は気にしなくてかまいません

出典:
- Claude: [Choosing the right model](https://platform.claude.com/docs/en/about-claude/models/choosing-a-model)、[Models overview](https://platform.claude.com/docs/en/models/overview)
- Codex: `~/.codex/models_cache.json` にある各モデルの `description`（OpenAI が配っているもの）
- Gemini: [Gemini 4 Neon モデルカード](https://deepmind.google/models/model-cards/gemini-4-neon/)、[Google Cloud: Gemini 4](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/start/get-started-with-gemini-4)、[Google models](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/google-models)

モデルの名前と一覧は時期によって変わります。導入のたびに `agy models` と `~/.codex/models_cache.json` で確かめてください。

## 3. いつ誰に回すか

| 場面 | 回す先 | 回数の目安 |
|---|---|---|
| ふだんの作業 | Claude Opus 5.5。量のある下調べは Sonnet・Haiku のサブエージェントに回す | 制限なし |
| 結果を報告する前の穴探し | **Claude Fable 5.2 のサブエージェント**（読むだけ）。Codex・Gemini は使わない | 制限なし |
| 採用・リリース・本番への切り替えの前 | Fable に加えて **Codex astra（high）** と **Gemini Neon（high）**。最も重い判断では Neon を **Carbon** に替える | 判断1回につき各1回 |
| マージ前の差分レビュー | 小さな差分は **Codex sol（low）**。結論や仕様を変える大きな差分は **astra（medium）** | マージ1回につき1回 |
| 小さな修正の下書き | Claude が自分で書く。別の書き方を見たいときだけ **Codex sol**（`MODE=write`） | まれ |
| 画面・グラフの見た目の確認 | Claude がブラウザで自分で見る。別の目がほしいときだけ **Codex terra** | まれ |
| リポジトリ全体を読む仕事 | **Gemini Neon（medium〜high）** をバックグラウンドで | 週に1回まで |

**上限に当たったら**: 答えが空のとき、スクリプトはログの末尾を表示して止まります。上限の表示
（usage limit、quota など）が出ていたら、同じ仕事を Claude（Fable）に回し、そのことを報告に書きます。

## 4. 実測の目安（keiba-ai、2026-11-28）

答えが分かっている問題（ベッティング研究のスクリプト4本と、その依存先の中にある既知のバグ2件）を、
13モデルに同じ文面・effort high で1回ずつ解かせた結果です。1問1回なので、1行ごとの差は弱い根拠です。

| モデル | 時間 | 既知2件 | 目立った点 |
|---|---|---|---|
| Codex gpt-6.1-terra | 76秒 | 2/2 | 最速 |
| Claude Sonnet 5.5 | 96秒 | 2/2 | |
| Codex gpt-6.2-astra | 130秒 | 2/2 | ほかのどれも出さない穴を1件出した |
| Codex gpt-6-luna | 130秒 | **1/2** | 見落としあり |
| Codex gpt-6.2-sol | 162秒 | 2/2 | |
| Claude Fable 5.2 | 186秒 | 2/2 | 最も影響の大きい隠れた穴も発見 |
| Claude Opus 5.5 | 211秒 | 2/2 | |
| Claude Haiku 5.5 | 280秒 | 2/2 | 隠れた穴も発見 |
| Gemini 4 Hydrogen | 402秒 | 2/2 | 隠れた穴も発見 |
| Gemini 4 Neon | 899秒 | 2/2 | 隠れた穴も発見 |
| Gemini 4 Argon | 1,001秒 | 2/2 | 隠れた穴に加え、ほかのどれも出さない穴を1件 |
| Gemini 4 Carbon | 1,418秒 | 2/2 | 同上 |
| Gemini 3.8 Flash | 1,738秒 | 2/2 | 外れが2件 |

バグ修正の問題（既知の修正あり）は、Codex astra（70秒）、Claude Opus（83秒）、Gemini Neon（310秒）がすべて正解でした。

わかったこと:
- 正しさは、どのモデルもほぼ同じでした。差が出たのは速さと、何を余分に見つけるかです。
  複数のモデルに同時に穴探しをさせると、取りこぼしが減ります
- Gemini 4 系は遅い代わりに、隠れた穴を4つとも見つけました
- 同じ製品の中で上位のモデルが勝つとは限りません。Opus は、Fable と Haiku が見つけた穴を逃しました

## 5. 呼び出しスクリプト `scripts/ai/ask.sh`

```bash
#!/usr/bin/env bash
# Hand one task to Codex (GPT) or Antigravity (Gemini) on a throwaway clone.
#
# The other tool never sees the live working tree, so it cannot write into
# it, switch its branch or race a running job. Untracked files are not in
# the clone; copy what the task needs with INCLUDE.
#
#   scripts/ai/ask.sh <codex|gemini> <prompt-file> [out-file]
#
# Environment:
#   REV=<rev>        commit to check out in the clone (default: HEAD)
#   MODE=read|write  read (default): may only read and grep.
#                    write: may edit files in the clone; the diff is saved as
#                    <out>.patch for Claude to review and apply.
#   EFFORT=<level>   reasoning effort (default: medium). Codex and Gemini run on
#                    plans with low limits: high only before an adoption or
#                    release decision; xhigh and above only when asked.
#   MODEL=<id>       override (default: gpt-6.2-astra / gemini-4-hydrogen-<effort>).
#                    Gemini model ids carry their effort, so EFFORT is unused
#                    for Gemini when MODEL is given.
#   BASE=<rev>       review mode: the task is the diff BASE...REV
#   INCLUDE="a b"    untracked paths to copy into the clone as well
#   DIRTY=1          also apply the live tree's uncommitted changes
#
# scripts/ai/brief.md (optional): a few lines on the project, prepended to
# every prompt.
set -euo pipefail

tool=${1:?codex|gemini}
prompt_file=${2:?prompt file}
repo=$(cd "$(dirname "$0")/../.." && pwd)
name=$(basename "$repo")
stamp=$(date +%Y%m%d_%H%M%S)
out=${3:-${TMPDIR:-/tmp}/${name}-ask/${tool}_${stamp}.md}
mode=${MODE:-read}
effort=${EFFORT:-medium}
rev=${REV:-HEAD}

mkdir -p "$(dirname "$out")"
# the tool runs inside the clone, so a relative path would be deleted with it
out="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"
prompt_file="$(cd "$(dirname "$prompt_file")" && pwd)/$(basename "$prompt_file")"
work=$(mktemp -d "${TMPDIR:-/tmp}/${name}-${tool}.XXXXXX")
trap 'rm -rf "$work"' EXIT
git clone -q --shared "$repo" "$work/repo"
git -C "$work/repo" checkout -q "$(git -C "$repo" rev-parse "$rev")"
if [ -n "${BASE:-}" ]; then
    # the clone has the live repo's branches only as origin/*; give the review a local one
    git -C "$work/repo" branch -f "$BASE" "$(git -C "$repo" rev-parse "$BASE")"
fi
if [ "${DIRTY:-0}" = 1 ]; then
    git -C "$repo" diff HEAD | git -C "$work/repo" apply --allow-empty
fi
set -f # INCLUDE is a space-separated list of plain paths, never a pattern
for p in ${INCLUDE:-}; do
    case "/$p/" in
    //*|*/../*|*/.env*|*/.git/*) echo "INCLUDE refused: $p" >&2; exit 2 ;;
    esac
    # a folder or link may still carry a secret in
    if [ -L "$repo/$p" ] || [ -n "$(find "$repo/$p" \( -name '.env*' -o -type l \) -print -quit)" ]; then
        echo "INCLUDE refused (.env file or symlink): $p" >&2; exit 2
    fi
    mkdir -p "$work/repo/$(dirname "$p")"
    cp -R "$repo/$p" "$work/repo/$p"
done
set +f
git -C "$work/repo" status --porcelain >"$work/before"

if [ "$mode" = write ]; then
    rules="You may edit files in this checkout. Do not commit and do not run long jobs. You may run python3 for a compile check or a small synthetic test. Finish with a short summary of what you changed and why."
else
    rules="Read-only: do not create or modify any file. Allowed shell commands: grep, rg, cat, head, tail, sed -n, wc, ls, find, git log, git show, git diff, git status. Do not run python."
fi
brief=""
[ -f "$repo/scripts/ai/brief.md" ] && brief="$(cat "$repo/scripts/ai/brief.md")"
preamble="Repository: $name. $brief
Project rules are in CLAUDE.md / AGENTS.md if present.
$rules
Cite every claim as file:line. Mark each finding with a confidence (high/medium/low) and do not report anything you did not check in the code."
if [ -n "${BASE:-}" ]; then
    preamble="$preamble
Task: review the changes on this branch against $BASE. Read them with git log $BASE..HEAD and git diff $BASE...HEAD. Report bugs, broken project rules and results the change makes wrong; ignore style."
fi
prompt="$preamble

$(cat "$prompt_file")"

cd "$work/repo"
start=$(date +%s)
status=0
case "$tool" in
codex)
    model=${MODEL:-gpt-6.2-astra}
    sandbox=read-only; [ "$mode" = write ] && sandbox=workspace-write
    codex exec --ephemeral -s "$sandbox" -m "$model" -c model_reasoning_effort="$effort" \
        -o "$out" "$prompt" </dev/null >"$out.log" 2>&1 || status=$?
    ;;
gemini)
    model=${MODEL:-gemini-4-hydrogen-$effort}
    settings="$work/agy_settings.json"
    # A denied tool aborts a headless agy run with no output, so the allow list
    # must cover every command the preamble permits.
    allow='"command(grep)","command(rg)","command(cat)","command(head)","command(tail)","command(sed)","command(wc)","command(ls)","command(find)","command(git log)","command(git show)","command(git diff)","command(git status)"'
    extra=()
    if [ "$mode" = write ]; then
        allow="$allow,\"command(python3)\",\"command(python)\""
        extra=(--mode accept-edits)
    fi
    printf '{"agentMode":"","permissions":{"allow":[%s]}}\n' "$allow" >"$settings"
    # ${extra[@]+...}: macOS bash 3.2 treats an empty array as unbound under set -u
    agy -p "$prompt" --model "$model" --sandbox ${extra[@]+"${extra[@]}"} --settings "$settings" \
        --print-timeout 0 </dev/null >"$out" 2>"$out.log" || status=$?
    ;;
*) echo "unknown tool: $tool" >&2; exit 2 ;;
esac
secs=$(( $(date +%s) - start ))

if [ "$status" -ne 0 ] || [ ! -s "$out" ]; then
    # an empty answer is a denied command (agy) or a spent plan limit; say which
    echo "no answer from $tool after ${secs}s (exit $status); last lines of $out.log:" >&2
    tail -5 "$out.log" >&2
    if grep -qiE 'usage limit|rate limit|quota|exceeded|429' "$out.log"; then
        echo "looks like the plan limit: hand the task to Claude (Fable) instead" >&2
    fi
    exit 3
fi

# Gemini has no read-only sandbox (its allow list includes find and sed), so check
if [ "$mode" = read ] && ! git status --porcelain | cmp -s - "$work/before"; then
    echo "warning: $tool changed files in the clone during a read-only run" >&2
fi
if [ "$mode" = write ]; then
    git add -A -N . && git diff >"$out.patch"
    echo "patch:  $out.patch ($(grep -c '^+[^+]' "$out.patch" || true) added lines)"
fi
echo "answer: $out"
echo "time:   ${secs}s ($tool, ${model:-?}, effort $effort, $mode)"
```

使い方の例:

```bash
# 採用前の穴探し（Codex astra、high）
EFFORT=high scripts/ai/ask.sh codex prompt.md out.md

# 小さな差分のマージ前レビュー
REV=feature/foo BASE=develop MODEL=gpt-6.2-sol EFFORT=low scripts/ai/ask.sh codex focus.md out.md

# 小さな修正の下書き（コピーの中で編集し、差分を out.md.patch に保存）
MODE=write MODEL=gpt-6.2-sol scripts/ai/ask.sh codex bug.md out.md

# 全体を読む仕事（Gemini Neon。15〜40分かかるのでバックグラウンドで）
MODEL=gemini-4-neon-high scripts/ai/ask.sh gemini prompt.md out.md
```

問題文には「何を」「どの範囲で」「何件まで」だけを書きます。読むだけの約束、file:line で根拠を書くこと、確信度を付けることは、スクリプトが前置きとして足します。

## 6. 導入の手順

1. **CLI の準備**: `codex`（`codex login` 済み）と `agy`（`agy models` でモデルが出る）が PATH にあるか確かめます。
   Codex を Git の外で動かすときは、`--skip-git-repo-check` が要ります（スクリプトはクローンの中で動かすので不要です）。
2. **スクリプトを置く**: §5 のスクリプトを `scripts/ai/ask.sh` に置き、`chmod +x` します。
3. **プロジェクトの説明**: `scripts/ai/brief.md` に2〜4行で書きます。何のプロジェクトか、大きい記録ファイルはどれか（「grep で読むこと」と添える）、触ってはいけないもの、などです。
4. **AGENTS.md**: Codex などが読むファイルです。「ルールは CLAUDE.md にある。ask.sh から呼ばれたときは使い捨てのクローンの中なのでコミットしない」と書いておきます。
5. **CLAUDE.md**: §7 の文章を貼ります。
6. **試験**: §8 の試験を一度回し、そのプロジェクトでの結果を §4 の表のように残します。

## 7. CLAUDE.md に貼る文章

```markdown
## Other AIs (Codex, Antigravity)

Claude Code owns the working tree; Codex (GPT) and Antigravity (Gemini) are
second opinions, called through `scripts/ai/ask.sh` on a throwaway clone —
never in this tree. Use each model the way its vendor describes it:
Claude Opus 5.5 by default, Fable 5.2 for the hardest work, Sonnet 5.5 for
well-scoped subtasks, Haiku 5.5 for narrow high-volume work; Codex astra for
complex review, sol for everyday coding, terra for visual checks, luna only
for easy questions; Gemini 4 Hydrogen by default, Neon for whole-repo reading,
Carbon/Argon only for the final check before a release.

- **Budget.** Claude runs on a Max plan; Codex and Gemini on Plus plans that
  stop quickly. Volume goes to Claude. Codex and Gemini are for checkpoints
  only, at effort `medium` (the `ask.sh` default); `high` only before an
  adoption or release decision; `xhigh` and above only when the owner asks.
- **Before reporting a result**: a Claude Fable subagent audits the code behind it.
- **Before adopting or releasing**: add Codex gpt-6.2-astra (high) and
  Gemini 4 Neon (high; Carbon for the heaviest calls), once each.
- **Before merging**: `REV=<branch> BASE=<base> ask.sh codex`, gpt-6.2-sol low
  for a small diff, astra medium for one that changes behaviour or a conclusion.
- **Whole-repo reading**: Gemini 4 Neon in the background, at most weekly.
- What they report is a hypothesis: check it in the code before acting. If one
  hits its plan limit, hand the task to Claude and say so.
```

## 8. 自分のプロジェクトで確かめる試験

公式の説明やベンチマークは参考です。いちばん効くのは、そのプロジェクトで答えの分かっている問題を解かせることです。

1. **題材を選ぶ**: 過去に直したバグを1つ選び、その修正の直前のコミット（`<rev>`）を使います。
2. **穴探しの問題**: 「このファイル群とその依存を読み、結果を誤らせるバグを最大8件。file:line、何が悪いか、具体的な影響、確信度」と書きます。修正したバグのことは書きません。
3. **修正の問題**: そのバグを、バグ報告の形で渡します。
4. **回す**:
   ```bash
   REV=<rev> MODEL=<model> EFFORT=high scripts/ai/ask.sh codex  audit.md out_<model>.md
   REV=<rev> MODE=write MODEL=<model> scripts/ai/ask.sh codex fix.md fix_<model>.md
   ```
   Claude は、新しいセッション（`claude -p --model <model> --allowedTools "Read,Grep,Glob"`）かサブエージェントで、同じ文面を解かせます。
5. **採点する**: 既知の件数、時間、新しい指摘のうちコードで確かめて本物だった数、外れの数を数えます。修正の問題は、本物の修正の差分と比べます。
6. **使用量に注意する**: Plus プランの側は、モデルの数×問題の数で使い切ることがあります。試験は導入のときと、大きなモデルの更新があったときだけにします。

## 9. 運用でつまずいた点

- **Gemini（agy）は、許可していないコマンドを1つでも使おうとすると、何も出さずに止まります。**
  空の答えが返ったら、まず `.log` を見ます。許可の一覧は前置きで約束したコマンドと必ず合わせます。
  書き換えをさせる場合は `python3` も許可します（自分の修正を確かめようとするため）。
- **`codex review --base` は問題文を受け付けません。** そのため差分レビューは、`codex exec` に「git diff BASE...HEAD を読んでレビューして」と頼む形にしています。
- **クローンには、Git で追跡していないファイル（データや生成物）が入りません。** 必要なものは `INCLUDE` で渡します。
- **Gemini は遅いです**（Hydrogen で数分、Neon・Carbon は15〜40分）。急ぎの確認には回さず、バックグラウンドで走らせて終わりの通知を待ちます。
- **時間をかけること自体が Gemini の持ち味です。** 打ち切らずに待ちます。
- **Codex は、stdin が開いたままだと入力を待って止まります**（バックグラウンド実行など。ログは `Reading additional input from stdin...` のまま）。
  そのため、スクリプトでは `</dev/null` を渡しています。
