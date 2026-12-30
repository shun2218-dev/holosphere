#!/usr/bin/env bash
#
# Incremental ingest: poll every registered channel, one request at a time.
#
# The same job as .github/workflows/incremental-ingest.yml, without anything
# specific to GitHub. The workflow keeps its own copy while it is the fallback, so
# change both (limits, messages) until that workflow is removed.
#
# Do NOT run the polls in parallel: that would overload the Vercel Hobby
# functions and the Postgres connection pool.
#
# Below, "the other channels have been polled" assumes the run finishes. The AWS job
# stops after 30 minutes. If that comes first, it still fails, but later channels, the
# totals and the final errors can be missing.
#
# Eight checks are stricter than the workflow's. The run fails if the channel list
# is malformed or empty (the workflow can poll nothing and still succeed). A
# malformed poll response also fails the run, but only after the other channels
# have been polled. The workflow stops there if a successful response is empty or
# isn't JSON. It can still succeed if `ingestedIds` is an object or counts are missing.
# The run also fails if YouTube
# didn't return video details (`youtubeFailed`, #323), which the workflow ignores.
# A response without that count is malformed: it must never pass as zero.
# One lost poll response also fails the run, after the other channels have
# been polled. A response is lost if curl couldn't finish the request (such as a
# timeout), or got an HTTP error without the marker that only the poll route adds
# to its own errors ("failedBefore": "videos.list"). Gateways can send the same
# status, or a similar {"error": "<text>"}. Errors from site versions without the
# marker are lost too. Nobody knows if videos.list failed, so no limit applies.
# Marked errors all come before videos.list, so they aren't lost. They count toward
# MAX_HTTP_FAILED, and the feed rule below can also fail the run. The workflow
# allows up to four failed polls of any kind.
#
# Two are about the RSS feeds (#325), and have no limit to change:
# - Every feed the site tries to read must be readable. A marked error must also
#   say that the feed isn't why it failed ("feed": "not-read"), or it counts as a
#   feed failure. "not-read" errors only count toward MAX_HTTP_FAILED. A
#   successful response must say "feed": "ok" and include `candidates`, the number
#   of videos in the feed, or it's malformed. Site versions from before #325 don't
#   send `feed`. If a feed loaded but they found no video IDs in it, such as an
#   error page, they reported 0 candidates.
# - At least one feed must have videos. Feeds that weren't read never count, so a
#   run can't pass when the polls that worked found none. One empty feed is fine.
#   So is a run with nothing new: those feeds still have videos (already saved).
#
# The last two are about Gemini's answers (#355), and have no limit to change either:
# - No answer check may fail. The site sends a fixed, invented video to Gemini before
#   it retries a video that failed, and after a blocked, empty or unusable answer. If
#   that check fails for any reason, the site can't tell whether it's safe to go on,
#   so it stops and leaves the channel's other videos for later. A successful
#   response must say "answerCheck": "not-needed", "ok" or "failed", or it's
#   malformed. Site versions from before #355 don't send it, so this script
#   fails with them, but only after the other channels have been polled. They can
#   still save videos and call Gemini without a check. So once this script is on
#   main, don't run it, not even as a test, until the site with #355 is live.
# - Two or more videos can't fail in Gemini in a run where none was saved or `invalid`,
#   even if every check passed. Two is the smallest number that can't be just one bad
#   video. `dbFailed` isn't counted with them: a video that couldn't be saved did get
#   a usable answer, but that count also includes failure markers that couldn't be
#   saved. MAX_GEMINI_FAILED is a separate limit.
#
# `skippedOtherChannel` is only reported: videos in a feed that a channel outside the
# roster uploaded, which the site doesn't save (#583). It never fails the run, and site
# versions from before #583 don't send it.
#
# Required: APP_URL (https origin) and INGEST_API_KEY.
# Optional limits: the run fails when a count reaches its limit.
#   MAX_YOUTUBE_FAILED=1  MAX_GEMINI_FAILED=10  MAX_QUOTA_EXHAUSTED=1
#   MAX_DB_FAILED=1  MAX_HTTP_FAILED=5
set +x
set -euo pipefail

error() {
  echo "ERROR: $*" >&2
}

die() {
  error "$@"
  exit 1
}

[[ -n "${APP_URL:-}" ]] || die 'APP_URL must be set'
[[ -n "${INGEST_API_KEY:-}" ]] || die 'INGEST_API_KEY must be set'
# Child processes don't need the key in their environment.
export -n INGEST_API_KEY

