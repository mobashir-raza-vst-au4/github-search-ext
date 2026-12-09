# Full-File Search for GitHub

On large files and big pull requests, GitHub only draws the lines on screen, so
the browser's Cmd+F / Ctrl+F misses the rest. This extension downloads the full
file or pull request diff, searches all of it, and jumps to each match.

![Searching a whole file](store/screenshots/1-file-search.png)

## Features
- **File pages** (`github.com/<owner>/<repo>/blob/...`): search the whole file,
  however long, and jump to any match.
- **Pull request "Files changed"** (`.../pull/<n>/files` or `/changes`): search every
  changed line across all files. Results are grouped by file, showing `+12` (added),
  `−12` (removed) or ` 12` (unchanged context).
- **Unchanged lines too:** in a PR, also searches the unchanged lines GitHub hides
  between changes (marked `⋯`), and expands the hidden section when you jump to one.
- **Find files by name** in a PR: type `qr-decoder.ts`, a full path, or a few letters
  in order (`qrdec`). Matching files are listed first under **Files**.
- Opens collapsed files ("Load diff") and brings back files GitHub has unloaded
  from its new virtualized diff view.
- Match case, whole word and regex. Works with private repos using your GitHub sign-in.
- Everything runs locally: no tracking, no data collected. See [PRIVACY.md](PRIVACY.md).

## Install

Works in **Chrome, Edge, Dia, Brave, Arc** and other Chromium-based browsers, and in **Firefox** (see [Firefox](#firefox)).

> **Edge:** a Microsoft Edge Add-ons store listing is in review. Until it's live,
> use the steps below. Chrome Web Store: not yet available.

### 1. Download
Go to the **[latest release](https://github.com/mobashir-raza-vst-au4/github-search-ext/releases/latest)**
and download `full-file-search-for-github-<version>.zip` under **Assets**.

### 2. Unzip it to a folder you'll keep
Double-click the zip (Mac) or right-click → **Extract All** (Windows).
Move the extracted folder somewhere permanent, e.g. `Documents/Extensions/full-file-search`.
**Don't delete this folder.** The browser loads the extension from it.

### 3. Load it in your browser
1. Open the extensions page by typing it in the address bar:
   - Chrome / Dia / Arc: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
2. Turn on **Developer mode** (a toggle, usually top right; bottom left in Edge).
3. Click **Load unpacked** and select the folder from step 2: the one that
   contains `manifest.json`.
4. "Full-File Search for GitHub" appears in the list. Optionally pin it from the
   puzzle-piece menu.

### 4. Try it
Open any file on GitHub (a URL containing `/blob/`) or a pull request's
**Files changed** tab, then click **🔍 Search file** / **🔍 Search PR changes**
at the bottom right. If the page was already open, refresh it first.

### Updating to a new version
Download the new zip from [Releases](https://github.com/mobashir-raza-vst-au4/github-search-ext/releases),
replace the contents of your folder with the new files, then click **↻ reload**
on the extension in the extensions page. Extensions loaded this way don't update
automatically. Watch the repo (**Watch → Custom → Releases**) to be notified.

### Notes
- Chrome may show a "Disable developer mode extensions" message at startup. That's
  normal for extensions loaded this way. Click the **✕** to dismiss it, not *Disable*.
- To remove it, click **Remove** on the extension in the extensions page.

### Firefox
A Firefox Add-ons listing is on the way. Firefox only installs add-ons permanently
once Mozilla has signed them, so until the listing is live you can try it for the
current session:
1. Download `full-file-search-for-github-<version>-firefox.zip` from the
   [latest release](https://github.com/mobashir-raza-vst-au4/github-search-ext/releases/latest).
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select the zip file.

It stays installed until you quit Firefox. Requires Firefox 140 or newer.

## Use
Click **🔍 Search file** / **🔍 Search PR changes** (bottom right), or press
**⌥⇧F** (Alt+Shift+F on Windows/Linux).
- **Enter** = next, **Shift+Enter** = previous, **Esc** = close
- **Aa** match case, **ab** whole word, **.\*** regex
- Select text before opening the panel and it's used as the search.

## Development
Clone the repo and **Load unpacked** the repo folder itself. Run `sh store/build.sh`
to build the store/release zip into `dist/`.

## Files
- `manifest.json`: extension config
- `content.js`: panel, shortcut, loading, jumping to files and lines
- `search.js`: search and diff parsing (also runs in Node for testing)
- `background.js`: loads the raw file or diff when the page can't
- `content.css`: styles that follow GitHub's light/dark theme
- `store/`: store listing text (Chrome/Edge and Firefox), screenshots, logo, and `build.sh` to build the zips

## License
[MIT](LICENSE)

_Not affiliated with or endorsed by GitHub, Inc._
