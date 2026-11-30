# Scheduled jobs on AWS — operator guide

_Status: ready to deploy, not deployed (#322) · Audience: the operator · Last updated: 2026-11-30_

This guide covers setting up the scheduled data jobs on AWS, moving them there one
at a time, and undoing it. The jobs are in
[`infra/aws/scheduled-jobs.yaml`](../infra/aws/scheduled-jobs.yaml), and the role
that deploys them is in [`infra/aws/deploy-role.yaml`](../infra/aws/deploy-role.yaml).
The rules for YouTube calls still apply ([`YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md)).

> **Which jobs may run:**
>
> - **Metrics and analytics** are approved.
> - **Incremental ingest** is approved, but **only after #308 is fixed** and the fix is
>   live in production. Keep it off until then, on AWS and GitHub. Read §8 first: turning
>   it on doesn't fill every gap.
> - **Catch-up and normalize tags aren't approved.** Keep them off.
> - **GitHub's catch-up workflow also checks that incremental ingest is running (#314).**
>   It only looks at GitHub's runs, so it would report a false failure once ingest runs on
>   AWS. Keep that workflow off until #314 is settled. The AWS catch-up job doesn't include
>   this check, but incremental ingest has its own alarm on AWS.
>
> Until a job is moved, GitHub Actions is still where it runs, if its workflow is on.
> Never leave both schedules on for the same job.

## 1. What it does

```
EventBridge Scheduler ──▶ CodeBuild (one project per job) ──▶ the same script as on GitHub
        │ could not start            │ failed / no success in time
        ▼                            ▼
   dead-letter queue ──────────▶ SNS topic ──▶ email
```

| Job (project `holosphere-jobs-…`) | Schedule (UTC) | Time limit | GitHub workflow | Secrets |
| --- | --- | --- | --- | --- |
| `metrics` — **approved** | 00:00 and 12:00 | 30 min | `refresh-metrics.yml` | `POSTGRES_URL`, `YOUTUBE_API_KEY` |
| `analytics` — **approved** | 00:30 daily | 45 min (30 on GitHub) | `refresh-analytics.yml` | `POSTGRES_URL`, `INGEST_API_KEY` |
| `incremental-ingest` — **approved after #308** | every 2 hours | 30 min | `incremental-ingest.yml` | `INGEST_API_KEY` |
| `catchup` | Monday 18:00 | 300 min | `catchup-sweep.yml` (without its liveness check) | `POSTGRES_URL`, `YOUTUBE_API_KEY`, `GEMINI_API_KEY` |
| `normalize` | Sunday 02:00 | 30 min | `normalize-tags.yml` | `POSTGRES_URL` |

- **Code:** each build runs the latest commit on `main` from the public repository, with
  no GitHub token, so a release needs no AWS deployment unless the template changed.
  `main` isn't protected on GitHub, so anyone who can push there controls what runs. The
  same is true of the GitHub jobs.
- **Limits:** the same failure limits (`MAX_*`) as on GitHub. Each job runs one build at
  a time. If the last build is still running when the next one is due, AWS retries for a
  while, then sends the event to the dead-letter queue (GitHub would keep it waiting).
- **Secrets:** only the final command gets them, after `npm ci --ignore-scripts`. Each
  job can read only its own. CodeBuild does **not** hide their values in these logs
  (it only hides ones it loaded itself), so a script must never print them. This is the
  trade-off for keeping them away from package installation.
- **`APP_URL`** is a template parameter, not a secret, because it is the public site's
  address. Check it in every change set: `INGEST_API_KEY` is sent to it. Analytics also
  uses it to refresh the site's cache.

**Why not Lambda?** A Lambda function can run for at most 15 minutes. Analytics takes
about 12 to 20 on GitHub, and catch-up can take much longer. Issue #322 covers the other
options.

### Alerts

| Alert | When |
| --- | --- |
| Build failed | A build fails, times out, faults or is stopped. This includes builds started by hand. |
| No success in time | There is no success in the last 16 complete hours (metrics), 29 (analytics) or 6 (incremental ingest). |
| Dead-letter queue not empty | A schedule couldn't start its job. |

- The no-success alarm only exists while its schedule is on. It waits for one full window
  before its first check, so turning a schedule on doesn't cause a false alert.
  **Turn schedules on and off only with a change set (§8).** If you turn one off in the
  console, its alarm stays and will go off.
- CloudWatch emails only when an alarm **starts**. A no-success alarm won't email again
  until the job succeeds and then stops succeeding. The queue alarm won't email again
  until the queue has been emptied.
- **The weekly jobs have no no-success alarm yet.** An hourly window like the others would
  have to be longer than a week, and CloudWatch's limit is 7 days. Before turning one on,
  add an alarm that checks a whole calendar week: `WallClockWindow`, UTC, a period of
  604,800 seconds and one evaluation period. It checks Monday to Sunday, so it would report
  a missed catch-up about 6 days later, and a missed normalize about 22 hours later. A
  warm-up can last at most 2 days, so run the job by hand one week and turn its schedule
  on early the next week, before its usual time. Otherwise the first check could be a
  false alert. Until then, only failed builds and failed starts send alerts. If a weekly
  schedule is missing or turned off, nothing notices.

## 2. Cost

From #322 (AWS price list, 2026-11-30): `general1.small` in Tokyo costs **$0.005 a
minute**.

| Jobs | Minutes a month | Cost a month |
| --- | --- | --- |
| Metrics and analytics | about 660 to 960 | **$3 to $5** |
| Incremental ingest, after #308 | about 720 to 1,800 more | **$4 to $9** more |
| Catch-up and normalize, if approved | | well under $1 more |

These come from **GitHub** run times, on a larger machine. The time and memory on
CodeBuild haven't been measured. They leave out free-tier minutes, CloudWatch logs and
alarms, SNS and tax. A larger machine for analytics costs more per minute, so check its
price first. Check the estimate again after the first runs (§11).

## 3. Before you start

You need the AWS CLI v2, `gh`, and a copy of this repository.

1. **Check that the job scripts are on `main`.** Builds use them from there, so the
   release that includes them must come first:

   ```bash
   git fetch origin
   git cat-file -e origin/main:scripts/jobs/with-secrets.sh && echo OK
   git switch --detach origin/main   # deploy the template from main, too
   ```

2. **Sign in as the administrator and check the account.** HoloSphere shares its AWS
   account with another project. The existing admin user does only the steps in this
   guide that say **as the administrator**. Enter the name of its CLI profile (it may be
   `default`). Do this again in every new terminal:

   ```bash
   printf 'Admin profile: '; IFS= read -r ADMIN_PROFILE
   export AWS_REGION=ap-northeast-1
   ```

   ```bash
   aws sts get-caller-identity --profile "$ADMIN_PROFILE"
   ```

   Check that `Account` is the account you agreed to use and `Arn` is the admin user.
   **If either is different, stop.** Don't paste the output into chat, an issue or a
   commit. Make sure `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and
   `AWS_SESSION_TOKEN` aren't set. They can override the profile.

3. **As the administrator, check for things that could get in the way:**

   ```bash
   # Expect an empty list.
   aws codebuild list-source-credentials --profile "$ADMIN_PROFILE" \
     --query 'sourceCredentialsInfos[].serverType'
   # Expect two errors saying that the stack does not exist.
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role --query 'Stacks[0].StackStatus'
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-jobs --query 'Stacks[0].StackStatus'
   ```

   **If the first list isn't empty, stop.** CodeBuild might use another project's stored
   GitHub credentials for these builds. The deploy role could then use them too.

   In the console, under **Service Quotas → AWS CodeBuild**, check that *Concurrently
   running builds for Linux/Small environment* is at least 1. Other projects' builds
   count too. With 1, jobs that start together take turns, waiting up to 60 minutes. If
   analytics moves to a larger machine, check that size too.

## 4. Create the deploy role (once, as the administrator)

This creates two things, and no new users or access keys:

- **`holosphere-deploy`**, the role used for everything else in this guide, except the
  steps marked *as the administrator*. Only the one user or role you name can use it, and
  each session lasts up to an hour. It can manage and check only `holosphere-jobs`.
- **`holosphere-jobs-boundary`**, the most that the job, scheduler and alert roles can
  ever do. The deploy role can't create or change one of those roles without this
  boundary, and can't change or remove the boundary. It also can't change itself or its
  own stack.

**Limits you should know about:**

- **The admin user can still change or read everything**, HoloSphere included. The new
  role only limits work done with the `holosphere` profile. Both profiles use the same
  access key or sign-in, so **someone who gets that still has admin access**.
- **The deploy role can't read the secrets directly, but it can still get at them.** It
  can run its own commands in a build that can read them, or change who may use a job
  role, even to allow someone outside the account. The boundary limits what a job role
  can reach: the four secrets and the jobs' own logs, builds, queue and alerts. The
  database URL and API keys also work outside AWS. Treat the `holosphere` profile as if
  it could read all four.
- **It can't enter or replace secrets.** The administrator does that (§5).
- **A few things reach beyond HoloSphere.** The role can see the names and settings of
  every log group in Tokyo, but not their contents. Its alert rule could be changed to
  send other projects' CodeBuild events to the alert topic, and those can include plain
  environment variables. It can also start large or long builds, which cost money and use
  the shared build limit.
- **There is still one bill for the account.** The `project=holosphere` tag can separate
  HoloSphere's costs, but only after it's turned on as a cost allocation tag, and only
  for resources and charges that support tags (§11).

1. **Choose who can use the role.** Normally this is the admin user you just checked.
   This should print `user/` and its name:

   ```bash
   DEPLOYER=$(aws sts get-caller-identity --profile "$ADMIN_PROFILE" --query Arn --output text)
   DEPLOYER=${DEPLOYER##*:}; printf '%s\n' "$DEPLOYER"
   ```

   If it prints `root`, stop, and don't use the root user. If it starts with
   `assumed-role/`, find that role's ARN in IAM, and set `DEPLOYER` to the part that
   starts with `role/`, including any path. If the user has a path in IAM, the name must
   include it. If the user is ever deleted and created again, update this stack, because
   the role won't accept the new one.

2. **Create the change set.** Only add `RequireMfa=true` after `DeployerPrincipal` if
   this is an IAM user with an MFA device. Without one, nobody could use the role.

   ```bash
   aws cloudformation deploy --no-execute-changeset --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role \
     --template-file infra/aws/deploy-role.yaml \
     --capabilities CAPABILITY_NAMED_IAM --tags project=holosphere \
     --parameter-overrides DeployerPrincipal="$DEPLOYER"
   ```

   ```bash
   printf 'Change set ARN: '; IFS= read -r CHANGE_SET
   ```

3. **Review it.** There must be exactly two changes, both `Add`: `JobsBoundary` and
   `DeployRole`. Check the two parameters, and read the permissions in
   `deploy-role.yaml`. Don't run it until you agree with all of them.

   ```bash
   aws cloudformation describe-change-set --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role --change-set-name "$CHANGE_SET" \
     --query '{Status:Status,Parameters:Parameters,Changes:Changes[].ResourceChange.[Action,LogicalResourceId,ResourceType]}'
   ```

4. **Run it:**

   ```bash
   aws cloudformation execute-change-set --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role --change-set-name "$CHANGE_SET"
   ```

   ```bash
   aws cloudformation wait stack-create-complete --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role && echo OK
   ```

5. **Set up the `holosphere` profile.** It has no keys of its own. It signs in with the
   admin profile, then switches to the role. These commands only change `~/.aws/config`,
   outside the repository. If there is already a `holosphere` profile, check it first.

   ```bash
   ROLE_ARN=$(aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role \
     --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" --output text)
   aws configure set role_arn "$ROLE_ARN" --profile holosphere
   aws configure set source_profile "$ADMIN_PROFILE" --profile holosphere
   aws configure set region ap-northeast-1 --profile holosphere
   ```

   With `RequireMfa=true`, also set `mfa_serial` to the MFA device's ARN.

6. **Check it.** `Account` must be the same as before, and `Arn` must contain
   `assumed-role/holosphere-deploy/`. **If not, stop.**

   ```bash
   aws sts get-caller-identity --profile holosphere
   ```

**From here on, use this profile.** In every new terminal, run these lines, then the
check above:

```bash
export AWS_PROFILE=holosphere AWS_REGION=ap-northeast-1
```

The steps marked *as the administrator* use `--profile "$ADMIN_PROFILE"` instead, so set
that variable again first (§3). If the `holosphere` profile gets `AccessDenied`, **don't
switch to the admin profile to get past it.** Find the missing permission, review it,
and have the administrator update `holosphere-deploy-role` with a change set. Console
steps use your normal console sign-in, so the role's limits don't apply there.

## 5. Enter the secrets

**Do this as the administrator.** The deploy role can't read or write parameters. Check
the account again first (§3). Create them in **Parameter Store**, in Tokyo
(`ap-northeast-1`). For now, create only the first three. The approved jobs, including
incremental ingest, don't need the fourth.

| Name | Value |
| --- | --- |
| `/holosphere/jobs/POSTGRES_URL` | Production Postgres URL (GitHub's `PROD_POSTGRES_URL`) |
| `/holosphere/jobs/YOUTUBE_API_KEY` | YouTube Data API key |
| `/holosphere/jobs/INGEST_API_KEY` | The same value as on Vercel |
| `/holosphere/jobs/GEMINI_API_KEY` | Only for catch-up. Don't create it until catch-up is approved. |

GitHub doesn't show saved secrets, so copy each value from where it was issued or from
your password manager. **Never put a value in a command, a file in this repository, an
issue or chat.**

**In the console (simplest):** go to **Systems Manager → Parameter Store → Create
parameter**. Check the account and the region (top right). Choose *Standard*,
*SecureString* and the default key, `alias/aws/ssm`. The roles can't use any other key.
Add the tag `project` = `holosphere`.

**Or in a terminal:** this function doesn't show the value or save it in your shell
history. It sends the value to the AWS CLI through a pipe, so it isn't in the process
arguments either. Don't add `--debug`, and don't use `set -x`. Paste the function
first, then run each command on its own:

```bash
put_secret() {
  local name="$1" value; shift
  printf '%s: ' "$name"
  IFS= read -rs value; echo
  [ -n "$value" ] || { echo 'Empty: nothing was saved.'; return 1; }
  printf '%s' "$value" | aws ssm put-parameter \
    --profile "$ADMIN_PROFILE" --name "/holosphere/jobs/$name" \
    --type SecureString --value file:///dev/stdin "$@"
}
```

```bash
put_secret POSTGRES_URL --tags Key=project,Value=holosphere
```

```bash
put_secret YOUTUBE_API_KEY --tags Key=project,Value=holosphere
```

```bash
put_secret INGEST_API_KEY --tags Key=project,Value=holosphere
```

Check the names and types. This command doesn't show the values, and you shouldn't use
`--with-decryption` to check them:

```bash
aws ssm describe-parameters --profile "$ADMIN_PROFILE" \
  --parameter-filters Key=Path,Option=Recursive,Values=/holosphere/jobs \
  --query 'Parameters[].[Name,Type,KeyId]' --output table
```

## 6. Deploy with every schedule off

A **change set** lists what CloudFormation would do without doing it. Every deployment
has three separate steps: create it, review it, and run it.

1. **Create it.** For `RepositoryUrl`, use the repository's HTTPS address ending in
   `.git`, without a username or token. For `AppUrl`, use the production site's origin,
   with no slash at the end.

   **Keep the alert address private.** Never put it in an issue, PR, commit, chat, file
   in this repository or saved parameter file, and don't type it into a command. Where an
   example needs one, write `<alert-email>`. The prompt below doesn't show it or save it
   in your shell history. Don't use `--debug` or `set -x`. While the deploy command runs,
   other programs on your computer could see the address in its arguments, so use a
   computer you trust. CloudFormation shows it as `****`, but SNS shows it to anyone who
   can read the subscription, so don't share that output. If you leave it empty, nobody
   gets the alerts.

   ```bash
   printf 'RepositoryUrl: '; IFS= read -r REPOSITORY_URL
   ```

   ```bash
   printf 'AppUrl: '; IFS= read -r APP_ORIGIN
   ```

   ```bash
   printf 'AlertEmail (hidden): '; IFS= read -rs ALERT_EMAIL; echo
   ```

   ```bash
   aws cloudformation deploy --no-execute-changeset \
     --stack-name holosphere-jobs \
     --template-file infra/aws/scheduled-jobs.yaml \
     --capabilities CAPABILITY_NAMED_IAM --tags project=holosphere \
     --parameter-overrides RepositoryUrl="$REPOSITORY_URL" \
       AppUrl="$APP_ORIGIN" AlertEmail="$ALERT_EMAIL"
   unset ALERT_EMAIL
   ```

   This doesn't create any resources. It does create the stack itself, empty and marked
   `REVIEW_IN_PROGRESS`. The command prints the change set's ARN (its full AWS name).
   Save the ARN:

   ```bash
   printf 'Change set ARN: '; IFS= read -r CHANGE_SET
   ```

2. **Review it:**

   ```bash
   aws cloudformation describe-change-set --stack-name holosphere-jobs --change-set-name "$CHANGE_SET" \
     --query '{Status:Status,Parameters:Parameters,Changes:Changes[].ResourceChange.[Action,LogicalResourceId,ResourceType,Replacement]}'
   ```

   Check that:
   - the status is `CREATE_COMPLETE`, which here means only that the change set is ready;
   - all five `…ScheduleState` parameters are `DISABLED`, `RepositoryUrl` and `AppUrl` are right, and
     `AlertEmail` shows only asterisks;
   - every action is `Add`, and there are no `NoSuccessAlarm` resources;
   - the list has only log groups, IAM roles, CodeBuild projects, schedules and their
     group, a queue, an SNS topic with its policy and subscription, an EventBridge rule
     and one alarm.

   If anything is different, don't run it. On a first deployment, you can delete the
   empty stack and start again (`aws cloudformation delete-stack --stack-name holosphere-jobs`).
   On later ones, delete only the change set
   (`aws cloudformation delete-change-set --stack-name holosphere-jobs --change-set-name "$CHANGE_SET"`).

3. **Run it.** Check the account and role again first (§4):

   ```bash
   aws cloudformation execute-change-set --stack-name holosphere-jobs --change-set-name "$CHANGE_SET"
   ```

   ```bash
   aws cloudformation wait stack-create-complete --stack-name holosphere-jobs && echo OK
   ```

   If it fails, find the first failure before you try again:

   ```bash
   aws cloudformation describe-stack-events --stack-name holosphere-jobs \
     --query "StackEvents[?contains(ResourceStatus, 'FAILED')].[Timestamp,LogicalResourceId,ResourceStatusReason]" \
     --output table
   ```

   AWS sometimes rejects a new IAM role for a short time after it is created. If that was
   the only cause, delete the failed stack (`ROLLBACK_COMPLETE`) and deploy again.

4. **Confirm the alert subscription.** Open the email from AWS Notifications and confirm
   the subscription. Until then, no alerts are sent. Check it:

   ```bash
   TOPIC=$(aws cloudformation describe-stacks --stack-name holosphere-jobs \
     --query "Stacks[0].Outputs[?OutputKey=='AlertTopicArn'].OutputValue" --output text)
   aws sns list-subscriptions-by-topic --topic-arn "$TOPIC" --query 'Subscriptions[].SubscriptionArn'
   ```

   It must show an ARN, not `PendingConfirmation`.

5. **Test both kinds of alert.** Both commands should send an email. The first goes
   through an alarm, which returns to normal by itself. The second starts a build that
   only runs `exit 1`. It doesn't run the job or read any secrets. This tests the rule
   for failed builds:

   ```bash
   aws cloudwatch set-alarm-state --alarm-name holosphere-jobs-dlq-not-empty \
     --state-value ALARM --state-reason 'Testing alerts'
   ```

   ```bash
   aws codebuild start-build --project-name holosphere-jobs-metrics \
     --buildspec-override $'version: 0.2\nphases:\n  build:\n    commands:\n      - exit 1\n' \
     --query build.id --output text
   ```

## 7. Run a job once and check it

**This writes to the production database.** Only do it for an approved job. Metrics also
uses YouTube quota: about 1,806 units for each run. Its two daily runs use about 3,600 of
the 10,000 units, so don't repeat the test more than needed.

1. Check that GitHub isn't running the job and has no run waiting. Its runs can start
   many hours late, so also check right before you start:

   ```bash
   gh run list --workflow refresh-metrics.yml --limit 5
   ```

2. Start the job once, and keep its build ID:

   ```bash
   BUILD_ID=$(aws codebuild start-build --project-name holosphere-jobs-metrics \
     --query build.id --output text)
   ```

3. Follow the log (Ctrl+C stops following it, not the build). Then check the result:

   ```bash
   aws logs tail /aws/codebuild/holosphere-jobs-metrics --since 1h --follow
   ```

   ```bash
   aws codebuild batch-get-builds --ids "$BUILD_ID" \
     --query 'builds[0].{Status:buildStatus,Commit:resolvedSourceVersion,Phases:phases[].[phaseType,phaseStatus,durationInSeconds]}'
   ```

Check all of these:

- **Result:** the status is `SUCCEEDED`, the commit is the latest on `main`, and the log
  shows Node `v24`.
- **Metrics log:** `Done.` and `Channels.` show plausible numbers, and every `…Failed`
  and `quotaExhausted` count is 0.
- **Analytics log:** the summary shows plausible numbers and `dbFailed=0`, and the log
  says `Cache revalidated`. **A failed cache refresh doesn't fail the job**, so look for
  that line.
- **No secrets** in the log.
- **Production:** pages that use the data load and show the new data.
- **Time and memory:** open the build's **Resource utilization** tab in the CodeBuild
  console, and write down its peak memory and duration.

**Analytics may need a larger machine.** `general1.small` has 4 GiB of memory and 2 vCPUs.
Signs of too little memory are `JavaScript heap out of memory`, exit code 134 or 137, or
peak memory above about 3 GiB. If that happens, or a run takes more than 30 minutes,
create a change set with `AnalyticsComputeType=BUILD_GENERAL1_MEDIUM` (8 GiB, 4 vCPUs).
Then test again. Node's own memory limit can be lower than the machine's, so a larger
machine may not be enough. If `heap out of memory` continues, look into it before
you move the job.

## 8. Move one job at a time

Move metrics first. Move analytics after metrics has run on its AWS schedule without
problems. Start each move well before the job's next run, and **only after the checks
in §7 have passed**. These steps are for metrics. For analytics, use
`refresh-analytics.yml`, `holosphere-jobs-analytics` and `AnalyticsScheduleState`.

1. **Turn the GitHub schedule off.** This also turns off its manual runs.

   ```bash
   gh workflow disable refresh-metrics.yml
   ```

2. Check that the workflow is `disabled_manually` and that no run is in progress or
   waiting. If there is one, wait for it to finish:

   ```bash
   gh workflow list --all
   gh run list --workflow refresh-metrics.yml --limit 5
   ```

3. **Create the change set for the AWS schedule.** Parameters you don't list keep their
   current values:

   ```bash
   aws cloudformation deploy --no-execute-changeset \
     --stack-name holosphere-jobs \
     --template-file infra/aws/scheduled-jobs.yaml \
     --capabilities CAPABILITY_NAMED_IAM --tags project=holosphere \
     --parameter-overrides MetricsScheduleState=ENABLED
   ```

4. Save the ARN and review the change set as in §6. Only `MetricsScheduleState` should
   change. Expect one `Modify` (`MetricsSchedule`) and one `Add`
   (`MetricsNoSuccessAlarm`). The template must be the version that is deployed now.
   If it changed, deploy that change first, as a separate change set. CloudFormation
   hides `AlertEmail`, so it might also list `AlertSubscription` as changed. If it does,
   don't run the change set until you know why. Replacing the subscription means
   confirming it again.

5. Check the account and role again (§4), run the change set, then wait for it to finish:

   ```bash
   aws cloudformation execute-change-set --stack-name holosphere-jobs --change-set-name "$CHANGE_SET"
   ```

   ```bash
   aws cloudformation wait stack-update-complete --stack-name holosphere-jobs && echo OK
   ```

   ```bash
   aws scheduler get-schedule --group-name holosphere-jobs --name holosphere-jobs-metrics \
     --query '[State,ScheduleExpression,ScheduleExpressionTimezone]'
   ```

6. After the next scheduled time, check the new build as in §7.

If you stop after step 1, neither schedule is on. Either finish the move or turn
GitHub's schedule back on.

### Before you turn on incremental ingest

Only do this after the #308 fix is live in production. Then follow §6 to §8 using
`incremental-ingest.yml`, `holosphere-jobs-incremental-ingest` and
`IncrementalIngestScheduleState`. The GitHub workflow is already off, so just check it.
**A test run adds videos to production**, so #308 applies to it too. It also uses
YouTube and Gemini quota through the site. In the log, check that each channel's
`geminiFailed`, `quotaExhausted` and `dbFailed` counts are 0. Also check `invalid`,
because those videos aren't saved and don't fail the job.

**It won't fill every gap.** Ingestion has been off since 2026-10-25. The job only sees
the videos in each channel's RSS feed: about the latest 15, including streams that are
live or haven't started. If a channel has had more new videos than that, the older ones
aren't in the feed, so **they will still be missing**. This grows the longer ingestion is
off, and nobody has counted the missing videos yet. Each run handles at most 12 new
videos per channel and leaves the rest for the next run, if they are still in the feed.
The first runs have the most to do, so they may reach the 30-minute limit and send an
alert. Saved videos stay saved, and the next run skips them.

**Would catch-up fill the gaps? Mostly, but it isn't approved, so don't run it.** This
comes from reading `seed-historical.ts --all`, not from a run:

- **What it fills:** it reads the full upload list of every registered channel, skips
  videos already in the database, and adds the rest. That includes anything missing from
  before October.
- **What it doesn't fill:** deleted or private videos, streams that haven't finished,
  channels that aren't registered, and videos whose details, Gemini step, checks or save
  fail. Most failures are tried again on the next run. It doesn't refresh the site's
  cache.
- **YouTube quota:** for each channel, 1 unit, plus 1 for every 50 uploads, plus 1 for
  every 50 missing videos (each rounded up), before retries. With about 73 channels and
  90,000 videos (the repository's own estimates), that is **about 2,000 units, plus the
  missing videos**. Uploads that were never saved add more. If metrics uses the same
  Google Cloud project, its 3,600 or so units a day count toward the same 10,000. So
  does ingest: at most 1 unit per channel per run, or about 900 a day, before retries.
- **Gemini quota:** usually one request for each missing video, and none for videos
  already saved. Blocked prompts and temporary errors add requests. After 30 errors that
  look like used-up quota or credit, it stops. The cost depends on how many videos are
  missing.
- **Time:** it handles one video at a time and waits 1.5 seconds between them, plus the
  Gemini request and the save. In 300 minutes, it could handle **fewer than 12,000
  videos** even if everything else took no time, so expect far fewer. If time runs out,
  the next run continues with what's missing, but reads every upload list again.
- **A successful build doesn't mean the gaps are filled.** The script also exits with 0
  after skipping videos or channels, or stopping because of Gemini's quota. Check its
  last line for `ABORTED` and the failure counts, and the whole log for `failed`.

Before asking for approval, count the missing videos by comparing each channel's uploads
with the database, without calling Gemini. `--dry-run` isn't suitable: it skips saving,
but still calls Gemini for every missing video.

## 9. Go back to GitHub

Do it in the opposite order, so the two never run together:

1. Create, review and run a change set with `MetricsScheduleState=DISABLED`, as in §8.
   This also removes the no-success alarm. A schedule change can take a minute or so to
   take effect.
2. Check that no AWS build is still running. If one is, wait for it to finish:

   ```bash
   aws codebuild batch-get-builds --query 'builds[].[id,buildStatus]' --output text --ids \
     "$(aws codebuild list-builds-for-project --project-name holosphere-jobs-metrics \
       --query 'ids[0]' --output text)"
   ```

3. Turn GitHub's schedule back on. This is only for metrics and analytics. The other
   three need the operator's approval on GitHub too.

   ```bash
   gh workflow enable refresh-metrics.yml
   ```

GitHub still turns off schedules in public repositories after 60 days without activity.

In an emergency, you can turn the schedule off in the EventBridge Scheduler console.
Make the same change with a change set as soon as you can. CloudFormation may not notice
a change made in the console, so check the schedule's actual state afterwards.

## 10. Change a secret

A new value is used from the job's next build. In the console, open the parameter and
choose **Edit**. In a terminal, use the function from §5 with `--overwrite`. Leave out
`--tags`, because it can't be used with `--overwrite`:

```bash
put_secret YOUTUBE_API_KEY --overwrite
```

- Update the same value in every place that uses it. **`INGEST_API_KEY` must be the same
  on Vercel, AWS and GitHub**, and a Vercel change only takes effect after a new
  deployment. The GitHub fallback uses its own secrets (`PROD_POSTGRES_URL` is the
  Postgres one).
- Then run the job once (§7). Turn off the old value where it was issued. Parameter
  Store keeps old versions, so replacing the value here doesn't disable the old one.

## 11. Check the cost and the alerts

**Cost:** after the first few runs, and then every month, open **Billing and Cost
Management → Cost Explorer**. Choose daily costs, group them by *Usage type*, and filter
by the CodeBuild service. New costs can take about a day to appear. To see all of
HoloSphere's costs, turn on `project` under **Cost allocation tags** (this only covers
later costs), then filter by `project = holosphere`.
Resources and charges that don't support tags aren't included. Do all of this as the
administrator, because the deploy role can't see billing. CodeBuild's **Metrics** tab shows
how long builds take. A monthly AWS Budgets alert is a good idea, but the template
doesn't create one.

**Change the alert address:** use the hidden prompt from §6, then create a change set with
only `AlertEmail="$ALERT_EMAIL"`, and run `unset ALERT_EMAIL`. Review and run it as in §6,
then confirm the new subscription. Check that the old address no longer gets alerts.

**Failed build:** check its log and fix the cause. Run the job again only if needed. The
jobs can safely be repeated, but each extra metrics run uses more quota.

**Dead-letter queue:** the message says which job couldn't start and why
(`SCHEDULE_ARN`, `ERROR_CODE` and `ERROR_MESSAGE`). Reading it doesn't delete it:

```bash
QUEUE=$(aws cloudformation describe-stacks --stack-name holosphere-jobs \
  --query "Stacks[0].Outputs[?OutputKey=='DeadLetterQueueUrl'].OutputValue" --output text)
aws sqs receive-message --queue-url "$QUEUE" --message-attribute-names All \
  --max-number-of-messages 10
```

After you have dealt with **every** message, empty the queue. Otherwise the next one
won't send an email. Messages that aren't deleted expire after 14 days. This deletes all
messages:

```bash
aws sqs purge-queue --queue-url "$QUEUE"
```

## 12. Delete everything

1. Move each job back to GitHub (§9), and check that no build is running. If a job
   should stop completely, turn its AWS schedule off and leave its GitHub schedule off.
2. Check the account and role (§4). **With the `holosphere` profile**, delete the
   stack, including its logs, unread dead-letter messages and alert subscription:

   ```bash
   aws cloudformation delete-stack --stack-name holosphere-jobs
   ```

   ```bash
   aws cloudformation wait stack-delete-complete --stack-name holosphere-jobs && echo OK
   ```

3. **As the administrator**, delete the secrets. They aren't part of the stack. Include `GEMINI_API_KEY` if you
   created it:

   ```bash
   aws ssm delete-parameters --profile "$ADMIN_PROFILE" --names /holosphere/jobs/POSTGRES_URL \
     /holosphere/jobs/YOUTUBE_API_KEY /holosphere/jobs/INGEST_API_KEY
   ```

4. **As the administrator**, delete the deploy role and the boundary, but only after
   `holosphere-jobs` is gone. The job roles use the boundary, and without the deploy
   role, only the administrator could clean up the rest:

   ```bash
   aws cloudformation delete-stack --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role
   ```

   ```bash
   aws cloudformation wait stack-delete-complete --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-deploy-role && echo OK
   ```

5. Run `unset AWS_PROFILE`. Remove only the `[profile holosphere]` section from
   `~/.aws/config`. Keep the admin profile, because the other project may use it.

6. **As the administrator**, check what is left. Run the parameter list command from §5
   again: it should be empty. The next list may take a while to update, and doesn't
   include every type of resource. Don't delete anything that isn't HoloSphere's:

   ```bash
   aws resourcegroupstaggingapi get-resources --profile "$ADMIN_PROFILE" \
     --tag-filters Key=project,Values=holosphere \
     --query 'ResourceTagMappingList[].ResourceARN'
   ```

7. Delete any budget you created. If the database URL or keys aren't needed elsewhere,
   turn them off where they were issued.

## Keep in sync

`scripts/jobs/incremental-ingest.sh` is a copy of the logic inside
[`incremental-ingest.yml`](../.github/workflows/incremental-ingest.yml), because the
workflow file stays as a fallback and wasn't changed. Until it is removed, make any
change to the limits or messages in both. The AWS version is stricter in two ways,
which its header explains. If you change a job's schedule, command or limits, update its
workflow and the template together. A longer interval, retry time, queue time or time
limit also needs a longer alarm window.
