/* =========================================================
   Halaman Laporan Keuangan — buku kas masuk/keluar + nota Drive.
   Komponen: KartuAngka · FormCatat · GrafikBulanan · RincianKategori · TabelBukuKas
   Data: api/kas.php (view kas_laporan, satu tahun per request). Ringkasan dihitung di sini.
   Ikut ter-update: penanda perubahan dicek berkala (admin lain menambah/mengubah catatan).
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var KATEGORI = (window.MH_DATA && MH_DATA.kas_kategori) || { masuk: [], keluar: [] };
  var ME = (window.MH_DATA && MH_DATA.me) || '';
  var MINUS = '−';
  var POLL_MS = 15000;

  var now = new Date();
  var S = {
    tahun: now.getFullYear(), bulan: now.getMonth() + 1,   // bulan 0 = semua bulan
    data: null, rows: [],                                  // rows = item + saldo berjalan, urut terlama dulu
    filter: 'semua', q: '', flashId: null,
    seq: 0, busy: false
  };

  // Tautan dari Ringkasan: laporan.php?tahun=2026&bulan=0&filter=tanpa
  (function () {
    var p = new URLSearchParams(location.search);
    var t = +p.get('tahun'), b = p.get('bulan'), f = p.get('filter');
    if (t >= 2000 && t <= 2100) S.tahun = t;
    if (b !== null && +b >= 0 && +b <= 12) S.bulan = +b;
    if (['semua', 'masuk', 'keluar', 'tanpa'].indexOf(f) !== -1) S.filter = f;
  })();

  /* ---------------- Format ---------------- */
  var rp = function (n) { return 'Rp ' + MH.num(Math.abs(n)); };
  var plus = function (n) { return '+ ' + rp(n); };
  var minus = function (n) { return MINUS + ' ' + rp(n); };
  var signed = function (n) { return n < 0 ? minus(n) : rp(n); };
  var bulanOf = function (tgl) { return +String(tgl).slice(5, 7); };
  var isAdj = function (r) { return r.sumber === 'penyesuaian'; };
  /** "2026-11-08 21:10:00" → "8 Nov 21.10" */
  function stamp(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    return m ? (+m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1] + ' ' + m[4] + '.' + m[5] : '';
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function periodeLabel() { return S.bulan ? MH.BULAN[S.bulan - 1] + ' ' + S.tahun : 'tahun ' + S.tahun; }
  var linkOk = function (u) { return /^https:\/\/(drive|docs)\.google\.com\/\S*$/.test(u) && u.length <= 500; };
  function ikon(path) { return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>'; }
  var I_EDIT = ikon('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>');

  /* ---------------- Data ---------------- */
  function load(opts) {
    opts = opts || {};
    var seq = ++S.seq;
    if (!opts.silent) skeleton();
    return MH.api('api/kas.php?tahun=' + S.tahun, { timeout: 20000 }).then(function (d) {
      if (seq !== S.seq) return;
      S.data = d;
      var saldo = d.saldo_awal;
      S.rows = d.items.map(function (r) {
        saldo += r.jenis === 'masuk' ? r.nominal : -r.nominal;
        return Object.assign({ sumber: 'manual' }, r, { saldo: saldo });
      });
      $('#lk-error').hidden = true;
      render();
    }, function (err) {
      if (seq !== S.seq) return;
      if (opts.silent && S.data) return;           // cek berkala gagal → tampilan lama tetap
      showError(err.message);
    });
  }

  function showError(msg) {
    var box = $('#lk-error');
    box.hidden = false;
    box.innerHTML = '<div class="card lk-errcard" role="alert">' + MH.icon('alert') +
      '<div><strong>Laporan gagal dimuat</strong><p>' + esc(msg) + ' Periksa koneksi internet lalu coba lagi.</p></div>' +
      '<button class="btn btn--secondary" type="button" id="lk-retry">' + MH.icon('retry') + 'Coba lagi</button></div>';
    $('#lk-content').hidden = true;
    $('#lk-retry').addEventListener('click', function () { load(); });
  }

  /** Penanda perubahan berubah → muat ulang tanpa skeleton */
  function poll() {
    if (document.hidden || S.busy || !S.data) return;
    MH.api('api/kas.php?stamp=1', { timeout: 10000 }).then(function (d) {
      if (S.data && d.stamp !== S.data.stamp) load({ silent: true });
    }, function () {});
  }

  /* ---------------- Ringkasan periode ---------------- */
  function hitung() {
    var awal = S.data.saldo_awal, masuk = 0, keluar = 0, adj = 0, nAdj = 0, nMasuk = 0, nKeluar = 0, nManual = 0, nota = 0, rows = [];
    S.rows.forEach(function (r) {
      var b = bulanOf(r.tanggal);
      if (S.bulan && b < S.bulan) { awal += r.jenis === 'masuk' ? r.nominal : -r.nominal; return; }
      if (S.bulan && b !== S.bulan) return;
      rows.push(r);
      // Penyesuaian saldo (patokan rekening): hanya menggeser saldo, bukan uang masuk/keluar
      if (isAdj(r)) { adj += r.jenis === 'masuk' ? r.nominal : -r.nominal; nAdj++; return; }
      if (r.jenis === 'masuk') { masuk += r.nominal; nMasuk++; }
      else {
        keluar += r.nominal; nKeluar++;
        if (r.sumber === 'manual') { nManual++; if (r.link_nota) nota++; }   // nota hanya untuk catatan manual
      }
    });
    return { rows: rows, awal: awal, masuk: masuk, keluar: keluar, nMasuk: nMasuk, nKeluar: nKeluar, nManual: nManual,
             nota: nota, adj: adj, nAdj: nAdj, saldo: awal + masuk - keluar + adj };
  }

  /* ---------------- Render ---------------- */
  function render() {
    $('#lk-content').hidden = false;
    $('#lk-content').setAttribute('aria-busy', 'false');
    periodeSelects();
    var R = hitung();
    KartuAngka(R);
    BannerNota(R);
    GrafikBulanan();
    RincianKategori(R.rows);
    Runway(R);
    BiayaTetap();
    TabelBukuKas(R.rows);
  }

  function skeleton() {
    $('#lk-content').hidden = false;
    $('#lk-content').setAttribute('aria-busy', 'true');
    var sk = function (w, h) { return '<span class="lk-skel" style="width:' + w + ';height:' + h + 'px"></span>'; };
    $('#lk-kpis').innerHTML = [0, 1, 2].map(function (i) {
      return '<article class="card kpi' + (i === 0 ? ' kpi--dark' : '') + '">' + sk('45%', 13) + sk('70%', 28) + sk('55%', 12) + '</article>';
    }).join('');
    $('#lk-warn').hidden = true;
    $('#lk-plot').innerHTML = '<div class="lk-skel lk-skel--chart"></div>';
    ['#lk-cat-out'].forEach(function (id) {
      $(id).innerHTML = [0, 1, 2].map(function () { return '<li>' + sk('60%', 13) + sk('100%', 8) + '</li>'; }).join('');
    });
    $('#lk-body').innerHTML = [0, 1, 2, 3, 4].map(function () {
      return '<tr>' + [70, 240, 90, 90, 100, 80, 60].map(function (w) { return '<td>' + sk(w + 'px', 14) + '</td>'; }).join('') + '</tr>';
    }).join('');
    $('#lk-foot').innerHTML = '';
  }

  function periodeSelects() {
    var years = (S.data.tahun_list || []).concat([now.getFullYear(), S.tahun]);
    years = years.filter(function (y, i) { return years.indexOf(y) === i; }).sort(function (a, b) { return b - a; });
    $('#lk-tahun').innerHTML = years.map(function (y) {
      return '<option value="' + y + '"' + (y === S.tahun ? ' selected' : '') + '>' + y + '</option>';
    }).join('');
    $('#lk-bulan').innerHTML = '<option value="0">Semua bulan ' + S.tahun + '</option>' + MH.BULAN.map(function (b, i) {
      return '<option value="' + (i + 1) + '"' + (i + 1 === S.bulan ? ' selected' : '') + '>' + b + '</option>';
    }).join('');
    if (!S.bulan) $('#lk-bulan').value = '0';
  }

  /* ---- KartuAngka ---- */
  function kartu(label, value, sub, cls) {
    return '<article class="card kpi' + (cls ? ' ' + cls : '') + '"><p class="kpi__label">' + label + '</p>' +
      '<p class="kpi__value num">' + value + '</p>' + sub + '</article>';
  }
  function KartuAngka(R) {
    $('#lk-kpis').innerHTML =
      kartu('Saldo Kas', esc(signed(R.saldo)), '<p class="kpi__sub">Saldo awal periode <span class="num">' + esc(signed(R.awal)) + '</span>' +
        (R.nAdj ? ' · disesuaikan <span class="num">' + esc(R.adj < 0 ? minus(R.adj) : plus(R.adj)) + '</span>' : '') + '</p>' +
        '<button class="lk-kpi-btn" type="button" data-patokan>Samakan dengan rekening</button>', 'kpi--dark') +
      kartu('Uang Masuk', esc(plus(R.masuk)), '<p class="kpi__sub num">' + R.nMasuk + ' catatan</p>') +
      kartu('Uang Keluar', esc(minus(R.keluar)), '<p class="kpi__sub num">' + R.nKeluar + ' catatan</p>');
  }

  /* ---- Banner nota belum ada ---- */
  function BannerNota(R) {
    var kurang = R.nManual - R.nota, box = $('#lk-warn');
    box.hidden = kurang <= 0;
    if (kurang <= 0) return;
    box.innerHTML = MH.icon('warn') +
      '<p><strong class="num">' + kurang + ' pengeluaran</strong> belum ada notanya — lampirkan link Drive supaya laporan lengkap.</p>' +
      '<button class="btn btn--secondary" type="button" id="lk-warn-show">Tampilkan</button>';
    $('#lk-warn-show').addEventListener('click', function () {
      setFilter('tanpa');
      $('#lk-tbl-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ---- GrafikBulanan: kurva 12 bulan (gaya "Laba vs Target"), biru = masuk, merah = keluar; klik = filter bulan ---- */
  /** Kurva halus monoton (Fritsch–Carlson) — sama dengan dashboard.js: tidak melendung melewati titik data */
  function smoothPath(pts) {
    var n = pts.length;
    if (!n) return '';
    if (n === 1) return 'M' + pts[0][0] + ',' + pts[0][1];
    var dx = [], dy = [], m = [], t = [], i;
    for (i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dy[i] / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
      var a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
      if (s > 9) { var k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
    for (i = 0; i < n - 1; i++) {
      var h = dx[i] / 3;
      d += 'C' + (pts[i][0] + h).toFixed(1) + ',' + (pts[i][1] + t[i] * h).toFixed(1) + ' ' +
           (pts[i + 1][0] - h).toFixed(1) + ',' + (pts[i + 1][1] - t[i + 1] * h).toFixed(1) + ' ' +
           pts[i + 1][0].toFixed(1) + ',' + pts[i + 1][1].toFixed(1);
    }
    return d;
  }
  function niceStep(max) {
    if (max <= 0) return 1000000;
    var raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  function axis(n) {
    if (!n) return '0';
    var f = function (v) { return v.toLocaleString('id-ID', { maximumFractionDigits: 1 }); };
    if (n >= 1e9) return f(n / 1e9) + ' M';
    if (n >= 1e6) return f(n / 1e6) + ' jt';
    if (n >= 1e3) return f(n / 1e3) + ' rb';
    return MH.num(n);
  }
  var bulanan = [];
  function GrafikBulanan() {
    bulanan = MH.BULAN.map(function () { return { masuk: 0, keluar: 0 }; });
    S.rows.forEach(function (r) { if (!isAdj(r)) bulanan[bulanOf(r.tanggal) - 1][r.jenis] += r.nominal; });
    var plot = $('#lk-plot');
    var W = Math.max(plot.clientWidth, 320), H = 240, L = 48, T = 10, B = 28, PH = H - T - B;
    var max = 0;
    bulanan.forEach(function (m) { max = Math.max(max, m.masuk, m.keluar); });
    var step = niceStep(max), top = Math.max(step * Math.ceil(max / step), step);
    var y = function (v) { return T + PH - v / top * PH; };
    var gw = (W - L) / 12, y0 = y(0);
    var cxOf = function (i) { return L + i * gw + gw / 2; };

    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Kurva arus kas per bulan ' + S.tahun + ': biru uang masuk, merah uang keluar">' +
      '<defs>' +
        '<linearGradient id="lk-fill-in" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" style="stop-color:var(--blue);stop-opacity:.35"/><stop offset="95%" style="stop-color:var(--blue);stop-opacity:.03"/></linearGradient>' +
        '<linearGradient id="lk-fill-out" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" style="stop-color:var(--red);stop-opacity:.3"/><stop offset="95%" style="stop-color:var(--red);stop-opacity:.03"/></linearGradient>' +
      '</defs>';
    for (var v = 0; v <= top + 1; v += step) {
      var gy = Math.round(y(v)) + .5;
      s += '<line class="chart__grid' + (v === 0 ? ' chart__grid--base' : '') + '" x1="' + L + '" x2="' + W + '" y1="' + gy + '" y2="' + gy + '"/>' +
        '<text class="chart__ytick" x="' + (L - 8) + '" y="' + gy + '" dy="0.32em" text-anchor="end">' + axis(v) + '</text>';
    }
    // Lapisan 1: pita per bulan (hover / klik filter) + label bulan
    bulanan.forEach(function (m, i) {
      var x = L + i * gw, sel = S.bulan === i + 1;
      s += '<g class="chart__month' + (sel ? ' is-selected' : '') + '" data-m="' + (i + 1) + '" tabindex="0" role="button" aria-pressed="' + sel + '"' +
        ' aria-label="' + esc(MH.BULAN[i] + ': masuk ' + rp(m.masuk) + ', keluar ' + rp(m.keluar)) + '">' +
        '<rect class="chart__band" x="' + (x + 2) + '" y="' + T + '" width="' + (gw - 4) + '" height="' + (PH + B - 4) + '" rx="8"/>' +
        '<text class="chart__xtick" x="' + cxOf(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + MH.BULAN_PENDEK[i] + '</text></g>';
    });
    // Lapisan 2: area + garis kurva (keluar di bawah, masuk di atas)
    var close = function (pts) { return 'L' + pts[pts.length - 1][0].toFixed(1) + ',' + y0.toFixed(1) + 'L' + pts[0][0].toFixed(1) + ',' + y0.toFixed(1) + 'Z'; };
    var ptsIn = bulanan.map(function (m, i) { return [cxOf(i), y(m.masuk)]; });
    var ptsOut = bulanan.map(function (m, i) { return [cxOf(i), y(m.keluar)]; });
    var dIn = smoothPath(ptsIn), dOut = smoothPath(ptsOut);
    s += '<path class="lk-area-out" d="' + dOut + close(ptsOut) + '"/><path class="lk-area-in" d="' + dIn + close(ptsIn) + '"/>' +
         '<path class="lk-stroke-out" d="' + dOut + '"/><path class="lk-stroke-in" d="' + dIn + '"/>';
    // Lapisan 3: titik per bulan (tampil saat hover / bulan terpilih)
    bulanan.forEach(function (m, i) {
      s += '<g class="lk-dots' + (S.bulan === i + 1 ? ' is-sel' : '') + '" data-dot="' + (i + 1) + '">' +
        '<circle class="lk-dot lk-dot--out" r="4" cx="' + cxOf(i).toFixed(1) + '" cy="' + ptsOut[i][1].toFixed(1) + '"/>' +
        '<circle class="lk-dot lk-dot--in" r="4" cx="' + cxOf(i).toFixed(1) + '" cy="' + ptsIn[i][1].toFixed(1) + '"/></g>';
    });
    plot.innerHTML = s + '</svg>';
  }
  function pilihBulan(m) {
    S.bulan = S.bulan === m ? 0 : m;
    render();
  }
  function tip(g) {
    var tipEl = $('#lk-tip');
    $$('.lk-dots.is-on', $('#lk-plot')).forEach(function (d) { d.classList.remove('is-on'); });
    if (!g) { tipEl.hidden = true; return; }
    var i = +g.getAttribute('data-m') - 1, m = bulanan[i];
    var dots = $('[data-dot="' + (i + 1) + '"]', $('#lk-plot'));
    if (dots) dots.classList.add('is-on');
    tipEl.innerHTML = '<strong>' + MH.BULAN[i] + ' ' + S.tahun + '</strong>' +
      '<span><i class="legend__dot legend__dot--in"></i>Masuk<b class="num">' + esc(rp(m.masuk)) + '</b></span>' +
      '<span><i class="legend__dot legend__dot--out"></i>Keluar<b class="num">' + esc(rp(m.keluar)) + '</b></span>' +
      '<span class="chart__tip-muted">Selisih<b class="num">' + esc(signed(m.masuk - m.keluar)) + '</b></span>';
    tipEl.hidden = false;
    var box = $('#lk-chart').getBoundingClientRect(), r = g.getBoundingClientRect();
    var left = r.left - box.left + r.width / 2 - tipEl.offsetWidth / 2;
    tipEl.style.left = Math.max(0, Math.min(left, box.width - tipEl.offsetWidth)) + 'px';
    tipEl.style.top = '0px';
  }

  /* ---- RincianKategori ---- */
  function bars(el, rows, jenis, kosong) {
    var by = {}, total = 0;
    rows.forEach(function (r) {
      if (r.jenis !== jenis || isAdj(r)) return;
      by[r.kategori] = (by[r.kategori] || 0) + r.nominal;
      total += r.nominal;
    });
    var list = Object.keys(by).map(function (k) { return [k, by[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    el.innerHTML = list.length ? list.map(function (x) {
      var p = x[1] / total * 100;
      return '<li><div class="lk-hbar__top"><span>' + esc(x[0]) + '</span><span class="num">' + esc(rp(x[1])) +
        ' <small>' + MH.pct(x[1], total, p < 1 ? 1 : 0) + '</small></span></div>' +
        '<div class="lk-hbar" aria-hidden="true"><i class="' + (jenis === 'keluar' ? 'is-out' : '') + '" style="width:' + p.toFixed(2) + '%"></i></div></li>';
    }).join('') : '<li class="lk-hbars__empty">' + kosong + ' ' + esc(periodeLabel()) + '.</li>';
  }
  function RincianKategori(rows) {
    bars($('#lk-cat-out'), rows, 'keluar', 'Belum ada pengeluaran di');
  }

  /* ---- Runway: berapa bulan saldo kas cukup = saldo akhir periode ÷ rata-rata pengeluaran 3 bulan terakhir ----
     Bulan acuan: bulan yang dipilih; "Semua bulan" → bulan ini (tahun berjalan) atau Desember (tahun lalu).
     Hanya bulan di tahun yang dimuat & tidak melewati bulan berjalan. */
  function Runway(R) {
    var el = $('#lk-rw');
    var nowY = now.getFullYear(), nowM = now.getMonth() + 1;
    var akhir = S.bulan || (S.tahun === nowY ? nowM : 12);
    if (S.tahun === nowY) akhir = Math.min(akhir, nowM);
    var mulai = Math.max(1, akhir - 2), nBulan = akhir - mulai + 1, keluar = 0;
    S.rows.forEach(function (r) {
      var b = bulanOf(r.tanggal);
      if (r.jenis === 'keluar' && !isAdj(r) && b >= mulai && b <= akhir) keluar += r.nominal;
    });
    var burn = keluar / nBulan, AMAN = 6;
    var acuan = MH.BULAN_PENDEK[mulai - 1] + (nBulan > 1 ? '–' + MH.BULAN_PENDEK[akhir - 1] : '') + ' ' + S.tahun;
    var bln = R.saldo <= 0 ? 0 : burn > 0 ? R.saldo / burn : null;
    var st = bln === null ? 'aman' : bln < 3 ? 'bahaya' : bln < AMAN ? 'waspada' : 'aman';
    var badge = { bahaya: 'KRITIS', waspada: 'WASPADA', aman: 'AMAN' }[st];
    var head = '<div class="lk-rw__head"><h2 class="card__title" id="lk-rw-title">Runway Kas</h2>' +
      '<span class="lk-rw__badge">' + (st === 'aman' ? '' : MH.icon('warn')) + badge + '</span></div>';

    if (bln === null) {
      el.className = 'card lk-rw fbu is-aman';
      el.innerHTML = head + '<p class="lk-rw__big num">—</p><p class="lk-rw__msg">Belum ada pengeluaran ' + esc(acuan) + ' untuk dihitung.</p>';
      return;
    }

    var hari = Math.max(0, Math.round(bln * 30.4));
    var habis = new Date(S.tahun, akhir - 1 + Math.floor(bln), 1);
    var habisLbl = MH.BULAN[habis.getMonth()] + ' ' + habis.getFullYear();
    var angka = bln >= 10 ? String(Math.round(bln)) : bln.toFixed(1).replace('.', ',');
    var msg = bln <= 0 ? 'Kas sudah habis. Setiap pengeluaran sekarang menambah minus.'
      : st === 'bahaya' ? 'Kas habis ± ' + habisLbl + ' kalau tidak ada pemasukan baru. Kejar tagihan & job sekarang!'
      : st === 'waspada' ? 'Kas habis ± ' + habisLbl + ' tanpa pemasukan baru. Belum aman, cari job tambahan.'
      : 'Kas cukup sampai ± ' + habisLbl + ' tanpa pemasukan baru. Pertahankan.';

    // Bar "bahan bakar" 12 bulan ke depan: terisi = bulan yang masih tertutup kas, sisanya kosong (garis merah)
    var seg = '';
    for (var i = 0; i < 12; i++) {
      var isi = Math.max(0, Math.min(1, bln - i));
      var m = new Date(S.tahun, akhir + i, 1);
      seg += '<span class="lk-rw__seg' + (isi <= 0 ? ' is-kosong' : '') + (i + 1 === AMAN ? ' is-target' : '') + '" title="' +
        esc(MH.BULAN[m.getMonth()] + ' ' + m.getFullYear()) + '"><i style="width:' + (isi * 100).toFixed(0) + '%"></i>' +
        '<small>' + esc(MH.BULAN_PENDEK[m.getMonth()]) + '</small></span>';
    }
    var kurang = Math.max(0, Math.round(AMAN * burn - R.saldo));

    el.className = 'card lk-rw fbu is-' + st;
    el.innerHTML = head +
      '<div class="lk-rw__hero"><p class="lk-rw__big num">' + angka + '<small>bulan</small></p>' +
        '<p class="lk-rw__days"><strong class="num">' + MH.num(hari) + '</strong> hari lagi</p></div>' +
      '<p class="lk-rw__msg">' + esc(msg) + '</p>' +
      '<div class="lk-rw__fuel" role="img" aria-label="Kas menutup ' + esc(angka) + ' dari 12 bulan ke depan">' + seg + '</div>' +
      '<p class="lk-rw__legend"><span>Target aman: ' + AMAN + ' bulan</span>' +
        (kurang > 0 ? '<span class="lk-rw__kurang">Kurang <strong class="num">' + esc(rp(kurang)) + '</strong> untuk aman</span>'
                    : '<span>Sudah di atas target aman</span>') + '</p>' +
      '<dl class="lk-rw__stats">' +
        '<div><dt>Uang terbakar / bulan</dt><dd class="num">' + esc(rp(Math.round(burn))) + '</dd><small>rata-rata ' + esc(acuan) + '</small></div>' +
        '<div><dt>Saldo kas</dt><dd class="num">' + esc(signed(R.saldo)) + '</dd><small>akhir ' + esc(periodeLabel()) + '</small></div>' +
      '</dl>';
  }

  /* ---- TabelBukuKas ---- */
  function cocok(r, q) {
    if (!q) return true;
    return [r.keterangan, r.kategori, r.no_invoice, r.dicatat_nama, r.diubah_nama].some(function (v) {
      return v && String(v).toLowerCase().indexOf(q) !== -1;
    });
  }
  var FILTER = {
    semua: function () { return true; },
    masuk: function (r) { return r.jenis === 'masuk' && !isAdj(r); },
    keluar: function (r) { return r.jenis === 'keluar' && !isAdj(r); },
    tanpa: function (r) { return r.jenis === 'keluar' && r.sumber === 'manual' && !r.link_nota; }
  };

  /** Baris otomatis (Transaksi / Biaya tetap): hanya-baca, diubah di sumbernya */
  function barisAuto(r) {
    var tx = r.sumber === 'transaksi', where = tx ? 'halaman Transaksi' : 'kartu Biaya Tetap Bulanan';
    var link = tx
      ? '<a class="lk-nota-link" href="transaksi.php?inv=' + encodeURIComponent(r.no_invoice) + '">' + MH.icon('doc') + 'Buka transaksi</a>'
      : '<button class="lk-nota-link lk-linkbtn" type="button" data-bt-go>' + MH.icon('cal') + 'Biaya tetap</button>';
    var meta = tx ? 'Otomatis dari Transaksi · ' + (r.jenis === 'masuk' ? 'revenue' : 'operasional') : 'Biaya tetap bulanan · otomatis';
    return '<tr class="lk-auto">' +
      '<td class="nw num">' + esc(MH.date(r.tanggal)) + '</td>' +
      '<td class="lk-ket"><strong>' + esc(r.keterangan) + '</strong>' +
        '<span class="lk-tags"><span class="badge">' + esc(r.kategori) + '</span>' +
        (r.no_invoice ? '<span class="badge badge--muted num">' + esc(r.no_invoice) + '</span>' : '') + '</span>' +
        '<small class="lk-meta">' + meta + '</small></td>' +
      '<td class="r">' + (r.jenis === 'masuk' ? esc(plus(r.nominal)) : '') + '</td>' +
      '<td class="r">' + (r.jenis === 'keluar' ? esc(minus(r.nominal)) : '') + '</td>' +
      '<td class="r lk-saldo">' + esc(signed(r.saldo)) + '</td>' +
      '<td class="nw">' + link + '</td>' +
      '<td class="lk-aksi"><span class="lk-lock" title="Ubah lewat ' + where + '">' + MH.icon('lock') +
        '<span class="sr-only">Ubah lewat ' + where + '</span></span></td></tr>';
  }

  /** Baris patokan saldo: saldo disamakan dengan rekening — transaksi sebelumnya tetap ada */
  function barisPatokan(r) {
    var meta = 'Patokan saldo · dibuat ' + esc(r.dicatat_nama || '—') + ' · ' + esc(stamp(r.dicatat_at));
    var nilai = r.nominal ? (r.jenis === 'masuk' ? plus(r.nominal) : minus(r.nominal)) : rp(0);
    return '<tr class="lk-auto lk-adj">' +
      '<td class="nw num">' + esc(MH.date(r.tanggal)) + '</td>' +
      '<td class="lk-ket"><strong>' + esc(r.keterangan) + '</strong>' +
        '<span class="lk-tags"><span class="badge">Penyesuaian Saldo</span>' +
        '<span class="badge badge--muted num">Saldo rekening ' + esc(signed(r.saldo)) + '</span></span>' +
        '<small class="lk-meta">' + meta + ' · bukan uang masuk/keluar</small></td>' +
      '<td class="r lk-adj__val" colspan="2">' + esc(nilai) + '</td>' +
      '<td class="r lk-saldo">' + esc(signed(r.saldo)) + '</td>' +
      '<td class="nw"></td>' +
      '<td class="lk-aksi"><span class="lk-acts"><button class="btn-icon" type="button" data-pk-del="' + esc(String(r.id).slice(3)) + '"' +
        ' aria-label="Batalkan patokan saldo" title="Batalkan patokan">' + MH.icon('trash') + '</button></span></td></tr>';
  }

  function baris(r) {
    if (isAdj(r)) return barisPatokan(r);
    if (r.sumber !== 'manual') return barisAuto(r);
    var meta = 'Dicatat ' + esc(r.dicatat_nama || '—') + ' · ' + esc(stamp(r.dicatat_at));
    if (r.diubah_at) meta += ' <span class="lk-edited">· diubah ' + esc(r.diubah_nama || '—') + ' · ' + esc(stamp(r.diubah_at)) + '</span>';
    var nota = r.link_nota
      ? '<a class="lk-nota-link" href="' + esc(r.link_nota) + '" target="_blank" rel="noopener noreferrer">' + MH.icon('ext') + 'Lihat nota</a>'
      : '<button class="btn btn--dashed lk-btn-s' + (r.jenis === 'keluar' ? ' lk-attach--warn' : '') + '" type="button" data-attach="' + r.id + '">+ Lampirkan</button>';
    var aksi = '<span class="lk-acts"><button class="btn-icon" type="button" data-edit="' + r.id + '" aria-label="Ubah catatan" title="Ubah">' + I_EDIT + '</button>' +
        '<button class="btn-icon" type="button" data-del="' + r.id + '" aria-label="Hapus catatan" title="Hapus">' + MH.icon('trash') + '</button></span>';
    return '<tr data-id="' + r.id + '"' + (S.flashId === r.id ? ' class="is-flash"' : '') + '>' +
      '<td class="nw num">' + esc(MH.date(r.tanggal)) + '</td>' +
      '<td class="lk-ket"><strong>' + esc(r.keterangan) + '</strong>' +
        '<span class="lk-tags"><span class="badge">' + esc(r.kategori) + '</span>' +
        (r.no_invoice ? '<span class="badge badge--muted num">' + esc(r.no_invoice) + '</span>' : '') + '</span>' +
        '<small class="lk-meta">' + meta + '</small></td>' +
      '<td class="r">' + (r.jenis === 'masuk' ? esc(plus(r.nominal)) : '') + '</td>' +
      '<td class="r">' + (r.jenis === 'keluar' ? esc(minus(r.nominal)) : '') + '</td>' +
      '<td class="r lk-saldo">' + esc(signed(r.saldo)) + '</td>' +
      '<td class="nw">' + nota + '</td>' +
      '<td class="lk-aksi">' + aksi + '</td></tr>';
  }

  function TabelBukuKas(rows) {
    var q = S.q.trim().toLowerCase();
    var cari = rows.filter(function (r) { return cocok(r, q); });
    $$('#lk-filter [data-filter]').forEach(function (b) {
      var f = b.getAttribute('data-filter'), on = f === S.filter;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
      b.querySelector('small').textContent = cari.filter(FILTER[f]).length;
    });
    var list = cari.filter(FILTER[S.filter]).reverse();   // terbaru di atas
    if (!list.length) {
      var jenis = S.filter === 'masuk' ? 'masuk' : 'keluar';
      $('#lk-body').innerHTML = '<tr><td colspan="7"><div class="lk-empty">' + ikon('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>') +
        '<p>Belum ada catatan di sini</p>' +
        (q || S.filter !== 'semua' ? '<small>Coba ubah filter atau kata kunci pencarian.</small>' : '<small>' + esc(periodeLabel()[0].toUpperCase() + periodeLabel().slice(1)) + ' masih kosong.</small>') +
        '<button class="btn btn--primary" type="button" data-catat="' + jenis + '">Catat sekarang</button></div></td></tr>';
      $('#lk-foot').innerHTML = '';
      return;
    }
    var masuk = 0, keluar = 0;
    list.forEach(function (r) { if (isAdj(r)) return; if (r.jenis === 'masuk') masuk += r.nominal; else keluar += r.nominal; });
    $('#lk-body').innerHTML = list.map(baris).join('');
    $('#lk-foot').innerHTML = '<tr><td colspan="2">Total · <span class="num">' + list.length + '</span> catatan</td>' +
      '<td class="r">' + esc(plus(masuk)) + '</td><td class="r">' + esc(minus(keluar)) + '</td>' +
      '<td class="r" title="Masuk dikurangi keluar">' + esc(signed(masuk - keluar)) + '</td><td colspan="2"></td></tr>';
  }

  function setFilter(f) {
    S.filter = f;
    if (S.data) TabelBukuKas(hitung().rows);
  }

  /* ---------------- FormCatat ---------------- */
  var F = { mode: 'baru', id: null, jenis: 'keluar' };
  var card = $('#lk-form-card'), form = $('#lk-form');
  var el = {
    nominal: $('#lk-nominal'), tanggal: $('#lk-tanggal'), kategori: $('#lk-kategori'),
    no_invoice: $('#lk-invoice'), keterangan: $('#lk-ket'), link_nota: $('#lk-link')
  };
  MH.moneyInput(el.nominal);

  function setJenis(j) {
    F.jenis = j;
    $$('[data-jenis]', form).forEach(function (b) {
      var on = b.getAttribute('data-jenis') === j;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    $('#lk-hint').hidden = j !== 'masuk';
    var cur = el.kategori.value;
    el.kategori.innerHTML = KATEGORI[j].map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('');
    if (KATEGORI[j].indexOf(cur) !== -1) el.kategori.value = cur;
    if (F.mode === 'baru') $('#lk-form-title').textContent = j === 'masuk' ? 'Catat uang masuk' : 'Catat uang keluar';
  }

  function cekNota() {
    var v = el.link_nota.value.trim(), a = $('#lk-cek');
    a.hidden = !linkOk(v);
    if (!a.hidden) a.href = v;
  }

  function clearErrors() {
    $$('[data-err]', form).forEach(function (b) { b.innerHTML = ''; });
    $$('.is-invalid', form).forEach(function (i) { i.classList.remove('is-invalid'); });
    $('#lk-form-error').innerHTML = '';
  }

  function openForm(jenis, item, focusLink) {
    clearErrors();
    F.mode = item ? 'ubah' : 'baru';
    F.id = item ? item.id : null;
    form.reset();
    el.kategori.innerHTML = '';
    if (item) {
      setJenis(item.jenis);
      MH.setMoney(el.nominal, item.nominal);
      el.tanggal.value = item.tanggal;
      el.kategori.value = item.kategori;
      el.no_invoice.value = item.no_invoice || '';
      el.keterangan.value = item.keterangan;
      el.link_nota.value = item.link_nota || '';
      $('#lk-form-title').textContent = 'Ubah catatan';
    } else {
      setJenis(jenis);
      el.tanggal.value = today();
    }
    $('#lk-by').textContent = (item ? 'Diubah oleh ' : 'Dicatat oleh ') + ME;
    cekNota();
    card.hidden = false;
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    var target = focusLink ? el.link_nota : el.nominal;
    setTimeout(function () { target.focus({ preventScroll: true }); }, 50);
  }
  function closeForm() { card.hidden = true; F.id = null; }

  function validasi() {
    var d = {
      jenis: F.jenis, nominal: MH.parseRupiah(el.nominal.value), tanggal: el.tanggal.value,
      kategori: el.kategori.value, no_invoice: el.no_invoice.value.trim(),
      keterangan: el.keterangan.value.trim(), link_nota: el.link_nota.value.trim()
    };
    var errs = {};
    if (d.nominal <= 0) errs.nominal = 'Nominal harus lebih dari Rp 0.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.tanggal)) errs.tanggal = 'Tanggal wajib diisi.';
    if (!d.keterangan) errs.keterangan = 'Keterangan wajib diisi.';
    if (d.link_nota && !linkOk(d.link_nota)) errs.link_nota = 'Link nota harus diawali https://drive.google.com/ atau https://docs.google.com/.';
    var first = null;
    Object.keys(errs).forEach(function (k) {
      $('[data-err="' + k + '"]', form).innerHTML = MH.errorHtml(errs[k]);
      el[k].classList.add('is-invalid');
      if (!first) first = el[k];
    });
    if (first) { first.focus(); return null; }
    return d;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors();
    var d = validasi();
    if (!d) return;
    var btn = $('#lk-simpan');
    btn.classList.add('is-loading'); btn.disabled = true; S.busy = true;
    var ubah = F.mode === 'ubah';
    if (ubah) d.id = F.id;
    MH.api('api/kas.php', { method: ubah ? 'PUT' : 'POST', body: d, timeout: 20000 }).then(function (res) {
      var it = res.item;
      closeForm();
      var teks = ubah ? 'Perubahan catatan ' + rp(it.nominal) + ' disimpan'
        : (it.jenis === 'keluar' ? 'Pengeluaran ' : 'Pemasukan ') + rp(it.nominal) + ' tercatat' +
          (it.jenis === 'keluar' ? (it.link_nota ? ' dengan nota' : ' tanpa nota') : '');
      toast(teks);
      // Periode pindah ke bulan catatan itu
      var y = +it.tanggal.slice(0, 4), yearChanged = y !== S.tahun;
      S.tahun = y; S.bulan = bulanOf(it.tanggal);
      if (!ubah) S.filter = 'semua';
      S.q = ''; $('#lk-cari').value = '';
      S.flashId = it.id;
      setTimeout(function () { S.flashId = null; }, 2500);
      return load({ silent: !yearChanged });
    }, function (err) {
      $('#lk-form-error').innerHTML = MH.errorHtml(err.message);
    }).then(function () {
      btn.classList.remove('is-loading'); btn.disabled = false; S.busy = false;
    });
  });

  $$('[data-jenis]', form).forEach(function (b) {
    b.addEventListener('click', function () { setJenis(b.getAttribute('data-jenis')); });
  });
  $('#lk-batal').addEventListener('click', closeForm);
  el.link_nota.addEventListener('input', cekNota);
  Object.keys(el).forEach(function (k) {
    el[k].addEventListener('input', function () {
      if (!el[k].classList.contains('is-invalid')) return;
      el[k].classList.remove('is-invalid');
      var box = $('[data-err="' + k + '"]', form);
      if (box) box.innerHTML = '';
    });
  });
  form.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeForm(); });

  /* ---------------- BiayaTetap (otomatis jadi pengeluaran tiap bulan) ---------------- */
  var BT = { id: null };
  var bt = {
    form: $('#lk-bt-form'), nama: $('#bt-nama'), kategori: $('#bt-kategori'), nominal: $('#bt-nominal'),
    tanggal: $('#bt-tanggal'), mulai: $('#bt-mulai')
  };
  MH.moneyInput(bt.nominal);
  bt.kategori.innerHTML = KATEGORI.keluar.map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('');
  function ymNow() { return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0'); }
  function ymLabel(ym) { return MH.BULAN_PENDEK[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4); }
  function btItems() { return (S.data && S.data.biaya_tetap) || []; }

  function BiayaTetap() {
    var items = btItems(), ini = ymNow(), total = 0, nJalan = 0, nanti = 0;
    items.forEach(function (b) { if (b.mulai <= ini) { total += b.nominal; nJalan++; } else nanti += b.nominal; });
    $('#lk-bt-sub').textContent = items.length
      ? 'Total ' + rp(total) + ' per bulan · otomatis tercatat sebagai pengeluaran'
      : 'Otomatis tercatat sebagai pengeluaran setiap bulan';
    $('#lk-bt-list').innerHTML = items.length ? items.map(function (b) {
      var info = [b.kategori, 'tiap tgl ' + b.tanggal,
        b.mulai > ini ? 'mulai ' + ymLabel(b.mulai) : 'sejak ' + ymLabel(b.mulai)];
      if (b.selesai) info.push('berhenti setelah ' + ymLabel(b.selesai));
      var acts = '<span class="lk-acts"><button class="btn-icon" type="button" data-bt-edit="' + b.id + '" aria-label="Ubah ' + esc(b.nama) + '" title="Ubah">' + I_EDIT + '</button>' +
          (b.selesai ? '' : '<button class="btn-icon" type="button" data-bt-stop="' + b.id + '" aria-label="Hentikan ' + esc(b.nama) + '" title="Hentikan">' + MH.icon('x') + '</button>') +
          '</span>';
      return '<li class="lk-bt-item">' +
        '<div class="lk-bt-item__main"><strong>' + esc(b.nama) + '</strong><small>' + esc(info.join(' · ')) + '</small></div>' +
        '<strong class="lk-bt-item__amt num">' + esc(rp(b.nominal)) + '<small> / bulan</small></strong>' + acts + '</li>';
    }).join('') +
      // Baris total: biaya yang sudah berjalan bulan ini (yang baru mulai nanti disebut terpisah)
      '<li class="lk-bt-item lk-bt-total">' +
        '<div class="lk-bt-item__main"><strong>Total per bulan</strong><small class="num">' + nJalan + ' biaya berjalan' +
          (nanti ? ' · + ' + esc(rp(nanti)) + ' belum berjalan (mulai nanti)' : '') + '</small></div>' +
        '<strong class="lk-bt-item__amt num">' + esc(rp(total)) + '<small> / bulan</small></strong>' +
        '<span class="lk-bt-total__pad" aria-hidden="true"></span></li>'
      : '<li class="lk-bt-empty">Belum ada biaya tetap. Tambahkan sewa kantor, internet, listrik, dll — otomatis tercatat tiap bulan.</li>';
  }

  function btOpen(b) {
    BT.id = b ? b.id : null;
    $('#bt-error').innerHTML = '';
    bt.nama.value = b ? b.nama : '';
    bt.kategori.value = b ? b.kategori : 'Operasional Kantor';
    MH.setMoney(bt.nominal, b ? b.nominal : 0);
    bt.tanggal.value = b ? b.tanggal : 1;
    bt.mulai.value = b ? b.mulai : ymNow();
    var jalan = !!b && b.mulai < ymNow();     // sudah berjalan → perubahan berlaku mulai bulan ini
    bt.mulai.disabled = jalan;
    $('#bt-note').hidden = !jalan;
    bt.form.hidden = false;
    BiayaTetap();
    setTimeout(function () { bt.nama.focus(); }, 30);
  }
  function btClose() { bt.form.hidden = true; BT.id = null; }

  bt.form.addEventListener('submit', function (e) {
    e.preventDefault();
    var d = {
      nama: bt.nama.value.trim(), kategori: bt.kategori.value, nominal: MH.parseRupiah(bt.nominal.value),
      tanggal: +bt.tanggal.value, mulai: bt.mulai.value
    };
    var err = !d.nama ? ['Nama biaya wajib diisi.', bt.nama]
      : d.nominal <= 0 ? ['Nominal harus lebih dari Rp 0.', bt.nominal]
      : !(d.tanggal >= 1 && d.tanggal <= 28 && d.tanggal % 1 === 0) ? ['Tanggal tiap bulan harus 1–28.', bt.tanggal]
      : !/^\d{4}-\d{2}$/.test(d.mulai) ? ['Bulan mulai wajib diisi.', bt.mulai] : null;
    if (err) { $('#bt-error').innerHTML = MH.errorHtml(err[0]); err[1].focus(); return; }
    if (BT.id) d.id = BT.id;
    var btn = $('#bt-simpan');
    btn.classList.add('is-loading'); btn.disabled = true; S.busy = true;
    MH.api('api/biayatetap.php', { method: BT.id ? 'PUT' : 'POST', body: d, timeout: 20000 }).then(function () {
      toast('Biaya tetap ' + d.nama + ' ' + rp(d.nominal) + '/bulan disimpan');
      btClose();
      return load({ silent: true });
    }, function (er) {
      $('#bt-error').innerHTML = MH.errorHtml(er.message);
    }).then(function () { btn.classList.remove('is-loading'); btn.disabled = false; S.busy = false; });
  });
  $('#lk-bt-add').addEventListener('click', function () { btOpen(null); });
  $('#bt-batal').addEventListener('click', btClose);
  bt.form.addEventListener('keydown', function (e) { if (e.key === 'Escape') btClose(); });

  $('#lk-bt').addEventListener('click', function (e) {
    var t = e.target.closest('[data-bt-edit],[data-bt-stop]');
    if (!t) return;
    var find = function (id) { return btItems().filter(function (b) { return b.id === +id; })[0]; };
    if (t.hasAttribute('data-bt-edit')) { var b = find(t.getAttribute('data-bt-edit')); if (b) btOpen(b); return; }
    var id = +t.getAttribute('data-bt-stop'), item = find(id);
    if (!item) return;
    var belum = item.mulai > ymNow();   // belum pernah berjalan → dihapus; sudah berjalan → berhenti setelah bulan ini
    MH.confirmDelete({
      window: belum ? 'Hapus Biaya Tetap' : 'Hentikan Biaya Tetap',
      title: (belum ? 'Hapus ' : 'Hentikan ') + item.nama + '?',
      meta: [item.kategori, rp(item.nominal) + ' / bulan', 'tiap tgl ' + item.tanggal],
      desc: belum ? 'Biaya yang belum berjalan ini akan dihapus.'
        : 'Berhenti setelah ' + ymLabel(ymNow()) + '. Bulan ini dan sebelumnya tetap tercatat.',
      confirm: belum ? 'Hapus' : 'Hentikan',
      toast: belum ? 'Biaya tetap dihapus' : 'Biaya tetap berhenti setelah ' + ymLabel(ymNow()),
      action: function (pin) {
        S.busy = true;
        return MH.api('api/biayatetap.php?id=' + id, { method: 'DELETE', body: { pin: pin }, timeout: 20000 })
          .then(function (d) { S.busy = false; return d; }, function (er) { S.busy = false; throw er; });
      },
      done: function () {
        if (BT.id === id) btClose();
        load({ silent: true });
      }
    });
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-bt-go]')) $('#lk-bt').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---------------- Toast ---------------- */
  var toastTimer;
  function toast(msg) {
    var t = $('#lk-toast');
    t.textContent = msg;
    t.classList.add('is-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-in'); }, 3500);
  }

  /* ---------------- Patokan saldo: samakan saldo kas dengan rekening ----------------
     Saldo di akhir tanggal X = saldo rekening; buku kas menambah baris penyesuaian, catatan lama tidak berubah. */
  var pk = { dlg: $('#lk-pk'), form: $('#lk-pk-form') };
  if (pk.form) MH.moneyInput($('#pk-saldo'));
  function saldoSampai(tgl) {
    // Saldo buku kas di akhir tanggal tgl (hanya dari data tahun yang dimuat)
    var s = S.data ? S.data.saldo_awal : 0;
    S.rows.forEach(function (r) { if (r.tanggal <= tgl && !(isAdj(r) && r.tanggal === tgl)) s = r.saldo; });   // patokan lama di tanggal ini akan diganti
    return s;
  }
  function pkInfo() {
    var tgl = $('#pk-tanggal').value, box = $('#pk-info');
    if (!tgl || String(tgl).slice(0, 4) !== String(S.tahun)) { box.textContent = ''; return; }
    var now = saldoSampai(tgl), target = MH.parseRupiah($('#pk-saldo').value) * ($('#pk-minus').checked ? -1 : 1);
    var d = target - now;
    box.innerHTML = 'Saldo buku kas akhir ' + esc(MH.date(tgl)) + ': <strong class="num">' + esc(signed(now)) + '</strong> → ' +
      '<strong class="num">' + esc(signed(target)) + '</strong>' +
      (d ? ' (penyesuaian <span class="num">' + esc(d < 0 ? minus(d) : plus(d)) + '</span>)' : '');
  }
  function openPatokan() {
    if (!pk.dlg) return;
    $('#pk-tanggal').value = today();
    $('#pk-saldo').value = '0';
    $('#pk-minus').checked = false;
    $('#pk-ket').value = '';
    $('#pk-error').innerHTML = '';
    pkInfo();
    MH.openModal(pk.dlg);
  }
  if (pk.form) {
    ['#pk-tanggal', '#pk-saldo', '#pk-minus'].forEach(function (q) { $(q).addEventListener('input', pkInfo); $(q).addEventListener('change', pkInfo); });
    $$('[data-close]', pk.dlg).forEach(function (b) { b.addEventListener('click', function () { MH.closeModal(pk.dlg); }); });
    pk.form.addEventListener('submit', function (e) {
      e.preventDefault();
      var tgl = $('#pk-tanggal').value, raw = $('#pk-saldo').value.trim();
      if (!tgl) { $('#pk-error').innerHTML = MH.errorHtml('Tanggal wajib diisi.'); return; }
      if (raw === '') { $('#pk-error').innerHTML = MH.errorHtml('Saldo rekening wajib diisi (boleh 0).'); return; }
      var saldo = MH.parseRupiah(raw) * ($('#pk-minus').checked ? -1 : 1);
      var body = { tanggal: tgl, saldo: String(saldo), keterangan: $('#pk-ket').value.trim() };
      MH.closeModal(pk.dlg);
      MH.confirmDelete({
        window: 'Patokan Saldo',
        title: 'Samakan saldo kas jadi ' + signed(saldo) + '?',
        meta: ['Akhir ' + MH.date(tgl)],
        desc: 'Semua transaksi & catatan lama tetap ada. Buku kas menambah satu baris penyesuaian supaya saldo di akhir tanggal ini = saldo rekening.',
        confirm: 'Simpan patokan',
        toast: 'Saldo kas disamakan dengan rekening',
        action: function (pin) {
          S.busy = true;
          return MH.api('api/kas.php?aksi=patokan', { method: 'POST', body: Object.assign({ pin: pin }, body), timeout: 20000 })
            .then(function (d) { S.busy = false; return d; }, function (er) { S.busy = false; throw er; });
        },
        done: function () { load({ silent: true }); }
      });
    });
  }
  function hapusPatokan(id) {
    var r = S.rows.filter(function (x) { return x.id === 'pk-' + id; })[0];
    MH.confirmDelete({
      window: 'Batalkan Patokan',
      title: 'Batalkan patokan saldo?',
      meta: r ? [MH.date(r.tanggal), 'Saldo rekening ' + signed(r.saldo)] : [],
      desc: 'Baris penyesuaian dihapus dan saldo kas kembali dihitung dari semua catatan.',
      confirm: 'Batalkan patokan',
      toast: 'Patokan saldo dibatalkan',
      action: function (pin) {
        S.busy = true;
        return MH.api('api/kas.php?patokan=' + encodeURIComponent(id), { method: 'DELETE', body: { pin: pin }, timeout: 20000 })
          .then(function (d) { S.busy = false; return d; }, function (er) { S.busy = false; throw er; });
      },
      done: function () { load({ silent: true }); }
    });
  }

  /* ---------------- Event ---------------- */
  function byId(id) { id = +id; return S.rows.filter(function (r) { return r.sumber === 'manual' && r.id === id; })[0]; }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-catat],[data-edit],[data-attach],[data-del],[data-filter],[data-patokan],[data-pk-del]');
    if (!t) return;
    if (t.hasAttribute('data-patokan')) { openPatokan(); return; }
    if (t.hasAttribute('data-pk-del')) { hapusPatokan(t.getAttribute('data-pk-del')); return; }
    if (t.hasAttribute('data-catat')) { openForm(t.getAttribute('data-catat')); return; }
    if (t.hasAttribute('data-filter')) { setFilter(t.getAttribute('data-filter')); return; }
    if (t.hasAttribute('data-edit') || t.hasAttribute('data-attach')) {
      var it = byId(t.getAttribute('data-edit') || t.getAttribute('data-attach'));
      if (it) openForm(it.jenis, it, t.hasAttribute('data-attach'));
      return;
    }
    if (t.hasAttribute('data-del')) {
      var r = byId(t.getAttribute('data-del'));
      if (!r) return;
      MH.confirmDelete({
        window: 'Hapus Catatan',
        name: r.keterangan,
        meta: [MH.date(r.tanggal), r.kategori, (r.jenis === 'masuk' ? 'Masuk ' : 'Keluar ') + rp(r.nominal)],
        desc: 'Catatan ini akan dihapus dari buku kas dan saldo dihitung ulang.',
        toast: 'Catatan dihapus',
        action: function (pin) {
          S.busy = true;
          return MH.api('api/kas.php?id=' + r.id, { method: 'DELETE', body: { pin: pin }, timeout: 20000 })
            .then(function (d) { S.busy = false; return d; }, function (er) { S.busy = false; throw er; });
        },
        done: function () {
          if (F.id === r.id) closeForm();
          load({ silent: true });
        }
      });
    }
  });

  var plot = $('#lk-plot');
  plot.addEventListener('click', function (e) {
    var g = e.target.closest('.chart__month');
    if (g) pilihBulan(+g.getAttribute('data-m'));
  });
  plot.addEventListener('keydown', function (e) {
    var g = e.target.closest('.chart__month');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pilihBulan(+g.getAttribute('data-m')); }
  });
  plot.addEventListener('mouseover', function (e) { tip(e.target.closest('.chart__month')); });
  plot.addEventListener('mouseleave', function () { tip(null); });
  plot.addEventListener('focusin', function (e) { tip(e.target.closest('.chart__month')); });
  plot.addEventListener('focusout', function () { tip(null); });

  $('#lk-bulan').addEventListener('change', function () {
    S.bulan = +this.value;
    render();
  });
  $('#lk-tahun').addEventListener('change', function () {
    S.tahun = +this.value;
    load();
  });
  $('#lk-cari').addEventListener('input', MH.debounce(function () {
    S.q = $('#lk-cari').value;
    if (S.data) TabelBukuKas(hitung().rows);
  }, 150));

  window.addEventListener('resize', MH.debounce(function () { if (S.data) GrafikBulanan(); }, 150));
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  setInterval(poll, POLL_MS);

  load();
})();
