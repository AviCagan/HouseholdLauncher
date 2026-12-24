#!/usr/bin/env bash
#
# Signs the app with the household key, which is only in this step's
# environment. The file it is written to for a moment is gone when this ends.
#
#   sign.sh <unsigned.apk> <signed.apk>
set -euo pipefail

in="$1"
out="$2"
[ -n "${ANDROID_KEYSTORE_B64:-}" ] || { echo "::error::There is no ANDROID_KEYSTORE_B64 in this repository."; exit 1; }
tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)

umask 077
key=$(mktemp -d)
trap 'rm -rf "$key"' EXIT
printf '%s' "$ANDROID_KEYSTORE_B64" | base64 -d > "$key/k" 2>/dev/null || { echo "::error::ANDROID_KEYSTORE_B64 isn't a key file."; exit 1; }
unset ANDROID_KEYSTORE_B64
# Constants, not secrets: they open nothing without the file (see the source's build.gradle).
export KS_PASS="${KEYSTORE_PASSWORD:-householdlauncher}" KEY_PASS="${KEY_PASSWORD:-householdlauncher}"

mkdir -p "$(dirname "$out")"
"$tools/zipalign" -c -P 16 4 "$in" > /dev/null || { "$tools/zipalign" -f -P 16 4 "$in" "$key/aligned.apk"; in="$key/aligned.apk"; }
"$tools/apksigner" sign --ks "$key/k" --ks-key-alias "${KEY_ALIAS:-household}" --ks-pass env:KS_PASS --key-pass env:KEY_PASS --out "$out" "$in"
rm -f "$out.idsig"

# Signing adds a signature and changes nothing else.
what() { unzip -v "$1" | awk 'NF == 8 && $7 ~ /^[0-9a-f]{8}$/ { print $7, $8 }' | grep -v ' META-INF/.*\.\(SF\|RSA\|DSA\|EC\|MF\)$' | sort; }
[ "$(what "$1")" = "$(what "$out")" ] || { echo "::error::The signed app isn't the one that came in."; exit 1; }
[ -n "$(what "$out")" ] || { echo "::error::The app couldn't be compared."; exit 1; }
echo "Signed."