APP_URL="${APP_URL%/}"
# https only, so the key is never sent unencrypted.
[[ "${APP_URL}" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] ||
  die 'APP_URL must be an https origin, such as https://holosphere.example.com'
[[ ! "${INGEST_API_KEY}" =~ [[:space:]] ]] || die 'INGEST_API_KEY contains whitespace'

# The site retries 5xx, network and parsing errors within its time limit, but not
# 403 or 429. New videos can drop out of the RSS feed before the next run, so even
# one that failed matters.
: "${MAX_YOUTUBE_FAILED:=1}"
: "${MAX_GEMINI_FAILED:=10}"  # scattered blocks clear up by themselves; a spike means trouble
: "${MAX_QUOTA_EXHAUSTED:=1}" # any hard cap from Gemini (402, or 429)
: "${MAX_DB_FAILED:=1}"       # the DB should never reject a validated upsert
: "${MAX_HTTP_FAILED:=5}"     # failed poll requests, lost ones included
for name in MAX_YOUTUBE_FAILED MAX_GEMINI_FAILED MAX_QUOTA_EXHAUSTED MAX_DB_FAILED MAX_HTTP_FAILED; do
  # Arithmetic below would otherwise evaluate whatever text is in the variable.
  [[ "${!name}" =~ ^(0|[1-9][0-9]{0,8})$ ]] || die "${name} must be a whole number"
done

# curl reads the header from a pipe, so the key is not in its arguments, which
# other processes can see. `printf` is a shell builtin.
api() {
  curl -sS --proto '=https' \
    -H @<(printf 'Authorization: Bearer %s\n' "${INGEST_API_KEY}") "$@"
}

# --fail, because --fail-with-body would also print the body of each try that is
# retried, in front of the list.
channels=$(api --fail --max-time 60 --retry 2 "${APP_URL}/api/ingestion/channels") ||
  die 'GET /api/ingestion/channels failed'
channel_ids=$(jq -ers '
  if length == 1 and (.[0] | type == "object" and (.channels | type == "array")) then .[0] else error("bad shape") end
  | if (.channels | length) > 0 and .count == (.channels | length)
      and all(.channels[]; type == "object" and (.channelId | type == "string" and test("^[A-Za-z0-9_-]+$")))
    then .channels[].channelId else error("bad channels") end
' <<<"${channels}" 2>/dev/null) ||
  die 'GET /api/ingestion/channels returned a malformed or empty list'
count=$(jq -r '.count' <<<"${channels}")
echo "Registry returned ${count} channel(s)."

summaries='[]'
http_failed=0
lost=0
feed_failed=0
malformed=0
while IFS= read -r channel_id; do
  # Generous timeout: a poll that finds 12 new videos sends each one through
  # Gemini before it responds.
  curl_status=0
  response=$(api --fail-with-body --max-time 600 -X POST -H 'Content-Type: application/json' \
    -d "{\"channelId\":\"${channel_id}\"}" "${APP_URL}/api/ingestion/poll" </dev/null) ||
    curl_status=$?
  if (( curl_status != 0 )); then
    http_failed=$((http_failed + 1))
    echo "WARNING: POST /api/ingestion/poll failed for channel ${channel_id}" >&2
    # 22 is an HTTP error. Only the route adds this marker (failedBeforeVideosList).
    if (( curl_status != 22 )) ||
      ! jq -es 'length == 1 and (.[0] | type == "object" and (.error | type == "string")
        and .failedBefore == "videos.list")' \
        <<<"${response}" >/dev/null 2>&1; then
      lost=$((lost + 1))
      echo "WARNING: there was no usable answer for channel ${channel_id} (curl exit code ${curl_status})" >&2
    elif ! jq -e '.feed == "not-read"' <<<"${response}" >/dev/null 2>&1; then
      feed_failed=$((feed_failed + 1))
      echo "WARNING: the site couldn't read the RSS feed of channel ${channel_id}, or didn't say whether it did" >&2
    fi
    continue
  fi

  # A missing or non-numeric count must not pass as zero. Nor can a huge one: bash
  # arithmetic breaks above 2^63 - 1, which would skip the limit checks below. With
  # at most 1,000,000 a channel, the totals would need over 9 trillion channels to
  # get that high. Real counts are at most about 15.
  if ! summary=$(jq -ces '
    def count: type == "number" and . >= 0 and . <= 1000000 and . == floor;
    if length == 1 and (.[0] | type == "object" and .feed == "ok"
      and ([.candidates, .ingested, .skippedExisting, .deferred, .skippedNotFinished, .youtubeFailed, .geminiFailed,
            .invalid, .dbFailed, (.skippedQuarantined // 0), (.quotaExhausted // 0)] | all(count))
      and (.answerCheck | . == "not-needed" or . == "ok" or . == "failed")
      and (.ingestedIds | type == "array" and all(type == "string")))
    then .[0] else error("bad shape") end
  ' <<<"${response}" 2>/dev/null); then
    malformed=$((malformed + 1))
    echo "WARNING: POST /api/ingestion/poll returned a malformed response for channel ${channel_id}" >&2
    continue
  fi

  echo "${channel_id}: $(jq -c '{candidates, ingested, skippedExisting, skippedQuarantined, deferred, youtubeFailed, geminiFailed, quotaExhausted, invalid, dbFailed, answerCheck, skippedOtherChannel}' <<<"${summary}")"
  summaries=$(jq -c --argjson s "${summary}" '. + [$s]' <<<"${summaries}")
done <<<"${channel_ids}"

# One line that other tools can read (R7).
agg=$(jq -c '
  def total(f): (map(f) | add // 0) | floor;
  {
    channels: length,
    candidates: total(.candidates),
    ingested: total(.ingested),
    skippedExisting: total(.skippedExisting),
    skippedQuarantined: total(.skippedQuarantined // 0),
    deferred: total(.deferred),
    skippedNotFinished: total(.skippedNotFinished),
    skippedOtherChannel: total(.skippedOtherChannel | numbers),
    youtubeFailed: total(.youtubeFailed),
    geminiFailed: total(.geminiFailed),
    quotaExhausted: total(.quotaExhausted // 0),
    quotaReason: ([.[].quotaReason // empty]
                  | (map(select(. != "unknown")) + .) | first // null),
    invalid: total(.invalid),
    dbFailed: total(.dbFailed),
    answerChecksFailed: (map(select(.answerCheck == "failed")) | length)
  }' <<<"${summaries}")
echo "Aggregate: ${agg}"
echo "HTTP-failed channel polls: ${http_failed} / ${count}"
echo "Lost poll responses: ${lost} / ${count}"
echo "RSS feed failures: ${feed_failed} / ${count}"
echo "Malformed poll responses: ${malformed} / ${count}"
ingested_ids=$(jq -r '[.[].ingestedIds[]] | join(", ")' <<<"${summaries}")
if [[ -n "${ingested_ids}" ]]; then
  echo "Ingested: ${ingested_ids}"
fi

candidates=$(jq -r '.candidates' <<<"${agg}")
youtube_failed=$(jq -r '.youtubeFailed' <<<"${agg}")
gemini_failed=$(jq -r '.geminiFailed' <<<"${agg}")
quota_exhausted=$(jq -r '.quotaExhausted' <<<"${agg}")
db_failed=$(jq -r '.dbFailed' <<<"${agg}")
answer_checks_failed=$(jq -r '.answerChecksFailed' <<<"${agg}")
saved_or_invalid=$(jq -r '.ingested + .invalid' <<<"${agg}")

fail=0
if (( youtube_failed >= MAX_YOUTUBE_FAILED )); then
  error "youtubeFailed=${youtube_failed} breached the threshold (${MAX_YOUTUBE_FAILED}) — videos.list failed or timed out for that many new videos; check the site's logs for the cause, such as the YouTube daily quota or the API key"
  fail=1
fi
if (( gemini_failed >= MAX_GEMINI_FAILED )); then
  error "geminiFailed=${gemini_failed} breached the threshold (${MAX_GEMINI_FAILED})"
  fail=1
fi
if (( quota_exhausted >= MAX_QUOTA_EXHAUSTED )); then
  # Depleted credits never come back by themselves, but a daily quota does, so the
  # message must say which it was (#276). Keep the wording in step with
  # `describeHardCap` (src/ingestion/retry.ts).
  quota_reason=$(jq -r '.quotaReason // "unknown"' <<<"${agg}")
  case "${quota_reason}" in
    billing-depleted)
      remedy='the Gemini prepaid credits are depleted — this does NOT reset at midnight; top up billing in AI Studio' ;;
    daily-quota)
      remedy='the Gemini per-day quota is exhausted — it resets at midnight Pacific' ;;
    *)
      remedy='a hard-cap Gemini 429 (per-day quota or depleted credits) — check the quota AND the billing balance in AI Studio' ;;
  esac
  error "quotaExhausted=${quota_exhausted} (${quota_reason}) — ${remedy}"
  fail=1
fi
if (( db_failed >= MAX_DB_FAILED )); then
  error "dbFailed=${db_failed} breached the threshold (${MAX_DB_FAILED})"
  fail=1
fi
if (( http_failed >= MAX_HTTP_FAILED )); then
  error "${http_failed} channel poll(s) failed over HTTP (threshold ${MAX_HTTP_FAILED})"
  fail=1
fi
if (( lost > 0 )); then
  error "${lost} poll response(s) were lost, so it is unknown whether videos.list failed; check the site's logs for a timeout or crash"
  fail=1
fi
if (( feed_failed > 0 )); then
  error "${feed_failed} RSS feed(s) couldn't be read, or the site didn't say, so new videos may be missed; check the site's logs for the cause, and that it includes #325"
  fail=1
fi
if (( candidates == 0 )); then
  error "no RSS feed had any videos (feeds read: $(jq 'length' <<<"${summaries}") of ${count}); the feed format may have changed"
  fail=1
fi
if (( answer_checks_failed > 0 )); then
  error "${answer_checks_failed} Gemini answer check(s) failed, so those channels made no more tries; check the site's logs for the cause, such as a changed answer format, a quota or a network error"
  fail=1
fi
if (( gemini_failed >= 2 && saved_or_invalid == 0 )); then
  error "no video was saved or invalid, and ${gemini_failed} failed in Gemini; check the site's logs for the cause"
  fail=1
fi
if (( malformed > 0 )); then
  error "${malformed} poll response(s) were malformed"
  fail=1
fi
exit "${fail}"
