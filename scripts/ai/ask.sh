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
# paths DIRTY or INCLUDE put in the clone; the snapshots keep them even when
# they are ignored, so a change to one is neither lost nor shown as new
forced=()
if [ "${DIRTY:-0}" = 1 ]; then
    git -C "$repo" diff HEAD | git -C "$work/repo" apply --allow-empty
    while IFS= read -r -d '' f; do forced+=("$f"); done < <(git -C "$repo" diff HEAD --name-only -z)
fi
# link_in <root> <rel>: print the first part of <root>/<rel> that is a symlink.
# A link anywhere on the path, not only at its end, can lead outside <root>.
link_in() {
    local path=$1 part
    local IFS=/
    for part in $2; do
        path="$path/$part"
        if [ -L "$path" ]; then echo "$path"; return; fi
    done
}
set -f # INCLUDE is a space-separated list of plain paths, never a pattern
for p in ${INCLUDE:-}; do
    case "$p" in /*) echo "INCLUDE refused: $p" >&2; exit 2 ;; esac
    # ./a//b/ -> a/b
    raw=$p
    p=$(printf '/%s/' "$p" | sed -e 's#//*#/#g' -e :a -e 's#/\./#/#' -e ta)
    p=${p#/}; p=${p%/}
    # macOS compares names without case, so .ENV.local is .env.local there
    lower=$(printf '%s' "$p" | tr '[:upper:]' '[:lower:]')
    case "/$lower/" in
    //|*/../*|*/.env*|*/.git/*) echo "INCLUDE refused: $raw" >&2; exit 2 ;;
    esac
    # a folder or link may still carry a secret in
    if [ -n "$(link_in "$repo" "$p")" ] || [ ! -e "$repo/$p" ] ||
        [ -n "$(find "$repo/$p" \( -iname '.env*' -o -iname .git -o -type l \) -print -quit)" ]; then
        echo "INCLUDE refused (missing, .env file or symlink): $p" >&2; exit 2
    fi
    # REV may have a link where the live tree has a folder; copying through it
    # would write outside the clone. Only the paths the copy writes matter.
    if [ -n "$(link_in "$work/repo" "$p")" ]; then
        echo "INCLUDE refused (symlink in the clone at $rev): $p" >&2; exit 2
    fi
    # Every path the copy writes, and its kind in the live tree; the clone must
    # have nothing there, or the same kind and no link (a file copied onto a
    # folder would land inside it).
    while IFS= read -r -d '' src; do
        dst="$work/repo/${src#"$repo/"}"
        if [ -L "$dst" ]; then
            echo "INCLUDE refused (symlink in the clone at $rev): ${src#"$repo/"}" >&2; exit 2
        fi
        src_dir=0 dst_dir=0
        [ -d "$src" ] && src_dir=1
        [ -d "$dst" ] && dst_dir=1
        if [ -e "$dst" ] && [ "$src_dir" != "$dst_dir" ]; then
            echo "INCLUDE refused (a file in one tree, a folder in the other at $rev): ${src#"$repo/"}" >&2
            exit 2
        fi
    done < <(find "$repo/$p" -print0)
    if [ -d "$repo/$p" ]; then
        # copy the contents, so a folder the clone already has is not nested in itself
        mkdir -p "$work/repo/$p"
        cp -R "$repo/$p/." "$work/repo/$p"
    else
        mkdir -p "$work/repo/$(dirname "$p")"
        cp "$repo/$p" "$work/repo/$p"
    fi
    forced+=("$p")
done
set +f

# snapshot <base>: print the tree id of the clone's files as they are now. It
# goes through a separate index, so it moves neither HEAD nor the index the
# tool sees, and still counts files the tool stages or commits. It starts from
# <base>, so a file already there stays in even when the tool adds it to
# .gitignore, and is never shown as deleted unless it is gone. Ignored files
# DIRTY or INCLUDE put there are added too. Read mode adds every new ignored
# file, so a write to one of them is noticed as well.
snapshot() {
    local index="$work/snapshot.index" force=() f
    [ "$mode" = read ] && force=(-f)
    rm -f "$index"
    (
        set -e # a command substitution does not inherit it
        cd "$work/repo"
        export GIT_INDEX_FILE="$index"
        git read-tree "$1"
        git add -A ${force[@]+"${force[@]}"} .
        for f in ${forced[@]+"${forced[@]}"}; do
            if [ -e "$f" ]; then git add -A -f -- "$f"; fi
        done
        git write-tree
    )
}
# git_state: HEAD (and the branch it is on), the branches and what is staged
# in the clone's own index. Staging changes no file, so the snapshots cannot
# see it.
git_state() {
    (cd "$work/repo" && {
        git rev-parse HEAD
        git symbolic-ref -q HEAD || echo detached
        git for-each-ref
        git ls-files -s
    } | git hash-object --stdin)
}

if [ "$mode" = write ]; then
    rules="You may edit files in this checkout. Do not commit and do not run long jobs. You may run python3 for a compile check or a small synthetic test. Finish with a short summary of what you changed and why."
else
    rules="Read-only: do not create or modify any file. Allowed shell commands: grep, rg, cat, head, tail, sed -n (never sed -i), wc, ls, find (never -delete, -exec, -execdir, -ok or -fprint), git log, git show, git diff, git status. Do not run python."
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

# Compare with the clone as the tool found it, so the patch and the read-only
# check cover only what the tool changed, not what DIRTY or INCLUDE put there
before=$(snapshot HEAD)
# The ignored files DIRTY or INCLUDE put there. The snapshots cannot show one
# the tool renamed or deleted, so write mode stops if one is gone afterwards.
kept=()
if [ "$mode" = write ]; then
    while IFS= read -r -d '' f; do
        if git -C "$work/repo" check-ignore -q -- "$f"; then kept+=("$f"); fi
    done < <(cd "$work/repo" && for f in ${forced[@]+"${forced[@]}"}; do
        if [ -e "$f" ]; then find "$f" -type f -print0; fi
    done)
fi
state_before=$(git_state)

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

after=$(snapshot "$before")
# Gemini has no read-only sandbox, and its allow list includes find and sed,
# which can write (find -delete / -exec, sed -i), so check. This compares file
# contents, so it also sees a change to a file DIRTY had already changed, and
# the clone's git state, so it sees staging or a commit too; it cannot see a
# write outside the clone.
if [ "$mode" = read ]; then
    if [ "$before" != "$after" ]; then
        echo "warning: $tool changed files in the clone during a read-only run:" >&2
        git diff --stat "$before" "$after" >&2
    fi
    if [ "$state_before" != "$(git_state)" ]; then
        echo "warning: $tool changed the clone's index, HEAD or branches during a read-only run" >&2
    fi
fi
if [ "$mode" = write ]; then
    for f in ${kept[@]+"${kept[@]}"}; do
        if [ ! -e "$work/repo/$f" ]; then
            echo "warning: $tool removed or renamed the ignored file $f; no patch written, because applying it would delete your copy without adding the new one. Answer: $out" >&2
            exit 4
        fi
    done
    git diff --binary "$before" "$after" >"$out.patch"
    echo "patch:  $out.patch ($(grep -c '^+[^+]' "$out.patch" || true) added lines)"
fi
echo "answer: $out"
echo "time:   ${secs}s ($tool, ${model:-?}, effort $effort, $mode)"
