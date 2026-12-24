#!/usr/bin/env bash
#
# Fetches the finished build: one commit on the branch `unsigned`, and no other.
#
#   files.sh <commit> [<sha256 of the app, when somebody has looked at it already>]
set -euo pipefail

files="$1"
want="${2:-}"
[[ "$files" =~ ^[0-9a-f]{40}$ ]] || { echo "::error::That isn't a commit."; exit 1; }
from="${FILES_FROM:-https://github.com/${GITHUB_REPOSITORY:?}.git}"

# By its number a commit can be fetched from a stranger's copy of this repository too. So it has to be what the branch has now.
now=$(git ls-remote "$from" refs/heads/unsigned | cut -f1)
[ "$now" = "$files" ] || { echo "::error::The branch unsigned has another commit now (${now:-none})."; exit 1; }

rm -rf files
git init -q files
git -C files -c core.autocrlf=false fetch -q --depth 1 "$from" "$files"
git -C files -c core.autocrlf=false checkout -q FETCH_HEAD
rm -rf files/.git
got=$(sha256sum files/app-unsigned.apk | cut -d' ' -f1)
if [ -n "$want" ] && [ "$got" != "$want" ]; then echo "::error::The app isn't the one that was looked at."; exit 1; fi
