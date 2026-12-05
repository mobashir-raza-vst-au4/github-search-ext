#!/bin/sh
# Builds the upload zips:
#   dist/full-file-search-for-github-<version>.zip          Chrome Web Store, Edge Add-ons, GitHub Releases
#   dist/full-file-search-for-github-<version>-firefox.zip  Firefox Add-ons (AMO)
# Usage: sh store/build.sh   (run from anywhere)
set -e
cd "$(dirname "$0")/.."

version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json | head -1)
files="background.js content.js content.css search.js icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png"
mkdir -p dist

# Chromium (Chrome, Edge, Dia, Brave, Arc)
out="dist/full-file-search-for-github-$version.zip"
rm -f "$out"
zip -q -X "$out" manifest.json $files
echo "Built $out"

# Firefox: background as an event page instead of a service worker, plus the
# add-on ID and data-collection declaration that addons.mozilla.org requires.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for f in $files; do mkdir -p "$tmp/$(dirname "$f")"; cp "$f" "$tmp/$f"; done
jq '.background = {"scripts": ["background.js"]}
  | .browser_specific_settings = {
      "gecko": {
        "id": "full-file-search-for-github@mobashir-raza-vst-au4",
        "strict_min_version": "140.0",
        "data_collection_permissions": { "required": ["none"] }
      },
      "gecko_android": { "strict_min_version": "142.0" }
    }' manifest.json > "$tmp/manifest.json"
ffout="$PWD/dist/full-file-search-for-github-$version-firefox.zip"
rm -f "$ffout"
(cd "$tmp" && zip -q -X -r "$ffout" manifest.json $files)
echo "Built dist/full-file-search-for-github-$version-firefox.zip"
