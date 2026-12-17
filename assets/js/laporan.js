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
    buku: 0,                                               // 0 = buku aktif (terbaru); lainnya = arsip v.0N (?buku=N)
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
    if (+p.get('buku') >= 1) S.buku = +p.get('buku');   // arsip dari Pengaturan › Buku Kas (khusus Super Admin)
  })();

  /* ---------------- Format ---------------- */
  var rp = function (n) { return 'Rp ' + MH.num(Math.abs(n)); };
  var plus = function (n) { return '+ ' + rp(n); };
  var minus = function (n) { return MINUS + ' ' + rp(n); };
  var signed = function (n) { return n < 0 ? minus(n) : rp(n); };
  var bulanOf = function (tgl) { return +String(tgl).slice(5, 7); };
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
    return MH.api('api/kas.php?tahun=' + S.tahun + (S.buku ? '&buku=' + S.buku : ''), { timeout: 20000 }).then(function (d) {
      if (seq !== S.seq) return;
      // Data kas berubah (catat / ubah / hapus di Laporan) → kabari tab Transaksi supaya tabelnya ikut terbarui
      if (S.data && S.data.stamp !== d.stamp) { try { localStorage.setItem('mh-kas-changed', String(Date.now())); } catch (e) {} }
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
    var awal = S.data.saldo_awal, masuk = 0, keluar = 0, nMasuk = 0, nKeluar = 0, nManual = 0, nota = 0, rows = [];
    S.rows.forEach(function (r) {
      var b = bulanOf(r.tanggal);
      if (S.bulan && b < S.bulan) { awal += r.jenis === 'masuk' ? r.nominal : -r.nominal; return; }
      if (S.bulan && b !== S.bulan) return;
      rows.push(r);
      if (r.jenis === 'masuk') { masuk += r.nominal; nMasuk++; }
      else {
        keluar += r.nominal; nKeluar++;
        if (r.sumber === 'manual') { nManual++; if (r.link_nota) nota++; }   // nota hanya untuk catatan manual
      }
    });
    return { rows: rows, awal: awal, masuk: masuk, keluar: keluar, nMasuk: nMasuk, nKeluar: nKeluar, nManual: nManual,
             nota: nota, saldo: awal + masuk - keluar };
  }

  /* ---------------- Render ---------------- */
  function render() {
    $('#lk-content').hidden = false;
    $('#lk-content').setAttribute('aria-busy', 'false');
    periodeSelects();
    bukuMode();
    var R = hitung();
    KartuAngka(R);
    BannerNota(R);
    GrafikBulanan();
    RincianKategori(R.rows);
    Runway(R);
    GrafikPeriode();
    BiayaTetap();
    TabelBukuKas(R.rows);
    if (slDlg && slDlg.open) LogSaldo();   // log terbuka saat data berubah → ikut terbarui
  }

  function skeleton() {
    $('#lk-content').hidden = false;
    $('#lk-content').setAttribute('aria-busy', 'true');
    var sk = function (w, h) { return '<span class="lk-skel" style="width:' + w + ';height:' + h + 'px"></span>'; };
    $('#lk-kpis').innerHTML = [0, 1, 2].map(function (i) {
      return '<article class="card kpi' + '">' + sk('45%', 13) + sk('70%', 28) + sk('55%', 12) + '</article>';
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
    if (!$('#lk-tahun') || !$('#lk-bulan')) return;   // pilihan Bulan/Tahun tidak ada di halaman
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
  /* ---- Perbandingan: periode terakhir (7 hari / 1 bulan / 3 bulan / 1 tahun) vs periode sebelumnya ----
     Tanggal acuan = hari ini, atau akhir bulan/tahun yang dipilih bila sudah lewat. Data: d.harian (seluruh buku). */
  // [label, mundur n hari, mundur n bulan, teks pembanding, nama periode] — Today / Weekly / Yearly
  var CMP = { today: ['Today', 1, 0, 'vs kemarin', 'Hari ini'], weekly: ['Weekly', 7, 0, 'vs minggu lalu', '7 hari terakhir'],
              yearly: ['Yearly', 0, 12, 'vs tahun lalu', '12 bulan terakhir'] };
  var cmpMode = (function () { try { var v = localStorage.getItem('mh-lk-cmp'); return CMP[v] ? v : 'weekly'; } catch (e) { return 'weekly'; } })();
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function mundur(d, n) {           // n periode ke belakang dari tanggal d
    var c = CMP[cmpMode];
    if (c[1]) return new Date(d.getFullYear(), d.getMonth(), d.getDate() - c[1] * n);
    var m = new Date(d.getFullYear(), d.getMonth() - c[2] * n, 1), akhirBln = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    return new Date(m.getFullYear(), m.getMonth(), Math.min(d.getDate(), akhirBln));
  }
  function banding() {
    var H = (S.data && S.data.harian) || [];
    var ref = S.bulan ? new Date(S.tahun, S.bulan, 0) : new Date(S.tahun, 11, 31);
    if (ref > now) ref = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var t0 = iso(ref), t1 = iso(mundur(ref, 1)), t2 = iso(mundur(ref, 2));
    var jumlah = function (a, b) {           // tanggal > a dan ≤ b
      var m = 0, k = 0;
      H.forEach(function (h) { if (h[0] > a && h[0] <= b) { m += h[1]; k += h[2]; } });
      return { masuk: m, keluar: k };
    };
    var saldoPada = function (t) { var s = 0; H.forEach(function (h) { if (h[0] <= t) s += h[1] - h[2]; }); return s; };
    var runwayPada = function (t) {          // saldo ÷ rata-rata pengeluaran per bulan (3 bulan terakhir)
      var d = new Date(t + 'T00:00:00'), a = iso(new Date(d.getFullYear(), d.getMonth() - 3, d.getDate()));
      var s = saldoPada(t), burn = jumlah(a, t).keluar / 3;
      return s <= 0 ? 0 : burn > 0 ? s / burn : Infinity;
    };
    var cur = jumlah(t1, t0), prev = jumlah(t2, t1);
    return {
      label: CMP[cmpMode][0],
      masuk: [cur.masuk, prev.masuk], keluar: [cur.keluar, prev.keluar],
      saldo: [saldoPada(t0), saldoPada(t1)], runway: [runwayPada(t0), runwayPada(t1)]
    };
  }
  /** "↗ 12,5% 1 bulan terakhir" (ikon Remix) — goodUp: naik = baik (hijau); false untuk pengeluaran (naik = merah) */
  function delta(pair, goodUp, label, fmt) {
    var cur = pair[0], prev = pair[1];
    if (!isFinite(cur) || !isFinite(prev)) return '';
    fmt = fmt || rp;
    var c = CMP[cmpMode], vs = ' <span>' + esc(c[3]) + '</span>';
    var tip = ' title="' + esc(c[4] + ': ' + fmt(cur) + ' · periode sebelumnya: ' + fmt(prev)) + '"';
    if (!prev) {
      if (!cur) return '<p class="kpi__delta is-flat num"' + tip + '><i class="ri-subtract-line" aria-hidden="true"></i>0%' + vs + '</p>';
      return '<p class="kpi__delta ' + ((cur > 0) === goodUp ? 'is-good' : 'is-bad') + ' num"' + tip + '>' + (cur > 0 ? '<i class="ri-arrow-right-up-line" aria-label="naik"></i>' : '<i class="ri-arrow-right-down-line" aria-label="turun"></i>') + 'baru' + vs + '</p>';
    }
    var pct = (cur - prev) / Math.abs(prev) * 100;
    if (Math.abs(pct) < 0.05) return '<p class="kpi__delta is-flat num"' + tip + '><i class="ri-subtract-line" aria-hidden="true"></i>0%' + vs + '</p>';
    var naik = pct > 0, cls = naik === goodUp ? 'is-good' : 'is-bad';
    var txt = Math.abs(pct).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
    return '<p class="kpi__delta ' + cls + ' num"' + tip + '>' + (naik ? '<i class="ri-arrow-right-up-line" aria-label="naik"></i>' : '<i class="ri-arrow-right-down-line" aria-label="turun"></i>') + txt + vs + '</p>';
  }
  function setCmp(m) {
    cmpMode = m;
    try { localStorage.setItem('mh-lk-cmp', m); } catch (e) {}
    if ($('#lk-cmp').value !== m) $('#lk-cmp').value = m;
    if (S.data) { var R = hitung(); KartuAngka(R); Runway(R); GrafikPeriode(); }
  }

  /* ---- Grafik transaksi: pemasukan vs pengeluaran (batang berdampingan) ----
     Today → 7 hari terakhir per hari · Weekly → 8 minggu terakhir per minggu · Yearly → 12 bulan terakhir per bulan */
  function GrafikPeriode() {
    var el = $('#lk-tx-chart');
    if (!el || !S.data) return;
    var H = S.data.harian || [], today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), B = [], i;
    var tgl = function (d) { return d.getDate() + ' ' + MH.BULAN_PENDEK[d.getMonth()]; };
    if (cmpMode === 'yearly') {
      for (i = 11; i >= 0; i--) {
        var m0 = new Date(today.getFullYear(), today.getMonth() - i, 1), m1 = new Date(m0.getFullYear(), m0.getMonth() + 1, 0);
        B.push({ a: iso(new Date(m0.getFullYear(), m0.getMonth(), 0)), b: iso(m1), label: MH.BULAN_PENDEK[m0.getMonth()],
                 judul: MH.BULAN[m0.getMonth()] + ' ' + m0.getFullYear(), kini: i === 0 });
      }
    } else {
      var hari = cmpMode === 'weekly' ? 7 : 1, n = cmpMode === 'weekly' ? 8 : 7;
      for (i = n - 1; i >= 0; i--) {
        var e = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i * hari), s = new Date(e.getFullYear(), e.getMonth(), e.getDate() - hari);
        var s1 = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1);
        B.push({ a: iso(s), b: iso(e), label: hari === 1 ? tgl(e) : tgl(s1), kini: i === 0,
                 judul: hari === 1 ? tgl(e) + ' ' + e.getFullYear() : tgl(s1) + ' – ' + tgl(e) + ' ' + e.getFullYear() });
      }
    }
    var tm = 0, tk = 0, tn = 0, max = 0;
    B.forEach(function (b) {
      b.m = 0; b.k = 0; b.n = 0;
      H.forEach(function (h) { if (h[0] > b.a && h[0] <= b.b) { b.m += h[1]; b.k += h[2]; b.n += (h[3] || 0) + (h[4] || 0); } });
      tm += b.m; tk += b.k; tn += b.n; max = Math.max(max, b.m, b.k);
    });
    var rentang = { today: '7 hari terakhir', weekly: '8 minggu terakhir', yearly: '12 bulan terakhir' }[cmpMode];

    // Skala: batas atas dibulatkan ke angka "rapi" → 4 garis bantu
    var step = function (v) { var p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
    var top = max > 0 ? step(max / 4) * 4 : 4, grid = '';
    for (i = 4; i >= 0; i--) grid += '<span><small class="num">' + (i ? esc(ringkas(top * i / 4).replace('Rp ', '')) : '0') + '</small></span>';
    var h = function (v) { return v > 0 ? Math.max(v / top * 100, 1.5).toFixed(2) + '%' : '0'; };
    el.innerHTML = '<div class="lk-tx__grid" aria-hidden="true">' + grid + '</div>' +
      '<div class="lk-tx__cols" role="img" aria-label="Grafik pemasukan dan pengeluaran ' + esc(rentang) + '">' + B.map(function (b, j) {
        return '<div class="lk-tx__col' + (b.kini ? ' is-kini' : '') + '" data-i="' + j + '">' +
          '<div class="lk-tx__bars"><i class="is-in" style="height:' + h(b.m) + '"></i><i class="is-out" style="height:' + h(b.k) + '"></i></div>' +
          '<span class="lk-tx__lbl">' + esc(b.label) + '</span></div>';
      }).join('') + '</div><div class="chart__tip lk-tx__tip" hidden></div>';

    var tip = el.querySelector('.lk-tx__tip');
    el.querySelectorAll('.lk-tx__col').forEach(function (c) {
      c.addEventListener('mouseenter', function () {
        var b = B[+c.getAttribute('data-i')];
        tip.innerHTML = '<strong>' + esc(b.judul) + '</strong>' +
          '<span><i class="legend__dot lk-tx__dot--in"></i>Pemasukan<b class="num">' + esc(rp(b.m)) + '</b></span>' +
          '<span><i class="legend__dot lk-tx__dot--out"></i>Pengeluaran<b class="num">' + esc(rp(b.k)) + '</b></span>' +
          '<span class="chart__tip-muted">' + MH.num(b.n) + ' transaksi</span>';
        tip.hidden = false;
        var r = c.getBoundingClientRect(), box = el.getBoundingClientRect();
        var left = r.left - box.left + r.width / 2 - tip.offsetWidth / 2;
        tip.style.left = Math.max(0, Math.min(left, box.width - tip.offsetWidth)) + 'px';
        tip.style.top = '0px';
      });
      c.addEventListener('mouseleave', function () { tip.hidden = true; });
    });
  }

  function KartuAngka(R) {
    var b = bukuIni(), B = banding();
    $('#lk-kpis').innerHTML =
      kartu('Saldo Kas', esc(signed(R.saldo)), delta(B.saldo, true, B.label) +
        (b.aktif ? '' : '<a class="lk-kpi-btn" href="laporan.php">Kembali ke buku aktif</a>')) +
      kartu('Uang Masuk', esc(rp(B.masuk[0])), delta(B.masuk, true, B.label)) +
      kartu('Uang Keluar', esc(rp(B.keluar[0])), delta(B.keluar, false, B.label));
    // Kartu Saldo Kas bisa diklik → pop-up Log Saldo Kas
    var k = $('#lk-kpis .kpi');
    if (k) {
      k.classList.add('kpi--log');
      k.setAttribute('role', 'button');
      k.setAttribute('tabindex', '0');
      k.setAttribute('aria-label', 'Saldo Kas ' + signed(R.saldo) + ' — lihat log saldo');
      k.querySelector('.kpi__label').insertAdjacentHTML('beforeend', '<span class="kpi__log">Lihat log <i class="ri-arrow-right-s-line" aria-hidden="true"></i></span>');
    }
  }

  /* ---- Log Saldo Kas (klik kartu Saldo Kas) ----
     Catatan periode yang sama dengan kartu (hitung()), terbaru dulu, dikelompokkan per tanggal.
     Tiap baris: nama · kategori · folder · sumber/dicatat oleh, jumlah ± dan saldo SETELAH catatan itu. */
  var SL = { filter: 'semua', q: '' }, slDlg = $('#lsk-dlg');
  function slSumber(r) {
    if (r.sumber === 'transaksi') return 'Otomatis dari Production Plan';
    if (r.sumber === 'tetap') return 'Biaya tetap bulanan';
    return r.dicatat_nama ? 'oleh ' + r.dicatat_nama + (r.dicatat_at ? ' · ' + stamp(r.dicatat_at) : '') : '';
  }
  function slFolder(id) {
    var p = (S.data.projects || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.nama : '';
  }
  function LogSaldo() {
    if (!S.data || !slDlg) return;
    var R = hitung(), saldo = R.awal;
    var list = R.rows.map(function (r) {
      saldo += r.jenis === 'masuk' ? r.nominal : -r.nominal;
      return { r: r, saldo: saldo };
    }).reverse();
    $('#lsk-sum').innerHTML =
      '<div class="lsk-sum__main"><span>Saldo kas ' + esc(periodeLabel()) + '</span><strong class="num' + (R.saldo < 0 ? ' is-neg' : '') + '">' + esc(signed(R.saldo)) + '</strong></div>' +
      '<dl class="lsk-sum__rows num">' +
        '<div><dt>Saldo awal</dt><dd>' + esc(signed(R.awal)) + '</dd></div>' +
        '<div><dt>Uang masuk</dt><dd class="is-in">' + esc(plus(R.masuk)) + '</dd></div>' +
        '<div><dt>Uang keluar</dt><dd class="is-out">' + esc(minus(R.keluar)) + '</dd></div>' +
      '</dl>';
    var q = SL.q.trim().toLowerCase();
    var tampil = list.filter(function (x) {
      var r = x.r;
      if (SL.filter !== 'semua' && r.jenis !== SL.filter) return false;
      if (!q) return true;
      return [r.keterangan, r.kategori, r.no_invoice, r.customer, r.dicatat_nama, slFolder(r.project_id)].some(function (v) {
        return v && String(v).toLowerCase().indexOf(q) !== -1;
      });
    });
    if (!tampil.length) {
      $('#lsk-list').innerHTML = '<p class="lsk-empty">' + (list.length ? 'Tidak ada catatan yang cocok.' : 'Belum ada catatan kas di ' + esc(periodeLabel()) + '.') + '</p>';
      return;
    }
    var html = '', tgl = null;
    tampil.forEach(function (x) {
      var r = x.r, masuk = r.jenis === 'masuk';
      if (r.tanggal !== tgl) {
        if (tgl !== null) html += '</ul>';
        tgl = r.tanggal;
        html += '<h4 class="lsk-date num">' + esc(MH.date(r.tanggal)) + '</h4><ul class="lsk-day">';
      }
      var meta = [masuk ? (r.customer ? 'dari ' + r.customer : '') : r.kategori, slFolder(r.project_id) ? 'Folder ' + slFolder(r.project_id) : '', slSumber(r)]
        .filter(Boolean).map(esc).join(' · ');
      html += '<li class="lsk-item">' +
        '<i class="lsk-ic ' + (masuk ? 'is-in ri-arrow-left-down-line' : 'is-out ri-arrow-right-up-line') + '" aria-hidden="true"></i>' +
        '<div class="lsk-item__txt"><b>' + esc(r.keterangan || r.kategori || r.no_invoice || '—') + '</b>' + (meta ? '<small>' + meta + '</small>' : '') + '</div>' +
        '<div class="lsk-item__num num"><b class="' + (masuk ? 'is-in' : 'is-out') + '">' + esc(masuk ? plus(r.nominal) : minus(r.nominal)) + '</b>' +
        '<small>Saldo ' + esc(signed(x.saldo)) + '</small></div></li>';
    });
    $('#lsk-list').innerHTML = html + '</ul>' +
      '<p class="lsk-awal num">Saldo awal ' + esc(periodeLabel()) + ': <b>' + esc(signed(R.awal)) + '</b></p>';
  }
  function bukaLog() {
    SL.filter = 'semua'; SL.q = '';
    $('#lsk-cari').value = '';
    $$('#lsk-filter [data-lsk]').forEach(function (b) { var on = b.getAttribute('data-lsk') === 'semua'; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on); });
    LogSaldo();
    MH.openModal(slDlg);
    $('#lsk-list').scrollTop = 0;
  }
  if (slDlg) {
    $('#lk-kpis').addEventListener('click', function (e) {
      if (e.target.closest('a')) return;            // "Kembali ke buku aktif"
      if (e.target.closest('.kpi--log')) bukaLog();
    });
    $('#lk-kpis').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('kpi--log')) { e.preventDefault(); bukaLog(); }
    });
    $('#lsk-filter').addEventListener('click', function (e) {
      var b = e.target.closest('[data-lsk]');
      if (!b) return;
      SL.filter = b.getAttribute('data-lsk');
      $$('#lsk-filter [data-lsk]').forEach(function (x) { var on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', on); });
      LogSaldo();
    });
    $('#lsk-cari').addEventListener('input', MH.debounce(function () { SL.q = $('#lsk-cari').value; LogSaldo(); }, 150));
    $$('[data-close]', slDlg).forEach(function (b) { b.addEventListener('click', function () { MH.closeModal(slDlg); }); });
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
  // Jenis grafik: 'kurva' (default) atau 'batang' — diingat di browser
  var chartMode = (function () { try { return localStorage.getItem('mh-lk-chart') === 'batang' ? 'batang' : 'kurva'; } catch (e) { return 'kurva'; } })();
  function setChartMode(m) {
    chartMode = m;
    try { localStorage.setItem('mh-lk-chart', m); } catch (e) {}
    $$('#lk-chart-mode [data-mode]').forEach(function (b) {
      var on = b.getAttribute('data-mode') === m;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    if (S.data) GrafikBulanan();
  }
  function GrafikBulanan() {
    bulanan = MH.BULAN.map(function () { return { masuk: 0, keluar: 0 }; });
    S.rows.forEach(function (r) { bulanan[bulanOf(r.tanggal) - 1][r.jenis] += r.nominal; });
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
    if (chartMode === 'batang') {
      // Lapisan 2 (batang): dua batang per bulan — biru = masuk, merah = keluar
      var bw = Math.max(4, Math.min(22, (gw - 12) / 2));
      bulanan.forEach(function (m, i) {
        var cx = cxOf(i);
        [['masuk', cx - bw - 1, 'lk-bar--in'], ['keluar', cx + 1, 'lk-bar--out']].forEach(function (b) {
          var v = m[b[0]];
          if (!v) return;
          var h = Math.max(2, y0 - y(v));
          s += '<rect class="lk-bar ' + b[2] + (S.bulan && S.bulan !== i + 1 ? ' is-dim' : '') + '" x="' + b[1].toFixed(1) + '" y="' + (y0 - h).toFixed(1) +
            '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3"/>';
        });
      });
      plot.innerHTML = s + '</svg>';
      return;
    }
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
      if (r.jenis !== jenis) return;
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
  function Runway() {
    var el = $('#lk-rw');
    // Tanggal acuan = akhir periode yang dipilih, maks. hari ini (sama dengan kartu angka); rumus di MH.runway (app.js).
    var ref = S.bulan ? new Date(S.tahun, S.bulan, 0) : new Date(S.tahun, 11, 31);
    if (ref > now) ref = now;
    var RW = MH.runway(S.data.harian, iso(ref));
    var bln = RW.bulan, st = RW.status, label = RW.label, angka = RW.angka;
    var head = function (badge) {
      return '<div class="lk-rw__head"><h2 class="card__title" id="lk-rw-title">' +
        'Runway kas</h2>' + (badge || '') + '</div>';
    };

    // Belum ada data: saldo 0 & pengeluaran 0 → teks netral, tanpa badge / angka / garis
    if (RW.kosong) {
      el.className = 'card lk-rw fbu is-kosong';
      el.innerHTML = head() + '<p class="lk-rw__empty"><span>Belum ada data kas</span>' +
        'Catat uang masuk / keluar dulu di Keluar Masuk per Project.</p>';
      return;
    }
    var msg;
    if (bln <= 0) msg = 'Kas sudah habis.';
    else if (bln === Infinity) msg = 'Belum ada pengeluaran, kas belum berkurang.';
    else {
      var full = Math.floor(bln), habis = new Date(now.getFullYear(), now.getMonth() + full, now.getDate());
      habis.setDate(habis.getDate() + Math.round((bln - full) * 30.4));
      msg = 'Kas diperkirakan habis ' + MH.BULAN[habis.getMonth()] + ' ' + habis.getFullYear() + '.';
    }
    var isi = Math.min(bln / 12, 1) * 100;
    var ticks = '';
    for (var i = 1; i <= 12; i++) ticks += '<span>' + i + '</span>';

    el.className = 'card lk-rw fbu is-' + st;
    el.innerHTML = head('<span class="lk-rw__badge">' + label + '</span>') +
      // Kiri: angka besar + persentase · kanan: perkiraan habis + garis 1–12
      '<div class="lk-rw__row"><div class="lk-rw__left">' +
      '<p class="lk-rw__big num">' + angka + '<small>bulan</small></p>' +
      '</div><div class="lk-rw__right">' +
      '<div class="lk-rw__bar" role="img" aria-label="Runway ' + esc(angka) + ' dari 12 bulan"><i style="width:' + isi.toFixed(1) + '%"></i></div>' +
      '<div class="lk-rw__ticks num" aria-hidden="true">' + ticks + '</div></div></div>';
  }
  /** Rupiah ringkas: Rp 52,2 jt · Rp 1,4 M · Rp 850 rb */
  function ringkas(n) {
    var a = Math.abs(n), f = function (v) { return v.toLocaleString('id-ID', { maximumFractionDigits: 1 }); };
    var t = a >= 1e9 ? f(a / 1e9) + ' M' : a >= 1e6 ? f(a / 1e6) + ' jt' : a >= 1e3 ? f(a / 1e3) + ' rb' : MH.num(a);
    return (n < 0 ? MINUS + ' ' : '') + 'Rp ' + t;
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
    masuk: function (r) { return r.jenis === 'masuk'; },
    keluar: function (r) { return r.jenis === 'keluar'; },
    tanpa: function (r) { return r.jenis === 'keluar' && r.sumber === 'manual' && !r.link_nota; }
  };

  /** Baris otomatis (Transaksi / Biaya tetap): hanya-baca, diubah di sumbernya */
  function barisAuto(r) {
    var tx = r.sumber === 'transaksi', where = tx ? 'halaman Production Plan' : 'kartu Biaya Tetap Bulanan';
    var link = tx
      ? '<a class="lk-nota-link" href="transaksi.php?inv=' + encodeURIComponent(r.no_invoice) + '">' + MH.icon('doc') + 'Buka transaksi</a>'
      : '<button class="lk-nota-link lk-linkbtn" type="button" data-bt-go>' + MH.icon('cal') + 'Biaya tetap</button>';
    var meta = tx ? 'Otomatis dari Production Plan · ' + (r.jenis === 'masuk' ? 'revenue' : 'operasional') : 'Biaya tetap bulanan · otomatis';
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

  function baris(r) {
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
    list.forEach(function (r) { if (r.jenis === 'masuk') masuk += r.nominal; else keluar += r.nominal; });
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
    $('#lk-bt-count').textContent = btItems().length || '';
    // Total dihitung untuk BULAN DEPAN: biaya yang mulai bulan depan ikut dijumlah
    var items = btItems(), ini = ymNow(), total = 0, nJalan = 0, nanti = 0;
    var nd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    var depan = nd.getFullYear() + '-' + String(nd.getMonth() + 1).padStart(2, '0');
    items.forEach(function (b) { if (b.mulai <= depan) { total += b.nominal; nJalan++; } else nanti += b.nominal; });
    $('#lk-bt-sub').textContent = items.length
      ? 'Total ' + rp(total) + ' per bulan mulai ' + ymLabel(depan) + ' · otomatis tercatat sebagai pengeluaran'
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
      // Baris total: biaya yang berjalan mulai bulan depan (yang mulai lebih lama lagi disebut terpisah)
      '<li class="lk-bt-item lk-bt-total">' +
        '<div class="lk-bt-item__main"><strong>Total per bulan mulai ' + esc(ymLabel(depan)) + '</strong><small class="num">' + nJalan + ' biaya' +
          (nanti ? ' · + ' + esc(rp(nanti)) + ' belum berjalan (mulai nanti)' : '') + '</small></div>' +
        '<strong class="lk-bt-item__amt num">' + esc(rp(total)) + '<small> / bulan</small></strong>' +
        '<span class="lk-bt-total__pad" aria-hidden="true"></span></li>'
      : '<li class="lk-bt-empty">Belum ada biaya tetap. Tambahkan sewa kantor, internet, listrik, dll — otomatis tercatat tiap bulan.</li>';
  }

  /* Pop-up Biaya Tetap (tombol di bar atas) */
  var btDlg = $('#lk-bt-dlg');
  function openBT() { MH.openModal(btDlg); }
  // Tombol Biaya Tetap dipindah ke header kanan atas, di sebelah kiri tombol Mode gelap
  (function () {
    var b = $('#lk-bt-open'), theme = document.querySelector('.topbar [data-theme-toggle]');
    if (theme) { b.className = 'topbar__btn lp-switch__bt'; theme.parentNode.insertBefore(b, theme); }
    var bar = $('.lp-switch'); if (bar && !bar.children.length) bar.remove();
  })();
  $('#lk-bt-open').addEventListener('click', openBT);
  $$('[data-close]', btDlg).forEach(function (b) { b.addEventListener('click', function () { MH.closeModal(btDlg); }); });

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
    if (e.target.closest('[data-bt-go]')) openBT();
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

  /* ---------------- Buku kas (versi): tiap buku mulai Rp 0, catatan lama jadi arsip v.01 dst ---------------- */
  function bukuIni() {
    var list = (S.data && S.data.buku_list) || [], no = S.data ? S.data.buku : 1;
    return list.filter(function (b) { return b.versi === no; })[0] || { versi: no, label: 'v.' + String(no).padStart(2, '0'), aktif: true, mulai: null };
  }
  /** Arsip (?buku=N): tombol catat disembunyikan. Tutup buku & daftar arsip ada di Pengaturan › Buku Kas (Super Admin). */
  function bukuMode() {
    document.body.classList.toggle('lk-arsip', !bukuIni().aktif);
  }
  /* ---------------- Event ---------------- */
  function byId(id) { id = +id; return S.rows.filter(function (r) { return r.sumber === 'manual' && r.id === id; })[0]; }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-catat],[data-edit],[data-attach],[data-del],[data-filter]');
    if (!t) return;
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

  $('#lk-chart-mode').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mode]');
    if (b) setChartMode(b.getAttribute('data-mode'));
  });
  setChartMode(chartMode);
  $('#lk-cmp').addEventListener('change', function () { setCmp(this.value); });
  $('#lk-cmp').value = cmpMode;   // pilihan tersimpan → dropdown (select.js ikut sinkron lewat event change)
  $('#lk-cmp').dispatchEvent(new Event('change'));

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

  if ($('#lk-bulan')) $('#lk-bulan').addEventListener('change', function () {
    S.bulan = +this.value;
    render();
  });
  if ($('#lk-tahun')) $('#lk-tahun').addEventListener('change', function () {
    S.tahun = +this.value;
    load();
  });
  $('#lk-cari').addEventListener('input', MH.debounce(function () {
    S.q = $('#lk-cari').value;
    if (S.data) TabelBukuKas(hitung().rows);
  }, 150));

  window.addEventListener('resize', MH.debounce(function () { if (S.data) GrafikBulanan(); }, 150));
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  // Transaksi (tab lain) menyimpan catatan kas → Laporan langsung memuat ulang
  window.addEventListener('storage', function (e) { if (e.key === 'mh-kas-changed' && S.data) load({ silent: true }); });
  // Keluar Masuk (transaksi-kas.js) di halaman ini menyimpan / menghapus catatan → kartu & grafik ikut terbarui
  document.addEventListener('mh:kas-changed', function () { if (S.data) load({ silent: true }); });
  setInterval(poll, POLL_MS);

  load();
})();
