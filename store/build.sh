#!/bin/sh
# Builds the upload zip for the Chrome Web Store and Edge Add-ons.
# Usage: sh store/build.sh   (run from anywhere)
set -e
cd "$(dirname "$0")/.."

version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json | head -1)
out="dist/full-file-search-for-github-$version.zip"

mkdir -p dist
rm -f "$out"
# Only the files the extension needs at runtime.
zip -q -X "$out" manifest.json background.js content.js content.css search.js \
  icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png

echo "Built $out"
unzip -l "$out"
