#!/usr/bin/env bash
#
# The two things Android asks of an update, checked before it goes out: the
# signature of the copies already installed, and a version number that is this
# run's. With either wrong the phones refuse the APK, and the only way on is to
# uninstall, which wipes the sign-in.
#
#   check-apk.sh <app.apk> <version code>
set -euo pipefail

# The household key's certificate. Public: it is in every APK.
CERT=22e32df6dcf349dad84d97cce0b4a21d4322ed344557cb1cb13ab3f61513344d

apk="$1"
want="$2"
tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)

code=$("$tools/aapt2" dump badging "$apk" | sed -n "s/^package:.* versionCode='\([0-9]*\)'.*/\1/p")
[ "$code" = "$want" ] || { echo "::error::The APK says version ${code:-nothing}, and this is build $want."; exit 1; }

certs=$("$tools/apksigner" verify --print-certs "$apk")
grep -qi "SHA-256 digest: $CERT" <<< "$certs" ||
  { echo "::error::The APK isn't signed with the household key, so no phone would take it as an update."; exit 1; }

echo "Build $code, signed with the household key."
