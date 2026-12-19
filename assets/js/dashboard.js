/* =========================================================
   Halaman Dashboard — "hari ini saya harus ngapain" (data: api/dashboard.php, satu kali muat):
     Agenda hari ini & besok · Admin aktif hari ini · Perlu perhatian · Menunggu persetujuan · Uang
   Angka & grafik lengkap ada di Laporan (KPI, grafik bulanan, dll. dihapus dari Dashboard 2026-12-19).
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc, rp = MH.rupiah;

  var CHEV = '<svg class="icon pf-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  function tglPendek(s) { return s ? Number(s.slice(8, 10)) + ' ' + MH.BULAN_PENDEK[Number(s.slice(5, 7)) - 1] : ''; }
  function tglObj(s) { var m = s.split('-'); return new Date(+m[0], +m[1] - 1, +m[2]); }
  function jadwalUrl(s) { var m = s.split('-'); return 'jadwal.php?year=' + (+m[0]) + '&month=' + (+m[1]) + '&day=' + (+m[2]); }
  function gagal(id) { $(id).innerHTML = '<li class="upc__empty">Gagal memuat.</li>'; }

  /** Baris berjumlah ala "Perlu perhatian": [tingkat (danger|warn|info), jumlah, teks, href, sub-baris [[teks, kecil, href]]] */
  function rowsHtml(items, kosong) {
    return items.length ? items.map(function (it) {
      var sub = it[4] || [];
      return '<li class="pf-item pf-item--' + it[0] + '"><a class="pf-row" href="' + it[3] + '"><strong class="pf-n num">' + MH.num(it[1]) + '</strong>' +
        '<span>' + esc(it[2]) + '</span>' + CHEV + '</a>' +
        (sub.length ? '<ul class="pf-sub">' + sub.map(function (s) {
          return '<li><a href="' + s[2] + '"><span>' + esc(s[0]) + '</span><small>' + esc(s[1]) + '</small></a></li>';
        }).join('') + '</ul>' : '') + '</li>';
    }).join('') : '<li class="pf-ok">' + kosong + '</li>';
  }

  /* ---------- Agenda hari ini & besok: jam, lokasi, crew, posisi kosong, bentrok ---------- */
  function renderAgenda(d) {
    var box = $('#ag-list');
    if (!d.agenda) { box.innerHTML = '<p class="upc__empty">Gagal memuat.</p>'; return; }
    var hari = [[d.today, 'Hari ini'], [d.besok, 'Besok']];
    var html = hari.map(function (h) {
      var list = d.agenda.filter(function (e) { return e.tanggal === h[0]; }), dt = tglObj(h[0]);
      var head = '<h3 class="ag__day">' + h[1] + ' <span>' + MH.HARI[dt.getDay()] + ', ' + tglPendek(h[0]) + '</span></h3>';
      if (!list.length) return head + '<p class="ag__none">Tidak ada event.</p>';
      return head + '<ul class="ag__list">' + list.map(function (e) {
        var jam = e.load_in ? 'Load in ' + e.load_in : e.standby ? 'Standby ' + e.standby : 'Jam belum diisi';
        var meta = [jam, e.lokasi].filter(Boolean).join(' · ');
        var crew = e.crew.length ? e.crew.map(function (c) { return esc(c.name) + (c.role ? ' <i>' + esc(c.role) + '</i>' : ''); }).join(', ') : 'Belum ada crew';
        var warn = (e.kosong ? '<span class="ag__warn">' + e.kosong + ' posisi crew kosong</span>' : '') +
                   (e.bentrok ? '<span class="ag__warn">bentrok jadwal</span>' : '') +
                   (e.status !== 'Confirmed' && e.status !== 'Selesai' ? '<span class="ag__tag">' + esc(e.status) + '</span>' : '');
        return '<li><a class="ag__item" href="' + jadwalUrl(e.tanggal) + '">' +
          '<strong class="ag__name">' + esc(e.nama) + '</strong>' +
          '<small class="ag__meta">' + esc(meta) + '</small>' +
          '<small class="ag__crew">' + crew + '</small>' +
          (warn ? '<span class="ag__flags">' + warn + '</span>' : '') + '</a></li>';
      }).join('') + '</ul>';
    }).join('');
    var B = d.berikutnya;
    if (!d.agenda.length && B) {
      html += '<a class="ag__next" href="' + jadwalUrl(B.tanggal) + '">Event berikutnya: <strong>' + esc(B.nama) + '</strong> · ' +
        MH.HARI[tglObj(B.tanggal).getDay()] + ', ' + tglPendek(B.tanggal) + (B.lokasi ? ' · ' + esc(B.lokasi) : '') + CHEV + '</a>';
    }
    box.innerHTML = html;
  }

  /* ---------- Perlu perhatian: maks. 4 hal paling mendesak, tanpa rincian ---------- */
  function renderPerhatian(d) {
    var P = d.perhatian, items = [];
    if (!P) return gagal('#pf-list');
    if (P.tugas.telat) items.push(['danger', P.tugas.telat, 'tugas lewat deadline', 'jadwal.php?tab=tugas']);
    if (P.piutang.n) items.push(['danger', P.piutang.n, 'event sudah lewat, belum lunas · sisa ' + rp(P.piutang.sisa), 'transaksi.php']);
    if (P.tugas.hari_ini) items.push(['warn', P.tugas.hari_ini, 'tugas deadline hari ini', 'jadwal.php?tab=tugas']);
    if (P.tagih && P.tagih.n) items.push(['warn', P.tagih.n, 'event 7 hari ke depan belum lunas · tagih ' + rp(P.tagih.sisa), 'transaksi.php']);
    $('#pf-list').innerHTML = rowsHtml(items, 'Semua beres — tidak ada yang perlu ditindak hari ini.');
    $('#pf-date').textContent = tglPendek(d.today) + ' ' + d.today.slice(0, 4);
  }

  /* ---------- Menunggu persetujuan: slip gaji, hasil tugas, pendaftar baru (maks. 4 nama per jenis) ---------- */
  var TIPE = { inhouse: 'In-house', freelance: 'Freelance', intern: 'Magang' };
  function renderApproval(d) {
    var A = d.approval, items = [];
    if (!A) return gagal('#ap-list');
    if (A.slip.n) items.push(['danger', A.slip.n, 'slip gaji diajukan', 'slip-gaji.php', A.slip.items.map(function (s) {
      return [s.name, MH.BULAN[Number(s.periode.slice(5, 7)) - 1] + ' ' + s.periode.slice(0, 4) + ' · ' + rp(s.total), 'slip-gaji.php'];
    })]);
    if (A.tugas.n) items.push(['warn', A.tugas.n, 'hasil tugas dikumpulkan, perlu dicek', 'jadwal.php?tab=tugas', A.tugas.items.map(function (t) {
      return [t.judul, [t.pic, t.event].filter(Boolean).join(' · '), 'jadwal.php?tab=tugas'];
    })]);
    if (A.daftar.n) items.push(['info', A.daftar.n, 'pendaftar baru belum diaktifkan', 'akun-karyawan.php', A.daftar.items.map(function (p) {
      return [p.name, (TIPE[p.tipe] || p.tipe || 'Karyawan') + ' · daftar ' + tglPendek(p.at), 'akun-karyawan.php'];
    })]);
    $('#ap-list').innerHTML = rowsHtml(items, 'Tidak ada yang menunggu persetujuan.');
  }

  /* ---------- Uang: saldo kas, masuk/keluar bulan ini, sisa piutang ---------- */
  function renderUang(d) {
    var U = d.uang || {};
    $('#ug-saldo').textContent = d.uang ? rp(U.saldo) : '—';
    $('#ug-masuk').textContent = d.uang ? rp(U.masuk) : '—';
    $('#ug-keluar').textContent = d.uang ? rp(U.keluar) : '—';
    $('#ug-piutang').textContent = d.uang ? rp(U.piutang) : '—';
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
  MH.api('api/dashboard.php').then(function (d) {
    renderAgenda(d); renderPerhatian(d); renderApproval(d); renderUang(d);
  }).catch(function (err) {
    var box = $('#dash-error');
    box.innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
    box.hidden = false;
    $('#ag-list').innerHTML = '<p class="upc__empty">Gagal memuat.</p>';
    gagal('#pf-list'); gagal('#ap-list');
  });
})();
