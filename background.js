console.log('[Gemini ext] background started');

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

  if (msg.type === 'TOGGLE_SIDEBAR_SHORTCUT') {
    const windowId = sender.tab?.windowId;
    if (windowId != null) {
      chrome.sidePanel.open({ windowId })
        .catch(e => console.error('[Gemini ext] sidePanel.open GAGAL:', e));
    }
    return;
  }

  if (msg.type === 'ACCOUNT_EMAIL_DETECTED' && msg.email) {
    chrome.storage.local.get('geminiDetectedEmails', ({ geminiDetectedEmails = {} }) => {
      geminiDetectedEmails[msg.authuser] = msg.email;
      chrome.storage.local.set({ geminiDetectedEmails });
    });
    return;
  }

  // ── TAKE_SCREENSHOT ──────────────────────────────────────────────────────
  // Dipanggil dari sidebar → background cari window browser normal pakai
  // getLastFocused → captureVisibleTab → kirim dataUrl balik ke sidebar.
  // Hasilnya HANYA konten tab (halaman web), sidebar tidak ikut karena
  // sidebar adalah browser UI bukan konten tab.
  if (msg.type === 'TAKE_SCREENSHOT') {
    chrome.windows.getLastFocused({ windowTypes: ['normal'], populate: false }, win => {
      if (chrome.runtime.lastError || !win) {
        sendResponse({ ok: false, error: chrome.runtime.lastError?.message || 'No window' });
        return;
      }
      chrome.tabs.captureVisibleTab(win.id, { format: 'png' })
        .then(dataUrl => sendResponse({ ok: true, dataUrl }))
        .catch(err => sendResponse({ ok: false, error: err.message }));
    });
    return true; // keep channel open for async sendResponse
  }
});

// ── Init ─────────────────────────────────────────────────────────────────
chrome.declarativeNetRequest.updateDynamicRules({
  removeRuleIds: [1],
  addRules: [{
    id: 1, priority: 1,
    action: {
      type: 'modifyHeaders',
      responseHeaders: [
        { header: 'x-frame-options',             operation: 'remove' },
        { header: 'content-security-policy',      operation: 'remove' },
        { header: 'cross-origin-opener-policy',   operation: 'remove' },
        { header: 'cross-origin-embedder-policy', operation: 'remove' },
      ]
    },
    condition: { urlFilter: 'https://gemini.google.com/*', resourceTypes: ['sub_frame','main_frame'] }
  }]
}).catch(e => console.error('[Gemini ext] DNR error:', e));

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  .catch(e => console.error('[Gemini ext] setPanelBehavior:', e));

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setOptions({ path: 'sidebar.html', enabled: true })
    .catch(e => console.error('[Gemini ext] setOptions:', e));
});
