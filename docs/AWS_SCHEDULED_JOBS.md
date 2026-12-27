# Scheduled jobs on AWS — operator guide

_Status: both stacks were created on 2026-12-01 with every schedule off. Metrics has run on AWS since 2026-12-02 01:23 JST, analytics since 13:24 JST that day, and incremental ingest since 2026-12-04 (every 2 hours); catch-up's and normalize tags' schedules are off. #322 has the current state · Audience: the operator · Last updated: 2026-12-12_

This guide covers setting up the scheduled data jobs on AWS, moving them there one
at a time, and undoing it. There are two CloudFormation stacks:

| Stack | Template | Who changes it | What it has |
| --- | --- | --- | --- |
| `holosphere-admin` | [`admin.yaml`](../infra/aws/admin.yaml) | Only the administrator | All 8 IAM roles, the policy that limits CodeBuild settings, the log groups, the dead-letter queue and its alarm, the alert topic and its email, and the rule for failed builds |
| `holosphere-jobs` | [`scheduled-jobs.yaml`](../infra/aws/scheduled-jobs.yaml) | The deploy role | The build projects, the schedules and the no-success alarms |

The rules for YouTube calls still apply ([`YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md)).

> **Which jobs may run:**
>
> - **Metrics and analytics** are approved.
> - **Incremental ingest** is approved **on AWS only**, and **only once the fixes for both
>   #308 and #323 are live in production and the Gemini model change (#349) is done**.
>   Until then, don't test it on AWS, and keep it off on AWS and GitHub. **Its AWS schedule must also stay off until the fixes for both #325
>   and #355 are live in production.** A test run always waits for #308, #323 and #349.
>   **Once `main` has #355's script, it must also wait until the site with #355 is live in
>   production.** Read §8 first: turning it on doesn't fill every gap.
> - **Catch-up and normalize tags aren't approved.** Keep them off.
> - **GitHub's catch-up workflow also checks that incremental ingest is running (#314).**
>   It only looks at GitHub's runs, so it would report a false failure once ingest runs on
>   AWS. Keep that workflow off. Settling #314 doesn't approve catch-up: it still needs the
>   owner's approval first. The AWS catch-up job doesn't include
>   this check, but incremental ingest has its own alarm on AWS.
>
> **Where each job runs (2026-12-04):** metrics, analytics and incremental ingest have
> moved to AWS, and their GitHub workflows (`refresh-metrics.yml`, `refresh-analytics.yml`,
> `incremental-ingest.yml`) are disabled. Ingest's AWS schedule (`cron(0 0/2 * * ? *)`
> UTC) was turned on 2026-12-04 with the owner's approval, after a successful test run;
> its first scheduled run succeeded. Catch-up and normalize tags are disabled on GitHub,
> and their AWS schedules are `DISABLED`.
>
> Until a job is moved, GitHub Actions is still where it runs, if its workflow is on.
> Never leave both on for the same job. **Turn the GitHub workflow off before the first
> test run on AWS**, not just before turning on the AWS schedule (§7).

## 1. What it does

```
EventBridge Scheduler ──▶ CodeBuild (one project per job) ──▶ the job script
        │ could not start            │ failed / no success in time
        ▼                            ▼
   dead-letter queue ──────────▶ SNS topic ──▶ email
```

| Job (project `holosphere-jobs-…`) | Schedule (UTC) | Time limit | GitHub workflow | Secrets |
| --- | --- | --- | --- | --- |
| `metrics` — **approved** | 00:00 and 12:00 | 30 min | `refresh-metrics.yml` | `POSTGRES_URL`, `YOUTUBE_API_KEY` |
| `analytics` — **approved** | 00:30 daily | 45 min (30 on GitHub) | `refresh-analytics.yml` | `POSTGRES_URL`, `INGEST_API_KEY` |
| `incremental-ingest` — **approved after #308, #323 and #349; its schedule also waits for #325 and #355. Once `main` has #355's script, test runs also wait for the site with #355 (§7)** | every 2 hours | 30 min | `incremental-ingest.yml` | `INGEST_API_KEY` |
| `catchup` | Monday 18:00 | 300 min | `catchup-sweep.yml` (without its liveness check) | `POSTGRES_URL`, `YOUTUBE_API_KEY`, `GEMINI_API_KEY` |
| `normalize` | Sunday 02:00 | 30 min | `normalize-tags.yml` | `POSTGRES_URL` |

- **Code:** each build runs the latest commit on `main` from the public repository, with
  no GitHub token, so a release needs no AWS deployment unless the template changed.
  GitHub only lets changes into `main` through a PR with a passing `verify` check, for
  admins too. But no approval is needed, and an admin can remove this protection. So
  **anyone who can merge a PR into `main`, or change its protection, controls what runs.** The
  same is true of the GitHub jobs.
- **Limits:** the `MAX_*` values that GitHub also has are the same. **Incremental ingest is
  stricter on AWS:** it also fails if the channel list is malformed or empty. If a poll
  response is malformed, it polls the other channels first, then fails, unless the job
  reaches its 30-minute limit first, which also fails it. The GitHub workflow stops and
  fails if a **successful** response is empty or isn't JSON (an HTTP error only
  counts towards its limit of five). If it's JSON but not an object, or
  `ingestedIds` is neither a list nor an object, the workflow polls the other channels,
  then fails. **It can still succeed if `ingestedIds` is an object, such as `{}`, or if
  counts are missing**, which it treats as 0. On AWS, `ingestedIds` must be a list of
  text, and only `skippedQuarantined`, `quotaExhausted` and `skippedOtherChannel` may be
  missing. The last one is only reported and has no limit (#583). It also fails
  on AWS if `youtubeFailed` is 1 or more (`MAX_YOUTUBE_FAILED=1`, which GitHub doesn't
  have) or missing, or if even one poll response is lost. It also fails if any channel's
  RSS feed can't be read, or if no feed has any videos (§8). `answerCheck` must be
  present and valid. The job also fails if any answer check fails, or if 2 or more videos
  failed in Gemini and none was saved or `invalid` in the whole run (§8).
  Each job runs one build at a time. If the last build is still running when the next one
  is due, AWS retries for a while, then sends the event to the dead-letter queue (GitHub
  would keep it waiting).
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
- **The weekly jobs (catch-up, normalize tags) have no no-success alarm yet.** Neither
  is approved: everything below applies only after the owner approves one. An hourly window like the others would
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
| Incremental ingest, after #308, #323, #325, #349 and #355 | about 720 to 1,800 more | **$4 to $9** more |
| Catch-up and normalize, if approved | | well under $1 more |

These come from **GitHub** run times, on a larger machine. The time and memory on
CodeBuild haven't been measured. They leave out free-tier minutes, CloudWatch logs and
alarms, SNS and tax. A larger machine for analytics costs more per minute, so check its
price first. Check the estimate again after the first runs (§11).

## 3. Before you start

You need the AWS CLI v2, `gh`, `jq`, and a copy of this repository.

1. **Switch to the latest `main`, at the root of the repository.** Builds use the job
   scripts from `main`, and you must deploy the templates from there too. The release
   that includes them must come first:

   ```bash
   git fetch origin && git switch --detach origin/main
   ```

   **Then check that it worked.** This function checks that you are on the latest
   `origin/main`, that there are no changed or new files, and that the job scripts and
   both templates are there. Paste it into every new terminal. The commands that create
   a change set run it first, and don't continue if it fails or isn't defined:

   ```bash
   on_latest_main() {
     local head main changes
     if git fetch --quiet origin &&
       head=$(git rev-parse --verify --quiet HEAD) &&
       main=$(git rev-parse --verify --quiet refs/remotes/origin/main) &&
       changes=$(git status --short --untracked-files=all) &&
       [ "$head" = "$main" ] && [ -z "$changes" ] &&
       [ -f scripts/jobs/with-secrets.sh ] &&
       [ -f infra/aws/admin.yaml ] && [ -f infra/aws/scheduled-jobs.yaml ]; then
       echo "OK: $head"
       return 0
     fi
     echo 'STOP: this is not a clean copy of the latest origin/main. Do not deploy.'
     return 1
   }
   ```

   ```bash
   on_latest_main
   ```

   **If it doesn't print `OK`, don't deploy anything.** Check `git status --short`, and
   that you are at the root of the repository. Don't discard changes you need.

2. **Sign in as the administrator and check the account.** HoloSphere shares its AWS
   account with another project. The existing admin user does only the steps in this
   guide that say **as the administrator**. Enter the name of its CLI profile (it may be
   `default`). Do this again in every new terminal:

   ```bash
   printf 'Admin profile: '; IFS= read -r ADMIN_PROFILE
   ```

   ```bash
   export AWS_REGION=ap-northeast-1
   ```

   ```bash
   aws sts get-caller-identity --profile "$ADMIN_PROFILE"
   ```

   Check that `Account` is the account you agreed to use and `Arn` is the admin user.
   **If either is different, stop.** Don't paste the output into chat, an issue or a
   commit. Make sure `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and
   `AWS_SESSION_TOKEN` aren't set. They can override the profile.

3. **As the administrator, check for things that could get in the way.** Do this just
   before the first deployment, even if someone checked earlier, because the account can
   change. The first command must print an empty list:

   ```bash
   aws codebuild list-source-credentials --profile "$ADMIN_PROFILE" \
     --query 'sourceCredentialsInfos[].serverType'
   ```

   **Before you create the stacks**, the next two must each give an error saying that
   the stack does not exist. When you move another job later, both stacks should already
   exist, so skip these two commands:

   ```bash
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin --query 'Stacks[0].StackStatus'
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-jobs --query 'Stacks[0].StackStatus'
   ```

   **If the first list isn't empty, stop.** CodeBuild might use another project's stored
   GitHub credentials for these builds. The deploy role could then use them too.

   **If either stack exists before you create it with this guide, stop, whatever its
   status is.** An error such as `AccessDenied` doesn't prove that a stack doesn't exist.
   CloudFormation keeps using the service role a stack was created with. It can't be
   removed, and anyone who can change the stack uses it, even without permission to pass
   that role. An old `holosphere-jobs` stack could give the deploy role much more access
   than this guide allows.

   In the console, under **Service Quotas → AWS CodeBuild**, check that *Concurrently
   running builds for Linux/Small environment* is at least 1. Other projects' builds
   count too. With 1, jobs that start together take turns, waiting up to 60 minutes. If
   analytics moves to a larger machine, check that size too.

4. **Check that the AWS CLI doesn't save its history.** If `cli_history` is on, the CLI
   saves every value you send, including secrets and the alert address, in a local
   database. Only the config of the profile you use turns it on. That includes the same
   profile in the credentials file, and any files set by `AWS_CONFIG_FILE` or
   `AWS_SHARED_CREDENTIALS_FILE`. `AWS_CLI_HISTORY_FILE` only changes where it is saved.
   This function checks them all for the admin profile. Exit code 1 with no output means
   it isn't set. Any other error, such as a missing profile, fails the check. Paste it
   into every new terminal where you'll enter a hidden value:

   ```bash
   cli_history_is_off() {
     local value code=0
     value=$(aws configure get cli_history --profile "$ADMIN_PROFILE") || code=$?
     [ "$code" -eq 1 ] && [ -z "$value" ] && return 0
     [ "$code" -eq 0 ] && [ "$value" = disabled ] && return 0
     echo 'STOP: CLI history is on, or could not be checked. Use the console.'
     return 1
   }
   ```

   ```bash
   cli_history_is_off && echo OK
   ```

   If it doesn't print `OK`, enter the secrets and the alert address **in the console**
   (§4 and §5), not in the terminal.

## 4. Create the admin stack (once, as the administrator)

This creates all 8 roles, a policy that limits CodeBuild settings, and the logs, dead-letter queue and alerts. It creates no
users or access keys. One of the roles, **`holosphere-deploy`**, is used for everything
else in this guide, except the steps marked *as the administrator*. Only the one user or
role you name can use it, and each session lasts up to an hour. It can manage and check
only `holosphere-jobs`. It can't change any IAM role or policy, or the admin stack.

### Risks you should know about

1. **Anyone who can edit or start a build can get that job's secrets.** A build runs any
   commands it's given, using its job role, and that role can read the job's secrets. The
   deploy role can edit and start all five jobs, so **it can get every secret you've
   entered**. It can't read them directly, but that doesn't prevent this. **Permissions
   can't block this while the role can still manage builds.** Anyone who can get code into
   `main` (§1) can do the same, because builds run that code. The database URL and API keys also work
   outside AWS. Treat the `holosphere` profile as if it could read every secret. If you
   suspect misuse, follow
   [If the secrets may have leaked](#13-if-the-secrets-may-have-leaked).
2. **The admin user can still change or read everything**, HoloSphere included. The
   deploy role only limits work done with the `holosphere` profile. Both profiles use
   the same access key or sign-in, so **someone who gets that still has admin access**.
3. **It can run up costs.** The `holosphere-codebuild-limits` policy blocks machines
   larger than Large, other machine types and fleets. The deploy role can still start
   many builds, each up to 36 hours long. They cost money and use the account's shared
   build limit. An AWS Budgets alert can warn you, but doesn't stop them.
4. **It can interfere with the jobs and their alerts.** The deploy role can turn the
   schedules and no-success alarms off, delete dead-letter messages one at a time, and
   set the state of the four alarms. **It can also create other schedules in the
   `holosphere-jobs` group.** They can use the scheduler role to start any of the five
   jobs again and again, even ones that aren't approved, or to put fake messages in the
   dead-letter queue. They can't do more than the scheduler role allows: start those five
   projects, within the CodeBuild limits (see 5), and send messages to that queue. **So
   don't trust a message just because it's in the queue** (§11). If you suspect misuse,
   check every schedule in the group, not just the five in the template (§13). The
   deploy role can't change the failed-build rule, the queue's
   alarm, or who gets alerts. Failed builds still send an email. The no-success alarms
   can only notify the alert topic when they go off. **That may not cover the actions for
   the OK and insufficient-data states.** AWS's docs suggest that the condition
   (`cloudwatch:AlarmActions`) covers every state, but don't name those two settings, and
   there is no other condition for them.
5. **The CodeBuild limits don't cover every setting, and don't protect the secrets (see
   1).** The policy applies to the deploy role and the scheduler role. The scheduler role
   needs it because a schedule can change a build's settings, and that build starts with
   the scheduler role. The policy denies:
   - **Containers and machines:** privileged mode, images that aren't AWS's own, anything
     but Linux containers, sizes above Large, fleets, registry credentials and custom
     certificates.
   - **Source and output:** source authentication set on the build or project, extra
     sources, insecure SSL, artifact locations and extra artifacts, caches and S3 logs.
   - **Other:** automatic retries, VPCs, file systems, a batch role, and replacing a
     build's role when it starts.

   It **doesn't** limit:
   - **Settings the jobs need:** commands, the main source, environment variables and
     CloudWatch logs. AWS can only check whether a build's commands were replaced, not
     what they say, and the alert test (§6) replaces them.
   - **Settings with no condition key that we found:** the branch or commit, source type,
     time limits, debug sessions, the host kernel, the Docker server and build status
     reports.
   - **The encryption key and the concurrent build limit**, which have condition keys.
     CloudFormation may set the encryption key itself, so denying it could break a
     deployment. The jobs need the build limit, and this policy doesn't stop it being
     changed.

   AWS first evaluated this policy when the stacks were created on 2026-12-01. If a
   deployment fails with an *explicit deny*, don't use the admin profile to get past it. Find the setting and review the
   policy.
6. **Stored GitHub credentials.** If another project adds GitHub credentials to CodeBuild
   later, HoloSphere's builds might use them. Run that check from §3 again if you use
   CodeBuild for anything else.
7. **There is still one bill for the account.** The `project=holosphere` tag can separate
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
   empty, nobody gets the alerts. It only asks for the address if the history check from
   §3 passes:

   ```bash
   unset ALERT_EMAIL
   cli_history_is_off && { printf 'AlertEmail (hidden): '; IFS= read -rs ALERT_EMAIL; echo; }
   ```

   **If the check fails, use the console instead of step 3.** First run
   `on_latest_main` (§3), and only continue if it prints `OK`. In CloudFormation, check
   the account and region (Tokyo). Choose **Create stack → With new resources** and upload
   `infra/aws/admin.yaml`. Name the stack `holosphere-admin`, and enter the parameters and
   the tag `project` = `holosphere`. Don't choose an IAM role under *Permissions*. On the
   last page, allow named IAM resources and choose **Create change set**, not *Submit*.
   Copy the change set's ARN, then continue from the `printf 'Change set ARN: '` command
   in step 3.

3. **Create the change set.** Only add `RequireMfa=true` before `AlertEmail` if
   `DEPLOYER` is an IAM user with an MFA device. Without one, nobody could use the role.
   While this command runs, other programs on your computer could see the address in its
   arguments, so use a computer you trust.

   ```bash
   on_latest_main && cli_history_is_off && aws cloudformation deploy --no-execute-changeset \
     --profile "$ADMIN_PROFILE" --stack-name holosphere-admin \
     --template-file infra/aws/admin.yaml \
     --capabilities CAPABILITY_NAMED_IAM --tags project=holosphere \
     --parameter-overrides DeployerPrincipal="$DEPLOYER" AlertEmail="${ALERT_EMAIL?Not entered}"
   ```

   ```bash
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

   The next command must print `null`, because this stack has no service role (§3):

   ```bash
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-admin --query 'Stacks[0].RoleARN'
   ```

   There must be exactly 20 changes, all `Add`, or 19 without an alert address:
   - 8 IAM roles, 1 IAM managed policy and 5 log groups;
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

   If the change set or the deployment fails, follow
   [If something fails](#if-something-fails) in §6, but with `--profile "$ADMIN_PROFILE"`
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
*SecureString* and the default key, `alias/aws/ssm`. This guide only uses that key, but
the roles aren't limited to it. Each job role can decrypt with any key in this account
and region, but only through Parameter Store and only for its own parameters. The key's
own policy must allow it too. A customer managed key could also work, so check the key in
the list below. Don't add a line break at the end of the value, or the job will stop
before it starts.
Add the tag `project` = `holosphere`.

**Or in a terminal:** this function doesn't show the value or save it in your shell
history. It sends the value to the AWS CLI through a pipe, so it isn't in the process
arguments either. It stops before asking if the history check from §3 fails, or if that
function isn't defined. **If it stops, use the console.** Don't add `--debug`, and don't
use `set -x`. Paste the function first, then run each command on its own:

```bash
put_secret() {
  local name="$1" value; shift
  cli_history_is_off || return 1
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
  --query 'Parameters[].[Name,Type,KeyId,Version,LastModifiedDate]' --output table
```

## 6. Deploy with every schedule off

A **change set** lists what CloudFormation would do without doing it. Every deployment
has three separate steps: create it, review it, and run it.

**Only follow this section to create `holosphere-jobs`:** the first time, or again after
it was deleted (§12 or §13). It creates all five jobs, so **don't repeat it to move
another job.** Use §7 and §8 for that, and [update the stack](#update-the-jobs-stack) for
any other change. Both need `holosphere-jobs` to exist.

1. **Check again that `holosphere-jobs` doesn't exist**, as the administrator. Expect an
   error saying that the stack does not exist. **If it exists, or you get any other
   error, stop.** It may have a service role, which this deployment would use (§3):

   ```bash
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" \
     --stack-name holosphere-jobs --query 'Stacks[0].[StackStatus,RoleARN]'
   ```

   **Then create the change set.** For `RepositoryUrl`, use the repository's HTTPS address ending in
   `.git`, without a username or token. For `AppUrl`, use the production site's origin,
   with no slash at the end.

   ```bash
   printf 'RepositoryUrl: '; IFS= read -r REPOSITORY_URL
   ```

   ```bash
   printf 'AppUrl: '; IFS= read -r APP_ORIGIN
   ```

   ```bash
   on_latest_main && aws cloudformation deploy --no-execute-changeset \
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

   ```bash
   aws cloudformation describe-stacks --stack-name holosphere-jobs --query 'Stacks[0].RoleARN'
   ```

   Check that:
   - the second command prints `null`: the stack has no service role;
   - the status is `CREATE_COMPLETE`, which here means only that the change set is ready;
   - all five `…ScheduleState` parameters are `DISABLED`, and `RepositoryUrl` and `AppUrl`
     are right;
   - there are exactly 11 changes, all `Add`: 5 CodeBuild projects, 1 schedule group and
     5 schedules.

   If anything is different, don't run it. While the stack's status is still
   `REVIEW_IN_PROGRESS`, you can delete the empty stack and start again
   (`aws cloudformation delete-stack --stack-name holosphere-jobs`).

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

   For anything else, see [If something fails](#if-something-fails).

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

### Update the jobs stack

Use these steps for every change to an existing `holosphere-jobs`, such as §8's schedule
changes. Don't repeat the steps above.

1. Create the change set with the command in the section you're following. Save the ARN
   it prints:

   ```bash
   printf 'Change set ARN: '; IFS= read -r CHANGE_SET
   ```

2. Review it with the two commands in step 2 above. The stack's `RoleARN` must be
   `null`, and the change set's status must be `CREATE_COMPLETE`. Only the parameters
   and resources that section names should change. If anything is different, delete the
   change set, **never the stack**:

   ```bash
   aws cloudformation delete-change-set --stack-name holosphere-jobs --change-set-name "$CHANGE_SET"
   ```

3. Check the account and role again (§4). Run the change set, then wait for the update
   to finish:

   ```bash
   aws cloudformation execute-change-set --stack-name holosphere-jobs --change-set-name "$CHANGE_SET"
   ```

   ```bash
   aws cloudformation wait stack-update-complete --stack-name holosphere-jobs && echo OK
   ```

   If it doesn't print `OK`, see [If something fails](#if-something-fails).

### If something fails

**Never use the admin profile to get past an error, and don't turn validation off.**
AWS has only used some of these permissions so far (creating the stacks and running
metrics and analytics), so a later change set, build or alarm, such as another job's
first run, may need one that's missing. Find the **denied action and the exact resource ARN** in the error,
and whether it was an *explicit deny*. Work out which step needs it. If it really is
needed, review the smallest possible change to `admin.yaml` in a PR, then have the
administrator update `holosphere-admin` (§10). Don't add it just in case. Remove account
IDs before you share an error.

- **A change set fails before it runs.** CloudFormation checks the template first, such
  as for invalid settings and names already in use. `deploy` then prints
  `Failed to create the changeset` and the reason, but may not print the ARN. Don't run
  that change set. If the reason mentions validation, this lists the details, newest
  attempts included:

  ```bash
  aws cloudformation describe-events --stack-name holosphere-jobs \
    --query "OperationEvents[?ValidationStatus=='FAILED'].[Timestamp,OperationId,LogicalResourceId,ValidationName,ValidationFailureMode,ValidationStatusReason,ValidationPath]" \
    --output table
  ```

  Match the time to your attempt, because it can also list older ones. The deploy role
  can read these events **by stack name only**, so don't add `--change-set-name`. We
  haven't confirmed that AWS always includes a failed change set's events this way. **An
  empty list doesn't mean validation passed.** If it's empty or denied, the administrator
  can open the failed change set in the console and read its *Deployment validations*
  tab. They must only read it, not run or recreate it.

  Fix the cause, get the fix onto `main`, and create a new change set. If a name is
  already in use, find out who owns that resource before you change or delete it. On a
  first deployment, delete the empty stack first, but only if its status is
  `REVIEW_IN_PROGRESS`. **Never delete the stack because a later change set failed.**
- **The deployment fails.** Use `describe-stack-events` (step 3) to find the first
  failure, then check its reason for the action and ARN.
- **A build fails, or has no log.** Use the build command in §7. It prints each phase's
  error messages, even without a log. Check the action, the ARN, and which role was used.
- **An alarm fails.** No-success alarms are only created when their schedule is turned on
  (§8), so a missing alarm permission can first show up then. Check the stack's status
  and the schedule's actual state before you do anything else. If the schedule is on,
  don't turn GitHub on. Use §9 to go back.

## 7. Turn GitHub off, then run a job once

**A test run writes to the production database.** Only do it for an approved job. For
incremental ingest, the fixes for #308 and #323 must both be live, and the Gemini model
change (#349) must be done first. **Once `main` has #355's script, the test run must also
wait until the site with #355 is live in production.** Its schedule (§8) always waits for both
#325 and #355. Metrics also
uses YouTube quota: 1 unit for every 50 videos and 1 for every 50 channels. Each run from
2026-11-29 to 2026-12-02 (three on GitHub, one AWS test) used **1,939 units**: 1,937 for
96,830 videos and 2 for the channels. Its two daily runs use about 3,878 of the 10,000
units, and the number grows with the videos, so don't repeat the test more than needed.

**Keep this order for every job.** CodeBuild's limit of one build at a time doesn't count
GitHub's runs, so GitHub has to be off first:

1. turn the GitHub workflow off;
2. wait until GitHub has no unfinished run;
3. run the job once on AWS and check it;
4. turn the AWS schedule on (§8).

When you check a page in step 3, load it twice and judge by the second response. The
job marks the cache stale with `revalidateTag(…, 'max')` (#310), so the first hit on each
page may still return the previous page and only starts the refresh.

Start soon after a run has finished, and at least 15 minutes from any scheduled time
(§1). Until step 4, neither schedule is on, so a scheduled run in that time is missed.
These steps are for metrics. For analytics, use `refresh-analytics.yml`,
`holosphere-jobs-analytics` and `AnalyticsScheduleState`. For incremental ingest, read
[Before you turn on incremental ingest](#before-you-turn-on-incremental-ingest) first.
**For both, `holosphere-jobs` must already exist. Start here, not at §3 or §6**, but set
`AWS_REGION`, check the account and role (§4), and paste `on_latest_main` (§3) in every
new terminal. Use the same order for later
tests. If the job already runs on AWS, its GitHub workflow must already be off. Check
that, and stay at least 15 minutes from its scheduled times.

Paste these three functions first, in every new terminal. The first checks that a
GitHub workflow exists and is off. The other two check **every** run or build, however
many there are. They count anything that hasn't finished, whatever its status is.
**Only continue if the last line of a check starts with `OK`.** `WAIT` lists what is
unfinished. `STOP` means that the check failed, not that there are none. Having no runs
or builds at all is fine (`checked 0`). If the list changes while it's being read, you may get `STOP`. Try
again. `unfinished_builds` needs read access to the project's builds, which the
`holosphere` profile has:

```bash
workflow_is_off() {
  local state
  state=$(gh api "repos/{owner}/{repo}/actions/workflows/$1" --jq .state) || state='not readable'
  case "$state" in
    disabled_manually|disabled_inactivity) echo "OK: $1 is $state"; return 0 ;;
  esac
  echo "STOP: $1 is ${state:-unknown}, so do not continue."
  return 1
}
```

```bash
unfinished_runs() {
  local pages result
  pages=$(gh api --paginate --slurp \
    "repos/{owner}/{repo}/actions/workflows/$1/runs?per_page=100") &&
    result=$(printf '%s\n' "$pages" | jq -ers '
      if length == 1 and (.[0] | type == "array" and all(.workflow_runs | type == "array"))
        then .[0] else error("bad output") end
      | (map(.total_count) | unique) as $total
      | map(.workflow_runs[]) as $runs
      | ($runs | map(.id) | unique | length) as $count
      | if ($total | length) == 1 and ($total[0] | type) == "number"
          and $total[0] == $count
          and all($runs[]; (.id | type) == "number" and (.status | type) == "string")
        then $runs | map(select(.status != "completed")) | unique_by(.id)
          | if length == 0 then "OK: checked \($count) runs, none unfinished"
            else "WAIT: \(length) of \($count) runs unfinished",
              (.[] | "\(.id) \(.status) \(.event) \(.created_at)") end
        else error("some runs are missing or invalid") end') || {
    echo "STOP: could not check every run of $1. This does not mean there are none."
    return 1
  }
  printf '%s\n' "$result"
  case "$result" in OK:*) return 0 ;; esac
  return 1
}
```

```bash
unfinished_builds() {
  local ids builds='' result
  ids=$(aws codebuild list-builds-for-project --project-name "$1" --output json) &&
    printf '%s\n' "$ids" | jq -es 'length == 1 and (.[0] | has("nextToken") | not)
      and (.[0].ids | type == "array" and all(type == "string" and test("^[A-Za-z0-9_:-]+$")))' \
      >/dev/null &&
    if [ "$(printf '%s\n' "$ids" | jq '.ids | length')" != 0 ]; then
      builds=$(printf '%s\n' "$ids" | jq -r '.ids[]' |
        xargs -n 100 aws codebuild batch-get-builds --output json \
          --query '{found:builds[].{id:id,done:buildComplete,phase:currentPhase},missing:buildsNotFound}' \
          --ids)
    fi &&
    result=$(printf '%s\n' "$ids" "$builds" | jq -ers '
      (.[0].ids | unique) as $ids
      | map(.found // [] | .[]) as $builds
      | if all(.[]; (.missing // []) == []) and ($builds | map(.id) | unique) == $ids
          and all($builds[]; .done | type == "boolean")
        then $builds | map(select(.done | not)) | unique_by(.id)
          | if length == 0 then "OK: checked \($ids | length) builds, none unfinished"
            else "WAIT: \(length) of \($ids | length) builds unfinished",
              (.[] | "\(.id) \(.phase)") end
        else error("some builds are missing or invalid") end') || {
    echo "STOP: could not check every build of $1. This does not mean there are none."
    return 1
  }
  printf '%s\n' "$result"
  case "$result" in OK:*) return 0 ;; esac
  return 1
}
```

1. **Turn the GitHub workflow off.** This also turns off its manual runs. For
   incremental ingest, skip this command, because its workflow should already be off:

   ```bash
   gh workflow disable refresh-metrics.yml
   ```

   **For every job, check that the workflow exists and is off:**

   ```bash
   workflow_is_off refresh-metrics.yml
   ```

   If it finds incremental ingest on, turn it off, then find out why before you continue.

   Only `disabled_manually` and `disabled_inactivity` count as off. GitHub turns off
   scheduled workflows itself (`disabled_inactivity`) after 60 days without activity in
   a public repository. GitHub's docs say that a commit that changes the `cron` line can
   turn a deactivated workflow back on. Don't change that line, and check again right
   before the AWS build and before you turn on the AWS schedule.

2. **Wait until GitHub has no unfinished run.** That includes runs that are queued,
   waiting, pending or in progress:

   ```bash
   unfinished_runs refresh-metrics.yml
   ```

   If it lists any, wait for them to finish. Once it prints `OK`, **wait 15 minutes and
   check again**, in case a run was created
   just before you turned the workflow off and wasn't listed yet. If one appears, let it
   finish, then start this step again. GitHub doesn't say how long that can take. We
   chose 15 minutes, so also check again right before you start the AWS build. **This
   makes an overlap less likely, but can't rule one out.** If a GitHub run appears later,
   stop the AWS build, wait until both have finished, and start again from step 1.

   Right before you start the job, run all three checks. **Only start it if this prints
   `READY`:**

   ```bash
   workflow_is_off refresh-metrics.yml && unfinished_runs refresh-metrics.yml &&
     unfinished_builds holosphere-jobs-metrics && echo READY
   ```

   Start the job once, and keep its build ID:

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
     --query 'builds[0].{Status:buildStatus,Commit:resolvedSourceVersion,Phases:phases[].[phaseType,phaseStatus,durationInSeconds,contexts[].message]}'
   ```

   **Check that this build wrote its own log.** Older builds use the same log group, so
   don't rely on `tail`. The last command must print a number above 0:

   ```bash
   LOG_STREAM=$(aws codebuild batch-get-builds --ids "$BUILD_ID" \
     --query 'builds[0].logs.streamName' --output text)
   printf '%s\n' "$LOG_STREAM"
   ```

   ```bash
   aws logs get-log-events --log-group-name /aws/codebuild/holosphere-jobs-metrics \
     --log-stream-name "$LOG_STREAM" --start-from-head --limit 10 \
     --query 'length(events)'
   ```

   If it gives an error, or prints `0`, wait a minute and try both commands again. If
   there's still no log, **the test has failed, even if the build succeeded**. Follow
   [If something fails](#if-something-fails), and don't turn the schedule on.

Check all of these:

- **Log:** this build wrote its own log (step 3).
- **Result:** the status is `SUCCEEDED`, and the commit is the latest on `main`.
- **Node version:** the metrics and analytics logs show Node `v24`. The incremental
  ingest job doesn't use Node, so its log doesn't show a version.
- **Metrics log:** `Done.` and `Channels.` show plausible numbers, and every `…Failed`
  and `quotaExhausted` count is 0.
- **Analytics log:** the summary shows plausible numbers and `dbFailed=0`, and the log
  says `Cache revalidated`. **A failed cache refresh doesn't fail the job**, so look for
  that line.
- **Incremental ingest log:** use
  [its own checks](#before-you-turn-on-incremental-ingest) instead of the metrics and
  analytics ones.
- **No secrets** in the log.
- **Production:** pages that use the data load and show the new data.
- **Time and memory:** open the build's **Resource utilization** tab in the CodeBuild
  console, and write down its peak memory and duration.

**If the test fails, or you stop here:** these steps are only for a job whose AWS
schedule is off. **If it's already on, don't turn GitHub on. Follow §9 instead.**
Otherwise, leave the AWS schedule off. Run
`unfinished_builds holosphere-jobs-metrics` until it prints `OK`. You can stop a
build with `aws codebuild stop-build --id "$BUILD_ID"`, but **wait until it has actually
finished**. Then:

- **Metrics or analytics:** if its GitHub workflow was on before the test, turn it back
  on with `gh workflow enable refresh-metrics.yml`. Follow the order above again before
  the next test.
- **Incremental ingest:** leave it off on **both** AWS and GitHub. It's only approved to
  run on AWS.
- **Catch-up and normalize** aren't approved, so never test them or turn them on.

**Analytics may need a larger machine.** `general1.small` has 4 GiB of memory and 2 vCPUs.
Signs of too little memory are `JavaScript heap out of memory`, exit code 134 or 137, or
peak memory above about 3 GiB. If that happens, or a run takes more than 30 minutes,
change the machine to `BUILD_GENERAL1_MEDIUM` (8 GiB, 4 vCPUs). First check that no
analytics build is unfinished:

```bash
unfinished_builds holosphere-jobs-analytics
```

```bash
on_latest_main && aws cloudformation deploy --no-execute-changeset \
  --stack-name holosphere-jobs \
  --template-file infra/aws/scheduled-jobs.yaml \
  --tags project=holosphere \
  --parameter-overrides AnalyticsComputeType=BUILD_GENERAL1_MEDIUM
```

Then follow [Update the jobs stack](#update-the-jobs-stack). Only `AnalyticsComputeType`
should change. Expect a `Modify` for `AnalyticsProject`. CloudFormation may also list
`AnalyticsSchedule`, because it uses the project's ARN. Neither should be replaced: if
`Replacement` isn't `False`, or anything else is listed, don't run it. The template must be the version that is deployed now, as in §8. Then repeat the test from
the start of this section, not from §6. Node's own memory limit can be lower than the machine's, so a larger
machine may not be enough. If `heap out of memory` continues, look into it before
you move the job.

## 8. Turn on the AWS schedule, one job at a time

Move metrics first. Move analytics after metrics has run on its AWS schedule without
problems. (Both moved this way on 2026-12-02.) **Only do this once every check in §7 has passed**, with the GitHub workflow
still off. Stay at least 15 minutes from the job's scheduled times. The names for
analytics are in §7.

1. Check that the workflow is still off:

   ```bash
   workflow_is_off refresh-metrics.yml
   ```

2. Check for unfinished runs and builds again. **Only continue if this prints `READY`:**

   ```bash
   unfinished_runs refresh-metrics.yml &&
     unfinished_builds holosphere-jobs-metrics && echo READY
   ```

3. **Create the change set for the AWS schedule.** Parameters you don't list keep their
   current values:

   ```bash
   on_latest_main && aws cloudformation deploy --no-execute-changeset \
     --stack-name holosphere-jobs \
     --template-file infra/aws/scheduled-jobs.yaml \
     --tags project=holosphere \
     --parameter-overrides MetricsScheduleState=ENABLED
   ```

4. Save the ARN and review the change set, using steps 1 and 2 of
   [Update the jobs stack](#update-the-jobs-stack). Only `MetricsScheduleState` should
   change. Expect one `Modify` (`MetricsSchedule`) and one `Add`
   (`MetricsNoSuccessAlarm`). The template must be the version that is deployed now.
   If it changed, deploy that change first, as a separate change set.

5. **Repeat steps 1 and 2 of this section.** Then check the account and role again (§4),
   run the change set, and wait for it to finish:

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

If you stop before step 5, neither schedule is on. Either finish the move or follow "If
the test fails, or you stop here" in §7. If you have already run the change set, follow
§9 instead.

### Before you turn on incremental ingest

Only do this, **including the test run**, once the fixes for both #308 and #323 are live
in production and the Gemini model change (#349) is done. Since 2026-12-01, Google has sent
requests for the old default model, `gemini-2.5-flash`, to `gemini-3.5-flash-lite`. The code
now names the new model itself. **#349 is done:** on 2026-12-03 the operator's check with
real requests (36 invented videos, including the answer-check video) got usable answers
for all of them; `GEMINI_MODEL` isn't set in Vercel, GitHub or AWS, so the default is used;
and answers are capped at 1,024 output tokens. The measured cost was about $0.83 for
1,000 prompts. Real descriptions can be longer, so the older range below stays as the
upper estimate. Without #323, a run that couldn't get any video details from YouTube would
still succeed. **The schedule must also stay off until the fixes for both #325 and #355 are live in
production.** Without #325, a run that couldn't read some RSS feeds would still succeed.
Without #355, a video that keeps getting unusable answers can be tried again on every run,
with no attempt limit, and the job can still succeed. If every answer comes back empty, good
videos are quarantined after 5 polls. **Once `main` has #355's script, a test run must also
wait until the site with #355 is live in production.** The new script fails with the old site,
which can still save videos and call Gemini without a check. Before `main` has that script, a
test run doesn't have to wait for #325 or #355, **but it still waits for #308, #323 and #349**.
The old script and site can't use #355's checks. The deployed parameter description doesn't
mention #355, so it doesn't say any of this. Follow this guide and `YOUTUBE_API_RULES.md` instead. Then follow §7 and §8, **not §6**, because `holosphere-jobs` already exists. Use
`incremental-ingest.yml`, `holosphere-jobs-incremental-ingest` and
`IncrementalIngestScheduleState`. In §8, expect `IncrementalIngestSchedule` and
`IncrementalIngestNoSuccessAlarm`. The GitHub workflow should already be off. Check that
with `workflow_is_off`, and still check for unfinished runs. Never turn it on: ingestion is only approved on AWS. **If the
test fails, leave it off in both places.**
**A test run adds videos to production**, so all of these conditions apply to it. It also uses
YouTube and Gemini quota through the site.

**Check all of these in the test run's log**, as well as the general checks in §7. A
build can succeed even when some of them fail. It allows 4 polls that failed before
`videos.list`, and up to 9 Gemini errors (only 1 if no video was saved or `invalid`, once
`main` has #355's script):

- `Registry returned N channel(s).` shows the number of channels you expect.
- There is one `<channel id>: {…}` line for each of the N channels, and `channels` in the
  `Aggregate:` line is also N.
- In the `Aggregate:` line, `youtubeFailed`, `geminiFailed`, `quotaExhausted`, `dbFailed`
  and `invalid` are all 0. **Videos counted in `invalid` aren't saved and don't fail the job.**
- **With #325 live:** each channel's line has `candidates`, the number of videos in its
  feed, and the total in the `Aggregate:` line is above 0. The log also has
  `RSS feed failures: 0 / N`. One or two channels may have 0, but check that they really
  have no public videos. If the test ran before #325 was live, its log doesn't have these.
  Check them in the first scheduled run instead.
- **With #355 live:** each channel's line has `answerCheck`, and it's never `failed`.
  `answerChecksFailed` in the `Aggregate:` line is 0. With only `not-needed`, the check
  wasn't tested. If the test ran before `main` had #355's script, its log doesn't have
  these. Check them in the first scheduled run instead.
- The log has `HTTP-failed channel polls: 0 / N`, `Lost poll responses: 0 / N` and
  `Malformed poll responses: 0 / N`.
- There are no `WARNING:` or `ERROR:` lines.
- If `ingested` is above 0, `Ingested:` lists the new video IDs. It's normal to have no
  such line if there were no new videos.

`youtubeFailed` counts new videos whose details couldn't be fetched because YouTube's
`videos.list` failed, or because the site stopped waiting. It stops after about 30 seconds,
including retries. That isn't an exact cutoff: a complete response that arrives slightly
late may still be used, and no failure is hidden. **Even one fails
the job**, because a video can drop out of the RSS feed before the next run. The site
retries 5xx, network and parsing errors in that time, and short rate limits (a 429, or
a 403 `rateLimitExceeded`) after their `Retry-After` (#326). **It doesn't retry a spent
daily quota** (403 or 429 `quotaExceeded`), other 403s, or a rate limit that asks for a
wait over 30 seconds. A rate limit that lasts past the 30 seconds still fails the run.
See [`YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md) §4. Deleted or private videos that are just
missing from a successful response don't count. The site's logs show the cause, such as
the daily quota or the API key. The job also fails if a
response doesn't include the count, so **it can't succeed with a version of the site from
before the #323 fix**, including after a rollback. Videos already saved stay saved, and
the next run tries the rest again if they are still in the feed.

**One lost poll response also fails the job**, after the other channels have been
polled, **unless the job reaches its 30-minute limit first**. Then the job still fails,
but later channels may not be polled, and the totals and final errors can be missing.
The job polls one channel at a time, so slow polls add up. At 127.5 seconds each, about
14 channels reach the limit. At 255 seconds each, about 7 do. These rough figures count
only the waits described below, not requests or other work, so fewer channels may be
enough. Reading the RSS feed takes at most about 15 seconds, then `videos.list` at most
about 30. So together they can use about 45 seconds of Vercel's limit before Gemini and
the database, which have no limit of their own. If those take too long, Vercel can end the request, or the script gives up after 600 seconds. Then
nobody knows the count, so the log shows `Lost poll responses`. The first runs have the
most new videos, so this may happen then. Vercel's documented limit with fluid compute is
300 seconds by default, and 300 (Hobby) or 800 (Pro and Enterprise) at most without its
longer beta limit. The route doesn't set its own. We haven't confirmed this project's
plan, fluid compute or limit. Check them in Vercel before the test run. If the limit is
about 45 seconds or less, Vercel can end the request while it's still waiting for the feed
or `videos.list`. The job then still fails, but only as a lost response. With 300 seconds,
about 255 are left for Gemini and the database. We haven't measured whether
that's enough for 12 new videos. The answer check below takes more of that time.

**Retries can use up that time too.** If Gemini keeps sending a 200 whose body isn't JSON,
the site sends the same prompt 9 times. **The 8 waits between them add up to 127.5
seconds** (0.5, 1, 2, 4, 8, 16, 32 and 64). That's for one prompt. It doesn't include the
requests themselves, or the random extra of up to 0.25 seconds for each wait. Network
errors and 5xx errors have the same waits if they keep happening. But a 5xx error, or a
429 that can be retried, can ask for other waits, of up to 90 seconds each plus the random
extra. If a new video and then its check both get invalid JSON
for one prompt each, the waits add up to **about 255 seconds**. That's all the time left
with a 300-second limit, before counting any requests. Blocked prompts can add more.

If Vercel ends the request:

- **The job fails** because the response is lost, after polling the other channels unless
  the job reaches its 30-minute limit first. Then the job still fails, but later
  channels, the totals and the final errors can be missing. The counts for the channel
  whose response was lost are always missing, including whether the check failed.
- **If that happens during the check after a failure, the failure is already saved** and
  counts. If it happens before the failure is saved, such as during the first 127.5
  seconds of waits, that try doesn't count.
- **Streams that were already saved stay saved, but the site's cache isn't refreshed for
  them.** That only happens at the end of a request. The next poll skips those streams, so
  it won't refresh the cache for them. Pages can show old data until something else
  refreshes the cache, such as a later save, or their normal cache time
  (`cacheLife('hours')`) runs out.

Errors that the poll route reports itself, such as a channel that isn't registered, happen
before `videos.list`. Only the route adds `"failedBefore": "videos.list"` to these
errors. **An HTTP error without it counts as lost**, whatever its status or `error` text:
it may come from a gateway, a crash, or a version of the site without the marker.

**One unreadable RSS feed fails the job** (#325), after the other channels have been
polled, unless the job reaches its 30-minute limit first (see above). `RSS feed failures`
counts them, and the site's logs show the cause. The site tries each feed up to 3
times, for up to 5 seconds each, and stops after 15 seconds in total. It
retries when there's no answer, and after network errors, 404s, 5xx errors and invalid
feeds, but **not after 403 or 429**. YouTube doesn't document this feed, so the
site checks it against what six real feeds have in common. These all count as unreadable:

- an error page, another channel's feed, or malformed XML, such as a feed that was cut off
- comments, CDATA, or namespaces or prefixes that the real feeds don't have
- a header field or link type that we don't know, or an ID or alternate link's URL in another
  form (the self link's URL is only checked if there are no header IDs and no entries)
- a renamed entry, or one without exactly one valid video ID that matches its `<id>`

Entries can have other fields if they use a prefix we know or none. So the site can't
notice a video that's only there in a form we don't know.

- **A harmless format change by YouTube can make every feed fail**, even if no videos are
  missing. Nothing new is ingested until someone updates `parseChannelFeed` in
  `src/ingestion/youtube.ts` and it's released. New videos can drop out of the feeds in the
  meantime. Check a real feed first, and don't just remove the check that failed.
- **Some normal runs may fail.** Other people have reported 404s for active channels,
  sometimes for hours, and possibly more often from servers like Vercel's. Retries may not
  help. A registered channel that was deleted, or whose feed always gives an error, fails
  **every** run. We don't know if a channel without public videos gives an empty feed or
  an error. Check the cause before you change anything. Don't raise a limit to hide it:
  there isn't one for feeds.
- **The site must say what happened to the feed** (`feed`). Its errors only count as not
  being about the feed if they say `"feed": "not-read"`. A successful response must say
  `"feed": "ok"` and include `candidates`. **The new script can't succeed with a version of
  the site from before #325**, even though that version also sent `candidates`.
  An older script has no check for feeds, so it still allows up to four unreadable ones.
  With the new site, that includes invalid feeds. They used to count as read,
  but now give a 502, which counts toward `MAX_HTTP_FAILED`.
- **The job fails if no feed has any videos** (`candidates` is 0 in total). Feeds that
  weren't read don't count as having videos, whatever the reason. One empty feed doesn't
  fail the job unless no other feed has videos. **Nothing new is normal:** the feeds still
  have videos, but they are already saved, so `candidates` is above 0 and `ingested` is 0.

#### Unusable answers and the answer check (#355)

This describes the code. It doesn't mean the fix is live, or that ingest may run: the
conditions above still apply.

A blocked, empty or unusable answer adds 1 to the video's `attempts`. At 5, the video is
quarantined. A video's first try needs no check. Before retrying a video with a marker, and
after one of these failures, the site sends Gemini a fixed, invented video, using the same
code as for real videos (`src/ingestion/answer-check.ts`). **If that check fails for any
reason, the request stops.** It also stops, without a new check, if the new failure can't be
saved. That adds 1 to `dbFailed`, which fails the job by default. Videos that it leaves
for a later poll are added to `deferred`. Videos without markers go first. Any
failed check fails the job. So do 2 or more `geminiFailed` videos in a run where no video
was saved or `invalid` (`ingested + invalid` is 0). `dbFailed` isn't added to that total. A
video that couldn't be saved did get a usable answer, but `dbFailed` also counts markers
that couldn't be saved. Neither rule has a limit to change.
#349's check with real requests (2026-12-03) included this exact video, and its answer
was usable.

| Limits in the code | Prompts | HTTP requests, with every retry |
| --- | ---: | ---: |
| One try of a video, or one check | 4 (normally 1) | 36 |
| One video, in 5 tries | 20 | 180 |
| The same, if every first answer is unusable and not blocked | 5 | 45 |
| One channel request: 12 videos and a check | 52 | 468 |

The limits for one video only hold if all its tries end in content failures that are
recorded, and requests for its channel don't overlap. They don't include checks.
**They aren't cost limits:**

- **Checks have no total limit.** There is at most one for each channel request, but a
  long outage can need one in every request, even when no video is tried. With about 73
  channels (the repository's own estimate), 12 runs a day and one prompt each, that's up
  to 876 prompts a day. Using #349's rough estimate of $0.61 to $6.20 for 1,000 videos,
  that's **about $0.53 to $5.43 a day** (the 2026-12-03 measurement, about $0.83 for
  1,000 prompts, is near the low end). Blocks and HTTP retries can add more, so it isn't a
  limit. One answer's output is capped at 1,024 tokens (about $0.003).
- **Some tries don't count, so they have no limit.** Transport and quota errors don't
  count, even after a blocked prompt. **Nor do 4xx errors from Gemini other than 422 (such
  as 400, 403 or 404), or errors in our own code.** Counting every 4xx could quarantine
  good videos when the API key or model name is wrong. `invalid` results and streams
  that can't be saved don't count either. **Videos that only have these failures never
  get a marker, so they always go before ones with markers. If 12 keep failing, they can
  take every slot in every poll.** Videos with markers, and any others later in the feed,
  then aren't tried and can drop out of the feed. `MAX_GEMINI_FAILED=10` catches 12 Gemini
  failures in one run. But one can pass in every run, and up to 9 can pass if any video is
  saved or `invalid`. `invalid` alone never fails the job. A try is also lost if
  its marker can't be saved, or if Vercel ends the request first. Those two fail
  the job by default, but the video can be tried again. Overlapping requests can go past
  5. With at most `k` at once for a channel, a video can have up to `5 + (k − 1)` tries,
  if every failure is recorded. **Overlap alone may not fail the job.** It can happen
  after a manual call, or if the site keeps working after the script stops waiting.
  Since #376, `seed-historical` uses the same markers and check, with the same
  quarantine limit. If markers can't be read or saved, or a check fails, it stops the
  whole sweep, not just the channel. While a marker is being saved or a check is
  running, it sends no other video to Gemini, even with `--concurrency`.

**If every answer becomes unusable,** each channel request tries at most one new video
before its check fails. Videos with markers then wait. A good video that was new when the
outage began gets at most 1 failure, however long the outage lasts, if requests don't
overlap. **Good videos can still be quarantined** in these cases:

- **The outage starts after a check passes.** Every later video in that request can get
  one more failure, which takes a video from 4 to 5. Repeated short outages can do the
  same.
- **Only some answers are bad,** such as those for long descriptions or large collabs.
  The check can keep passing.

If the job only sees saved or unfinished videos, or short outages fall between runs,
nothing may test Gemini, so **the job can succeed during an outage**. Quota, network and
Gemini errors can also make a check fail without a format change. Check the site's logs.
If the check itself always fails, retries stay stopped. A transport failure on a first
try doesn't start a check, so one such failure in a run can still pass. The rule for 2
failures can also fail the job for two unrelated bad videos.

**To recover,** fix the cause. If the parser has to change, that fix must be released.
The first poll whose check passes can retry waiting videos, at most 12 for each channel,
those without markers first. Twelve videos without markers can still fill those slots if
they're unfinished, or if their failures don't count.
**Waiting videos can drop out of the feed (about 15 items) and be missed**, and videos
that were never tried have no marker to find them by. Old markers still count, and
already quarantined videos stay quarantined. There is no safe bulk reset. Changing
markers in production needs the operator's approval. Don't use
`copy-local-to-prod.ts`, because it can overwrite them, or
`ingest-video-override.ts` for a collab, because it saves the host as the only
participant. Catch-up isn't approved either.

**Before `main` gets the new script, turn the job off in both places and wait until no
run is in progress. Keep it off, including test runs, until the new site is live in
production.** Builds use `main`'s script, which can change before the site does. Once the
site is live, the conditions above still decide whether a run is allowed.

| Script | Site | What happens |
| --- | --- | --- |
| Old | Old | No protection from #355. |
| Old | New | The site makes the checks, but the script ignores `answerCheck`, so **a failed check can be missed**. `dbFailed` still includes markers that couldn't be saved. |
| New | Old | **The job fails.** Every successful response is malformed, but the other channels are still polled, unless the job reaches its 30-minute limit first. The old site can still call Gemini without a check, so **this failure doesn't limit cost**. |
| New | New | Both the checks and the new rules work. |

While Vercel switches versions, some requests can still reach the old site. If only the
site is rolled back, the new script fails. Don't roll back only the script, because it
would miss failed checks. There is no migration or AWS template change. Both site
versions can read the same markers.

#### Other limits

Other marked errors, such as an unregistered channel, only fail the job when five or more
polls fail, or when no other feed has videos. So **up to four channels can still be skipped
that way in a successful run**. In the test run, check that `HTTP-failed channel polls` is 0.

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
  every 50 missing videos (each rounded up), before retries. With about 77 channels and
  90,000 videos (the repository's own estimates), that is **about 2,000 units, plus the
  missing videos**. Uploads that were never saved add more. If metrics uses the same
  Google Cloud project, its 3,878 or so units a day (§7) count toward the same 10,000. So
  does ingest: at most 1 unit per channel per run, or about 900 a day, before retries.
- **Gemini quota:** usually one request for each missing video, and none for videos
  already saved. Blocked prompts and temporary errors add requests. After 30 errors that
  look like used-up quota or credit, it stops. The cost depends on how many videos are
  missing.
- **Time:** it handles one video at a time and waits 1.5 seconds between them, plus the
  Gemini request and the save. In 300 minutes, it could handle **fewer than 12,000
  videos** even if everything else took no time, so expect far fewer. If time runs out,
  the next run continues with what's missing, but reads every upload list again.
- **A successful build doesn't mean the gaps are filled.** The script exits with 1 when
  a count reaches the same limits as incremental ingest: `MAX_YOUTUBE_FAILED=1` (#324),
  `MAX_GEMINI_FAILED=10`, `MAX_QUOTA_EXHAUSTED=1` and `MAX_DB_FAILED=1`. It also exits
  with 1 if the sweep stopped early (`ABORTED`, for any reason), if any channel failed,
  if an answer check failed, or if 2 or more videos failed
  in Gemini and none was saved or `invalid` (#376). Videos saved before that stay saved.
  It skips quarantined videos (`skippedQuarantined`), and up to 9 Gemini failures can
  still pass. Check its last line for `ABORTED` and the failure counts, and the whole
  log for `failed`.

Before asking for approval, count the missing videos by comparing each channel's uploads
with the database, without calling Gemini. `--dry-run` isn't suitable: it skips saving,
but still calls Gemini for every missing video.

## 9. Go back to GitHub

AWS has to be completely finished before GitHub starts. These steps are for metrics and
analytics only. **Don't turn on the other three GitHub workflows**, because they aren't
approved. To stop incremental ingest on AWS, follow steps 1 to 4 and leave it off on
GitHub too.

1. **Choose a time at least 15 minutes from any of the job's scheduled times** (§1). AWS
   says a change made close to one may not apply to that run. Then create, review and run
   a change set with `MetricsScheduleState=DISABLED`, as in §8. This also removes the
   no-success alarm.

2. **Check that it's `DISABLED`**, and note the time:

   ```bash
   aws scheduler get-schedule --group-name holosphere-jobs --name holosphere-jobs-metrics \
     --query State
   ```

3. **Wait at least 75 minutes from then.** AWS only says a change takes "a short period"
   to take effect, so we allow 15 minutes. A run that couldn't start can be retried for
   up to 60 more. We don't know whether turning a schedule off cancels those retries, so
   assume it doesn't.

4. **Check every build, not just the latest**, with the function from §7:

   ```bash
   unfinished_builds holosphere-jobs-metrics
   ```

   If there are any, wait for them to finish. A build can wait in the queue for up to 60
   minutes, then run until its time limit (§1). **Once it prints `OK`, wait 5 minutes and
   check again.** Only continue if it prints `OK` again.

5. **Only then turn the GitHub workflow back on**, if it was on before the move:

   ```bash
   gh workflow enable refresh-metrics.yml
   ```

GitHub still turns off schedules in public repositories after 60 days without activity.

In an emergency, you can turn the schedule off in the EventBridge Scheduler console.
Make the same change with a change set as soon as you can. Then follow steps 2 to 5
above, counting the 75 minutes from when you turned it off. CloudFormation may not notice
a change made in the console, so check the schedule's actual state afterwards.

## 10. Change a secret or a role

### Change a secret

A new value is used from the job's next build. In the console, open the parameter and
choose **Edit**. In a terminal, use the function from §5 with `--overwrite`. Leave out
`--tags`, because it can't be used with `--overwrite`:

```bash
put_secret YOUTUBE_API_KEY --overwrite
```

**Check that each change worked.** Run the parameter list command from §5 before and
after. For each secret you changed, `Version` must go up, `LastModifiedDate` must be the
time you changed it, and the type and key must be `SecureString` and `alias/aws/ssm`. If
`put_secret` gives an error, or the version is the same, **the old value is still
there**. Don't use `--with-decryption` to check.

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
- If you have ever followed §13, check after the update that `AWSRevokeOlderSessions` is
  still on all seven roles (§13).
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
- **To rename a job, or add or remove one,** change both templates. If you use an alarm
  for it, list its exact name in `admin.yaml` too. Add in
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
create a change set for `holosphere-admin` with only
`AlertEmail="${ALERT_EMAIL?Not entered}"`, keeping
`on_latest_main && cli_history_is_off &&` in front, and run `unset ALERT_EMAIL`. If the
history check fails, use the console: open the stack
and create a change set that keeps the current template and changes only `AlertEmail`. Review and run it as in §10, then confirm the new subscription.
Check that the old address no longer gets alerts.

**Failed build:** check its log and fix the cause. Run the job again only if needed. The
jobs can safely be repeated, but each extra metrics run uses more quota.

**Dead-letter queue:** each message should say which job couldn't start and why
(`SCHEDULE_ARN`, `ERROR_CODE` and `ERROR_MESSAGE`). **A message can be fake** (§4, risk 4),
so don't run commands or open links from one. Compare it with the real schedule, its
recent builds and CloudTrail before you act. If they don't match, or the schedule isn't
one of the five in the template, keep the message and follow §13. Read the messages and keep each
`MessageId`. Reading doesn't delete them, but **hides them for 30 seconds**. Each read
returns at most 10, and might miss some. To see any others, wait and read again:

```bash
QUEUE=$(aws sqs get-queue-url --queue-name holosphere-jobs-dlq \
  --query QueueUrl --output text)
```

```bash
aws sqs receive-message --queue-url "$QUEUE" --message-attribute-names All \
  --max-number-of-messages 10 --visibility-timeout 30 --wait-time-seconds 10 \
  --query 'Messages[].{Id:MessageId,Body:Body,Attributes:MessageAttributes}'
```

**Delete only the messages you've dealt with, one at a time.** Don't empty (purge) the
queue. That would also delete messages nobody has read, and the deploy role isn't
allowed to do it. Deleting needs a *receipt handle*, which changes every time a message
is read. With an old one, AWS can **report success without deleting the message**. This
function reads the queue again, finds the message by its ID and uses its new handle
straight away. It hides what it reads for 60 seconds:

```bash
delete_dead_letter() {
  local messages handle
  messages=$(aws sqs receive-message --queue-url "$QUEUE" --max-number-of-messages 10 \
    --visibility-timeout 60 --wait-time-seconds 10 --output json) || return 1
  handle=$(printf '%s' "$messages" | jq -er --arg id "$1" \
    '.Messages[]? | select(.MessageId == $id) | .ReceiptHandle') || handle=''
  if [ -z "$handle" ]; then
    echo 'Not found this time, so nothing was deleted. Wait 60 seconds and try again.'
    return 1
  fi
  aws sqs delete-message --queue-url "$QUEUE" --receipt-handle "$handle" &&
    echo 'Delete request sent. Wait 60 seconds and read the queue again.'
}
```

```bash
printf 'MessageId: '; IFS= read -r MESSAGE_ID
```

```bash
delete_dead_letter "$MESSAGE_ID"
```

Afterwards, wait at least 60 seconds so that hidden messages can be read again, then read
the queue a few times. If the message comes back, delete it again with the function. On
rare occasions, SQS can return a message that was already deleted. Never reuse a saved
receipt handle.

Deal with every message this way. While any are left, a new one won't send an email.
Reading can hide every message for a moment, so the alarm may go back to normal and then
email you again. Messages that aren't deleted expire after 14 days.

## 12. Delete everything

1. **If a deletion may already have started, start again from this step, but don't
   create a change set.** If the stack is gone, §9 step 1 would start a new one. Follow
   [If a schedule is already gone](#if-a-schedule-is-already-gone) instead of §9 steps
   1 to 4.

   Otherwise, for **every** job, follow §9 steps 1 to 4, including the 75-minute wait and
   the second check. If its schedule is already off, skip the change in step 1. If you don't know
   that it has been off for at least 75 minutes, wait 75 minutes from now. Check **all
   five** projects with `unfinished_builds` (§7), because builds can also be started by
   hand. Each one must print `OK`. For a project that has already been deleted, follow
   [If a project is already gone](#if-a-project-is-already-gone).
   Then do step 5 for metrics and analytics only, if they should run on GitHub again.
   Leave everything else off on GitHub.
2. Save any logs or dead-letter messages you need. **If a deletion may already have
   started**, check the stack first. Do this **as the administrator**, because the deploy
   role may be gone. Check the account (§3, step 2), then run:

   ```bash
   aws cloudformation describe-stacks --profile "$ADMIN_PROFILE" --region ap-northeast-1 \
     --stack-name holosphere-jobs --query 'Stacks[0].StackStatus'
   ```

   - **An error saying that the stack does not exist:** it's gone, so go to step 3.
   - **`DELETE_IN_PROGRESS`:** wait, then check again.
   - **`DELETE_FAILED`:** find the cause with `describe-stack-events` (§6, step 3) and fix
     it. Then delete the stack again below. Don't choose to keep any resources.
   - **Any other status:** delete the stack below.
   - **Any other error, such as `AccessDenied`, or an empty answer:** stop. It doesn't
     prove that the stack is gone.

   To delete the jobs stack, check the account and role (§4). Then,
   **with the `holosphere` profile**:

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
   gone, **and so are its projects, schedule group and alarms**. Use the three checks in
   §13, step 4.2. The projects and schedules use its roles, and CloudFormation won't stop you from
   deleting them in the wrong order. **If you have ever followed §13, first remove the
   extra policies as it explains**, or the deletion may fail. This deletes all 8 roles,
   the CodeBuild limits policy, the logs, unread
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

### If a schedule is already gone

§9 step 2 can't print `DISABLED` for a deleted schedule, and the deploy role may be gone
too. **As the administrator**, check the account (§3, step 2). **If it's the wrong one,
stop.** In the wrong account or region, AWS also says that a schedule doesn't exist, so
keep `--region` in both commands. Check the group in Tokyo first:

```bash
aws scheduler get-schedule-group --profile "$ADMIN_PROFILE" --region ap-northeast-1 \
  --name holosphere-jobs --query State
```

- **`ResourceNotFoundException`:** the group and every schedule in it are gone.
- **`DELETING`:** its schedules may still run, so wait and check again. Don't continue
  until it gives `ResourceNotFoundException`.
- **`ACTIVE`:** check each job's schedule, using its exact name:

  ```bash
  aws scheduler get-schedule --profile "$ADMIN_PROFILE" --region ap-northeast-1 \
    --group-name holosphere-jobs --name holosphere-jobs-metrics --query State
  ```

  - **`ResourceNotFoundException`:** this schedule is gone. Still check the others.
  - **`DISABLED`:** it's off.
  - **`ENABLED`:** it's still on. Turn it off in the EventBridge Scheduler console, as the
    administrator, then check again. Don't use a change set here, whatever §9 says. Don't
    continue until it's `DISABLED` or gone.

**Any other error or answer doesn't prove that something is gone. Stop and find the
cause.** That includes `AccessDenied`, an expired login, a connection error and an empty
answer.

Once all five schedules are off or gone, note the time. **Wait at least 75 minutes from
then**, unless you know that all of them have been off or gone for at least 75 minutes.
Deleting a schedule may not cancel its retries. Then follow §9 step 4 for **every** job,
including the second check. Because the deploy role may be gone, use this command for
**both** checks, with each job's project name. Paste the function from §7 first:

```bash
AWS_PROFILE="$ADMIN_PROFILE" AWS_REGION=ap-northeast-1 \
  unfinished_builds holosphere-jobs-metrics
```

**A missing schedule doesn't mean that its builds have finished.** If a project is gone too, follow the next section. Once all five projects
are checked, go back to "Then do step 5" in §12 step 1. The 44-hour wait in the next
section still applies to GitHub.

### If a project is already gone

`unfinished_builds` can only print `STOP` for a deleted project. **As the
administrator**, check the account (§3, step 2), then check that project in Tokyo, using
its exact name:

```bash
aws codebuild batch-get-projects --profile "$ADMIN_PROFILE" --region ap-northeast-1 \
  --names holosphere-jobs-metrics --output json \
  --query '{Found:projects[].name,Missing:projectsNotFound}'
```

You can skip `unfinished_builds` for that project **only if the command succeeds and its
exact name is listed under `Missing`**. `AccessDenied`, any other error or an empty
answer doesn't count. Check the other projects as usual.

**A missing project can still have running builds.** AWS's docs say that deleting a
project doesn't delete its builds. They don't say whether a running build stops, so
that's unconfirmed. For each build ID you know, such as from an alert email or a saved
`BUILD_ID`, also run this:

```bash
printf 'Build ID: '; IFS= read -r BUILD_ID
```

```bash
aws codebuild batch-get-builds --profile "$ADMIN_PROFILE" --region ap-northeast-1 \
  --ids "$BUILD_ID" --output json \
  --query '{Found:builds[].[id,buildComplete,buildStatus],Missing:buildsNotFound}'
```

If `buildComplete` is `false`, wait until it's `true`. An error, an empty answer or an ID
under `Missing` doesn't prove that the build has finished. We haven't confirmed that this
works after a project is deleted. It can't find builds whose IDs you don't know, so
**record what you couldn't check**. Then wait at least **44 hours** after the check above
before you turn that job on again anywhere, including on GitHub. CodeBuild lets a build
queue for up to 8 hours and run for up to 36. This makes an overlap less likely, but
doesn't prove that nothing is still running.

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
   - In IAM, attach the AWS managed policy `AWSDenyAll` to these **seven roles**:
     `holosphere-deploy`, the five job roles and `holosphere-jobs-scheduler`. This also
     blocks sessions that have already started, and stops the scheduler's retries from
     starting builds. It can take a short time to take effect. **Don't remove it until
     step 4 says to.** Without the cutoff there, any copied session that hasn't expired
     would work again. Leave `holosphere-jobs-build-alert` alone, so that failed builds
     still send alerts. If the admin user may have been misused, check every role in the
     account, including that one.
   - In EventBridge Scheduler, open the `holosphere-jobs` group and turn off **every**
     schedule in it, not just the five in the template, then stop running builds. On
     GitHub, turn off the fallback workflows too, and cancel their unfinished runs. Use
     `workflow_is_off` and `unfinished_runs` (§7) to check **all five** workflows. Each
     check must print `OK`, but don't let this delay step 2. If `main` may be affected, secure the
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
   below) and save the build details and logs before deleting anything. Save the jobs
   stack's template and events too, and the settings of the five projects, the three
   no-success alarms and **every schedule in the group**. Deleting the group deletes
   every schedule in it, even ones that aren't in the stack. List them all:

   ```bash
   aws scheduler list-schedules --profile "$ADMIN_PROFILE" --group-name holosphere-jobs \
     --query 'Schedules[].[Name,State,Target.Arn,CreationDate,LastModificationDate]' --output table
   ```

   Then save the full settings of each one. Run this once for each name in the list:

   ```bash
   printf 'Schedule name: '; IFS= read -r SCHEDULE_NAME
   ```

   ```bash
   aws scheduler get-schedule --profile "$ADMIN_PROFILE" \
     --group-name holosphere-jobs --name "$SCHEDULE_NAME"
   ```

   The template has five: `holosphere-jobs-` followed by `metrics`, `analytics`,
   `incremental-ingest`, `catchup` and `normalize`. Look into any others. Compare the
   target, role, input, times and dead-letter queue of **all** of them with the template.
   A schedule can also delete itself after its last run, so check CloudTrail for
   `CreateSchedule`, `UpdateSchedule` and `DeleteSchedule` too.

   Logs are kept for 30 days by default, and deleting `holosphere-admin` deletes them.
   Also check the database for changed or missing data, the database provider's logs, and
   YouTube and Gemini usage and costs.
4. **Make AWS safe again, in this order.** Keep every schedule, and all five GitHub
   workflows, off until the end.

   1. **Secure everything that can start a session.** Finish steps 1 to 3. Check the
      commits on `main`, and compare both templates with a version you trust. Check that
      `holosphere-admin` matches `admin.yaml`, including **who can use each role** (its
      trust policy), its policies and its maximum session length. `holosphere-deploy`
      must be 1 hour. CloudFormation drift detection can miss some changes.
   2. **Delete `holosphere-jobs`** instead of trusting its projects. Do this as the
      administrator, with the command from §12 and `--profile "$ADMIN_PROFILE"`. First
      check all five projects with `unfinished_builds` (§7), using the admin profile
      (`AWS_PROFILE="$ADMIN_PROFILE" unfinished_builds …`). Each one must print `OK`,
      except one that [is already gone](#if-a-project-is-already-gone).
      Save the evidence first (step 3). Then check that the stack is gone.

      **Then check that its resources are gone too.** A changed template could have used
      `DeletionPolicy: Retain`, which keeps a resource after its stack is deleted.

      All five projects must be listed under `Missing`, and `Found` must be empty:

      ```bash
      aws codebuild batch-get-projects --profile "$ADMIN_PROFILE" \
        --names holosphere-jobs-metrics holosphere-jobs-analytics \
        holosphere-jobs-incremental-ingest holosphere-jobs-catchup holosphere-jobs-normalize \
        --query '{Found:projects[].name,Missing:projectsNotFound}'
      ```

      This must give `ResourceNotFoundException`, which means the group and every
      schedule in it are gone. While it's `DELETING`, its schedules may still run, so
      wait and check again:

      ```bash
      aws scheduler get-schedule-group --profile "$ADMIN_PROFILE" --name holosphere-jobs
      ```

      This must print an empty list:

      ```bash
      aws cloudwatch describe-alarms --profile "$ADMIN_PROFILE" \
        --alarm-names holosphere-jobs-metrics-no-success \
        holosphere-jobs-analytics-no-success holosphere-jobs-incremental-ingest-no-success \
        --query 'MetricAlarms[].AlarmName'
      ```

      **Any other error, such as `AccessDenied`, doesn't prove that something is gone.** If
      anything is left, the administrator saves its settings (for the group, every schedule
      in it, as in step 3) and works out why it was kept. Then they delete it in the
      console, as long as it's HoloSphere's. Stop any unfinished builds before deleting a
      project, and wait until they have finished. Run all three checks again. **Don't
      continue, recreate the stack or let the job roles work again until everything is
      gone.**
   3. **Only now, cut off every older session.** `AWSDenyAll` must still be on all seven
      roles. For each one, open **IAM → Roles → (role) → Revoke sessions** and choose
      **Revoke active sessions**, **even if you did this earlier**. This adds an inline
      policy named `AWSRevokeOlderSessions`. It denies everything to sessions started
      before its `aws:TokenIssueTime`, which is about 30 seconds after you choose it.
      Doing it again moves that time forward, so it also covers sessions the attacker
      started during the incident.

      In each role, open the policy. It must deny `*` on `*`, using `DateLessThan` and a
      time **later than when you finished step 2**. Note the latest time. Then wait at
      least 5 minutes **after that time**, so the change can take effect. Don't start
      any sessions or builds while you wait.
   4. **Leave `AWSRevokeOlderSessions` on until the roles are deleted.** It doesn't affect
      newer sessions. Don't use a waiting time to decide when to remove it:

      | Sessions | Longest they can last |
      | --- | --- |
      | `holosphere-deploy`, used through the CLI, API or console | 1 hour, if its maximum session length hasn't been changed |
      | Job roles (started by CodeBuild) and `holosphere-jobs-scheduler` (started by Scheduler) | **Unknown.** AWS says a role's maximum session length doesn't limit sessions that AWS services start. We found no documented limit for these |

   5. **Let only the deploy role work again.** Remove `AWSDenyAll` from
      `holosphere-deploy`, but **keep `AWSRevokeOlderSessions`**. The CLI may still have
      an old session saved, so clear its cache. Other profiles only need to sign in again:

      ```bash
      rm -rf ~/.aws/cli/cache
      ```

      Check that a new session works. `get-caller-identity` isn't enough, because it
      works even when everything is denied. This must print the queue's address:

      ```bash
      aws sqs get-queue-url --profile holosphere --queue-name holosphere-jobs-dlq
      ```

      If it's denied, wait a few minutes, clear the cache and try again. **Don't remove
      `AWSRevokeOlderSessions` to fix it.**
   6. **Recreate `holosphere-jobs`** (§6) with every schedule off. Start with the check
      that the stack doesn't exist. Check the new projects. Skip the alert test that
      starts a build, because the job roles are still blocked.
   7. **Replace the values in Parameter Store.** The parameters still exist, so creating
      them again (§5) would fail and **leave the leaked values there**. Follow **§10**
      instead, with `--overwrite` and without `--tags`. Check the version and time of
      **every** secret you entered, as §10 says. Don't continue until all of them worked.
   8. **Let the jobs work again.** Remove `AWSDenyAll` from the five job roles and
      `holosphere-jobs-scheduler`. Check that all seven roles still have
      `AWSRevokeOlderSessions`. With GitHub still off, test each approved job (§7). A
      successful run shows that its new session can read the secrets and write logs.
      Then turn its schedule on (§8), and check that **the first scheduled build starts**.
      That is the only test of the scheduler's new session.

      If a job or schedule is denied, turn its schedule off and look into it. AWS might
      still be using an older session, but we haven't confirmed whether it reuses them.
      **Keep `AWSRevokeOlderSessions`**, wait, and test again.

   **The extra policies aren't in either stack**, so CloudFormation doesn't manage them:

   - **After every `holosphere-admin` update,** check that all seven roles still have
     `AWSRevokeOlderSessions` and that its time hasn't moved back. We haven't confirmed
     that an update always keeps it. If it's missing, attach `AWSDenyAll` to that role
     straight away. Then repeat steps 4.3 to 4.5 for that role, test it, and remove
     `AWSDenyAll` as above. If a change set would replace a role, stop.
   - **Before deleting `holosphere-admin`,** follow §12 steps 1 to 3 first. The jobs stack
     and the secrets must be gone, and no builds may be running. At least 1 hour must
     also have passed since the deploy role's cutoff, so its old sessions have expired.
     If its maximum session length was ever changed, wait 12 hours, the most IAM allows.
     Then remove `AWSRevokeOlderSessions`, and `AWSDenyAll` if it's still there, from all
     seven roles. IAM won't delete a role that still has them. **Delete the stack straight
     away.** Until it's gone, an old job session that hasn't expired could write to that
     job's logs, but there are no secrets left to read.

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
change to the limits or messages in both. The AWS version is stricter in eight ways,
which its header explains. **The workflow doesn't check `youtubeFailed`**, so it can still
succeed when YouTube fails. It can also succeed after up to four lost responses or
unreadable RSS feeds, or when no feed has any videos. With the new site, invalid feeds
give a 502, so they count toward its limit of five failed polls too. That is another
reason to leave it off. If you change a job's limits or messages, update the workflow
file too, but **never edit a disabled workflow's `cron` line**: that can turn it back on
(see above). Incremental ingest runs only on AWS; change its schedule in the template
only. Job names, secrets and roles must also match between
`admin.yaml` and `scheduled-jobs.yaml`, and `npm test` checks this. A longer interval,
retry time, queue time or time limit also needs a longer alarm window.
