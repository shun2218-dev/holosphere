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
# Four checks are stricter than the workflow's. The run fails if the channel list
# is malformed or empty (the workflow can poll nothing and still succeed). A
# malformed poll response also fails the run, but only after the other channels
# have been polled. The workflow stops there if a successful response is empty or
# isn't JSON. It can still succeed if `ingestedIds` is an object or counts are missing.
# The run also fails if YouTube
# didn't return video details (`youtubeFailed`, #323), which the workflow ignores.
# A response without that count is malformed: it must never pass as zero.
# Finally, one lost poll response fails the run, after the other channels have
# been polled. A response is lost if curl couldn't finish the request (such as a
# timeout), or got an HTTP error without the marker that only the poll route adds
# to its own errors ("failedBefore": "videos.list"). Gateways can send the same
# status, or a similar {"error": "<text>"}. Errors from site versions without the
# marker are lost too. Nobody knows if videos.list failed, so no limit applies.
# Marked errors all come before videos.list, so they only count toward
# MAX_HTTP_FAILED. The workflow allows up to four failures of either kind.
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
: "${MAX_QUOTA_EXHAUSTED:=1}" # any hard-cap 429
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
    fi
    continue
  fi

  # A missing or non-numeric count must not pass as zero. Nor can a huge one: bash
  # arithmetic breaks above 2^63 - 1, which would skip the limit checks below. With
  # at most 1,000,000 a channel, the totals would need over 9 trillion channels to
  # get that high. Real counts are at most about 15.
  if ! summary=$(jq -ces '
    def count: type == "number" and . >= 0 and . <= 1000000 and . == floor;
    if length == 1 and (.[0] | type == "object"
      and ([.ingested, .skippedExisting, .deferred, .skippedNotFinished, .youtubeFailed, .geminiFailed,
            .invalid, .dbFailed, (.skippedQuarantined // 0), (.quotaExhausted // 0)] | all(count))
      and (.ingestedIds | type == "array" and all(type == "string")))
    then .[0] else error("bad shape") end
  ' <<<"${response}" 2>/dev/null); then
    malformed=$((malformed + 1))
    echo "WARNING: POST /api/ingestion/poll returned a malformed response for channel ${channel_id}" >&2
    continue
  fi

  echo "${channel_id}: $(jq -c '{ingested, skippedExisting, skippedQuarantined, deferred, youtubeFailed, geminiFailed, quotaExhausted, invalid, dbFailed}' <<<"${summary}")"
  summaries=$(jq -c --argjson s "${summary}" '. + [$s]' <<<"${summaries}")
done <<<"${channel_ids}"

# One line that other tools can read (R7).
agg=$(jq -c '
  def total(f): (map(f) | add // 0) | floor;
  {
    channels: length,
    ingested: total(.ingested),
    skippedExisting: total(.skippedExisting),
    skippedQuarantined: total(.skippedQuarantined // 0),
    deferred: total(.deferred),
    skippedNotFinished: total(.skippedNotFinished),
    youtubeFailed: total(.youtubeFailed),
    geminiFailed: total(.geminiFailed),
    quotaExhausted: total(.quotaExhausted // 0),
    quotaReason: ([.[].quotaReason // empty]
                  | (map(select(. != "unknown")) + .) | first // null),
    invalid: total(.invalid),
    dbFailed: total(.dbFailed)
  }' <<<"${summaries}")
echo "Aggregate: ${agg}"
echo "HTTP-failed channel polls: ${http_failed} / ${count}"
echo "Lost poll responses: ${lost} / ${count}"
echo "Malformed poll responses: ${malformed} / ${count}"
ingested_ids=$(jq -r '[.[].ingestedIds[]] | join(", ")' <<<"${summaries}")
if [[ -n "${ingested_ids}" ]]; then
  echo "Ingested: ${ingested_ids}"
fi

youtube_failed=$(jq -r '.youtubeFailed' <<<"${agg}")
gemini_failed=$(jq -r '.geminiFailed' <<<"${agg}")
quota_exhausted=$(jq -r '.quotaExhausted' <<<"${agg}")
db_failed=$(jq -r '.dbFailed' <<<"${agg}")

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
if (( malformed > 0 )); then
  error "${malformed} poll response(s) were malformed"
  fail=1
fi
exit "${fail}"
