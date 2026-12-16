// ══════════════════════════════════════════════════════════════
// Shortcut buka sidebar: Alt KIRI + Shift KIRI + G — SENGAJA cuma sisi kiri.
//
// Chrome punya API bawaan buat keyboard shortcut extension (manifest key
// "commands"), tapi API itu cuma ngerti modifier generik "Alt"/"Shift" —
// gak ada cara bilang "yang kiri doang" di situ, jadi Alt/Shift kanan
// otomatis ikut ke-trigger juga. Satu-satunya cara buat beneran bedain
// kiri/kanan adalah baca event.code di level JS ('AltLeft' vs 'AltRight',
// 'ShiftLeft' vs 'ShiftRight') — makanya shortcut-nya dipindah ke sini,
// content script biasa, bukan lewat manifest "commands" lagi.
//
// KONSEKUENSI: shortcut ini cuma jalan kalau fokus lagi di halaman web.
// Gak jalan di address bar, halaman chrome://, atau Chrome Web Store —
// content script emang gak bisa nyentuh area itu. Beda dari shortcut
// bawaan Chrome yang tadinya jalan di mana aja. Trade-off yang mau gak
// mau diambil biar bisa spesifik ke tombol kiri.
// ══════════════════════════════════════════════════════════════
(function () {
  if (window.__geminiShortcutListenerLoaded) return;
  window.__geminiShortcutListenerLoaded = true;

  let altLeftDown = false;
  let shiftLeftDown = false;

  function resetHeldState() {
    altLeftDown = false;
    shiftLeftDown = false;
  }

  // capture:true → kita "lihat" event ini duluan sebelum sempet ditelen
  // sama handler lain di halaman (misal input text yang stopPropagation).
  document.addEventListener('keydown', (e) => {
    if (e.code === 'AltLeft') altLeftDown = true;
    if (e.code === 'ShiftLeft') shiftLeftDown = true;

    // 'KeyG' = posisi fisik tombol G (gak kepengaruh layout keyboard).
    // !e.repeat biar gak nembak berkali-kali kalau G ditahan (key auto-repeat).
    // altLeftDown/shiftLeftDown yg nge-filter biar Alt/Shift KANAN gak lolos —
    // e.altKey/e.shiftKey aja gak cukup soalnya dua-duanya true walau yang
    // ketekan sisi kanan.
    if (e.code === 'KeyG' && !e.repeat && altLeftDown && shiftLeftDown) {
      e.preventDefault();
      e.stopPropagation();
      console.log('[Gemini ext] shortcut Alt-kiri+Shift-kiri+G kedeteksi');
      chrome.runtime.sendMessage({ type: 'TOGGLE_SIDEBAR_SHORTCUT' }).catch(() => {});
    }
  }, true);

  document.addEventListener('keyup', (e) => {
    if (e.code === 'AltLeft') altLeftDown = false;
    if (e.code === 'ShiftLeft') shiftLeftDown = false;
  }, true);

  // Kalau window kehilangan fokus (misal user Alt-Tab pindah aplikasi
  // sambil masih nahan Alt), reset state biar gak "nyangkut" true terus.
  window.addEventListener('blur', resetHeldState);
})();
