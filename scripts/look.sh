#!/usr/bin/env bash
#
# Whether what next.json names may go out. Its answers go to the next jobs.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
repo="${GITHUB_REPOSITORY:?}"
# What it says, and that it says nothing else: from here on these are safe to use.
said=$(node "$here/look.mjs" next next.json)
eval "$said"
# shellcheck disable=SC2154 # set by the line above
bash "$here/files.sh" "$files"

# The highest number that was ever out or asked for. It only goes up.
live=$(gh release download latest --repo "$repo" --pattern version.json --output - 2>/dev/null) || live=''
before=$(git show HEAD~1:next.json 2>/dev/null) || before=''
# shellcheck disable=SC2154
LIVE="$live" BEFORE="$before" node "$here/look.mjs" files files "$number" "$publish"

{
  echo "number=$number"
  echo "files=$files"
  echo "publish=$publish"
  echo "sha256=$(sha256sum files/app-unsigned.apk | cut -d' ' -f1)"
} >> "$GITHUB_OUTPUT"
