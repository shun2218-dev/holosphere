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
