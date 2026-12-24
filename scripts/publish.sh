#!/usr/bin/env bash
#
# Puts the signed app on the rolling "latest" release, where every installed
# copy looks: the APK, the same app's JavaScript as bundle.zip for the ones that
# can take it over the air, and version.json, which says what is there.
#
#   publish.sh <folder with app-release.apk>
set -euo pipefail

out="$1"
repo="${GITHUB_REPOSITORY:?}"
here=$(cd "$(dirname "$0")" && pwd)
fail() {
  echo "::error::$*"
  exit 1
}
[ -f "$out/app-release.apk" ] || fail "There is no app to publish."

# Taken from the signed app itself, so both ways of updating bring the same. Capacitor's two empty files stay in the APK.
work=$(mktemp -d)
unzip -q "$out/app-release.apk" 'assets/public/*' -d "$work"
rm -f "$work/assets/public/cordova.js" "$work/assets/public/cordova_plugins.js" "$out/bundle.zip"
zipped=$(cd "$out" && pwd)/bundle.zip
(cd "$work/assets/public" && zip -q -r -X "$zipped" .)
node "$here/release-manifest.mjs" "$work/assets/public" "$out" "$repo" > /dev/null
rm -rf "$work"

# An old run started again would put its old build back over a newer one.
number() { node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).versionCode' 2>/dev/null; }
mine=$(number < "$out/version.json")
live=$(gh release download latest --repo "$repo" --pattern version.json --output - 2>/dev/null | number) || live=0
[ "$mine" -ge "$live" ] || fail "Build $mine is older than build $live, which is out."

notes="The current Household build.

**[Download Household.apk](https://github.com/$repo/releases/latest/download/app-release.apk)**

It installs straight over an existing copy: no uninstall, and nothing is lost.

Copies already installed update themselves from \`bundle.zip\` and \`version.json\` here. The APK is only needed when the app's native side changes, and the app says when."
if gh release view latest --repo "$repo" > /dev/null 2>&1; then
  gh release edit latest --repo "$repo" --title 'Latest build' --notes "$notes" --latest > /dev/null
else
  gh release create latest --repo "$repo" --target "${GITHUB_SHA:?}" --title 'Latest build' --notes "$notes" --latest > /dev/null
fi
# GitHub offers the code at the release's tag as a download beside the app. So the tag goes along with this branch, which has none.
gh api -X PATCH "repos/$repo/git/refs/tags/latest" -f sha="${GITHUB_SHA:?}" -F force=true > /dev/null
# version.json away first and back last. Cut off in between, a phone finds no
# news and asks again later; it never finds news of a zip that isn't there.
if [ "$live" -gt 0 ]; then gh release delete-asset latest version.json --repo "$repo" --yes; fi
gh release upload latest --repo "$repo" --clobber "$out/app-release.apk" "$out/bundle.zip"
gh release upload latest --repo "$repo" --clobber "$out/version.json"
echo "Build $mine is out."
