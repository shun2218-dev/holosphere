#!/usr/bin/env bash
#
# Run one command with secrets from SSM Parameter Store in its environment.
# Used by the AWS jobs (infra/aws/scheduled-jobs.yaml).
#
#   SECRET_PREFIX=/holosphere/jobs with-secrets.sh NAME [NAME ...] -- command [args ...]
#
# CodeBuild's own `parameter-store` mapping would expose the secrets to the whole
# build, including `npm ci`. Here only the final command gets them. The trade-off:
# CodeBuild masks secrets in its logs only when it loaded them itself, so nothing
# here, or in the command, may print them. Values never appear in process
# arguments: `export` is a shell builtin, and the AWS CLI returns them on stdout.
set +x
set -euo pipefail

die() {
  echo "ERROR: $*" >&2
  exit 1
}

names=()
while (( $# > 0 )) && [[ "$1" != '--' ]]; do
  [[ "$1" =~ ^[A-Z][A-Z0-9_]*$ ]] || die 'secret names must look like MY_SECRET'
  names+=("$1")
  shift
done
(( $# > 0 )) || die "missing '--' before the command"
shift
(( ${#names[@]} > 0 )) || die 'no secret names given'
(( $# > 0 )) || die 'no command given'
[[ -n "${SECRET_PREFIX:-}" ]] || die 'SECRET_PREFIX must be set'

for name in "${names[@]}"; do
  value=$(aws ssm get-parameter --name "${SECRET_PREFIX}/${name}" --with-decryption \
    --query Parameter.Value --output text) || die "could not read the ${name} parameter"
  [[ -n "${value}" ]] || die "the ${name} parameter is empty"
  # None of these values may contain whitespace. A stray newline from copy and
  # paste would also make fetch() quote the whole header in its error message.
  [[ ! "${value}" =~ [[:space:]] ]] || die "the ${name} parameter contains whitespace"
  export "${name}=${value}"
done
unset value

exec "$@"
