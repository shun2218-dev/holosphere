# Scheduled jobs on AWS — operator guide

_Status: ready to deploy, not deployed (#322) · Audience: the operator · Last updated: 2026-11-30_

This guide covers setting up the scheduled data jobs on AWS, moving them there one
at a time, and undoing it. There are two CloudFormation stacks:

| Stack | Template | Who changes it | What it has |
| --- | --- | --- | --- |
| `holosphere-admin` | [`admin.yaml`](../infra/aws/admin.yaml) | Only the administrator | All 8 IAM roles, the log groups, the dead-letter queue and its alarm, the alert topic and its email, and the rule for failed builds |
| `holosphere-jobs` | [`scheduled-jobs.yaml`](../infra/aws/scheduled-jobs.yaml) | The deploy role | The build projects, the schedules and the no-success alarms |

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
     --stack-name holosphere-admin --query 'Stacks[0].StackStatus'
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-jobs --query 'Stacks[0].StackStatus'
   ```

   **If the first list isn't empty, stop.** CodeBuild might use another project's stored
   GitHub credentials for these builds. The deploy role could then use them too.

   In the console, under **Service Quotas → AWS CodeBuild**, check that *Concurrently
   running builds for Linux/Small environment* is at least 1. Other projects' builds
   count too. With 1, jobs that start together take turns, waiting up to 60 minutes. If
   analytics moves to a larger machine, check that size too.

## 4. Create the admin stack (once, as the administrator)

This creates all 8 roles, plus the logs, dead-letter queue and alerts. It creates no
users or access keys. One of the roles, **`holosphere-deploy`**, is used for everything
else in this guide, except the steps marked *as the administrator*. Only the one user or
role you name can use it, and each session lasts up to an hour. It can manage and check
only `holosphere-jobs`. It can't change any IAM role or policy, or the admin stack.

### Risks you should know about

1. **Anyone who can edit or start a build can get that job's secrets.** A build runs any
   commands it's given, using its job role, and that role can read the job's secrets. The
   deploy role can edit and start all five jobs, so **it can get every secret you've
   entered**. It can't read them directly, but that doesn't prevent this. **Permissions
   can't block this while the role can still manage builds.** Anyone who can push to `main`
   can do the same, because builds run that code. The database URL and API keys also work
   outside AWS. Treat the `holosphere` profile as if it could read every secret. If you
   suspect misuse, follow
   [If the secrets may have leaked](#13-if-the-secrets-may-have-leaked).
2. **The admin user can still change or read everything**, HoloSphere included. The
   deploy role only limits work done with the `holosphere` profile. Both profiles use
   the same access key or sign-in, so **someone who gets that still has admin access**.
3. **It can run up costs.** The deploy role can start large or long builds, which cost
   money and use the account's shared build limit. An AWS Budgets alert can warn you,
   but doesn't stop them.
4. **It can interfere with the jobs and their alerts.** The deploy role can turn the
   schedules and no-success alarms off, empty the dead-letter queue and set an alarm's
   state. It can't change the failed-build rule, the queue's alarm, or who gets alerts.
   Failed builds still send an email.
5. **Stored GitHub credentials.** If another project adds GitHub credentials to CodeBuild
   later, HoloSphere's builds might use them. Run that check from §3 again if you use
   CodeBuild for anything else.
6. **There is still one bill for the account.** The `project=holosphere` tag can separate
   HoloSphere's costs, but only after it's turned on as a cost allocation tag, and only
   for resources and charges that support tags (§11).

There is no permissions boundary. A boundary limits what someone who can change a role
can give it. Only the administrator can change these roles, and they could change the
boundary too, so it would only repeat the roles' own policies.

### Create it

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

2. **Enter the alert address. Keep it private.** Never put it in an issue, PR, commit,
   chat, file in this repository or saved parameter file, and don't type it into a
   command. Where an example needs one, write `<alert-email>`. This prompt doesn't show
   it or save it in your shell history. Don't use `--debug` or `set -x`. If you leave it
   empty, nobody gets the alerts.

   ```bash
   printf 'AlertEmail (hidden): '; IFS= read -rs ALERT_EMAIL; echo
   ```

3. **Create the change set.** Only add `RequireMfa=true` before `AlertEmail` if
   `DEPLOYER` is an IAM user with an MFA device. Without one, nobody could use the role.
   While this command runs, other programs on your computer could see the address in its
   arguments, so use a computer you trust.

   ```bash
   aws cloudformation deploy --no-execute-changeset --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin \
     --template-file infra/aws/admin.yaml \
     --capabilities CAPABILITY_NAMED_IAM --tags project=holosphere \
     --parameter-overrides DeployerPrincipal="$DEPLOYER" AlertEmail="$ALERT_EMAIL"
   unset ALERT_EMAIL
   ```

   This creates an empty stack, marked `REVIEW_IN_PROGRESS`, but no resources. It prints
   the change set's ARN (its full AWS name). Save the ARN:

   ```bash
   printf 'Change set ARN: '; IFS= read -r CHANGE_SET
   ```

4. **Review it, then run it:**

   ```bash
   aws cloudformation describe-change-set --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin --change-set-name "$CHANGE_SET" \
     --query '{Status:Status,Parameters:Parameters,Changes:Changes[].ResourceChange.[Action,LogicalResourceId,ResourceType]}'
   ```

   There must be exactly 19 changes, all `Add`, or 18 without an alert address:
   - 8 IAM roles and 5 log groups;
   - 1 each of: queue, alarm, SNS topic, topic policy, EventBridge rule and, with an
     address, subscription.

   Check the parameters (`AlertEmail` must show only asterisks), and read the permissions
   in `admin.yaml`. Don't run it until you agree with all of them.

   ```bash
   aws cloudformation execute-change-set --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin --change-set-name "$CHANGE_SET"
   ```

   ```bash
   aws cloudformation wait stack-create-complete --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin && echo OK
   ```

   If it fails, use `describe-stack-events` as in §6, but with `--profile "$ADMIN_PROFILE"`
   and this stack's name. AWS sometimes rejects a new IAM role for a short time after it
   is created. If that was the only cause, delete the failed stack (`ROLLBACK_COMPLETE`)
   and try again.

5. **Set up the `holosphere` profile.** It has no keys of its own. It signs in with the
   admin profile, then switches to the role. These commands only change `~/.aws/config`,
   outside the repository. If there is already a `holosphere` profile, check it first.

   ```bash
   ROLE_ARN=$(aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin \
     --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" --output text)
   aws configure set role_arn "$ROLE_ARN" --profile holosphere
   aws configure set source_profile "$ADMIN_PROFILE" --profile holosphere
   aws configure set region ap-northeast-1 --profile holosphere
   ```

   With `RequireMfa=true`, also set `mfa_serial` to the MFA device's ARN.

6. **Confirm the alert subscription.** Open the email from AWS Notifications and confirm
   it. Until then, no alerts are sent. Then check it. This command doesn't print the
   address, but SNS shows it to anyone who can read the subscription, so don't share
   other SNS output. It must print an ARN, not `PendingConfirmation`:

   ```bash
   TOPIC=$(aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin \
     --query "Stacks[0].Outputs[?OutputKey=='AlertTopicArn'].OutputValue" --output text)
   aws sns list-subscriptions-by-topic --profile "$ADMIN_PROFILE" \
     --topic-arn "$TOPIC" --query 'Subscriptions[].SubscriptionArn'
   ```

7. **Check the new profile.** `Account` must be the same as before, and `Arn` must contain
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
and have the administrator update `holosphere-admin` with a change set. Console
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

   ```bash
   printf 'RepositoryUrl: '; IFS= read -r REPOSITORY_URL
   ```

   ```bash
   printf 'AppUrl: '; IFS= read -r APP_ORIGIN
   ```

   ```bash
   aws cloudformation deploy --no-execute-changeset \
     --stack-name holosphere-jobs \
     --template-file infra/aws/scheduled-jobs.yaml \
     --tags project=holosphere \
     --parameter-overrides RepositoryUrl="$REPOSITORY_URL" \
       AppUrl="$APP_ORIGIN"
   ```

   Don't add `--capabilities`. This stack has no IAM resources, so CloudFormation refuses
   a change that adds one.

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
   - all five `…ScheduleState` parameters are `DISABLED`, and `RepositoryUrl` and `AppUrl`
     are right;
   - there are exactly 11 changes, all `Add`: 5 CodeBuild projects, 1 schedule group and
     5 schedules.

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

   Delete a failed first deployment (`ROLLBACK_COMPLETE`) before you try again. If a role
   is rejected, wait a few minutes and check that §4 finished.

4. **Test both kinds of alert.** Both commands should send an email. The first goes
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
     --tags project=holosphere \
     --parameter-overrides MetricsScheduleState=ENABLED
   ```

4. Save the ARN and review the change set as in §6. Only `MetricsScheduleState` should
   change. Expect one `Modify` (`MetricsSchedule`) and one `Add`
   (`MetricsNoSuccessAlarm`). The template must be the version that is deployed now.
   If it changed, deploy that change first, as a separate change set.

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

## 10. Change a secret or a role

### Change a secret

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

### Change a role or anything else in the admin stack

Only the administrator can do this. The deploy role can't. Review the change to
`admin.yaml` in a PR, then use the `main` version. Create, review and run the change set
as in §4, with these differences:

- Leave out `--parameter-overrides` unless a parameter should change. The others keep
  their values, including the hidden address. CloudFormation hides `AlertEmail`, so it
  might list `AlertSubscription` as changed. If it does, don't run the change set until
  you know why. Replacing the subscription means confirming it again.
- Check that only the roles and resources you meant to change are listed. If a role's
  `Replacement` isn't `False`, stop. Add `Replacement` to the `ResourceChange` list in
  the `--query` to see it.
- Wait for `stack-update-complete` instead of `stack-create-complete`.

**Keep the order right**, because the two stacks share fixed names and neither knows
about the other:

- **To give a job more access** (such as a new secret): enter the secret, update
  `holosphere-admin`, then `holosphere-jobs`. Builds always run the latest `main`, so do
  both updates before releasing a script that needs the new access. If one release
  changes the templates and the script, turn the job off until both stacks are updated.
- **To take access away:** first release a script that doesn't need it and update
  `holosphere-jobs`. Then update `holosphere-admin`, and delete the secret if nothing
  else uses it.
- **To rename a job, or add or remove one,** change both templates. Add in
  `holosphere-admin` first, and remove from it last. `npm test` checks that the two
  templates match, but not what's deployed.

Run the job once afterwards (§7).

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

**Change the alert address (as the administrator):** use the hidden prompt from §4. Then
create a change set for `holosphere-admin` with only `AlertEmail="$ALERT_EMAIL"`, and run
`unset ALERT_EMAIL`. Review and run it as in §10, then confirm the new subscription.
Check that the old address no longer gets alerts.

**Failed build:** check its log and fix the cause. Run the job again only if needed. The
jobs can safely be repeated, but each extra metrics run uses more quota.

**Dead-letter queue:** the message says which job couldn't start and why
(`SCHEDULE_ARN`, `ERROR_CODE` and `ERROR_MESSAGE`). Reading it doesn't delete it:

```bash
QUEUE=$(aws sqs get-queue-url --queue-name holosphere-jobs-dlq \
  --query QueueUrl --output text)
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
2. Save any logs or dead-letter messages you need. Check the account and role (§4).
   **With the `holosphere` profile**, delete the jobs stack first:

   ```bash
   aws cloudformation delete-stack --stack-name holosphere-jobs
   ```

   ```bash
   aws cloudformation wait stack-delete-complete --stack-name holosphere-jobs && echo OK
   ```

3. **As the administrator**, delete the secrets. They aren't part of either stack.
   Include `GEMINI_API_KEY` if you created it:

   ```bash
   aws ssm delete-parameters --profile "$ADMIN_PROFILE" --names /holosphere/jobs/POSTGRES_URL \
     /holosphere/jobs/YOUTUBE_API_KEY /holosphere/jobs/INGEST_API_KEY
   ```

4. **As the administrator**, delete the admin stack, but only after `holosphere-jobs` is
   gone. The projects and schedules use its roles, and CloudFormation won't stop you from
   deleting them in the wrong order. This deletes all 8 roles, the logs, unread
   dead-letter messages and the alert subscription:

   ```bash
   aws cloudformation delete-stack --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin
   ```

   ```bash
   aws cloudformation wait stack-delete-complete --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin && echo OK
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

## 13. If the secrets may have leaked

Do this if someone may have misused the `holosphere` profile, the admin user, a build
project or `main`. If the deploy role or `main` was misused, **treat every secret you've
entered as leaked**. Start steps 1 and 2 straight away. Don't wait to finish the
investigation. Do the AWS steps **as the administrator**, in the console (check the
account and region), because the deploy role may be what was misused.

1. **Stop further access.**
   - If the admin user's access key or sign-in may have leaked, **deal with that first**,
     using one you know is safe. Turn the old access key off, change the password and end
     its sessions. The admin user's access covers the whole account, so check the other
     project too.
   - In IAM, attach the AWS managed policy `AWSDenyAll` to `holosphere-deploy` and all
     five job roles. This also blocks sessions that have already started, but can take a
     short time to take effect. It stops the jobs too. Copied job credentials could
     otherwise keep working until they expire.
   - Turn off all the schedules in EventBridge Scheduler, then stop running builds. On
     GitHub, turn off the fallback workflows too. If `main` may be affected, secure the
     GitHub account and put `main` back to a version you trust **before entering a new
     secret anywhere**. Vercel and the GitHub jobs run that code too. Don't let that
     delay turning off the old secrets, even if the site goes down.
2. **Replace every secret, then turn off the old one.** Blocking AWS access doesn't help
   here, because a copied secret also works outside AWS.
   - **`POSTGRES_URL`:** reset the database password at the database provider, and end
     existing connections. Check for database users you don't know.
   - **`YOUTUBE_API_KEY`**, and **`GEMINI_API_KEY`** if you entered it: create a new key,
     then delete the old one.
   - **`INGEST_API_KEY`:** create a new random value.

   Update every place that uses each value, such as Vercel (then redeploy), GitHub
   secrets and local files. **Don't enter the new values in Parameter Store until step 4
   says to.** A changed build could steal them too. The site may be down until Vercel has
   the new database password.
3. **Save the evidence and check what happened.** Download the CloudTrail events (see
   below) and save the build details and logs before deleting anything. Logs are kept for
   30 days by default, and deleting `holosphere-admin` deletes them. Also check the
   database for changed or missing data, the database provider's logs, and YouTube and
   Gemini usage and costs.
4. **Make AWS safe again.** Check the commits on `main`, and compare both templates with
   a version you trust. Check that `holosphere-admin` and its roles match `admin.yaml`.
   Even CloudFormation drift detection can miss some changes, so delete and recreate
   `holosphere-jobs` (§6) instead of trusting its current projects. You need the
   administrator for the delete. Then, with every schedule still off, remove `AWSDenyAll`
   from `holosphere-deploy` only, and recreate the stack. Check the new projects, enter
   the new secrets (§5), then remove `AWSDenyAll` from the job roles. Test each approved
   job (§7) before turning its schedule back on (§8). `AWSDenyAll` isn't part of either
   stack. Detach it from every role before you ever delete `holosphere-admin`, or the
   deletion will fail.

### What CloudTrail records by default

CloudTrail's **Event history** is on in every account, and viewing it is free. Nobody can
edit it. It keeps **90 days of management events, separately for each region**. It shows
who made a call, when, and from which IP address. This guide doesn't create a *trail*,
which you need to keep events longer. The account may already have one, so check.
Storing its files in S3 costs money.

| What to check | Where and what to look for |
| --- | --- |
| Changed or started builds | Tokyo, `codebuild.amazonaws.com`: `CreateProject`, `UpdateProject`, `StartBuild` |
| Secrets read or decrypted | Tokyo: `GetParameter` (`ssm.amazonaws.com`; AWS's docs imply this but don't name it, so compare with a normal run) and `Decrypt` (`kms.amazonaws.com`; its encryption context shows which parameter). Normal runs do this too, so look for unexpected times, IP addresses, roles or builds |
| Changes to stacks or schedules | Tokyo, `cloudformation.amazonaws.com` and `scheduler.amazonaws.com` |
| Logs read | Tokyo, `logs.amazonaws.com`: `FilterLogEvents`, `GetLogEvents`. We haven't confirmed that Event history includes these, so finding none proves nothing |
| Who used a role | `sts.amazonaws.com`: `AssumeRole`, in both Tokyo and `us-east-1`. It depends on which STS endpoint was used |
| Changed roles or policies | **`us-east-1`** (N. Virginia), `iam.amazonaws.com`, because IAM is a global service |

For example, as the administrator:

```bash
aws cloudtrail lookup-events --profile "$ADMIN_PROFILE" --region ap-northeast-1 \
  --lookup-attributes AttributeKey=EventName,AttributeValue=UpdateProject \
  --query 'Events[].[EventTime,Username,EventName]' --output table
```

Each search uses one filter and one region. Events can take a few minutes to appear. The
full details may include private information, so don't share them.

**It doesn't record:**

- **Data events**, such as reading messages from the queue. These aren't in Event
  history. They need a separate trail or event data store, which costs extra.
- **The commands a build ran, or what it sent elsewhere.** Check the build's log and
  buildspec, although a build can hide what it does. Don't rely on CloudTrail to show a
  buildspec that replaced the normal one. This shows who started recent builds, and
  the buildspec AWS returns for each one. Run it for every project, before deleting
  `holosphere-jobs`:

  ```bash
  aws codebuild batch-get-builds --profile "$ADMIN_PROFILE" \
    --query 'builds[].[id,startTime,initiator,resolvedSourceVersion,source.buildspec]' \
    --ids $(aws codebuild list-builds-for-project --profile "$ADMIN_PROFILE" \
      --project-name holosphere-jobs-metrics --max-items 20 \
      --query 'ids' --output text | grep '^holosphere')
  ```

- **Any use of a secret outside AWS**, such as a database login, a YouTube or Gemini
  request, or a call to the site. **Nothing suspicious in CloudTrail doesn't prove that a
  secret wasn't used.** Check the provider's own logs, and replace the secret anyway.

## Keep in sync

`scripts/jobs/incremental-ingest.sh` is a copy of the logic inside
[`incremental-ingest.yml`](../.github/workflows/incremental-ingest.yml), because the
workflow file stays as a fallback and wasn't changed. Until it is removed, make any
change to the limits or messages in both. The AWS version is stricter in two ways,
which its header explains. If you change a job's schedule, command or limits, update its
workflow and the template together. Job names, secrets and roles must also match between
`admin.yaml` and `scheduled-jobs.yaml`, and `npm test` checks this. A longer interval,
retry time, queue time or time limit also needs a longer alarm window.
