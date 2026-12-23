#!/bin/sh
# Puts the kit together in one folder, ready to publish: sh docs/design/kit/build.sh <empty folder>
# The step pages run a copy of the app's own code from web/, so the kit shows what is in this checkout.
set -eu
out=${1:?give an empty folder}
repo=$(cd "$(dirname "$0")/../../.." && pwd)
mkdir -p "$out/app" "$out/fonts" "$out/prototype"
cp -R "$repo/docs/design/kit/index.html" "$repo/docs/design/kit/rounds.js" "$repo/docs/design/kit"/step* "$out/"
cp -R "$repo/web/css" "$repo/web/js" "$repo/web/fonts" "$out/app/"
cp "$repo"/web/fonts/*.woff2 "$out/fonts/"
cp "$repo/docs/design/2026-12-13-first-release-step1/D4-today/index.html" "$out/prototype/index.html"
find "$out" -type f | sort
