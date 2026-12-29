#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT=$(dirname "$(realpath "$0")")
cd "$PROJECT_ROOT"
git config core.hooksPath .githooks
rm -rf build
find "$PROJECT_ROOT" \( -path "$PROJECT_ROOT/.git" -o -name node_modules \) -prune -o \( -type d -name generated -prune -o -type f -name '*.g.*' \) -exec rm -rf {} +
mkdir build
export PROJECT_ROOT
"$PROJECT_ROOT/scripts/verify.sh"
"$PROJECT_ROOT/scripts/build_site.sh"
