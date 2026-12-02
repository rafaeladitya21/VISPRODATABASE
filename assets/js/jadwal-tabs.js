/* Halaman Jadwal: tab Jadwal | Tugas & Deadline | Timeline Crew (jadwal.php?tab=…).
   - Tab aktif disimpan di URL (?tab=), parameter lain (year, month, from, days, …) tetap.
   - Skrip tiap tab (jadwal.js / tugas.js / timeline.js — sama persis dengan halaman lamanya) dimuat
     saat tab itu pertama kali dibuka, sehingga ukuran & data dihitung ketika panelnya sudah terlihat.
   - Animasi indikator tab & fade konten: assets/js/segmented.js (otomatis, lewat aria-controls). */
(function () {
  'use strict';
  var D = window.MH_DATA || {};
  var tabs = document.getElementById('jd-tabs');
  if (!tabs) return;
  var JS = D.jadwal_js || {}, SUB = D.jadwal_sub || {}, loaded = {};
  var cur = D.jadwal_tab || 'jadwal';

  function loadScript(tab) {
    if (loaded[tab] || !JS[tab]) return;
    loaded[tab] = true;
    var s = document.createElement('script');
    s.src = JS[tab];
    document.body.appendChild(s);
  }

  function show(tab, push) {
    if (!document.getElementById('tab-' + tab)) tab = 'jadwal';
    cur = tab;
    tabs.querySelectorAll('[data-tab]').forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll('.jd-pane').forEach(function (p) { p.hidden = p.id !== 'tab-' + tab; });
    document.querySelectorAll('[data-tab-actions]').forEach(function (a) { a.hidden = a.dataset.tabActions !== tab; });
    var sub = document.getElementById('jd-sub');
    if (sub && SUB[tab]) sub.textContent = SUB[tab];
    if (push) {
      var u = new URL(location.href);
      if (tab === 'jadwal') u.searchParams.delete('tab'); else u.searchParams.set('tab', tab);
      history.replaceState(null, '', u.pathname.split('/').pop() + u.search);
    }
    loadScript(tab);
  }

  tabs.addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (b && b.dataset.tab !== cur) show(b.dataset.tab, true);
  });
  // Keyboard: panah kiri/kanan berpindah tab (pola tablist)
  tabs.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var list = Array.prototype.slice.call(tabs.querySelectorAll('[data-tab]'));
    var i = list.findIndex(function (b) { return b.dataset.tab === cur; });
    var n = list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length];
    e.preventDefault();
    show(n.dataset.tab, true);
    n.focus();
  });

  show(cur, false);
})();
