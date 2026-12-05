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
- **Find files by name** in a PR: type `qr-decoder.ts`, a full path, or a few letters
  in order (`qrdec`). Matching files are listed first under **Files**.
- Opens collapsed files ("Load diff") and brings back files GitHub has unloaded
  from its new virtualized diff view.
- Match case, whole word and regex. Works with private repos using your GitHub sign-in.
- Everything runs locally: no tracking, no data collected. See [PRIVACY.md](PRIVACY.md).

## Use
Click **🔍 Search file** / **🔍 Search PR changes** (bottom right), or press
**⌥⇧F** (Alt+Shift+F on Windows/Linux).
- **Enter** = next, **Shift+Enter** = previous, **Esc** = close
- **Aa** match case, **ab** whole word, **.\*** regex
- Select text before opening the panel and it's used as the search.

## Install from source
1. Open `chrome://extensions` (or `edge://extensions`; Dia, Brave and Arc work too)
2. Turn on **Developer mode**
3. Click **Load unpacked** and pick this folder

## Files
- `manifest.json`: extension config
- `content.js`: panel, shortcut, loading, jumping to files and lines
- `search.js`: search and diff parsing (also runs in Node for testing)
- `background.js`: loads the raw file or diff when the page can't
- `content.css`: styles that follow GitHub's light/dark theme
- `store/`: store listing text, screenshots, logo, and `build.sh` to make the upload zip

_Not affiliated with or endorsed by GitHub, Inc._
