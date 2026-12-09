// Pure search logic, kept separate so it can be tested outside the browser.
(function (root) {
  const MAX_RESULTS = 5000;

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Build a global RegExp from the user's query and options.
  // Returns { re } or { error }.
  function buildRegex(query, { caseSensitive = false, regex = false, wholeWord = false } = {}) {
    if (!query) return { re: null };
    let src = regex ? query : escapeRegex(query);
    if (wholeWord) src = `\\b(?:${src})\\b`;
    try {
      return { re: new RegExp(src, caseSensitive ? 'g' : 'gi') };
    } catch (e) {
      return { error: e.message };
    }
  }

  // Search an array of lines.
  // Returns { matches: [{ index, col, length }], truncated, error }.
  // `index` is the 0-based position in `lines`.
  function searchLines(lines, query, opts) {
    const { re, error } = buildRegex(query, opts);
    if (error) return { matches: [], truncated: false, error };
    if (!re) return { matches: [], truncated: false };

    const matches = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        if (m[0].length === 0) {
          re.lastIndex++; // avoid infinite loop on empty matches
          continue;
        }
        matches.push({ index: i, col: m.index, length: m[0].length });
        if (matches.length >= MAX_RESULTS) return { matches, truncated: true };
      }
    }
    return { matches, truncated: false };
  }

  // Convenience for a whole file: adds 1-based `line` to each match.
  function searchText(text, query, opts) {
    const lines = text.split(/\r?\n/);
    const r = searchLines(lines, query, opts);
    r.matches.forEach((m) => (m.line = m.index + 1));
    r.lines = lines;
    return r;
  }

  function unquotePath(p) {
    // git quotes paths with special characters: "a/my file.txt"
    if (p.startsWith('"') && p.endsWith('"')) {
      try {
        return JSON.parse(p);
      } catch {
        return p.slice(1, -1);
      }
    }
    return p;
  }

  // Parse a unified diff (as served by github.com/<owner>/<repo>/pull/<n>.diff)
  // into searchable lines. Only changed and context lines are returned, not headers.
  // Returns { lines: [text], meta: [{ file, side: 'R'|'L', line, kind: '+'|'-'|' ' }] }.
  // side 'R' = new version's line number, 'L' = old version's (for deleted lines);
  // this matches GitHub's #diff-<sha256(file)>R<n> / L<n> anchors.
  function parseDiff(diffText) {
    const lines = [];
    const meta = [];
    const files = []; // every file in the diff, in order
    const status = []; // per file: 'modified' | 'added' | 'deleted' | 'binary'
    let fileIdx = -1;
    let file = null;
    const setFile = (name) => {
      file = name;
      if (fileIdx >= 0 && name) files[fileIdx] = name;
    };
    let oldLn = 0;
    let newLn = 0;
    let inHunk = false;

    for (const raw of diffText.split('\n')) {
      const l = raw.endsWith('\r') ? raw.slice(0, -1) : raw;

      if (l.startsWith('diff --git ')) {
        inHunk = false;
        // Fallback name from the header; replaced by the +++ / --- lines below.
        const m = l.match(/^diff --git (?:"?a\/)(.+?)"? (?:"?b\/)(.+?)"?$/);
        fileIdx = files.length;
        files.push(m ? m[2] : '');
        status.push('modified');
        setFile(m ? m[2] : null);
        continue;
      }
      if (!inHunk) {
        if (l.startsWith('+++ ')) {
          const p = unquotePath(l.slice(4));
          if (p !== '/dev/null') setFile(p.replace(/^b\//, ''));
        } else if (l.startsWith('--- ')) {
          const p = unquotePath(l.slice(4));
          if (p !== '/dev/null' && !files[fileIdx]) setFile(p.replace(/^a\//, ''));
        } else if (l.startsWith('rename to ')) {
          setFile(l.slice('rename to '.length));
        } else if (l.startsWith('new file mode')) {
          status[fileIdx] = 'added';
        } else if (l.startsWith('deleted file mode')) {
          status[fileIdx] = 'deleted';
        } else if (l.startsWith('Binary files ') || l === 'GIT binary patch') {
          status[fileIdx] = 'binary';
        }
      }
      if (l.startsWith('@@')) {
        const m = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (m) {
          oldLn = +m[1];
          newLn = +m[2];
          inHunk = true;
        }
        continue;
      }
      if (!inHunk || file == null) continue;

      const c = l[0];
      if (c === '+') {
        lines.push(l.slice(1));
        meta.push({ file, side: 'R', line: newLn, kind: '+', pos: newLn });
        newLn++;
      } else if (c === '-') {
        lines.push(l.slice(1));
        // A removed line sits just before the new file's current line.
        meta.push({ file, side: 'L', line: oldLn++, kind: '-', pos: newLn - 0.5 });
      } else if (c === ' ' || l === '') {
        // Some tools strip the space from empty context lines.
        lines.push(l.slice(1));
        meta.push({ file, side: 'R', line: newLn, kind: ' ', pos: newLn });
        newLn++;
        oldLn++;
      } else if (c === '\\') {
        // "\ No newline at end of file"
      } else {
        inHunk = false; // anything else ends the hunk
      }
    }
    const fileStatus = {};
    files.forEach((f, i) => f && (fileStatus[f] = status[i]));
    return { lines, meta, files: files.filter(Boolean), fileStatus };
  }

  // Add a changed file's lines that the diff doesn't show (the unchanged lines
  // GitHub hides between hunks) to parsed diff data, so they can be searched.
  // `fullText` is the file at the pull request's head commit.
  // Adds entries with kind '~' (hidden). Returns how many lines were added.
  function addHiddenLines(data, file, fullText) {
    const shown = new Set();
    data.meta.forEach((m) => m.file === file && m.side === 'R' && shown.add(m.line));
    const fileLines = fullText.split(/\r?\n/);
    if (fileLines.length && fileLines[fileLines.length - 1] === '') fileLines.pop();
    let added = 0;
    fileLines.forEach((text, i) => {
      const line = i + 1;
      if (shown.has(line)) return;
      data.lines.push(text);
      data.meta.push({ file, side: 'R', line, kind: '~', pos: line });
      added++;
    });
    return added;
  }

  // Order line matches by file (diff order), then position in the file.
  function sortDiffMatches(matches, data) {
    const order = new Map(data.files.map((f, i) => [f, i]));
    return matches.sort((a, b) => {
      const ma = data.meta[a.index];
      const mb = data.meta[b.index];
      return (
        (order.get(ma.file) ?? 1e9) - (order.get(mb.file) ?? 1e9) ||
        ma.pos - mb.pos ||
        a.index - b.index ||
        a.col - b.col
      );
    });
  }

  // The newest commit in a pull request's .patch (its "From <sha>" lines are in order).
  function headShaFromPatch(patchText) {
    let last = null;
    const re = /^From ([0-9a-f]{40}) /gm;
    let m;
    while ((m = re.exec(patchText)) !== null) last = m[1];
    return last;
  }

  // Match file paths against the query. Plain text is a substring match,
  // with a fuzzy fallback (letters in order, e.g. "qrdec" -> qr-decoder.ts).
  // Returns [{ file, col, length }] best first; col = -1 for fuzzy hits.
  function searchFiles(files, query, opts = {}) {
    const q = query.trim();
    if (!q) return [];
    const { re, error } = buildRegex(q, { ...opts, wholeWord: false });
    if (error || !re) return [];
    const hits = [];
    for (const f of files) {
      re.lastIndex = 0;
      const m = re.exec(f);
      if (m && m[0].length) hits.push({ file: f, col: m.index, length: m[0].length });
    }
    if (!hits.length && !opts.regex && q.length >= 3 && !/\s/.test(q)) {
      const needle = opts.caseSensitive ? q : q.toLowerCase();
      for (const f of files) {
        const hay = opts.caseSensitive ? f : f.toLowerCase();
        let j = 0;
        for (let i = 0; i < hay.length && j < needle.length; i++) if (hay[i] === needle[j]) j++;
        if (j === needle.length) hits.push({ file: f, col: -1, length: 0 });
      }
    }
    // Hits in the file name itself first, then shorter paths.
    const base = (f) => f.slice(f.lastIndexOf('/') + 1);
    const inBase = (h) => (h.col >= 0 && h.col >= h.file.length - base(h.file).length ? 0 : 1);
    return hits.sort((a, b) => inBase(a) - inBase(b) || a.file.length - b.file.length);
  }

  const api = { buildRegex, searchLines, searchText, parseDiff, searchFiles, addHiddenLines, sortDiffMatches, headShaFromPatch, escapeRegex, MAX_RESULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GHFS = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
