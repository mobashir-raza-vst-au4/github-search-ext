# Store listing: copy and paste

Upload file: `dist/full-file-search-for-github-<version>.zip (currently 1.3.1)` (build it with `store/build.sh`).
Use the same zip for both stores.

---

## Name
Full-File Search for GitHub

## Short description (Chrome summary, max 132 chars; Edge uses the manifest's)
Search all of a large file or pull request diff on GitHub, including lines Cmd+F / Ctrl+F can't see. Find changed files by name.

## Category
Chrome: **Developer Tools** · Edge: **Developer tools**

## Language
English

## Detailed description

On big files and large pull requests, GitHub only draws the lines that are on screen. Your browser's Cmd+F / Ctrl+F can only search what's drawn, so it silently misses matches further down the page.

Full-File Search for GitHub fixes that. It downloads the full file or pull request diff from GitHub, searches all of it, and jumps straight to each match, even lines GitHub hasn't drawn yet.

ON A FILE PAGE
• Search the entire file, however long
• Every match listed with its line number and a preview
• Click a match, or press Enter / Shift+Enter, to jump to it

ON A PULL REQUEST'S "FILES CHANGED" PAGE
• Search every changed line across all files in the PR
• Results grouped by file, marked as added (+), removed (−) or unchanged
• Find files by name: type "qr-decoder.ts", a full path, or just a few letters in order ("qrdec")
• Also searches the unchanged lines GitHub hides between changes, and opens that section when you jump to one
• Opens collapsed files ("Load diff") and brings back files GitHub has unloaded, then jumps to the line

OPTIONS
• Match case, whole word, and regular expressions
• Open with the 🔍 button (bottom right) or Option+Shift+F / Alt+Shift+F
• Select text on the page first to search for it straight away
• Follows GitHub's light and dark themes

PRIVATE BY DESIGN
• Works with private repositories using your existing GitHub sign-in
• Everything is searched locally in your browser
• No tracking, no analytics, no data collected, nothing sent anywhere

Open source: https://github.com/mobashir-raza-vst-au4/github-search-ext

This extension is not affiliated with or endorsed by GitHub, Inc.

## Screenshots (1280×800, in this order)
1. `store/screenshots/1-file-search.png`: Search all 11,793 lines of a file and jump to match 6 of 14
2. `store/screenshots/2-pr-search.png`: Search every changed line in a pull request, grouped by file
3. `store/screenshots/3-file-name-search.png`: Find a changed file by typing a few letters of its name

## Icons / logo
- Chrome store icon: `icons/icon128.png` (already inside the zip)
- Edge store logo: `store/logo-300.png` (300×300), goes in **Extension logo**
- Small promotional tile (optional, Chrome and Edge): `store/promo-small-440x280.png` (440×280)

## Homepage / support URL
https://github.com/mobashir-raza-vst-au4/github-search-ext

## Privacy policy URL
https://github.com/mobashir-raza-vst-au4/github-search-ext/blob/main/PRIVACY.md

---

## Chrome "Privacy practices" tab

**Single purpose description**
Lets users search the complete contents of a file or pull request diff on github.com, including lines GitHub has not rendered, and jump to each match.

**Host permission justification** (github.com, raw.githubusercontent.com, patch-diff.githubusercontent.com)
The extension adds its search panel to github.com file and pull request pages. To search content GitHub hasn't rendered, it downloads the raw file (github.com/…/raw/…, which redirects to raw.githubusercontent.com) or the pull request diff (github.com/…/pull/N.diff, which redirects to patch-diff.githubusercontent.com). It only accesses GitHub, and only for the file or pull request the user is viewing. On pull request pages it also downloads the full text of the changed files at the PR's latest commit (the .patch, then github.com/…/raw/<commit>/…), so the unchanged lines GitHub hides can be searched; this starts in the background when the page opens so search is ready.

**Remote code:** No, I am not using remote code. (All JavaScript is in the package.)

**Data usage:** check **"Website content"** only, because the extension reads the GitHub file or diff the user is viewing. Then tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

---

## Edge Partner Center extras

**Notes for certification** (helps the reviewer test)
Open any large file on github.com, e.g. https://github.com/microsoft/TypeScript/blob/v5.6.2/src/compiler/utilities.ts, and click "🔍 Search file" at the bottom right (or press Alt+Shift+F). Type "getSourceFileOfNode" and press Enter to jump between matches. For pull requests, open https://github.com/microsoft/TypeScript/pull/65813/files and click "🔍 Search PR changes". No account or sign-in is needed to test on public repositories.

**Search terms** (max 7)
github, search, find, pull request, diff, code review, developer tools
