// Full-File Search for GitHub: a search panel for GitHub file pages and pull
// request "Files changed" pages. It searches the full text, not just the
// lines GitHub has drawn on screen.
(() => {
  const BLOB_RE = /^\/[^/]+\/[^/]+\/blob\/.+/;
  const PR_RE = /^(\/[^/]+\/[^/]+\/pull\/\d+)\/(?:files|changes)(?:\/|$)/;
  const MAX_LIST = 500; // rows drawn in the results list (navigation covers all matches)
  const SNIPPET = 140; // characters of context shown per result

  const cache = new Map(); // page key -> { lines, meta? }
  const hashCache = new Map(); // file path -> sha256 hex (for PR anchors)
  let panel = null;
  let fab = null;
  let state = { matches: [], data: null, current: -1 };
  let debounceTimer = null;
  let loadToken = 0;

  // Which kind of page are we on?
  function pageInfo() {
    const path = location.pathname;
    if (BLOB_RE.test(path)) {
      return { kind: 'blob', key: path, url: path.replace('/blob/', '/raw/'), label: 'Search file' };
    }
    const pr = path.match(PR_RE);
    if (pr) {
      return {
        kind: 'pr',
        key: pr[1],
        url: `${pr[1]}.diff`,
        patchUrl: `${pr[1]}.patch`,
        repo: pr[1].replace(/\/pull\/\d+$/, ''),
        label: 'Search PR changes',
      };
    }
    return null;
  }

  // ---------- loading ----------

  async function fetchText(path) {
    // 1) Same-origin fetch from the page (works for public and private repos).
    try {
      const res = await fetch(location.origin + path, { credentials: 'same-origin' });
      if (res.ok) return await res.text();
    } catch {
      /* fall through */
    }
    // 2) Fallback: fetch from the extension's background worker.
    const resp = await chrome.runtime.sendMessage({ type: 'fetchRaw', url: location.origin + path });
    if (!resp?.ok) throw new Error(resp?.error || 'Could not load');
    return resp.text;
  }

  // Loads are shared: the page starts one in the background as soon as a PR's
  // "Files changed" page opens, and the search panel reuses it.
  const loads = new Map(); // page key -> Promise<data>

  function loadData(info) {
    if (loads.has(info.key)) return loads.get(info.key);
    const p = (async () => {
      // For a PR, find the newest commit (needed for full files) at the same
      // time as downloading the diff, instead of one after the other.
      const headSha =
        info.kind === 'pr' ? fetchText(info.patchUrl).then((t) => GHFS.headShaFromPatch(t)) : null;
      headSha?.catch(() => {}); // handled where it is awaited
      const text = await fetchText(info.url);
      let data;
      if (info.kind === 'blob') {
        data = { lines: text.split(/\r?\n/) };
      } else {
        data = GHFS.parseDiff(text);
        if (!data.lines.length && !data.files.length) throw new Error('The diff is empty or too large for GitHub to serve');
        data.headSha = headSha;
        loadHiddenLines(info, data).catch(() => {}); // errors are shown when the panel opens
      }
      cache.set(info.key, data);
      return data;
    })();
    loads.set(info.key, p);
    p.catch(() => loads.delete(info.key)); // allow a retry after a failure
    return p;
  }

  // The diff only has changed lines plus a little context. To search the
  // unchanged lines GitHub hides between changes, fetch each modified file at
  // the pull request's newest commit and add its hidden lines to the data.
  // Progress is reported through data.onProgress, which the open panel sets.
  const MAX_FULL_FILES = 300;
  const MAX_FULL_FILE_CHARS = 5_000_000;
  const FILE_FETCHES_AT_ONCE = 8;

  function loadHiddenLines(info, data) {
    if (data.hidden) return data.hidden; // already loading or loaded
    const files = data.files.filter((f) => data.fileStatus[f] === 'modified').slice(0, MAX_FULL_FILES);
    data.hiddenLoading = files.length > 0;
    data.progress = { done: 0, total: files.length };
    data.hidden = (async () => {
      if (!files.length) return data.progress;
      let sha = null;
      try {
        sha = await data.headSha;
      } catch {
        /* retried below */
      }
      if (!sha) {
        data.headSha = fetchText(info.patchUrl).then((t) => GHFS.headShaFromPatch(t));
        sha = await data.headSha;
      }
      if (!sha) throw new Error("couldn't find the pull request's latest commit");
      const encode = (f) => f.split('/').map(encodeURIComponent).join('/');
      let next = 0;
      const worker = async () => {
        while (next < files.length) {
          const f = files[next++];
          try {
            const text = await fetchText(`${info.repo}/raw/${sha}/${encode(f)}`);
            if (text.length <= MAX_FULL_FILE_CHARS && !text.includes('\u0000')) GHFS.addHiddenLines(data, f, text);
          } catch {
            /* skip this file; its changed lines are still searchable */
          }
          data.progress.done++;
          data.onProgress?.();
        }
      };
      await Promise.all(Array.from({ length: Math.min(FILE_FETCHES_AT_ONCE, files.length) }, worker));
      return data.progress;
    })();
    data.hidden.then(
      () => (data.hiddenLoading = false),
      () => {
        // Let the next search panel open try again.
        data.hiddenLoading = false;
        data.hidden = null;
      }
    );
    return data.hidden;
  }

  // ---------- UI ----------

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) {
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  function toggleBtn(label, title) {
    const b = el('button', { class: 'ghfs-toggle', type: 'button', title, 'aria-pressed': 'false' }, label);
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      runSearch();
      panel.input.focus();
    });
    return b;
  }

  function buildPanel() {
    const input = el('input', { class: 'ghfs-input', type: 'text', spellcheck: 'false' });
    const caseBtn = toggleBtn('Aa', 'Match case');
    const wordBtn = toggleBtn('ab', 'Whole word');
    const regexBtn = toggleBtn('.*', 'Regular expression');
    const count = el('span', { class: 'ghfs-count' }, '');
    let version = '';
    try {
      version = chrome.runtime.getManifest().version;
    } catch {
      /* not running as an extension */
    }
    const ver = el('span', { class: 'ghfs-ver', title: 'Extension version' }, version ? `v${version}` : '');
    const prev = el('button', { class: 'ghfs-nav', type: 'button', title: 'Previous (Shift+Enter)' }, '↑');
    const next = el('button', { class: 'ghfs-nav', type: 'button', title: 'Next (Enter)' }, '↓');
    const close = el('button', { class: 'ghfs-nav', type: 'button', title: 'Close (Esc)' }, '✕');
    const status = el('div', { class: 'ghfs-status' }, '');
    const list = el('div', { class: 'ghfs-list' });

    const root = el('div', { class: 'ghfs-panel', role: 'dialog', 'aria-label': 'Search' }, [
      el('div', { class: 'ghfs-row' }, [input, caseBtn, wordBtn, regexBtn]),
      el('div', { class: 'ghfs-row ghfs-row2' }, [count, ver, prev, next, close]),
      status,
      list,
    ]);

    input.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(runSearch, 150);
    });
    // Keys work anywhere inside the panel (search box, buttons, results list),
    // and are kept away from GitHub's own keyboard shortcuts.
    root.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        clearTimeout(debounceTimer);
        if (searchKey() !== state.key) runSearch(); // query changed but not searched yet
        step(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hidePanel();
      }
    });
    prev.addEventListener('click', () => {
      step(-1);
      refocus();
    });
    next.addEventListener('click', () => {
      step(1);
      refocus();
    });
    close.addEventListener('click', hidePanel);

    document.body.append(root);
    return { root, input, caseBtn, wordBtn, regexBtn, count, status, list };
  }

  const pressed = (btn) => btn.getAttribute('aria-pressed') === 'true';
  const panelOpen = () => panel && panel.root.style.display !== 'none';

  async function showPanel() {
    const info = pageInfo();
    if (!info) return;
    if (!panel) panel = buildPanel();
    panel.input.placeholder = info.kind === 'pr' ? 'Search all changed files…' : 'Search whole file…';
    panel.root.style.display = 'flex';
    // Prefill with the page's current text selection, if any.
    const sel = String(window.getSelection() || '').trim();
    if (sel && !sel.includes('\n') && sel.length < 200) panel.input.value = sel;
    panel.input.focus();
    panel.input.select();

    const token = ++loadToken;
    if (!cache.has(info.key)) setStatus(info.kind === 'pr' ? 'Loading pull request diff…' : 'Loading file…');
    try {
      const data = await loadData(info);
      if (token !== loadToken) return;
      state.data = data;
      setStatus('');
      if (info.kind === 'pr') watchHiddenLines(info, data, token);
      runSearch();
    } catch (err) {
      if (token === loadToken) setStatus(`Couldn't load: ${err.message}`, true);
    }
  }

  // Show progress while unchanged lines load (possibly already started in the
  // background), and refresh results as files arrive.
  function watchHiddenLines(info, data, token) {
    let lastRefresh = 0;
    const live = () => token === loadToken && state.data === data && panel;
    const showProgress = () => {
      const { done, total } = data.progress || {};
      if (data.hiddenLoading && total) setStatus(`Searching unchanged lines too… ${done} / ${total} files`);
    };
    data.onProgress = () => {
      if (!live()) return;
      showProgress();
      // Refresh results now and then while files arrive, keeping the selection.
      if (Date.now() - lastRefresh > 600) {
        lastRefresh = Date.now();
        runSearch({ keepSelection: true });
      }
    };
    showProgress();
    loadHiddenLines(info, data)
      .then(() => {
        if (!live()) return;
        if (/^Searching unchanged/.test(panel.status.textContent)) setStatus('');
        runSearch({ keepSelection: true });
      })
      .catch((err) => {
        if (live()) setStatus(`Unchanged lines aren't searched: ${err.message}`, true);
      });
  }

  function hidePanel() {
    if (panel) panel.root.style.display = 'none';
  }

  function setStatus(msg, isError = false) {
    if (!panel) return;
    panel.status.textContent = msg;
    panel.status.classList.toggle('ghfs-error', isError);
    panel.status.style.display = msg ? 'block' : 'none';
  }

  // ---------- search + results ----------

  // Identifies the current query + options, to know if results are stale.
  function searchKey() {
    return [panel.input.value, pressed(panel.caseBtn), pressed(panel.wordBtn), pressed(panel.regexBtn)].join('\u0000');
  }

  // Put the cursor back in the search box so Enter keeps working.
  function refocus() {
    if (panelOpen()) panel.input.focus({ preventScroll: true });
  }

  // A stable identity for a match, to keep it selected when results refresh.
  function matchKey(m) {
    if (!m) return null;
    if (m.type === 'file') return `f:${m.file}`;
    const x = state.data.meta?.[m.index];
    return x ? `l:${x.file}:${x.side}${x.line}:${m.col}` : `l:${m.index}:${m.col}`;
  }

  function runSearch({ keepSelection = false } = {}) {
    if (!panel || !state.data) return;
    const prevKey = keepSelection ? matchKey(state.matches[state.current]) : null;
    const listScroll = panel.list.scrollTop;
    const opts = {
      caseSensitive: pressed(panel.caseBtn),
      wholeWord: pressed(panel.wordBtn),
      regex: pressed(panel.regexBtn),
    };
    const result = GHFS.searchLines(state.data.lines, panel.input.value, opts);
    if (state.data.meta) GHFS.sortDiffMatches(result.matches, state.data);
    const fileHits = state.data.files
      ? GHFS.searchFiles(state.data.files, panel.input.value, opts).map((h) => ({ ...h, type: 'file' }))
      : [];
    state.matches = fileHits.concat(result.matches);
    state.current = prevKey ? state.matches.findIndex((m) => matchKey(m) === prevKey) : -1;
    state.key = searchKey();

    if (result.error) setStatus(`Invalid regex: ${result.error}`, true);
    else if (result.truncated) setStatus(`Showing the first ${GHFS.MAX_RESULTS} matches.`);
    else if (!/^Searching unchanged/.test(panel.status.textContent)) setStatus('');

    renderList();
    updateCount();
    if (keepSelection) {
      panel.list.scrollTop = listScroll;
      panel.list.querySelector(`.ghfs-item[data-i="${state.current}"]`)?.classList.add('ghfs-active');
    }
  }

  function snippet(line, m) {
    const start = Math.max(0, m.col - 40);
    const end = Math.min(line.length, start + SNIPPET);
    return [
      (start > 0 ? '…' : '') + line.slice(start, m.col),
      el('mark', {}, line.slice(m.col, m.col + m.length)),
      line.slice(m.col + m.length, end) + (end < line.length ? '…' : ''),
    ];
  }

  function addRowHandlers(row, i) {
    row.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the search box
    row.addEventListener('click', () => {
      goTo(i);
      refocus();
    });
  }

  // A file-name result: folder in grey, file name in bold, match highlighted.
  function fileRow(m, i) {
    const f = m.file;
    const cut = f.lastIndexOf('/') + 1;
    const parts = [];
    const piece = (from, to, isName) => {
      if (to <= from) return;
      const segs = [];
      if (m.col >= 0 && m.col < to && m.col + m.length > from) {
        const a = Math.max(from, m.col);
        const b = Math.min(to, m.col + m.length);
        segs.push(f.slice(from, a), el('mark', {}, f.slice(a, b)), f.slice(b, to));
      } else segs.push(f.slice(from, to));
      parts.push(el('span', { class: isName ? 'ghfs-fname' : 'ghfs-fdir' }, segs));
    };
    piece(0, cut, false);
    piece(cut, f.length, true);
    const row = el('div', { class: 'ghfs-item ghfs-fileitem', 'data-i': String(i), title: f }, [
      el('span', { class: 'ghfs-ln' }, '📄'),
      el('span', { class: 'ghfs-snip' }, parts),
    ]);
    addRowHandlers(row, i);
    return row;
  }

  function renderList() {
    const { list } = panel;
    list.replaceChildren();
    const { lines, meta } = state.data;
    const frag = document.createDocumentFragment();
    let lastFile = null;

    let shownFilesHeader = false;
    let shownLinesHeader = false;
    const hasFileHits = state.matches.some((m) => m.type === 'file');

    state.matches.slice(0, MAX_LIST).forEach((m, i) => {
      if (m.type === 'file') {
        if (!shownFilesHeader) {
          shownFilesHeader = true;
          frag.append(el('div', { class: 'ghfs-section' }, 'Files'));
        }
        frag.append(fileRow(m, i));
        return;
      }
      if (hasFileHits && !shownLinesHeader) {
        shownLinesHeader = true;
        frag.append(el('div', { class: 'ghfs-section' }, 'Lines'));
      }
      const text = lines[m.index] || '';
      let lnLabel = String(m.index + 1);
      let kindClass = '';
      if (meta) {
        const info = meta[m.index];
        if (info.file !== lastFile) {
          lastFile = info.file;
          frag.append(el('div', { class: 'ghfs-file', title: info.file }, info.file));
        }
        const mark = { '-': '−', '+': '+', '~': '⋯' }[info.kind] || ' ';
        lnLabel = `${mark}${info.line}`;
        kindClass = { '+': ' ghfs-add', '-': ' ghfs-del', '~': ' ghfs-hidden' }[info.kind] || '';
      }
      const rowProps = { class: `ghfs-item${kindClass}`, 'data-i': String(i) };
      if (meta?.[m.index]?.kind === '~') rowProps.title = 'Unchanged line, hidden in the diff. Opening it expands that section.';
      const row = el('div', rowProps, [
        el('span', { class: 'ghfs-ln' }, lnLabel),
        el('span', { class: 'ghfs-snip' }, snippet(text, m)),
      ]);
      addRowHandlers(row, i);
      frag.append(row);
    });
    if (state.matches.length > MAX_LIST) {
      frag.append(
        el('div', { class: 'ghfs-more' }, `+${state.matches.length - MAX_LIST} more. Use ↑ ↓ to reach them.`)
      );
    }
    list.append(frag);
  }

  function updateCount() {
    const n = state.matches.length;
    if (!panel.input.value) panel.count.textContent = '';
    else if (!n) panel.count.textContent = state.data?.hiddenLoading ? 'No results yet, still searching…' : 'No results';
    else {
      let files = '';
      if (state.data.meta) {
        const nameHits = state.matches.filter((m) => m.type === 'file').length;
        const set = new Set(state.matches.filter((m) => m.type !== 'file').map((m) => state.data.meta[m.index].file));
        const lineHits = n - nameHits;
        const bits = [];
        if (nameHits) bits.push(`${nameHits} file name${nameHits === 1 ? '' : 's'}`);
        if (lineHits) bits.push(`${lineHits} line${lineHits === 1 ? '' : 's'} in ${set.size} file${set.size === 1 ? '' : 's'}`);
        files = ` · ${bits.join(', ')}`;
      }
      panel.count.textContent = `${state.current >= 0 ? state.current + 1 : 0} / ${n}${
        n >= GHFS.MAX_RESULTS ? '+' : ''
      }${files}`;
      panel.count.title = panel.count.textContent;
    }
  }

  function step(dir) {
    const n = state.matches.length;
    if (!n) return;
    const i = state.current < 0 ? (dir > 0 ? 0 : n - 1) : (state.current + dir + n) % n;
    goTo(i);
  }

  function goTo(i) {
    state.current = i;
    const m = state.matches[i];
    updateCount();

    panel.list.querySelectorAll('.ghfs-item.ghfs-active').forEach((r) => r.classList.remove('ghfs-active'));
    const row = panel.list.querySelector(`.ghfs-item[data-i="${i}"]`);
    if (row) {
      row.classList.add('ghfs-active');
      row.scrollIntoView({ block: 'nearest' });
    }

    if (m.type === 'file') {
      jumpToFile(m.file);
    } else if (state.data.meta) {
      const info = state.data.meta[m.index];
      jumpToDiffLine(info.file, info.side, info.line, info.kind === '~');
    } else {
      setHash(`L${m.index + 1}`);
    }
  }

  // GitHub scrolls to and highlights the line named in the URL hash,
  // even for lines it hasn't drawn yet.
  function setHash(id) {
    if (location.hash === `#${id}`) {
      // Re-trigger GitHub's scroll when jumping to the same place again.
      history.replaceState(null, '', location.pathname + location.search);
    }
    location.hash = id;
  }

  async function sha256Hex(s) {
    if (hashCache.has(s)) return hashCache.get(s);
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    hashCache.set(s, hex);
    return hex;
  }

  // ---------- jumping inside a PR diff ----------
  // We avoid changing the URL here: on GitHub's new diff view a hash change
  // re-renders the page and is ignored for lines inside an already-open file.
  // Instead: scroll the file into view, find the line-number cell, centre it.
  let jumpToken = 0;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // The element that holds one file's diff.
  function findFileEl(sha, file) {
    const q = CSS.escape(file);
    const byId = document.getElementById(`diff-${sha}`);
    if (byId) return byId;
    const header = document.querySelector(
      `[data-path="${q}"], [data-file-path="${q}"], [data-tagsearch-path="${q}"]`
    );
    if (header) return header.closest('[id^="diff-"], .file, [data-testid*="diff"], section, article') || header;
    // Newer UI: any element whose id starts with the file's hash (not the sidebar tree).
    for (const el of document.querySelectorAll(`[id*="${sha}"]`)) {
      if (!el.closest('nav, [role="tree"], .file-tree, [aria-label*="ile tree"]')) return el;
    }
    return null;
  }

  // Line-number cells: classic (.blob-num, data-line-number) and newer UI.
  const NUM_CELL = '[data-line-number], .blob-num, [class*="line-number"], [class*="LineNumber"], [data-grid-cell-id]';

  function findLineEl(sha, file, side, line) {
    const id = `diff-${sha}${side}${line}`;
    // 1) Exact anchors.
    const exact =
      document.getElementById(id) ||
      document.querySelector(`[data-line-anchor="${id}"]`) ||
      document.querySelector(`[data-anchor="${id}"]`);
    if (exact) return exact;

    const scope = findFileEl(sha, file);
    if (!scope) return null;

    // 2) New view: line-number cells say which side they are on.
    const sideName = side === 'R' ? 'right' : 'left';
    const precise = scope.querySelector(
      `td[data-diff-cell="line-number"][data-diff-side="${sideName}"][data-line-number="${line}"]`
    );
    if (precise) return precise;

    // 3) Other layouts: line-number cells whose number matches.
    const want = String(line);
    for (const cell of scope.querySelectorAll(NUM_CELL)) {
      const n = (cell.getAttribute('data-line-number') || cell.textContent || '').trim();
      if (n !== want) continue;
      const row = cell.closest('tr, [role="row"]');
      if (!row) return cell;
      // Rows have an old (left) and a new (right) number cell; pick by side.
      // Only real number cells (digits or empty), not code cells or wrappers.
      const cells = [...row.querySelectorAll(NUM_CELL)].filter(
        (c) => (!c.contains(cell) || c === cell) && /^\d*$/.test((c.getAttribute('data-line-number') ?? c.textContent).trim())
      );
      const idx = cells.indexOf(cell);
      const isRight = cells.length < 2 ? true : idx === cells.length - 1;
      if ((side === 'R') === isRight) return cell;
    }
    return null;
  }

  function flash(el) {
    const row = el.closest('tr, [role="row"]') || el;
    row.classList.add('ghfs-flash');
    setTimeout(() => row.classList.remove('ghfs-flash'), 1500);
  }

  // Open a collapsed file: "Load diff" for big diffs, or a file marked Viewed.
  function expandFile(fileEl) {
    let clicked = false;
    for (const btn of fileEl.querySelectorAll('button')) {
      if (/^\s*load diff\s*$/i.test(btn.textContent) && btn.offsetParent !== null) {
        btn.click();
        clicked = true;
      }
    }
    const toggle = fileEl.querySelector(
      '.file-header button[aria-expanded="false"], [class*="header"] button[aria-expanded="false"]'
    );
    if (toggle && /expand|collapse|toggle/i.test(toggle.getAttribute('aria-label') || toggle.className)) {
      toggle.click();
      clicked = true;
    }
    return clicked;
  }

  // The new-file (right side) line number of a line-number cell, or null.
  function rightLineNumber(cell) {
    const side = cell.getAttribute('data-diff-side');
    if (side && side !== 'right') return null;
    const m = (cell.id || '').match(/R(\d+)$/);
    if (m) return +m[1];
    if (!side && !cell.classList.contains('js-blob-rnum')) return null;
    const n = parseInt((cell.getAttribute('data-line-number') ?? cell.textContent).trim(), 10);
    return isNaN(n) ? null : n;
  }

  function isExpander(b) {
    const label = `${b.getAttribute('aria-label') || ''} ${b.title || ''} ${b.textContent || ''}`;
    // Classic view uses links ("Expand Up" / "Expand Down", 20 lines each).
    return (
      !b.hasAttribute('aria-expanded') &&
      !b.disabled &&
      b.offsetParent !== null &&
      /expand/i.test(label) &&
      !/collapse/i.test(label)
    );
  }

  // Click only the expand controls of the hidden section that contains `line`:
  // the ones sitting between the last drawn line before it and the first after.
  function clickExpandersFor(fileEl, line) {
    const nodes = [...fileEl.querySelectorAll(`${NUM_CELL}, button, a`)];
    const seq = []; // { n } for drawn right-side lines, { e } for expand controls
    for (const node of nodes) {
      if (node.matches('button, a')) {
        if (isExpander(node)) seq.push({ e: node });
      } else {
        const n = rightLineNumber(node);
        if (n != null) seq.push({ n });
      }
    }
    let before = 0;
    const picks = [];
    seq.forEach((item, i) => {
      if (item.n != null) {
        before = item.n;
        return;
      }
      const after = seq.slice(i + 1).find((x) => x.n != null)?.n ?? Infinity;
      if (before < line && line < after) picks.push(item.e);
    });
    picks.forEach((b) => b.click());
    return picks.length;
  }

  // Lowest and highest line numbers of this file currently drawn.
  function drawnRange(fileEl) {
    let min = Infinity;
    let max = -Infinity;
    for (const c of fileEl.querySelectorAll(NUM_CELL)) {
      const n = parseInt((c.getAttribute('data-line-number') ?? c.textContent).trim(), 10);
      if (!isNaN(n)) {
        if (n < min) min = n;
        if (n > max) max = n;
      }
    }
    return min <= max ? { min, max } : null;
  }

  const inView = (el) => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top >= 80 && r.bottom <= window.innerHeight - 40;
  };

  // GitHub's new diff view removes files from the page once they are scrolled
  // far away. If the file isn't on the page, try GitHub's file tree, then ask
  // GitHub to show it through its own link (#diff-<hash>), and wait for it.
  async function bringFileOnPage(sha, file, anchor, isStale) {
    let fileEl = findFileEl(sha, file);
    if (fileEl) return fileEl;

    const wait = async (ms) => {
      for (let t = 0; t < ms && !fileEl; t += 100) {
        await sleep(100);
        if (isStale()) return;
        fileEl = findFileEl(sha, file);
      }
    };

    // New view: the file list is a tree of <li role="treeitem" id="<file path>">.
    // Classic view: links to #diff-<hash>.
    const treeItem = [...document.querySelectorAll('[role="treeitem"]')].find((li) => li.id === file);
    const treeLink = [...document.querySelectorAll(`a[href$="#diff-${sha}"]`)].find(
      (a) => !panel.root.contains(a)
    );
    const clickItem = (li) =>
      (li.querySelector('.PRIVATE_TreeView-item-container, [class*="TreeView-item-container"]') || li).click();

    if (treeItem) {
      const isCurrent = treeItem.getAttribute('aria-current') === 'true';
      clickItem(treeItem);
      await wait(isCurrent ? 400 : 2000);
      if (fileEl || isStale()) return fileEl;

      // GitHub ignores a click on the file it already considers "current", even
      // after you scroll away. Select a neighbouring file first, then this one.
      const leaves = [...document.querySelectorAll('[role="treeitem"]:not([aria-expanded])')];
      const idx = leaves.indexOf(treeItem);
      const other = leaves[idx + 1] || leaves[idx - 1];
      if (other) {
        clickItem(other);
        await sleep(900);
        if (isStale()) return null;
        clickItem(treeItem);
        await wait(3000);
        if (fileEl || isStale()) return fileEl;
      }
    } else if (treeLink) {
      treeLink.click();
      await wait(2500);
      if (fileEl || isStale()) return fileEl;
    }

    setHash(anchor);
    await wait(4000);
    return fileEl;
  }

  // Scroll to a file's header in the PR diff.
  async function jumpToFile(file) {
    const sha = await sha256Hex(file);
    const token = ++jumpToken;
    const hadFocus = panel.root.contains(document.activeElement);
    const fileEl = await bringFileOnPage(sha, file, `diff-${sha}`, () => token !== jumpToken);
    if (token !== jumpToken) return;
    if (!fileEl) {
      setStatus(`Couldn't find ${file} on the page.`, true);
      return;
    }
    setStatus('');
    const header = fileEl.querySelector('.file-header, [class*="file-header"], [class*="FileHeader"], header') || fileEl;
    fileEl.scrollIntoView({ block: 'start' });
    header.classList.add('ghfs-flash');
    setTimeout(() => header.classList.remove('ghfs-flash'), 1500);
    if (hadFocus && !panel.root.contains(document.activeElement)) refocus();

    // GitHub may keep loading content and shift the page; keep the file in place.
    for (let i = 0; i < 14; i++) {
      await sleep(150);
      if (token !== jumpToken) return;
      const el = findFileEl(sha, file) || fileEl;
      if (!el.isConnected) continue;
      const top = el.getBoundingClientRect().top;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (top < -5 || (top > 200 && !atBottom)) el.scrollIntoView({ block: 'start' });
      if (hadFocus && !panel.root.contains(document.activeElement)) refocus();
    }
  }

  async function jumpToDiffLine(file, side, line, hidden = false) {
    const sha = await sha256Hex(file);
    const token = ++jumpToken;
    const stale = () => token !== jumpToken;
    // GitHub can steal focus while loading a diff; give it back afterwards.
    const hadFocus = panel.root.contains(document.activeElement);
    const restoreFocus = () => {
      if (hadFocus && !panel.root.contains(document.activeElement)) refocus();
    };
    const find = () => findLineEl(sha, file, side, line);

    let target = find();
    if (!target) {
      const fileEl = await bringFileOnPage(sha, file, `diff-${sha}${side}${line}`, stale);
      if (stale()) return;
      target = find();

      if (fileEl) {
        fileEl.scrollIntoView({ block: 'start' });
        let expanded = false;
        let emptyExpandRounds = 0;
        for (let i = 0; i < (hidden ? 90 : 40) && !target; i++) {
          await sleep(100);
          if (stale()) return;
          target = find();
          if (target) break;
          if (!expanded && i >= 2) expanded = expandFile(fileEl) || true;
          // Hidden unchanged line: open hidden sections until it appears.
          // Stop after several rounds in a row find nothing left to expand.
          if (hidden && i >= 3 && i % 3 === 0 && emptyExpandRounds < 5) {
            const clicks = clickExpandersFor(findFileEl(sha, file) || fileEl, line);
            emptyExpandRounds = clicks ? 0 : emptyExpandRounds + 1;
          }
          // Long file: step toward the line until GitHub draws it.
          if (i >= 5 && i % 2 === 1) {
            const range = drawnRange(fileEl);
            if (range && line > range.max) window.scrollBy(0, Math.round(window.innerHeight * 0.6));
            else if (range && line < range.min) window.scrollBy(0, -Math.round(window.innerHeight * 0.6));
          }
        }
      }
    }
    if (stale()) return;

    if (!target) {
      setStatus(
        hidden
          ? `Couldn't open the hidden section with ${file} line ${line}. Expand it in the diff, then try again.`
          : `Couldn't show ${file} line ${line}. GitHub isn't displaying that part of the diff.`,
        true
      );
      restoreFocus();
      return;
    }
    setStatus('');
    target.scrollIntoView({ block: 'center' });
    flash(target);
    restoreFocus();

    // GitHub may keep loading content above and push the line away; re-centre.
    for (let i = 0; i < 12; i++) {
      await sleep(150);
      if (stale()) return;
      const t = find() || target;
      if (!t.isConnected) continue;
      if (!inView(t)) t.scrollIntoView({ block: 'center' });
      restoreFocus();
    }
  }

  // ---------- floating button + shortcut ----------

  function syncFab() {
    if (!fab) {
      fab = el('button', { class: 'ghfs-fab', type: 'button', title: '⌥⇧F / Alt+Shift+F' }, '');
      fab.addEventListener('click', () => (panelOpen() ? hidePanel() : showPanel()));
      document.body.append(fab);
    }
    const info = pageInfo();
    fab.textContent = info ? `🔍 ${info.label}` : '';
    fab.style.display = info ? 'block' : 'none';
    if (!info) hidePanel();
  }

  document.addEventListener(
    'keydown',
    (e) => {
      // Option+Shift+F on Mac, Alt+Shift+F elsewhere.
      if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyF' && pageInfo()) {
        e.preventDefault();
        e.stopPropagation();
        showPanel();
      }
    },
    true
  );

  // Start loading a PR's diff and files in the background shortly after its
  // "Files changed" page opens, so the panel is ready when it's opened.
  let prefetchTimer = null;
  function schedulePrefetch() {
    clearTimeout(prefetchTimer);
    const info = pageInfo();
    if (info?.kind !== 'pr' || loads.has(info.key)) return;
    prefetchTimer = setTimeout(() => {
      const now = pageInfo();
      if (now?.key === info.key && document.visibilityState === 'visible') loadData(now).catch(() => {});
    }, 1000);
  }

  // GitHub changes pages without full reloads; watch the URL.
  let lastKey = pageInfo()?.key ?? null;
  schedulePrefetch();
  setInterval(() => {
    const key = pageInfo()?.key ?? null;
    if (key !== lastKey) {
      lastKey = key;
      schedulePrefetch();
      loadToken++;
      state = { matches: [], data: null, current: -1 };
      if (panel) {
        panel.list.replaceChildren();
        panel.count.textContent = '';
        setStatus('');
        if (key && panelOpen()) showPanel();
      }
    }
    syncFab();
  }, 500);

  syncFab();
})();
