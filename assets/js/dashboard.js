/* =========================================================
   Halaman Dashboard — "hari ini saya harus ngapain" (data: api/dashboard.php, satu kali muat):
     Keuangan (seperti Laporan, nominal disembunyikan) · Agenda hari ini & besok · Admin aktif hari ini · Perlu perhatian · Menunggu persetujuan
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

  /* ---------- Keuangan: sama dengan kartu Laporan (laporan.js → hitung / banding / KartuAngka / Runway) ----------
     Data api/kas.php (tahun berjalan, buku aktif). Periode pembanding mengikuti pilihan terakhir di Laporan (Today /
     Weekly / Yearly, localStorage mh-lk-cmp). Nominal disembunyikan tiap halaman dibuka → tombol mata menampilkan. */
  var UG = { data: null, show: false }, MINUS = '−';
  var CMP = { today: [1, 0, 'vs kemarin', 'Hari ini'], weekly: [7, 0, 'vs minggu lalu', '7 hari terakhir'],
              yearly: [0, 12, 'vs tahun lalu', '12 bulan terakhir'] };
  function cmpMode() { try { var v = localStorage.getItem('mh-lk-cmp'); return CMP[v] ? v : 'weekly'; } catch (e) { return 'weekly'; } }
  function isoD(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function rpAbs(n) { return 'Rp ' + MH.num(Math.abs(n)); }
  function signedRp(n) { return n < 0 ? MINUS + ' ' + rpAbs(n) : rpAbs(n); }
  function mask(txt) { return UG.show ? esc(txt) : '<span class="dg-mask" aria-label="disembunyikan">Rp ••••••</span>'; }
  /** Tombol mata ala m-banking: di samping angka saldo, menampilkan / menyembunyikan semua nominal */
  function eyeBtn() {
    var lbl = UG.show ? 'Sembunyikan nominal' : 'Tampilkan nominal';
    return '<button class="dg-eye" type="button" data-eye aria-pressed="' + UG.show + '" aria-label="' + lbl + '" title="' + lbl + '">' +
      '<i class="' + (UG.show ? 'ri-eye-line' : 'ri-eye-off-line') + '" aria-hidden="true"></i></button>';
  }

  function ugHitung() {
    var D = UG.data, mode = cmpMode(), c = CMP[mode], now = new Date();
    var bulan = now.getMonth() + 1, saldo = D.saldo_awal;
    // Saldo Kas = saldo akhir bulan berjalan (sama dengan Laporan tanpa ?bulan=)
    D.items.forEach(function (r) { if (+String(r.tanggal).slice(5, 7) <= bulan) saldo += r.jenis === 'masuk' ? r.nominal : -r.nominal; });
    var H = D.harian || [], ref = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    function mundur(d, n) {
      if (c[0]) return new Date(d.getFullYear(), d.getMonth(), d.getDate() - c[0] * n);
      var m = new Date(d.getFullYear(), d.getMonth() - c[1] * n, 1), akhir = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      return new Date(m.getFullYear(), m.getMonth(), Math.min(d.getDate(), akhir));
    }
    var t0 = isoD(ref), t1 = isoD(mundur(ref, 1)), t2 = isoD(mundur(ref, 2));
    function jumlah(a, b) { var m = 0, k = 0; H.forEach(function (h) { if (h[0] > a && h[0] <= b) { m += h[1]; k += h[2]; } }); return { masuk: m, keluar: k }; }
    function saldoPada(t) { var s = 0; H.forEach(function (h) { if (h[0] <= t) s += h[1] - h[2]; }); return s; }
    var cur = jumlah(t1, t0), prev = jumlah(t2, t1);
    return { saldo: saldo, c: c, masuk: [cur.masuk, prev.masuk], keluar: [cur.keluar, prev.keluar],
             saldoPair: [saldoPada(t0), saldoPada(t1)], rw: MH.runway(H, t0) };
  }
  /** Persen naik/turun vs periode sebelumnya (sama dengan Laporan); tooltip nominal hanya saat nominal ditampilkan */
  function ugDelta(pair, goodUp, c) {
    var cur = pair[0], prev = pair[1];
    if (!isFinite(cur) || !isFinite(prev)) return '';
    var vs = ' <span>' + esc(c[2]) + '</span>';
    var tip = UG.show ? ' title="' + esc(c[3] + ': ' + rpAbs(cur) + ' · periode sebelumnya: ' + rpAbs(prev)) + '"' : '';
    var UP = '<i class="ri-arrow-right-up-line" aria-label="naik"></i>', DN = '<i class="ri-arrow-right-down-line" aria-label="turun"></i>';
    if (!prev) {
      if (!cur) return '<p class="kpi__delta is-flat num"' + tip + '><i class="ri-subtract-line" aria-hidden="true"></i>0%' + vs + '</p>';
      return '<p class="kpi__delta ' + ((cur > 0) === goodUp ? 'is-good' : 'is-bad') + ' num"' + tip + '>' + (cur > 0 ? UP : DN) + 'baru' + vs + '</p>';
    }
    var pct = (cur - prev) / Math.abs(prev) * 100;
    if (Math.abs(pct) < 0.05) return '<p class="kpi__delta is-flat num"' + tip + '><i class="ri-subtract-line" aria-hidden="true"></i>0%' + vs + '</p>';
    var naik = pct > 0;
    return '<p class="kpi__delta ' + (naik === goodUp ? 'is-good' : 'is-bad') + ' num"' + tip + '>' + (naik ? UP : DN) +
      Math.abs(pct).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%' + vs + '</p>';
  }
  // Kartu bisa diklik ke Laporan (data-href), kecuali tombol mata di dalamnya
  function ugKartu(label, value, sub, href, eye) {
    return '<article class="card kpi dg-kpi" data-href="' + href + '"><p class="kpi__label">' + label + '</p>' +
      '<p class="kpi__value num dg-val"><span>' + value + '</span>' + (eye ? eyeBtn() : '') + '</p>' + sub + '</article>';
  }
  function renderUang() {
    var box = $('#dg-kpis'), rwEl = $('#dg-rw');
    if (!box) return;
    if (!UG.data) return;
    var R = ugHitung();
    box.innerHTML =
      ugKartu('Saldo Kas', mask(signedRp(R.saldo)), ugDelta(R.saldoPair, true, R.c), 'laporan.php', true) +
      ugKartu('Uang Masuk', mask(rpAbs(R.masuk[0])), ugDelta(R.masuk, true, R.c), 'laporan.php?filter=masuk') +
      ugKartu('Uang Keluar', mask(rpAbs(R.keluar[0])), ugDelta(R.keluar, false, R.c), 'laporan.php?filter=keluar');
    // Runway (sama dengan Laporan → Runway())
    var RW = R.rw, head = function (badge) { return '<div class="lk-rw__head"><h2 class="card__title">Runway kas</h2>' + (badge || '') + '</div>'; };
    if (RW.kosong) {
      rwEl.className = 'card lk-rw is-kosong';
      rwEl.innerHTML = head() + '<p class="lk-rw__empty"><span>Belum ada data kas</span>Catat uang masuk / keluar dulu di Laporan.</p>';
      return;
    }
    var ticks = '';
    for (var i = 1; i <= 12; i++) ticks += '<span>' + i + '</span>';
    rwEl.className = 'card lk-rw is-' + RW.status;
    rwEl.innerHTML = head('<span class="lk-rw__badge">' + RW.label + '</span>') +
      '<div class="lk-rw__row"><div class="lk-rw__left"><p class="lk-rw__big num">' + RW.angka + '<small>bulan</small></p></div>' +
      '<div class="lk-rw__right"><div class="lk-rw__bar" role="img" aria-label="Runway ' + esc(RW.angka) + ' dari 12 bulan"><i style="width:' +
      (Math.min(RW.bulan / 12, 1) * 100).toFixed(1) + '%"></i></div><div class="lk-rw__ticks num" aria-hidden="true">' + ticks + '</div></div></div>';
  }
  if ($('#dg-kpis')) {
    $('#dg-kpis').innerHTML = ['Saldo Kas', 'Uang Masuk', 'Uang Keluar'].map(function (l) {
      return '<article class="card kpi"><p class="kpi__label">' + l + '</p><p class="kpi__value num">—</p></article>';
    }).join('');
    $('#dg-kpis').addEventListener('click', function (e) {
      if (e.target.closest('[data-eye]')) {
        UG.show = !UG.show; renderUang();
        var b = $('#dg-kpis [data-eye]'); if (b) b.focus();
        return;
      }
      var k = e.target.closest('[data-href]');
      if (k) location.href = k.dataset.href;
    });
    MH.api('api/kas.php?tahun=' + new Date().getFullYear(), { timeout: 20000 }).then(function (d) { UG.data = d; renderUang(); })
      .catch(function (err) { $('#dg-kpis').innerHTML = '<p class="upc__empty">Keuangan gagal dimuat: ' + esc(err.message) + '</p>'; });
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

  /* ---------- KPI anak magang (api/dashboard.php?kpi_magang=YYYY-MM): skor per intern + 3 komponen ---------- */
  var KM_KOMP = [['kehadiran', 'Kehadiran'], ['tepat', 'Tepat waktu'], ['jurnal', 'Jurnal']];
  function kmPredikat(s) {
    return s >= 85 ? ['Sangat baik', 'is-top'] : s >= 70 ? ['Baik', ''] : s >= 50 ? ['Cukup', 'is-mid'] : ['Perlu perhatian', 'is-low'];
  }
  function kmPct(v) { return v === null || v === undefined ? '–' : (Math.round(v * 10) / 10).toString().replace('.', ',') + '%'; }
  function kmRinci(i) {
    var r = [i.hari + ' hari'];
    if (i.terlambat) r.push(i.terlambat + ' terlambat');
    if (i.job) r.push(i.job + ' ngejob');
    if (i.izin) r.push(i.izin + ' izin');
    if (i.sakit) r.push(i.sakit + ' sakit');
    if (i.alpa) r.push(i.alpa + ' alpa');
    r.push(i.jurnal_n + '/' + i.wajib + ' jurnal');
    return r.join(' · ');
  }
  function renderKpiMagang(d) {
    var box = $('#km-body');
    $('#km-rata').innerHTML = d.rata === null ? esc(d.bulan_label) :
      esc(d.bulan_label) + ' · rata-rata tim <strong class="num">' + d.rata + '</strong>';
    if (!d.items.length) { box.innerHTML = '<p class="pf-ok">Belum ada anak magang di bulan ini.</p>'; return; }
    box.innerHTML = '<ol class="km__list">' + d.items.map(function (i, n) {
      var p = i.skor === null ? ['Belum ada data', 'is-none'] : kmPredikat(i.skor);
      var bars = KM_KOMP.map(function (k) {
        var v = i[k[0]], w = v === null ? 0 : Math.max(0, Math.min(100, v));
        return '<div class="km__k"><span class="km__kl">' + k[1] + ' <small>' + d.bobot[k[0]] + '%</small></span>' +
          '<span class="km__bar" aria-hidden="true"><i style="width:' + w + '%"></i></span>' +
          '<strong class="km__kv num">' + kmPct(v) + '</strong></div>';
      }).join('');
      return '<li class="km__item ' + p[1] + '">' +
        '<div class="km__who"><span class="km__rank num">' + (i.skor === null ? '–' : n + 1) + '</span>' +
          '<span class="km__name"><strong>' + esc(i.name) + (i.aktif ? '' : ' <i class="km__off">selesai</i>') + '</strong>' +
          '<small>' + esc([i.divisi, i.hari ? kmRinci(i) : 'Belum ada hari terhitung'].filter(Boolean).join(' · ')) + '</small></span></div>' +
        '<div class="km__skor"><strong class="num">' + (i.skor === null ? '–' : i.skor) + '</strong><span>' + p[0] + '</span></div>' +
        '<div class="km__ks">' + bars + '</div></li>';
    }).join('') + '</ol>';
  }
  var kmBulan = $('#km-bulan'), kmReq = 0;
  function kmLoad() {
    var my = ++kmReq;
    $('#km-body').classList.add('is-loading');
    MH.api('api/dashboard.php?kpi_magang=' + encodeURIComponent(kmBulan.value), { timeout: 20000 }).then(function (d) {
      if (my === kmReq) renderKpiMagang(d);
    }).catch(function (err) {
      if (my === kmReq) $('#km-body').innerHTML = '<p class="upc__empty">KPI anak magang gagal dimuat: ' + esc(err.message) + '</p>';
    }).then(function () { if (my === kmReq) $('#km-body').classList.remove('is-loading'); });
  }
  if (kmBulan) {
    var now = new Date();
    kmBulan.value = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2);
    kmBulan.max = kmBulan.value;
    kmBulan.addEventListener('change', function () { if (/^\d{4}-\d{2}$/.test(kmBulan.value)) kmLoad(); });
    kmLoad();
  }

  /* ---------------- Mulai ---------------- */
  MH.api('api/dashboard.php').then(function (d) {
    renderAgenda(d); renderPerhatian(d); renderApproval(d);
  }).catch(function (err) {
    var box = $('#dash-error');
    box.innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
    box.hidden = false;
    $('#ag-list').innerHTML = '<p class="upc__empty">Gagal memuat.</p>';
    gagal('#pf-list'); gagal('#ap-list');
  });
})();
