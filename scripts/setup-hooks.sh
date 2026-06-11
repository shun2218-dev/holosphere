#!/usr/bin/env bash
#
# One-time local setup so Git uses the version-controlled hooks in .githooks/.
# Run after cloning:  bash scripts/setup-hooks.sh
#
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git config core.hooksPath .githooks
chmod +x .githooks/* 2>/dev/null || true
echo "✔ core.hooksPath set to .githooks — protected-branch push guard active."
