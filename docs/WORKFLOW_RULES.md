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

Branch model (see [[holosphere-branch-layout]] and the repo README):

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
Issue closes automatically on merge. Use `Closes #123` (or `Fixes #123` /
`Resolves #123`) in the PR body, and ideally in a commit message too:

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
- **Readability** — clear naming, structure, and comments where intent is non-obvious.
- **Maintainability** — no needless complexity, duplication, or dead code; consistent with existing patterns.
- **Security** — input validation, authz, secret handling, and no injection/leakage risks.

> **Hard gate (UI):** the Strict Lead Engineer **must** explicitly verify Storybook
> coverage for every new/changed component during this review. Treat a missing or
> states-incomplete story exactly like a failing test — it blocks approval.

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

- Bump the version in `package.json` (follow [SemVer](https://semver.org/)).
- Update `CHANGELOG.md` with the notable changes for this version.
- Update `README.md` (and any affected docs) so they reflect reality.

### 3.3 Open the release PR into `main`

```bash
gh pr create \
  --base main \
  --head release/vX.Y.Z \
  --title "chore(release): vX.Y.Z" \
  --body "Release vX.Y.Z. See CHANGELOG.md for details."
```

### 3.4 Merge once CI passes

- Wait for **CI / tests to pass** (the `verify` workflow is the real gate).
- Thorough review already happened during the feature phase, so the release PR
  is primarily a gate for CI and the docs/version bump — merge it once green.

### 3.5 Tag & publish the GitHub Release

```bash
git tag vX.Y.Z
git push origin vX.Y.Z

gh release create vX.Y.Z \
  --title "vX.Y.Z" \
  --notes "<release notes — typically the CHANGELOG section for this version>"
```

### 3.6 Sync `develop` and clean up

- Merge the release branch **back into `develop`** so the version bump and any
  release-time fixes are not lost.
- **Delete merged branches** (feature, fix, chore, and release) to keep the
  repository clean:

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
- [ ] Strict Lead Engineer self-review passed (≤ 3 iterations, else ask the operator)
- [ ] Release: version bumped, `CHANGELOG.md` / `README.md` updated
- [ ] Release PR into `main` merged after CI passes
- [ ] Tag pushed and GitHub Release published
- [ ] `develop` re-synced and merged branches deleted
