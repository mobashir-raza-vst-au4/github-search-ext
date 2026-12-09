// Fallback fetch for raw file text. Runs in the extension's service worker,
// which isn't bound by the page's CORS rules.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'fetchRaw' || typeof msg.url !== 'string') return;
  let url;
  try {
    url = new URL(msg.url);
  } catch {
    sendResponse({ ok: false, error: 'Bad URL' });
    return;
  }
  // Only ever fetch a GitHub raw file or a pull request's .diff / .patch.
  const allowed =
    /^\/[^/]+\/[^/]+\/raw\//.test(url.pathname) || /^\/[^/]+\/[^/]+\/pull\/\d+\.(diff|patch)$/.test(url.pathname);
  if (url.origin !== 'https://github.com' || !allowed) {
    sendResponse({ ok: false, error: 'Refused: not a GitHub raw file or PR diff/patch URL' });
    return;
  }
  fetch(url.href, { credentials: 'include' })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      sendResponse({ ok: true, text: await res.text() });
    })
    .catch((err) => sendResponse({ ok: false, error: String(err.message || err) }));
  return true; // keep the channel open for the async response
});
