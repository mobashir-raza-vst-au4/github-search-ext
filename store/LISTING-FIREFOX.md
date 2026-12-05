# Firefox Add-ons (addons.mozilla.org): copy and paste

Upload file: `dist/full-file-search-for-github-<version>-firefox.zip` (built by `store/build.sh`).
Free. Sign in at https://addons.mozilla.org/developers/ with a Firefox (Mozilla) account.

Submit: **Submit a New Add-on** → **On this site** (listed in the store) → upload the zip.

---

## Compatibility
Tick **Firefox** (desktop). Leave **Firefox for Android** unticked unless you want to support it;
it hasn't been tested there.

## Source code
"Do you need to submit source code?" → **No**. The code isn't minified, bundled or generated.

## Name
Full-File Search for GitHub

## Add-on URL
full-file-search-for-github

## Summary (max 250 characters)
Search all of a large file or pull request diff on GitHub, including lines Ctrl+F can't see because GitHub hasn't drawn them yet. Jump to every match, and find changed files in a PR by name.

## Description
Use the same "Detailed description" as `store/LISTING.md`, with one change: in the
OPTIONS section, write "Ctrl+F" and "Alt+Shift+F (Option+Shift+F on Mac)".

## Categories
**Web Development**, **Search Tools**

## Tags
github, search, pull request, diff, code review

## Support website
https://github.com/mobashir-raza-vst-au4/github-search-ext/issues

## Homepage
https://github.com/mobashir-raza-vst-au4/github-search-ext

## License
AMO asks you to choose one. The repo doesn't have a license yet; pick one here and
add a matching LICENSE file to the repo (MIT is the common choice for small open-source tools).

## Privacy policy
Tick "This add-on has a privacy policy" and paste the text of `PRIVACY.md`.

## Screenshots
The same 3 files in `store/screenshots/` (1280×800).

## Notes to reviewer
Use the same "Notes for certification" as in `store/LISTING.md`. Nothing needs signing in.
The extension uses the `chrome.*` namespace, which Firefox supports in Manifest V3.
The add-on declares no data collection (`data_collection_permissions: none`).

---

After submitting, Mozilla reviews listed add-ons; automated checks run immediately,
and a human review may follow. Status appears under **My Add-ons**.
