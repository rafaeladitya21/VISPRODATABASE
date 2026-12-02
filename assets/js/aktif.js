/* Heartbeat waktu aktif Admin (api/aktif.php, includes/aktif.php) — dimuat layout_end() hanya untuk role Admin.
   Kirim tiap 30 detik selama tab terlihat DAN ada gerakan / ketikan / sentuhan / gulir dalam 3 menit terakhir.
   Server yang menjumlah detiknya; hasil terbaru disiarkan lewat event 'mh:aktif' (dipakai kartu Dashboard). */
(function () {
  'use strict';
  if (!window.MH || !MH.api) return;
  var PING = 30000, DIAM = 3 * 60000;
  var lastInput = Date.now(), lastPing = 0, busy = false;

  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(function (ev) {
    window.addEventListener(ev, function () { lastInput = Date.now(); }, { passive: true, capture: true });
  });

  function aktif() { return document.visibilityState === 'visible' && Date.now() - lastInput < DIAM; }
  function ping() {
    if (busy || !aktif()) return;
    busy = true; lastPing = Date.now();
    MH.api('api/aktif.php', { method: 'POST', body: {} })
      .then(function (d) { if (d && d.dicatat) document.dispatchEvent(new CustomEvent('mh:aktif', { detail: d })); })
      .catch(function () {})   // gagal sesekali tidak apa-apa; jeda ≤ 75 dtk tetap terhitung di ping berikutnya
      .then(function () { busy = false; });
  }
  setInterval(function () { if (Date.now() - lastPing >= PING - 500) ping(); }, 5000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { lastInput = Date.now(); if (Date.now() - lastPing > 5000) ping(); }
  });
  ping();
})();
