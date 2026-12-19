/* =========================================================
   Halaman Dashboard — sementara hanya "Perlu perhatian" (dipangkas) + "Admin aktif hari ini".
   Blok lain (KPI, grafik, kas, jadwal, leads, inventaris, event terbaru) dihapus 2026-12-19; dashboard akan
   disusun ulang dari awal (versi lama ada di riwayat git).
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc, rp = MH.rupiah;

  /* ---------- Blok atas: Perlu perhatian + Anak magang hari ini ---------- */
  var CHEV = '<svg class="icon pf-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  function tglPendek(s) { return s ? Number(s.slice(8, 10)) + ' ' + MH.BULAN_PENDEK[Number(s.slice(5, 7)) - 1] : ''; }
  function renderFocus(d) {
    var P = d.perhatian, items = [];
    // Dipangkas supaya tidak menumpuk: hanya 3 hal paling mendesak, tanpa daftar rincian. [tingkat, jumlah, teks, href]
    if (P) {
      if (P.tugas.telat) items.push(['danger', P.tugas.telat, 'tugas lewat deadline', 'jadwal.php?tab=tugas']);
      if (P.piutang.n) items.push(['danger', P.piutang.n, 'event sudah lewat, belum lunas · sisa ' + rp(P.piutang.sisa), 'transaksi.php']);
      if (P.tugas.hari_ini) items.push(['warn', P.tugas.hari_ini, 'tugas deadline hari ini', 'jadwal.php?tab=tugas']);
    }
    $('#pf-list').innerHTML = !P ? '<li class="upc__empty">Gagal memuat.</li>' : items.length ? items.map(function (it) {
      return '<li class="pf-item pf-item--' + it[0] + '"><a class="pf-row" href="' + it[3] + '"><strong class="pf-n num">' + MH.num(it[1]) + '</strong>' +
        '<span>' + esc(it[2]) + '</span>' + CHEV + '</a></li>';
    }).join('') : '<li class="pf-ok">Semua beres — tidak ada yang perlu ditindak hari ini.</li>';
    var M = d.magang;
    if (M && M.today) $('#pf-date').textContent = tglPendek(M.today) + ' ' + M.today.slice(0, 4);
  }

  /* ---------- Admin aktif hari ini: waktu aktif (jam/menit/detik) berjalan tiap detik ----------
     Data: GET api/aktif.php tiap 30 dtk; heartbeat sendiri (aktif.js → event 'mh:aktif') memperbarui baris sendiri. */
  var aa = { items: null, at: 0 }, ME = Number((MH_ME() || {}).id || 0);
  function MH_ME() { return (window.MH_DATA || {}).me || null; }
  function durasi(s) {
    s = Math.max(0, Math.floor(s));
    var j = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), d = s % 60;
    return (j ? j + ' jam ' : '') + m + ' mnt ' + (d < 10 ? '0' : '') + d + ' dtk';
  }
  function jamDigital(s) {   // 3725 → "01:02:05"
    s = Math.max(0, Math.floor(s));
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    return p2(Math.floor(s / 3600)) + ':' + p2(Math.floor(s % 3600 / 60)) + ':' + p2(s % 60);
  }
  function aaOn(i) { return i.online && i.lalu + (Date.now() - aa.at) / 1000 <= aa.jeda; }
  function aaNow(i) {   // detik saat ini: + waktu sejak data diambil bila masih online
    var lewat = (Date.now() - aa.at) / 1000;
    return i.online && i.lalu + lewat <= aa.jeda ? i.detik + lewat : i.detik;
  }
  function aaRender() {
    var box = $('#aa-list');
    if (!box || !aa.items) return;
    box.innerHTML = aa.items.length ? aa.items.map(function (i) {
      var on = aaOn(i);
      return '<li class="mh-item aa-item"><div class="mh-item__main"><strong><i class="aa-dot' + (on ? ' is-on' : '') + '" data-aa-dot="' + i.id + '" aria-hidden="true"></i>' + esc(i.name) + '</strong>' +
        '<small>' + (i.mulai ? 'mulai ' + i.mulai + ' · ' + (on ? '<span class="mh-st">sedang aktif</span>' : 'terakhir ' + i.terakhir) +
          (i.sesi > 1 ? ' · ' + i.sesi + ' sesi' : '') : 'belum aktif hari ini') + '</small></div>' +
        '<strong class="aa-dur num" data-aa="' + i.id + '"' + (on ? ' aria-live="off"' : '') + '>' + durasi(aaNow(i)) + '</strong></li>';
    }).join('') : '<li class="upc__empty">Tidak ada akun Admin.</li>';
    aaTick();
  }
  function aaTick() {
    if (!aa.items) return;
    aa.items.forEach(function (i) {
      var on = aaOn(i), el = document.querySelector('[data-aa="' + i.id + '"]'), dot = document.querySelector('[data-aa-dot="' + i.id + '"]');
      if (el) { el.textContent = on ? jamDigital(aaNow(i)) : durasi(aaNow(i)); el.classList.toggle('is-on', on); }
      if (dot) dot.classList.toggle('is-on', on);
    });
    // Timer besar: Admin yang sedang login
    var mine = aa.items.filter(function (i) { return i.id === ME; })[0], box = $('#aa-timer');
    if (!box) return;
    box.hidden = !mine;
    if (!mine) return;
    var on = aaOn(mine);
    box.classList.toggle('is-on', on);
    $('#aa-timer-val').textContent = jamDigital(aaNow(mine));
    $('#aa-timer-lbl').textContent = on ? 'Waktu aktif Anda hari ini · sedang dihitung' : 'Waktu aktif Anda hari ini · dijeda (tidak ada aktivitas)';
  }
  function aaLoad() {
    if (!$('#aa-list') || document.visibilityState !== 'visible') return;
    MH.api('api/aktif.php').then(function (d) { aa.items = d.items; aa.jeda = d.jeda; aa.at = Date.now(); aaRender(); })
      .catch(function () { if (!aa.items) $('#aa-list').innerHTML = '<li class="upc__empty">Gagal memuat.</li>'; });
  }
  document.addEventListener('mh:aktif', function (e) {   // heartbeat sendiri → angka sendiri langsung akurat
    if (!aa.items) return aaLoad();
    var d = e.detail, mine = aa.items.filter(function (i) { return i.id === ME; })[0];
    if (!mine) return aaLoad();
    var lewat = (Date.now() - aa.at) / 1000;   // samakan ke patokan waktu aa.at
    mine.detik = d.detik - lewat; mine.lalu = -lewat; mine.online = true; mine.sesi = d.sesi;
    mine.mulai = String(d.mulai).slice(11, 16); mine.terakhir = String(d.terakhir).slice(11, 16);
    aaRender();
  });
  if ($('#aa-list')) {
    aaLoad();
    setInterval(aaLoad, 30000);
    setInterval(aaTick, 1000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') aaLoad(); });
  }

  /* ---------------- Mulai ---------------- */
  MH.api('api/summary.php?year=' + new Date().getFullYear()).then(renderFocus).catch(function (err) {
    var box = $('#dash-error');
    box.innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
    box.hidden = false;
    $('#pf-list').innerHTML = '<li class="upc__empty">Gagal memuat.</li>';
  });
})();
