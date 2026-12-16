(function () {
  // Cuma jalan di halaman app Gemini (bukan di halaman login/redirect dsb)
  const path = location.pathname;
  const isGeminiApp = path === '/' || path === '/app' ||
                      path.startsWith('/app/') || path.startsWith('/chat') ||
                      path.startsWith('/gem');
  if (!isGeminiApp) return;

  if (window.__geminiAccountDetectLoaded) return;
  window.__geminiAccountDetectLoaded = true;

  // authuser slot ini ditentuin dari query string (?authuser=N), default 0
  const authuser = Number(new URLSearchParams(location.search).get('authuser')) || 0;

  const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

  // Cara Google nampilin email biasanya di aria-label tombol akun pojok kanan atas,
  // pola umum di semua produk Google (Gmail, Drive, dst): "Google Account: Nama (email)"
  function extractEmail() {
    const candidates = document.querySelectorAll(
      '[aria-label*="@"], [aria-label*="Account"], [aria-label*="account"], [aria-label*="Akun"]'
    );
    for (const el of candidates) {
      const label = el.getAttribute('aria-label') || '';
      const m = label.match(EMAIL_RE);
      if (m) return m[0];
    }
    // Fallback: title/alt di foto profil
    const imgs = document.querySelectorAll('img[title*="@"], img[alt*="@"]');
    for (const img of imgs) {
      const t = img.getAttribute('title') || img.getAttribute('alt') || '';
      const m = t.match(EMAIL_RE);
      if (m) return m[0];
    }
    return null;
  }

  function report(email) {
    chrome.runtime.sendMessage({ type: 'ACCOUNT_EMAIL_DETECTED', authuser, email }).catch(() => {});
  }

  // Coba langsung, kalau belum ketemu tunggu DOM Gemini selesai render (MutationObserver)
  // dengan hard-timeout biar ga nunggu selamanya kalau emang ga ketemu.
  const found = extractEmail();
  if (found) {
    report(found);
    return;
  }

  let done = false;
  function finish(email) {
    if (done) return;
    done = true;
    obs.disconnect();
    clearTimeout(fallbackTimer);
    if (email) report(email);
  }

  const obs = new MutationObserver(() => {
    const email = extractEmail();
    if (email) finish(email);
  });
  obs.observe(document.body, { childList: true, subtree: true, attributes: true });

  const fallbackTimer = setTimeout(() => finish(extractEmail()), 8000);
})();

// ── Auto-paste ke input Gemini ────────────────────────────────────────────
// Dipanggil oleh sidebar.js lewat postMessage setelah screenshot di-copy ke clipboard.
// Content script ini jalan di dalam iframe sidebar (all_frames: true),
// jadi punya akses ke DOM Gemini dan bisa trigger paste event ke input-nya.
(function () {
  if (window.__geminiPasteLoaded) return;
  window.__geminiPasteLoaded = true;

  // Cari input Gemini — dicoba berbagai selector karena Gemini sering update DOM-nya
  function findInput() {
    return (
      document.querySelector('.ql-editor[contenteditable]') ||
      document.querySelector('rich-textarea [contenteditable]') ||
      document.querySelector('[contenteditable="true"]') ||
      document.querySelector('textarea')
    );
  }

  window.addEventListener('message', async (event) => {
    // Hanya terima pesan dari extension kita (sidebar.html)
    if (!event.origin.startsWith('chrome-extension://')) return;
    if (event.data?.type !== 'GEMINI_PASTE') return;

    const input = findInput();
    if (!input) {
      console.warn('[Gemini ext] input Gemini tidak ditemukan');
      return;
    }

    input.focus();

    // Pendekatan 1: baca clipboard via API (clipboardRead permission membolehkan
    // content script akses clipboard tanpa user gesture)
    // → buat ClipboardEvent dengan data PNG → dispatch ke input
    let pasted = false;

    // Pendekatan 1: clipboard API → synthetic ClipboardEvent
    try {
      const clipItems = await navigator.clipboard.read();
      for (const clipItem of clipItems) {
        const imgType = clipItem.types.find(t => t.startsWith('image/'));
        if (!imgType) continue;
        const blob = await clipItem.getType(imgType);
        const file = new File([blob], 'screenshot.png', { type: imgType });
        const dt   = new DataTransfer();
        dt.items.add(file);
        input.dispatchEvent(new ClipboardEvent('paste', {
          clipboardData: dt, bubbles: true, cancelable: true
        }));
        pasted = true;
        break;
      }
    } catch (e) {
      console.warn('[Gemini ext] clipboard.read gagal, coba execCommand:', e.message);
    }

    // Pendekatan 2: fallback execCommand
    if (!pasted) document.execCommand('paste');

    // ── Auto-send: klik tombol Send atau tekan Enter setelah paste ──────
    // Delay dibutuhkan supaya Gemini sempat proses gambar sebelum dikirim.
    if (event.data?.autoSend) {
      await new Promise(r => setTimeout(r, 800));

      // Coba temukan tombol Send Gemini (berbagai selector karena UI sering update)
      const sendBtn =
        document.querySelector('button[aria-label="Send message"]')   ||
        document.querySelector('button[aria-label="Kirim pesan"]')    ||
        document.querySelector('button[aria-label*="Send"]')          ||
        document.querySelector('button[aria-label*="send"]')          ||
        document.querySelector('button[data-test-id="send-button"]')  ||
        // fallback: cari button yang enabled di dekat area input
        [...document.querySelectorAll('button')].find(b =>
          !b.disabled &&
          (b.getAttribute('aria-label') || '').toLowerCase().includes('send')
        );

      if (sendBtn && !sendBtn.disabled) {
        sendBtn.click();
      } else {
        // Fallback: Enter key di input
        input.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
          bubbles: true, cancelable: true
        }));
      }
    }
  });
})();
