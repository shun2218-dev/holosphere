# Development Workflow Rules

These rules define the **mandatory** development lifecycle for this project — from
ideation through release. They apply to every contributor, **human and AI agent
alike**. When operating autonomously, you (Claude Code) must follow this process
exactly; do not skip stages for the sake of speed.

The lifecycle has three phases:

```
1. Pre-Implementation  ──▶  2. Implementation  ──▶  3. Release
   (plan + issue)            (branch + PR + self-review)   (release branch + tag)
```

Branch model (see [[holosphere-branch-layout]] and [`DEVELOPMENT.md`](./DEVELOPMENT.md#ブランチと-ci)):

- **`main`** — production. Vercel and the cron jobs track this branch. Never commit to it directly.
- **`develop`** — integration. The base for all feature work. Never commit to it directly.
- **`feature/*`**, **`fix/*`**, **`chore/*`** — short-lived branches off `develop`.
- **`release/vX.Y.Z`** — release-staging branches off `develop`, merged into `main`.

---

## 1. Pre-Implementation Flow — Planning & Issue Creation

Before writing **any** code, plan the work and capture it in a GitHub Issue.

### 1.1 Persona brainstorm

Simulate a brainstorming session using **multiple expert personas** so the
problem is examined from every relevant angle. Always include the roles that fit
the change; a typical panel is:

- **Product Manager** — the user problem, scope, acceptance criteria, priorities.
- **Frontend Engineer** — UI/UX, component design, accessibility, state.
- **Backend Engineer** — data model, API contracts, validation, edge cases.
- **Infrastructure Engineer** — deployment, runtime/Vercel constraints, crons, env, observability.
- **Domain specialist(s)** — any expert the task demands (e.g. data ingestion, security, performance).

The brainstorm must produce, in concrete terms:

- **Requirements** — what the change must accomplish and why.
- **Specifications** — the expected behavior, interfaces, and acceptance criteria.
- **Implementation strategy** — the approach, the files/modules affected, risks, and the test plan.

### 1.2 Create a GitHub Issue

Record the agreed strategy as a GitHub Issue using the `gh` CLI:

```bash
gh issue create \
  --title "<concise summary>" \
  --body "$(cat <<'EOF'
## Problem
<the user problem / motivation>

## Proposed strategy
<approach, affected files/modules, risks>

## Acceptance criteria
- [ ] <criterion 1>
- [ ] <criterion 2>

## Test plan
<what will be tested and how>
EOF
)"
```

### 1.3 Keep issues granular

- Keep each Issue **small and focused** so the resulting branch and PR stay
  reviewable.
- When a piece of work is large, split it into **parent and child Issues** and
  deliver each child as its own branch/PR. Reference the parent from each child
  (e.g. `Part of #123`).

### 1.4 Exception for trivial changes

For trivial changes — typos, copy tweaks, small CSS adjustments — the persona
brainstorm **may be skipped**. Creating an Issue is still **recommended** so the
change is traceable.

---

## 2. Implementation Flow — Development & Review

### 2.1 Ground rules

- All work must be based on an **existing Issue**.
- **Direct commits to `develop` or `main` are STRICTLY FORBIDDEN.**
- Always create a new branch **off `develop`**:

```bash
git switch develop
git pull --ff-only
git switch -c feature/<short-description>   # or fix/… or chore/…
```

### 2.2 Pull Request & closing keywords

Open the PR with the `gh` CLI and include a **closing keyword** so the linked
Issue gets closed. Use `Closes #123` (or `Fixes #123` / `Resolves #123`) in the PR
body, and ideally in a commit message too. The default branch is `main`, so GitHub
does not close the Issue when the PR merges into `develop`; it is closed when the
release that ships the PR is published (§3.7). **Put `Closes #123` at the start of its
own line** (a list item like `- Closes #123` is fine): the release workflow ignores a
keyword in the middle of a sentence, in an indented line or in a code block:

```bash
gh pr create \
  --base develop \
  --title "<concise summary>" \
  --body "Closes #123

## Summary
<what changed and why>

## Test plan
<how it was verified>"
```

> A PR that does not reference its Issue with a closing keyword is incomplete.

A PR that changes behaviour also adds a line under **Unreleased** in `CHANGELOG.md`.

**When the PR merges, check the linked Issues' checkboxes right away.** Open every Issue
the PR names, compare each acceptance criterion with the code or a recorded check, and tick
the ones that are done. Leave the others unticked and say on the Issue what is left. Don't
wait for the Issue to close: the release closes it automatically, and the boxes get missed.

### 2.3 The Self-Review Loop

Before finalizing a PR, adopt the persona of a **Strict Lead Engineer** and
review your own diff with deliberately high standards. Evaluate at minimum:

- **Test coverage** — are new code paths and edge cases tested? Do tests pass?
- **UI component coverage** — **mandatory for any new or changed UI component.** Does
  every affected component under `src/components/**` ship a colocated `*.stories.tsx`
  with stories for its **populated**, **empty**, and **edge-case / boundary** states
  (e.g. null/hidden values, single data point, long text, the no-shaming ordering)?
  Stories are a CI `verify` gate (`npm run test:stories`) — see [`docs/UI_SPEC.md`](./UI_SPEC.md)
  ("Each new component ships a story + the relevant tests"). **If a touched component
  lacks a story, the self-review does NOT pass** — add the story (or, if a story is
  genuinely not applicable, state why in the PR) before approving.
- **UI and Storybook together** — **every UI update and its Storybook update are one
  set, in the same PR.** This includes changes to how an existing component looks or
  behaves: update the stories that show it. A site-wide design change (fonts, colours,
  spacing) also updates the shared Storybook setup (`.storybook/`) and the affected
  stories. **Look at every affected story** at a desktop and a phone width, and record
  the result in the PR. Passing story tests don't check how the stories look. If nothing
  in Storybook needs to change, say why in the PR.
- **Readability** — clear naming, structure, and comments where intent is non-obvious.
- **Maintainability** — no needless complexity, duplication, or dead code; consistent with existing patterns.
- **Security** — input validation, authz, secret handling, and no injection/leakage risks.

> **Hard gate (UI):** the Strict Lead Engineer **must** explicitly verify Storybook
> coverage for every new/changed component during this review. Treat a missing,
> outdated or states-incomplete story exactly like a failing test — it blocks approval.

Run the loop as follows:

1. Review the diff as the Strict Lead Engineer.
2. If issues are found, **post a clear review comment on the GitHub PR** (see
   §2.3.1) stating the reason and the fix strategy, then implement the fix.
3. Commit and push the fix.
4. **Review again** from step 1.
5. Repeat until the Lead Engineer persona **approves** the code — and record that
   approval on the PR as well.

> **Stuck-loop guard:** if the code is still not approved after **3 iterations**,
> **stop** and ask the human operator for guidance rather than continuing to churn.

### 2.3.1 Reviews MUST be recorded on the GitHub PR

> **Mandatory.** All review comments, feedback, and approvals **MUST be posted
> directly to the GitHub Pull Request using the GitHub CLI** (e.g.
> `gh pr review --comment -b '...'` or `gh pr comment`). **Do not** just output
> the review text in the local chat — that leaves no audit trail. A review that
> exists only in the CLI session does not count as a review.

Use the `gh` CLI to attach the review to the PR so it becomes part of the
permanent history:

```bash
# General review notes / findings (appears in the PR Conversation timeline):
gh pr review <pr-number> --comment -b "Lead Engineer review:
- <finding 1 — reason + fix strategy>
- <finding 2 — reason + fix strategy>"

# A plain comment (alternative to a formal review event):
gh pr comment <pr-number> -b "<comment body>"

# Explicit approval once the loop converges:
gh pr review <pr-number> --approve -b "Approved — all findings addressed."

# Request changes when fixes are still required:
gh pr review <pr-number> --request-changes -b "<what must change and why>"
```

> Note: GitHub does not allow a user to submit a formal `--approve` /
> `--request-changes` **review event on their own PR**. When self-reviewing your
> own PR, post the findings and the approval verdict with `gh pr comment` (or
> `gh pr review --comment`), which is always permitted. Reserve `--approve` /
> `--request-changes` for reviewing **someone else's** PR.

---

## 3. Release Flow

Releases are cut from `develop` into `main` on a dedicated branch.

### 3.1 Create the release branch

```bash
git switch develop
git pull --ff-only
git switch -c release/vX.Y.Z
```

### 3.2 Verify & update documentation

Make the documentation match the **current implementation** before shipping:

- Bump the version (follow [SemVer](https://semver.org/)):
  `npm version X.Y.Z --no-git-tag-version`.
- In `CHANGELOG.md`, move the **Unreleased** entries under a heading for this version.
- Update the affected files in `docs/` so they reflect reality. **`README.md` only has what
  a newcomer needs.** Describe features, operations and jobs in the `docs/` file they
  belong to. A new file or folder in `docs/` gets one line in the README's map. The README stays
  within 10 KB (`npm test` checks the size, the map and the links).
- Commit as `chore(release): vX.Y.Z`.

### 3.3 Inventory the migrations in this release

List the migrations that this release adds on top of what is already on `main`:

```bash
git diff --name-only main...release/vX.Y.Z -- drizzle/
```

If the list is non-empty, the release **carries a schema change** and §3.5 is
mandatory. Note the migration numbers and the objects they create in the release
PR body (e.g. "0018 — `music_songs`, `streams_music_recent_idx`"), and say which
of them are **derived tables** that a nightly job fills (see §3.6).

### 3.4 Open the release PR into `main`

```bash
gh pr create \
  --base main \
  --head release/vX.Y.Z \
  --title "chore(release): vX.Y.Z" \
  --body "Release vX.Y.Z. See CHANGELOG.md for details.

## Migrations
<the §3.3 inventory, or 'none'>"
```

### 3.5 Apply the migrations to production Neon — **before merging**

> **Mandatory when §3.3 found any migration.** Vercel deploys `main`, so the
> moment the release PR merges the new code is live. If the schema is not there
> yet, production throws `relation "…" does not exist` (Postgres 42P01) — this is
> exactly how v1.14.0 broke the Music page.

Wait for CI to go green, then apply **with `release/vX.Y.Z` checked out** —
drizzle-kit reads the migration files from the working tree, so applying from
`develop` or `main` would run a different set:

```bash
git switch release/vX.Y.Z
npm run db:migrate:prod   # ENV_FILE=.env.production drizzle-kit migrate
```

- drizzle-kit tracks what is already applied, so only the unapplied migrations run.
- **Apply before the merge, not after.** Our migrations are additive (new tables,
  new columns, new indexes), and additive schema is backward compatible with the
  code currently deployed — applying first removes the window in which new code
  meets an old schema.
- A **destructive** change (drop / rename / narrowing type change) must NOT be
  applied this way. Split it across two releases (expand → migrate → contract) so
  neither the old nor the new code ever sees a schema it cannot read.
- Production DB writes are **not** a standing permission: the operator runs this
  command, or approves it explicitly, for each release.

### 3.6 Merge, then smoke-check production

- Vercel deploys **only `main`** automatically (`git.deploymentEnabled` in `vercel.json`,
  #590). The Hobby plan stops all deployments, production too, when there were too many in 24
  hours, and previews of every push used them up. CI's `verify` checks that each PR
  builds. If a preview is really needed, start one by hand (`npx vercel`); it counts too.
  If Vercel refuses the production deployment, the old site stays up: redeploy later.
  Before merging, count the last 24 hours' deployments. The limit is 100 a day, but this
  count is only a guide: v1.34.0 deployed with 114 here. Well over 100, expect a refusal.

  ```bash
  for page in 1 2 3; do
    gh api "repos/shun2218-dev/holosphere/deployments?per_page=100&page=$page" \
      --jq '.[]|select((.created_at|fromdate) > (now-86400))|.id'
  done | wc -l
  ```

- Merge once **CI is green** and §3.5 is done. Thorough review already happened
  during the feature phase, so the release PR is primarily a gate for CI, the
  docs/version bump, and the migration.
- After the Vercel deploy finishes, **hit production once for every new surface**
  and confirm the schema and routing are real — do not trust the preview or a
  local run:

```bash
# New table / column: load the page that reads it and check for 42P01.
curl -sS -o /dev/null -w '%{http_code}\n' https://<prod-host>/ja/music

# New or retired route: check the RAW response, not the browser's final page —
# a browser follows a redirect, so a prerendered 200 that should have been a 308
# is invisible to it (and to e2e). See the v1.18.1 entry in CHANGELOG.md.
curl -sSI https://<prod-host>/<retired-path> | head -3
```

- **Derived tables** — the ones a nightly job fills (`music_songs`,
  `analytics_snapshots`, `talent_*` rollups) — are **empty right after the
  migration**. Either run the generating script once against production
  (e.g. `ENV_FILE=.env.production npx tsx src/scripts/refresh-analytics.ts`) or
  wait for the next scheduled run (GitHub Actions or AWS), and say which you chose in the
  release notes. A page reading an empty derived table renders as "no data", not
  as an error — so an empty smoke check is **not** proof that the job ran.
- **After a job, load each page twice and judge by the second response.** The jobs
  mark the cache stale with `revalidateTag(…, 'max')` (#310): the first hit on each
  page may still return the previous page and only starts the refresh in the
  background. The second hit (a few seconds later) shows the new data.

### 3.7 Tag & publish the GitHub Release

Tag the merge commit on `main`:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z

gh release create vX.Y.Z \
  --title "vX.Y.Z" \
  --notes "<release notes — typically the CHANGELOG section for this version>"
```

Publishing the release runs `.github/workflows/close-released-issues.yml`. It reads
the PRs merged since the previous published release (`Merge pull request #N` commits
that GitHub confirms as that PR's merge; drafts and prereleases are skipped unless
this release is a prerelease too), takes the closing keywords (`close`/`fix`/`resolve`
and their forms, `#n` or `shun2218-dev/holosphere#n`) from each PR's title and body,
and closes every Issue still open with a comment naming the release and the PR.
A keyword counts only when it **starts a line** (after at most 3 spaces and an
optional list marker such as `- `), outside fenced code blocks; further keywords may
follow on that line (`Closes #1, fixes #2`). A keyword in the middle of a sentence, in
a line indented 4+ spaces, in a quote (`> …`) or an HTML comment closes nothing, and
neither do `Part of #n`, `Refs #n` or references to other repositories. A PR reverted
in the same range (a `Revert "Merge pull request #N …"` commit, or a merged `Revert …`
PR whose body says `Reverts #N`) is skipped. It closes only for a tag whose release is
published (not a draft). A number that cannot be read is logged and skipped; the workflow fails at the end
only when GitHub returned an unexpected error, so read its log then. To check or re-run
it by hand, start the workflow with the tag (it defaults to a dry run), or run
`node scripts/release/close-released-issues.mjs --tag vX.Y.Z --dry-run`.

After the workflow finishes, **still look at the open Issues** (`gh issue list`):
an Issue whose PR forgot the closing keyword, or was squash-merged, stays open and
must be closed by hand.

### 3.8 Sync `develop` and clean up

- Once production looks fine, open a PR to merge the release **back into `develop`**, so the version bump and any
  release-time fixes are not lost. GitHub has already deleted the release branch (below),
  so push a branch such as `chore/sync-vX.Y.Z` from `main` for it. `develop` is protected
  on GitHub, so you can't push the merge directly. Merge the PR once `verify` passes.
- **Delete merged branches** (feature, fix, chore, and release) to keep the
  repository clean. GitHub deletes a PR's branch when the PR merges. Delete any that is
  left there, and the local branch with its worktree:

```bash
git push origin --delete <merged-branch>   # delete remote
git branch -d <merged-branch>              # delete local
```

---

## Quick checklist

- [ ] Persona brainstorm done (or trivial-change exception applies)
- [ ] GitHub Issue created and granular
- [ ] Branch created off `develop` (never commit to `develop`/`main` directly)
- [ ] PR references the Issue with a closing keyword (`Closes #…`)
- [ ] Every new/changed UI component has a `*.stories.tsx` covering populated, empty, and edge-case states (CI `test:stories` gate)
- [ ] Every UI update and its Storybook update are in the same PR. Site-wide design changes also update the shared Storybook setup. Affected stories were looked at (desktop and phone) and the result is in the PR
- [ ] Strict Lead Engineer self-review passed (≤ 3 iterations, else ask the operator)
- [ ] On merge: the linked Issues' checkboxes were verified and ticked, and the branch is deleted
- [ ] Release: version bumped, `CHANGELOG.md` and the affected `docs/` updated (`README.md` only for what a newcomer needs, within 10 KB)
- [ ] Release: migrations inventoried (`git diff --name-only main...release/… -- drizzle/`) and listed in the PR body
- [ ] Release: `npm run db:migrate:prod` applied to production Neon **before** the merge (or "no migrations" confirmed)
- [ ] Release PR into `main` merged after CI passes
- [ ] Release: production smoke-checked after deploy (new surfaces load; raw `curl -I` for new/retired routes)
- [ ] Release: derived tables populated (generating script run once, or next cron run awaited — stated in the notes)
- [ ] Tag pushed and GitHub Release published
- [ ] Release: `close-released-issues` workflow succeeded, and no shipped Issue is left open
- [ ] `develop` re-synced and merged branches deleted
