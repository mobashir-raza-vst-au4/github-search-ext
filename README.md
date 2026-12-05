# GitHub Full-File Search

On large files, GitHub only draws the lines on screen, so the browser's Cmd+F
misses the rest. This extension downloads the file's raw text and searches all
of it, then jumps to the line you pick.

## Install (Chrome / Edge / Brave)
1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and pick this folder

## Use
Works on two kinds of page:
- **A file:** `github.com/<owner>/<repo>/blob/...`, with the **🔍 Search file** button
- **A pull request's Files changed tab:** `.../pull/<n>/files` (or `/changes`), with the **🔍 Search PR changes** button.
  It searches every changed file in the PR. Results are grouped by file, showing
  `+12` (added line), `−12` (removed line) or ` 12` (unchanged context line).
  **File names are searched too:** type `qr-decoder.ts`, a full path like
  `claims/src/admin/dto/get-claims-response.dto.ts`, or just a few letters in order
  (`qrdec`). Matching files are listed first under **Files**, and Enter jumps to the file.

Click the button (bottom right), or press **⌥⇧F** (Alt+Shift+F on Windows/Linux).
- Type to search. **Enter** = next, **Shift+Enter** = previous, **Esc** = close
- Toggles: **Aa** match case, **ab** whole word, **.\*** regex
- Click a result to jump to that line

Select text before opening the panel and it's used as the search query.

## Files
- `manifest.json`: extension config
- `content.js`: panel, shortcut, loading the file, jumping to lines
- `search.js`: search logic (also runs in Node for testing)
- `background.js`: fallback loader for when the page can't fetch the raw file
- `content.css`: styles that follow GitHub's light/dark theme
