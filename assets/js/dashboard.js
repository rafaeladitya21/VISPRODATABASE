/* =========================================================
   Halaman Dashboard — perlu perhatian, anak magang hari ini, KPI, pemilih bulan + grafik bulanan,
   pembayaran, transaksi terbaru
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc, rp = MH.rupiah;

  var now = new Date();
  var NOW_Y = now.getFullYear(), NOW_M = now.getMonth() + 1;
  var MIN_Y = 2000, MAX_Y = 2100;

  // month: 1–12 = bulan tertentu, 0 = semua bulan (total setahun)
  var state = { data: null, year: NOW_Y, month: NOW_M, viewYear: NOW_Y };
  var cache = {};   // tahun → data api/summary.php

  function set(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; }
  function signed(n) { return (n < 0 ? '− ' : '') + rp(Math.abs(n)); }

  /** 10000000 → "10 jt", 2500000 → "2,5 jt" (sumbu grafik) */
  function jt(n) {
    if (!n) return '0';
    return (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
  }
  /** Format singkat untuk kotak bulan: "—" bila kosong */
  function short(n) {
    if (!n) return '—';
    var a = Math.abs(n), s = n < 0 ? '−' : '';
    var f = function (v) { return v.toLocaleString('id-ID', { maximumFractionDigits: 1 }); };
    if (a >= 1e9) return s + f(a / 1e9) + ' M';
    if (a >= 1e6) return s + f(a / 1e6) + ' jt';
    if (a >= 1e3) return s + f(a / 1e3) + ' rb';
    return s + MH.num(a);
  }

  /* ---------------- Data ---------------- */
  function fetchYear(y) {
    if (cache[y]) return Promise.resolve(cache[y]);
    return MH.api('api/summary.php?year=' + y).then(function (d) { cache[y] = d; return d; });
  }

  /* ---------------- KPI & blok statis ---------------- */
  /** Kartu "Jadwal Minggu Ini": 3 event terdekat (hari ini + 6 hari) */
  function renderUpcoming(list) {
    var ul = $('#up-list');
    if (!ul) return;
    if (!list.length) { ul.innerHTML = '<li class="upc__empty">Tidak ada jadwal 7 hari ke depan.</li>'; return; }
    ul.innerHTML = list.map(function (e) {
      var m = e.event_date.split('-'), dt = new Date(+m[0], +m[1] - 1, +m[2]);
      var solid = e.status === 'Confirmed' || e.status === 'Selesai';
      var time = MH.jam(e.load_in_time || e.standby_time);
      var meta = [time, e.location || e.customer_name].filter(Boolean).join(' · ');
      var warn = e.conflicts && e.conflicts.length;
      var url = 'jadwal.php?year=' + (+m[0]) + '&month=' + (+m[1]) + '&day=' + (+m[2]);
      return '<li><a class="upc__item' + (solid ? ' is-solid' : '') + '" href="' + url + '" data-peek="upc" data-i="' + list.indexOf(e) + '"' +
        ' aria-label="' + esc(MH.HARI[dt.getDay()] + ' ' + dt.getDate() + ' ' + MH.BULAN[dt.getMonth()] + ', ' + (e.event_name || 'Event belum diberi nama') + ', ' + e.status + (warn ? ', ada bentrok' : '')) + '">' +
        '<span class="upc__date" aria-hidden="true"><span>' + MH.HARI_PENDEK[dt.getDay()] + '</span><strong class="num">' + dt.getDate() + '</strong></span>' +
        '<span class="upc__txt"><strong>' + esc(e.event_name || 'Event belum diberi nama') + '</strong><small>' + esc(meta || e.status) + '</small></span>' +
        (warn ? MH.icon('warn', 'sc-warn') : '') +
      '</a></li>';
    }).join('');
  }

  /* ---------- Blok atas: Perlu perhatian + Anak magang hari ini ---------- */
  var CHEV = '<svg class="icon pf-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  function tglPendek(s) { return s ? Number(s.slice(8, 10)) + ' ' + MH.BULAN_PENDEK[Number(s.slice(5, 7)) - 1] : ''; }
  function renderFocus(d) {
    var P = d.perhatian, items = [];
    // [tingkat (danger|warn|info), jumlah, teks, href, sub-baris[]]
    if (P) {
      var T = P.tugas;
      if (T.telat) items.push(['danger', T.telat, 'tugas lewat deadline', 'jadwal.php?tab=tugas', T.items.map(function (t) {
        return [t.judul + (t.event ? ' · ' + t.event : ''), (t.pic || 'belum ada yang mengerjakan') + ' · deadline ' + tglPendek(t.deadline), 'jadwal.php?tab=tugas'];
      })]);
      if (T.hari_ini) items.push(['warn', T.hari_ini, 'tugas deadline hari ini', 'jadwal.php?tab=tugas', []]);
      var Pi = P.piutang;
      if (Pi.n) items.push(['danger', Pi.n, 'event sudah lewat, belum lunas · sisa ' + rp(Pi.sisa), 'transaksi.php', Pi.items.map(function (t) {
        return [t.event, t.invoice_no + ' · ' + tglPendek(t.tanggal) + ' · ' + t.termin + ' · sisa ' + rp(t.sisa), 'transaksi.php?inv=' + encodeURIComponent(t.invoice_no)];
      })]);
      var Pg = P.pengadaan;
      if (Pg && Pg.n) items.push([Pg.mendesak ? 'danger' : 'warn', Pg.n, 'pengajuan barang menunggu persetujuan' + (Pg.mendesak ? ' · ' + Pg.mendesak + ' mendesak' : ''), 'pengadaan.php', []]);
      if (P.jurnal_belum_dilihat) items.push(['info', P.jurnal_belum_dilihat, 'jurnal magang belum dilihat (7 hari terakhir)', 'intern.php#jurnal', []]);
    }
    if (d.leads && d.leads.hold) items.push(['info', d.leads.hold, 'lead Hold perlu follow-up', 'leads.php', []]);
    if (d.inventory && d.inventory.broken) items.push(['warn', d.inventory.broken, 'unit alat servis / rusak', 'inventaris.php?filter=broken', []]);
    if (d.kas && d.kas.tanpa_nota) items.push(['warn', d.kas.tanpa_nota, 'pengeluaran kas belum ada notanya', 'laporan.php?bulan=0&filter=tanpa', []]);
    var rank = { danger: 0, warn: 1, info: 2 };
    items.sort(function (a, b) { return rank[a[0]] - rank[b[0]]; });
    $('#pf-list').innerHTML = !P ? '<li class="upc__empty">Gagal memuat.</li>' : items.length ? items.map(function (it) {
      return '<li class="pf-item pf-item--' + it[0] + '"><a class="pf-row" href="' + it[3] + '"><strong class="pf-n num">' + MH.num(it[1]) + '</strong>' +
        '<span>' + esc(it[2]) + '</span>' + CHEV + '</a>' +
        (it[4].length ? '<ul class="pf-sub">' + it[4].map(function (s) {
          return '<li><a href="' + s[2] + '"><span>' + esc(s[0]) + '</span><small>' + esc(s[1]) + '</small></a></li>';
        }).join('') + '</ul>' : '') + '</li>';
    }).join('') : '<li class="pf-ok">Semua beres — tidak ada yang perlu ditindak hari ini.</li>';

    var M = d.magang;
    if (M) $('#pf-date').textContent = tglPendek(M.today) + ' ' + M.today.slice(0, 4);
    var ST = { belum: ['Belum absen', 'is-warn'], hadir: ['Hadir', ''], terlambat: ['Terlambat', 'is-danger'], izin: ['Izin', 'is-muted'],
               sakit: ['Sakit', 'is-muted'], alpa: ['Alpa', 'is-danger'], job: ['Ngejob', ''] };
    var GR = { A: 'badge--solid', B: 'badge--outline', C: '', D: 'badge--danger' };
    $('#mh-list').innerHTML = !M ? '<li class="upc__empty">Gagal memuat.</li>' : !M.items.length ? '<li class="upc__empty">Tidak ada anak magang aktif.</li>' :
      (M.workday ? '' : '<li class="mh-off">Hari ini bukan hari kerja magang.</li>') + M.items.map(function (i) {
        var s = i.status ? ST[i.status] || [i.status, ''] : ['Libur', 'is-muted'];
        var jam = i.jam_masuk ? ' ' + MH.jam(i.jam_masuk) + (i.jam_pulang ? '–' + MH.jam(i.jam_pulang) : '') : '';
        return '<li class="mh-item"><div class="mh-item__main"><strong>' + esc(i.name) + '</strong>' +
          '<small><span class="mh-st ' + s[1] + '">' + esc(s[0]) + jam + '</span> · ' +
          (i.jurnal ? 'jurnal terisi' : (i.status === 'belum' || i.status === 'hadir' || i.status === 'terlambat' ? '<span class="mh-st is-warn">belum isi jurnal</span>' : 'tanpa jurnal')) + '</small></div>' +
          (i.grade ? '<span class="mh-kpi" title="Skor KPI absensi bulan ini"><span class="num">' + String(i.skor).replace('.', ',') + '</span><span class="badge ' + GR[i.grade] + '">' + i.grade + '</span></span>' : '') +
          '</li>';
      }).join('');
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

  function renderStatic(d) {
    var k = d.kpi;
    set('k-rev', rp(k.revenue));
    set('k-ops', rp(k.operational));
    set('k-ops-pct', MH.pct(k.operational, k.revenue, 2));
    set('k-net', signed(k.net_profit));
    set('k-margin', MH.pct(k.net_profit, k.revenue, 1));
    set('k-sisa', rp(k.sisa));
    set('k-dp', rp(k.dp));

    var paid = Math.min(k.dp, k.revenue);
    var pct = k.revenue ? paid / k.revenue * 100 : 0;
    set('p-pct', k.revenue ? MH.pct(paid, k.revenue, 1) : '—');
    $('#p-fill').style.width = pct + '%';
    $('#p-bar').setAttribute('aria-valuenow', Math.round(pct));
    set('p-paid', rp(paid));
    set('p-due', rp(k.sisa));

    set('c-tr', rp(k.transport));
    set('c-cr', rp(k.crew));
    set('c-eq', rp(k.equipment));

    set('d-cust', MH.num(d.counts.customers));
    set('d-eq', MH.num(d.counts.equipment));
    set('d-tx', MH.num(d.counts.transactions));

    renderUpcoming(d.upcoming || []);
    renderFocus(d);
    if (d.leads) {
      var L = d.leads;
      set('lm-hold', MH.num(L.hold) + ' lead');
      set('lm-conv', MH.pct(L.month_deal, L.month_total, 0) + (L.month_total ? ' · ' + L.month_deal + '/' + L.month_total : ''));
      $('#lm-hot').innerHTML = L.hot.length ? L.hot.map(function (l) {
        var val = l.stage === 'DEAL' ? (l.deal_value || l.contract_value) : l.contract_value;
        return '<li><a href="leads.php?lead=' + l.id + '"><span class="ld-cat ld-cat--hot">HOT</span><span>' +
          '<strong>' + esc(l.client_name) + (l.company ? ' · ' + esc(l.company) : '') + '</strong>' +
          '<small>' + esc([l.services, val ? rp(val) : ''].filter(Boolean).join(' · ') || (l.stage === 'DEAL' ? 'Deal' : 'Hold')) + '</small></span></a></li>';
      }).join('') : '<li class="upc__empty">Belum ada lead HOT.</li>';
    }
    if (d.kas) {   // kartu "Kas" — dari Laporan Keuangan (tabel kas)
      var K = d.kas;
      set('ks-saldo', signed(K.saldo));
      set('ks-in', '+ ' + short(K.masuk_bulan).replace('—', '0'));
      set('ks-out', '− ' + short(K.keluar_bulan).replace('—', '0'));
      $('#ks-in').title = rp(K.masuk_bulan);
      $('#ks-out').title = rp(K.keluar_bulan);
      var w = $('#ks-warn');
      w.hidden = !K.tanpa_nota;
      w.innerHTML = MH.icon('warn') + '<span><strong class="num">' + K.tanpa_nota + ' pengeluaran</strong> tahun ini belum ada notanya</span>';
    }
    if (d.inventory) {
      set('iv-used', MH.num(d.inventory.used) + ' unit');
      set('iv-broken', MH.num(d.inventory.broken) + ' unit');
    }

    var rb = $('#r-body');
    if (!d.recent.length) { rb.innerHTML = '<tr><td colspan="8" class="empty">Belum ada transaksi.</td></tr>'; return; }
    rb.innerHTML = d.recent.map(function (t) {
      return '<tr class="is-link" tabindex="0" data-inv="' + esc(t.invoice_no) + '">' +
        '<td class="nw strong num">' + esc(t.invoice_no) + '</td>' +
        '<td>' + esc(t.customer_name || '—') + (t.customer_code ? ' <span class="muted num">' + esc(t.customer_code) + '</span>' : '') + '</td>' +
        '<td class="muted">' + esc(t.customer_vendor || '—') + '</td>' +
        '<td class="r">' + rp(t.revenue) + '</td>' +
        '<td class="r">' + rp(t.dp) + '</td>' +
        '<td class="r">' + rp(t.sisa) + '</td>' +
        '<td class="nw' + (MH.payLabel(t.payment_method) ? '' : ' muted') + '">' + esc(MH.payLabel(t.payment_method) || '—') + '</td>' +
        '<td><span class="badge-row">' + MH.statusBadges(t) + '</span></td>' +
      '</tr>';
    }).join('');
  }

  $('#r-body').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-inv]');
    if (tr) location.href = 'transaksi.php?inv=' + encodeURIComponent(tr.dataset.inv);
  });
  $('#r-body').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.matches('tr[data-inv]')) e.target.click();
  });

  /* ---------------- Pilihan periode ---------------- */
  function yearTotal(d) {
    var T = { count: 0, revenue: 0, operational: 0, profit: 0 };
    d.months.forEach(function (m) { T.count += m.count; T.revenue += m.revenue; T.operational += m.operational; T.profit += m.profit; });
    return T;
  }
  function periodLabel() {
    return state.month ? MH.BULAN[state.month - 1] + ' ' + state.year : 'Semua bulan ' + state.year;
  }

  /** Ganti periode terpilih (tahun bisa berbeda → data dimuat dulu) */
  function select(year, month, opts) {
    opts = opts || {};
    year = Math.max(MIN_Y, Math.min(MAX_Y, year));
    return fetchYear(year).then(function (d) {
      var yearChanged = !state.data || state.year !== year;
      state.data = d;
      state.year = year;
      state.month = month;
      state.viewYear = year;
      if (yearChanged) { renderYearSelect(); renderTable(); }
      renderPicker();
      renderMonthStats();
      renderChart();
      renderOp();
      renderTarget();
      if (popOpen) renderPopover();
      saveUrl();
    }).catch(showError);
  }

  /** Simpan pilihan di URL: ?year=2026&month=11 (atau month=all) */
  function saveUrl() {
    var q = '?year=' + state.year + '&month=' + (state.month || 'all');
    if (location.search !== q) history.replaceState(null, '', 'dashboard.php' + q);
  }

  function step(delta) {
    if (!state.month) return select(state.year + delta, 0);           // mode setahun → pindah tahun
    var idx = state.year * 12 + (state.month - 1) + delta;
    return select(Math.floor(idx / 12), idx % 12 + 1);
  }

  /* ---------------- Kartu pemilih bulan ---------------- */
  var btn = $('#mp-btn'), pop = $('#mp-pop'), mpick = $('#mpick');
  var popOpen = false;

  function renderPicker() {
    set('mp-value', periodLabel());
    btn.setAttribute('aria-label', 'Bulan: ' + periodLabel() + '. Pilih bulan');
  }

  $('#mp-prev').addEventListener('click', function () { step(-1); });
  $('#mp-next').addEventListener('click', function () { step(1); });

  function renderPopover() {
    var y = state.viewYear;
    set('mp-year', y);
    var d = cache[y];
    $('#mp-grid').innerHTML = MH.BULAN_PENDEK.map(function (name, i) {
      var m = i + 1;
      var rev = d ? d.months[i].revenue : 0;
      var sel = y === state.year && m === state.month;
      var cur = y === NOW_Y && m === NOW_M;
      return '<button type="button" class="mpop__m' + (sel ? ' is-selected' : '') + (cur ? ' is-current' : '') + '" ' +
        'data-m="' + m + '" aria-pressed="' + sel + '" tabindex="' + (sel || (!state.month && m === 1) ? 0 : -1) + '" ' +
        'aria-label="' + MH.BULAN[i] + ' ' + y + ', revenue ' + (d ? rp(rev) : 'memuat') + (cur ? ', bulan berjalan' : '') + '">' +
        '<span class="mpop__name">' + name + (cur ? '<i class="mpop__dot" aria-hidden="true"></i>' : '') + '</span>' +
        '<span class="mpop__rev num">' + (d ? short(rev) : '…') + '</span>' +
      '</button>';
    }).join('');
    var all = $('#mp-all');
    all.textContent = 'Semua bulan (Total ' + y + ')';
    var allSel = y === state.year && !state.month;
    all.classList.toggle('is-selected', allSel);
    all.setAttribute('aria-pressed', String(allSel));
    $('#mp-yprev').disabled = y <= MIN_Y;
    $('#mp-ynext').disabled = y >= MAX_Y;
  }

  function focusGrid() {
    var b = $('.mpop__m[tabindex="0"]', pop) || $('.mpop__m', pop);
    if (b) b.focus();
  }

  function openPop() {
    if (MH.peek && MH.peek.close) MH.peek.close();   // pop-up preview kartu tidak menumpuk dropdown bulan
    if (popOpen) return;
    popOpen = true;
    state.viewYear = state.year;
    renderPopover();
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    mpick.classList.add('is-open');
    focusGrid();
  }
  function closePop(returnFocus) {
    if (!popOpen) return;
    popOpen = false;
    pop.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    mpick.classList.remove('is-open');
    if (returnFocus) btn.focus();
  }

  btn.addEventListener('click', function () { if (popOpen) closePop(true); else openPop(); });

  // Navigasi tahun di popover (hanya tampilan; pilihan berubah saat bulan diklik)
  function viewYear(delta) {
    var y = Math.max(MIN_Y, Math.min(MAX_Y, state.viewYear + delta));
    if (y === state.viewYear) return;
    state.viewYear = y;
    renderPopover();
    fetchYear(y).then(function () { if (popOpen && state.viewYear === y) renderPopover(); }).catch(showError);
  }
  $('#mp-yprev').addEventListener('click', function () { viewYear(-1); });
  $('#mp-ynext').addEventListener('click', function () { viewYear(1); });

  pop.addEventListener('click', function (e) {
    var m = e.target.closest('.mpop__m');
    if (m) { select(state.viewYear, Number(m.dataset.m)); closePop(true); return; }
    if (e.target.closest('#mp-all')) { select(state.viewYear, 0); closePop(true); }
  });

  // Keyboard: panah di grid (←→ ±1, ↑↓ ±4), Home/End, PageUp/PageDown = tahun, Esc = tutup
  pop.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); closePop(true); return; }
    var cur = e.target.closest('.mpop__m');
    if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); viewYear(e.key === 'PageUp' ? -1 : 1); focusGrid(); return; }
    if (!cur) return;
    var m = Number(cur.dataset.m), next = null;
    if (e.key === 'ArrowRight') next = m % 12 + 1;
    else if (e.key === 'ArrowLeft') next = (m + 10) % 12 + 1;
    else if (e.key === 'ArrowDown') next = m + 4 > 12 ? m - 8 : m + 4;
    else if (e.key === 'ArrowUp') next = m - 4 < 1 ? m + 8 : m - 4;
    else if (e.key === 'Home') next = 1;
    else if (e.key === 'End') next = 12;
    if (next) {
      e.preventDefault();
      $$('.mpop__m', pop).forEach(function (b) { b.tabIndex = Number(b.dataset.m) === next ? 0 : -1; });
      $('.mpop__m[data-m="' + next + '"]', pop).focus();
    }
  });

  // Tutup saat klik di luar / fokus keluar
  document.addEventListener('mousedown', function (e) { if (popOpen && !mpick.contains(e.target)) closePop(false); });
  mpick.addEventListener('focusout', function (e) {
    if (popOpen && e.relatedTarget && !mpick.contains(e.relatedTarget)) closePop(false);
  });

  /* ---------------- Kartu angka (mengikuti periode) ---------------- */
  function stat(label, value, key) {
    return '<div class="mstat"' + (key ? ' data-peek="' + key + '"' : '') + '><span>' + label + '</span><strong class="num">' + value + '</strong></div>';
  }

  /* ---------- Pop-up preview kartu ringkasan (assets/js/peek.js) ----------
     Semua angka diambil dari data yang sudah dimuat: months (per bulan) & op_tx (per transaksi).
     Bulan Januari dibanding Desember tahun lalu hanya bila data tahun lalu sudah ada di cache. */
  function pkMonth(y, m) {   // data bulan (y, m) dari cache, null bila belum dimuat
    var d = y === state.year ? state.data : cache[y];
    return d ? d.months[m - 1] : null;
  }
  function pkPrev() {        // periode pembanding: bulan lalu, atau tahun lalu untuk mode "Semua bulan"
    if (!state.month) return cache[state.year - 1] ? yearTotal(cache[state.year - 1]) : null;
    return state.month > 1 ? state.data.months[state.month - 2] : pkMonth(state.year - 1, 12);
  }
  function pkPrevLabel() {
    if (!state.month) return String(state.year - 1);
    return state.month > 1 ? MH.BULAN[state.month - 2] : 'Desember ' + (state.year - 1);
  }
  function pkDelta(now, prev) {
    if (prev === null || prev === undefined) return '<span class="pk-delta">Belum ada data ' + esc(pkPrevLabel()) + '</span>';
    if (!prev) return '<span class="pk-delta">' + (now ? 'Baru ada di periode ini' : 'Sama dengan ' + esc(pkPrevLabel())) + '</span>';
    var p = (now - prev) / Math.abs(prev) * 100, up = p >= 0;
    return '<span class="pk-delta' + (up ? '' : ' is-down') + '">' + (up ? '▲ naik ' : '▼ turun ') +
      String(Math.abs(p).toFixed(1)).replace('.', ',') + '% dari ' + esc(pkPrevLabel()) + '</span>';
  }
  function pkTx() {          // transaksi periode terpilih (selain Batal, revenue > 0)
    return (state.data.op_tx || []).filter(function (t) { return !state.month || t.month === state.month; });
  }
  function pkFoot(href, text) { return '<div class="pk-foot"><a href="' + href + '">' + (text || 'Lihat detail') + ' →</a></div>'; }
  function pkTxRow(t, right, sub) {
    return '<li><span>' + esc(t.event) + '</span><b>' + right + '</b><small>' + esc(sub || (t.invoice_no + ' · ' + MH.date(t.tanggal))) + '</small></li>';
  }
  /** Garis mini 6 bulan terakhir (sampai bulan terpilih), satu sumbu, nol ditandai bila ada rugi */
  function pkSpark(key) {
    var end = state.month || 12, pts = [];
    for (var i = 5; i >= 0; i--) {
      var m = end - i, y = state.year;
      if (m < 1) { m += 12; y -= 1; }
      var d = pkMonth(y, m);
      if (d) pts.push({ label: MH.BULAN_PENDEK[m - 1], v: d[key] });
    }
    if (pts.length < 2) return '<p class="pk-empty">Grafik butuh minimal 2 bulan data.</p>';
    var W = 288, H = 64, pl = 2, pr = 2, pt = 6, pb = 16;
    var vals = pts.map(function (p) { return p.v; }), max = Math.max.apply(null, vals.concat(0)), min = Math.min.apply(null, vals.concat(0));
    var span = max - min || 1, step = (W - pl - pr) / (pts.length - 1);
    var x = function (i) { return pl + i * step; }, y = function (v) { return pt + (H - pt - pb) * (1 - (v - min) / span); };
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p.v).toFixed(1); }).join('');
    var last = pts.length - 1;
    return '<svg class="pk-spark" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Laba 6 bulan: ' +
      pts.map(function (p) { return p.label + ' ' + rp(p.v); }).join(', ') + '">' +
      (min < 0 ? '<line class="pk-zero" x1="0" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/>' : '') +
      '<path d="' + d + '"/><circle cx="' + x(last) + '" cy="' + y(pts[last].v) + '" r="3.5"/>' +
      pts.map(function (p, i) { return '<text x="' + x(i) + '" y="' + (H - 2) + '" text-anchor="' + (i === 0 ? 'start' : i === last ? 'end' : 'middle') + '">' + p.label + '</text>'; }).join('') +
      '</svg>';
  }
  var PEEK = {
    revenue: function () {
      var m = state.month ? state.data.months[state.month - 1] : yearTotal(state.data), prev = pkPrev();
      var top = pkTx().slice().sort(function (a, b) { return b.revenue - a.revenue; }).slice(0, 3);
      return '<p class="pk-label">Revenue · ' + esc(periodLabel()) + '</p><p class="pk-val num">' + rp(m.revenue) + '</p>' +
        pkDelta(m.revenue, prev ? prev.revenue : null) +
        '<p class="pk-sec">3 pemasukan terbesar</p>' +
        (top.length ? '<ul class="pk-list">' + top.map(function (t) { return pkTxRow(t, rp(t.revenue)); }).join('') + '</ul>'
                    : '<p class="pk-empty">Belum ada transaksi dengan revenue.</p>') +
        pkFoot('transaksi.php', 'Lihat transaksi');
    },
    operasional: function () {
      var m = state.month ? state.data.months[state.month - 1] : yearTotal(state.data);
      var c = { 'Gaji & Honor Crew': 0, 'Sewa Alat': 0, 'Transport & Akomodasi': 0, 'Lain-lain': 0 };
      pkTx().forEach(function (t) {
        c['Gaji & Honor Crew'] += t.crew; c['Sewa Alat'] += t.equipment; c['Transport & Akomodasi'] += t.transport;
        c['Lain-lain'] += Math.max(0, t.operational - t.crew - t.equipment - t.transport);
      });
      var rows = Object.keys(c).map(function (k) { return [k, c[k]]; }).filter(function (r) { return r[1] > 0; })
        .sort(function (a, b) { return b[1] - a[1]; });
      var tot = rows.reduce(function (s, r) { return s + r[1]; }, 0);
      return '<p class="pk-label">Operasional · ' + esc(periodLabel()) + '</p><p class="pk-val num">' + rp(m.operational) + '</p>' +
        '<span class="pk-delta">' + (m.revenue ? MH.pct(m.operational, m.revenue, 1) + ' dari revenue' : 'Belum ada revenue') + '</span>' +
        '<p class="pk-sec">Rincian per kategori</p>' +
        (rows.length ? '<ul class="pk-list">' + rows.map(function (r) {
          var p = tot ? r[1] / tot * 100 : 0;
          return '<li><span>' + r[0] + '</span><b>' + rp(r[1]) + '</b><span class="pk-bar" aria-hidden="true"><i style="width:' + p.toFixed(1) + '%"></i></span>' +
            '<small>' + String(p.toFixed(1)).replace('.', ',') + '% dari total operasional</small></li>';
        }).join('') + '</ul>' : '<p class="pk-empty">Belum ada biaya operasional.</p>') +
        pkFoot('laporan.php?filter=keluar', 'Lihat pengeluaran');
    },
    laba: function () {
      var m = state.month ? state.data.months[state.month - 1] : yearTotal(state.data), prev = pkPrev();
      return '<p class="pk-label">Laba · ' + esc(periodLabel()) + '</p><p class="pk-val num">' + signed(m.profit) + '</p>' +
        pkDelta(m.profit, prev ? prev.profit : null) +
        '<p class="pk-sec">Laba 6 bulan terakhir</p>' + pkSpark('profit') +
        pkFoot('laporan.php', 'Lihat laporan keuangan');
    },
    margin: function () {
      var m = state.month ? state.data.months[state.month - 1] : yearTotal(state.data);
      var tx = pkTx(), big = tx.slice().sort(function (a, b) { return b.revenue - a.revenue; })[0];
      return '<p class="pk-label">Margin · Transaksi · ' + esc(periodLabel()) + '</p>' +
        '<p class="pk-val num">' + MH.pct(m.profit, m.revenue, 1) + ' · ' + m.count + ' transaksi</p>' +
        '<ul class="pk-list" style="margin-top:12px">' +
          '<li><span>Rata-rata revenue per transaksi</span><b>' + (m.count ? rp(Math.round(m.revenue / m.count)) : '—') + '</b></li>' +
          '<li><span>Rata-rata laba per transaksi</span><b>' + (m.count ? signed(Math.round(m.profit / m.count)) : '—') + '</b></li>' +
        '</ul>' +
        '<p class="pk-sec">Transaksi terbesar</p>' +
        (big ? '<ul class="pk-list">' + pkTxRow(big, rp(big.revenue), big.invoice_no + ' · margin ' +
          MH.pct(big.revenue - big.operational, big.revenue, 1) + ' · ' + MH.date(big.tanggal)) + '</ul>' : '<p class="pk-empty">Belum ada transaksi.</p>') +
        pkFoot('transaksi.php', 'Lihat transaksi');
    },
    bulan: function () {
      if (popOpen) return null;   // dropdown bulan sedang terbuka
      var now = new Date(), btn = [];
      for (var i = 0; i < 3; i++) {
        var d = new Date(now.getFullYear(), now.getMonth() - i, 1), y = d.getFullYear(), m = d.getMonth() + 1;
        var on = state.year === y && state.month === m, dm = pkMonth(y, m);
        btn.push('<button type="button" data-pk-y="' + y + '" data-pk-m="' + m + '"' + (on ? ' class="is-active" aria-pressed="true"' : '') + '>' +
          MH.BULAN_PENDEK[m - 1] + ' ' + String(y).slice(2) + '<small>' + (dm ? dm.count + ' transaksi' : (i === 0 ? 'bulan ini' : '')) + '</small></button>');
      }
      return '<p class="pk-label">Pilih bulan cepat</p><p class="pk-val" style="font-size:18px">' + esc(periodLabel()) + '</p>' +
        '<p class="pk-sec">3 bulan terakhir</p><div class="pk-quick">' + btn.join('') +
        '<button type="button" class="pk-all" data-pk-y="' + state.year + '" data-pk-m="0">Semua bulan ' + state.year + '</button></div>';
    }
  };
  // Tombol pilih bulan cepat di pop-up kartu Bulan (pop-up ada di <body>)
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.peek-pop [data-pk-y]');
    if (b) select(Number(b.dataset.pkY), Number(b.dataset.pkM));
  });
  /* ---------- Pop-up kotak lain di Ringkasan (KPI, Status Pembayaran, Komposisi, Kas, Leads, Inventaris, Database, Jadwal) ----------
     KPI atas = SEMUA transaksi (sepanjang waktu, sama dengan angkanya); rincian per transaksi diambil dari tahun terpilih. */
  function pkYearTx() { return (state.data.op_tx || []).slice(); }
  function pkTop(list, key, n) { return list.filter(function (t) { return t[key] > 0; }).sort(function (a, b) { return b[key] - a[key]; }).slice(0, n || 3); }
  function pkBars(rows, total) {
    return '<ul class="pk-list">' + rows.map(function (r) {
      var p = total ? r[1] / total * 100 : 0;
      return '<li><span>' + esc(r[0]) + '</span><b>' + rp(r[1]) + '</b><span class="pk-bar" aria-hidden="true"><i style="width:' + p.toFixed(1) + '%"></i></span>' +
        '<small>' + String(p.toFixed(1)).replace('.', ',') + '%' + (r[2] ? ' · ' + esc(r[2]) : '') + '</small></li>';
    }).join('') + '</ul>';
  }
  function pkBest(key) {
    var best = null;
    state.data.months.forEach(function (m) { if (m.count && (!best || m[key] > best[key])) best = m; });
    return best;
  }
  function pkCat(key, label, link) {
    var k = state.data.kpi, tot = k.transport + k.crew + k.equipment;
    var top = pkTop(pkYearTx(), key);
    return '<p class="pk-label">' + label + ' · semua transaksi</p><p class="pk-val num">' + rp(k[key]) + '</p>' +
      '<span class="pk-delta">' + (tot ? MH.pct(k[key], tot, 1) + ' dari 3 pos operasional' : 'Belum ada biaya') + '</span>' +
      '<p class="pk-sec">Paling besar di ' + state.year + '</p>' +
      (top.length ? '<ul class="pk-list">' + top.map(function (t) { return pkTxRow(t, rp(t[key])); }).join('') + '</ul>' : '<p class="pk-empty">Belum ada.</p>') +
      pkFoot(link, 'Lihat pengeluaran');
  }
  function pkPiutang() {
    return pkYearTx().map(function (t) { return Object.assign({}, t, { sisa: Math.max(0, t.revenue - t.dp) }); })
      .filter(function (t) { return t.sisa > 0; }).sort(function (a, b) { return b.sisa - a.sisa; });
  }
  Object.assign(PEEK, {
    'k-rev': function () {
      var k = state.data.kpi, y = yearTotal(state.data), best = pkBest('revenue');
      return '<p class="pk-label">Revenue · semua transaksi</p><p class="pk-val num">' + rp(k.revenue) + '</p>' +
        '<ul class="pk-list" style="margin-top:10px"><li><span>Tahun ' + state.year + '</span><b>' + rp(y.revenue) + '</b><small>' + y.count + ' transaksi</small></li>' +
        (best ? '<li><span>Bulan terbaik</span><b>' + rp(best.revenue) + '</b><small>' + MH.BULAN[best.month - 1] + ' · ' + best.count + ' transaksi</small></li>' : '') + '</ul>' +
        '<p class="pk-sec">3 transaksi terbesar ' + state.year + '</p>' +
        '<ul class="pk-list">' + pkTop(pkYearTx(), 'revenue').map(function (t) { return pkTxRow(t, rp(t.revenue)); }).join('') + '</ul>' +
        pkFoot('transaksi.php', 'Lihat transaksi');
    },
    'k-ops': function () {
      var k = state.data.kpi, rest = Math.max(0, k.operational - k.transport - k.crew - k.equipment);
      var rows = [['Gaji & Honor Crew', k.crew], ['Sewa Alat', k.equipment], ['Transport & Akomodasi', k.transport], ['Lain-lain', rest]]
        .filter(function (r) { return r[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; });
      return '<p class="pk-label">Total Operasional · semua transaksi</p><p class="pk-val num">' + rp(k.operational) + '</p>' +
        '<span class="pk-delta">' + MH.pct(k.operational, k.revenue, 1) + ' dari revenue</span>' +
        '<p class="pk-sec">Per kategori</p>' + (rows.length ? pkBars(rows, k.operational) : '<p class="pk-empty">Belum ada biaya.</p>') +
        pkFoot('laporan.php?filter=keluar', 'Lihat pengeluaran');
    },
    'k-net': function () {
      var k = state.data.kpi, best = pkBest('profit'), saved = state.month;
      state.month = 0;   // garis 6 bulan terakhir tahun terpilih (bukan bulan yang dipilih di kartu)
      var spark = pkSpark('profit');
      state.month = saved;
      return '<p class="pk-label">Net Profit · semua transaksi</p><p class="pk-val num">' + signed(k.net_profit) + '</p>' +
        '<span class="pk-delta">Margin ' + MH.pct(k.net_profit, k.revenue, 1) + '</span>' +
        (best ? '<ul class="pk-list" style="margin-top:10px"><li><span>Laba terbesar</span><b>' + signed(best.profit) + '</b><small>' + MH.BULAN[best.month - 1] + ' ' + state.year + '</small></li></ul>' : '') +
        '<p class="pk-sec">Laba per bulan ' + state.year + '</p>' + spark +
        pkFoot('laporan.php', 'Lihat laporan keuangan');
    },
    'k-sisa': function () {
      var k = state.data.kpi, list = pkPiutang(), paid = Math.min(k.dp, k.revenue);
      return '<p class="pk-label">Sisa Tagihan / Piutang · semua transaksi</p><p class="pk-val num">' + rp(k.sisa) + '</p>' +
        '<span class="pk-delta">Sudah masuk ' + rp(paid) + ' (' + MH.pct(paid, k.revenue, 1) + ')</span>' +
        '<p class="pk-sec">Piutang terbesar ' + state.year + ' · ' + list.length + ' transaksi belum lunas</p>' +
        (list.length ? '<ul class="pk-list">' + list.slice(0, 3).map(function (t) {
          return pkTxRow(t, rp(t.sisa), t.invoice_no + ' · dibayar ' + rp(t.dp) + ' dari ' + rp(t.revenue));
        }).join('') + '</ul>' : '<p class="pk-empty">Semua transaksi sudah lunas 👍</p>') +
        pkFoot('transaksi.php', 'Lihat transaksi');
    },
    pay: function () { return PEEK['k-sisa'](); },
    'c-transport': function () { return pkCat('transport', 'Transport & Akomodasi', 'laporan.php?filter=keluar'); },
    'c-crew': function () { return pkCat('crew', 'Gaji & Honor Crew', 'laporan.php?filter=keluar'); },
    'c-equipment': function () { return pkCat('equipment', 'Sewa Alat', 'laporan.php?filter=keluar'); },
    op: function (card) {
      var k = card.dataset.op, tier = OP_TIER.find(function (x) { return x.k === k; });
      var list = pkTx().filter(function (t) { return opTier(t.pct) === k; }).sort(function (a, b) { return b.pct - a.pct; });
      return '<p class="pk-label">Rasio operasional ' + esc(tier ? tier.sub : '') + ' · ' + esc(periodLabel()) + '</p>' +
        '<p class="pk-val num">' + list.length + ' transaksi</p>' +
        '<span class="pk-delta">Klik kotak untuk menyaring daftar</span>' +
        (list.length ? '<ul class="pk-list" style="margin-top:10px">' + list.slice(0, 3).map(function (t) {
          return pkTxRow(t, String(t.pct).replace('.', ',') + '%', 'operasional ' + rp(t.operational) + ' dari ' + rp(t.revenue));
        }).join('') + '</ul>' : '');
    },
    'kas-saldo': function () {
      var K = state.data.kas;
      if (!K) return null;
      var net = K.masuk_bulan - K.keluar_bulan;
      return '<p class="pk-label">Saldo kas</p><p class="pk-val num">' + signed(K.saldo) + '</p>' +
        '<ul class="pk-list" style="margin-top:10px">' +
          '<li><span>Masuk bulan ini</span><b>' + rp(K.masuk_bulan) + '</b></li>' +
          '<li><span>Keluar bulan ini</span><b>' + rp(K.keluar_bulan) + '</b></li>' +
          '<li><span>Selisih bulan ini</span><b>' + signed(net) + '</b></li></ul>' +
        (K.tanpa_nota ? '<p class="pk-empty">⚠ ' + K.tanpa_nota + ' pengeluaran tahun ini belum ada notanya.</p>' : '') +
        pkFoot('laporan.php', 'Buka Laporan Keuangan');
    },
    'kas-in': function () {
      var K = state.data.kas, now = new Date(), m = now.getMonth() + 1;
      var top = pkTop(pkYearTx().filter(function (t) { return t.month === m && state.year === now.getFullYear(); }), 'revenue');
      return '<p class="pk-label">Uang masuk bulan ini</p><p class="pk-val num">' + rp(K ? K.masuk_bulan : 0) + '</p>' +
        '<p class="pk-sec">Revenue transaksi terbesar bulan ini</p>' +
        (top.length ? '<ul class="pk-list">' + top.map(function (t) { return pkTxRow(t, rp(t.revenue)); }).join('') + '</ul>' : '<p class="pk-empty">Belum ada transaksi bulan ini.</p>') +
        pkFoot('laporan.php?filter=masuk', 'Lihat pemasukan');
    },
    'kas-out': function () {
      var K = state.data.kas, now = new Date(), m = now.getMonth() + 1, c = { crew: 0, equipment: 0, transport: 0 };
      pkYearTx().forEach(function (t) { if (t.month === m && state.year === now.getFullYear()) { c.crew += t.crew; c.equipment += t.equipment; c.transport += t.transport; } });
      var rows = [['Gaji & Honor Crew', c.crew], ['Sewa Alat', c.equipment], ['Transport & Akomodasi', c.transport]].filter(function (r) { return r[1] > 0; })
        .sort(function (a, b) { return b[1] - a[1]; });
      var tot = c.crew + c.equipment + c.transport;
      return '<p class="pk-label">Uang keluar bulan ini</p><p class="pk-val num">' + rp(K ? K.keluar_bulan : 0) + '</p>' +
        '<p class="pk-sec">Dari transaksi bulan ini</p>' + (rows.length ? pkBars(rows, tot) : '<p class="pk-empty">Belum ada biaya transaksi bulan ini.</p>') +
        pkFoot('laporan.php?filter=keluar', 'Lihat pengeluaran');
    },
    'ld-hold': function () {
      var L = state.data.leads;
      if (!L) return null;
      return '<p class="pk-label">Lead Hold · perlu follow-up</p><p class="pk-val num">' + MH.num(L.hold) + ' lead</p>' +
        '<span class="pk-delta">Potensi ' + rp(L.hold_potential || 0) + '</span>' +
        '<p class="pk-sec">Lead HOT terbaru</p>' +
        (L.hot.length ? '<ul class="pk-list">' + L.hot.map(function (l) {
          return '<li><span>' + esc(l.client_name + (l.company ? ' · ' + l.company : '')) + '</span><b>' + (l.contract_value ? rp(l.contract_value) : '—') + '</b><small>' + esc(l.services || l.stage) + '</small></li>';
        }).join('') + '</ul>' : '<p class="pk-empty">Belum ada lead HOT.</p>') +
        pkFoot('leads.php', 'Buka Leads');
    },
    'ld-conv': function () {
      var L = state.data.leads;
      if (!L) return null;
      return '<p class="pk-label">Konversi bulan ini</p><p class="pk-val num">' + MH.pct(L.month_deal, L.month_total, 0) + '</p>' +
        '<ul class="pk-list" style="margin-top:10px"><li><span>Lead masuk bulan ini</span><b>' + L.month_total + '</b></li>' +
        '<li><span>Jadi deal</span><b>' + L.month_deal + '</b></li>' +
        '<li><span>Semua lead · deal</span><b>' + L.total + ' · ' + L.deal + '</b><small>konversi total ' + MH.pct(L.deal, L.total, 0) + '</small></li>' +
        '<li><span>Nilai deal</span><b>' + rp(L.deal_value || 0) + '</b></li></ul>' + pkFoot('leads.php', 'Buka Leads');
    },
    'iv-used': function () {
      var I = state.data.inventory;
      if (!I) return null;
      return '<p class="pk-label">Alat sedang dipakai</p><p class="pk-val num">' + MH.num(I.used) + ' unit</p>' +
        '<span class="pk-delta">' + MH.pct(I.used, I.units, 0) + ' dari ' + MH.num(I.units) + ' unit</span>' +
        '<ul class="pk-list" style="margin-top:10px"><li><span>Jenis alat</span><b>' + MH.num(I.kinds) + '</b></li>' +
        '<li><span>Tersedia</span><b>' + MH.num(Math.max(0, I.units - I.used - I.broken)) + ' unit</b></li>' +
        '<li><span>Servis / rusak</span><b>' + MH.num(I.broken) + ' unit</b></li></ul>' + pkFoot('inventaris.php?filter=used', 'Lihat alat dipakai');
    },
    'iv-broken': function () {
      var I = state.data.inventory;
      if (!I) return null;
      return '<p class="pk-label">Servis / rusak</p><p class="pk-val num">' + MH.num(I.broken) + ' unit</p>' +
        '<span class="pk-delta">' + MH.pct(I.broken, I.units, 1) + ' dari ' + MH.num(I.units) + ' unit</span>' +
        pkFoot('inventaris.php?filter=broken', 'Lihat alat servis');
    },
    'db-cust': function () {
      var c = {}, top;
      pkYearTx().forEach(function (t) { if (t.client) { c[t.client] = c[t.client] || [0, 0]; c[t.client][0] += t.revenue; c[t.client][1]++; } });
      top = Object.keys(c).map(function (k) { return [k, c[k][0], c[k][1] + ' transaksi']; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3);
      return '<p class="pk-label">Customer</p><p class="pk-val num">' + MH.num(state.data.counts.customers) + '</p>' +
        '<p class="pk-sec">Customer terbesar ' + state.year + '</p>' +
        (top.length ? '<ul class="pk-list">' + top.map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>' + rp(r[1]) + '</b><small>' + r[2] + '</small></li>'; }).join('') + '</ul>'
                    : '<p class="pk-empty">Belum ada.</p>') + pkFoot('customer.php', 'Buka Customer');
    },
    'db-eq': function () {
      var I = state.data.inventory;
      return '<p class="pk-label">Alat (daftar harga)</p><p class="pk-val num">' + MH.num(state.data.counts.equipment) + '</p>' +
        (I ? '<ul class="pk-list" style="margin-top:10px"><li><span>Unit di inventaris</span><b>' + MH.num(I.units) + '</b></li>' +
             '<li><span>Sedang dipakai</span><b>' + MH.num(I.used) + '</b></li></ul>' : '') +
        pkFoot('pengaturan.php?tab=harga-alat', 'Buka Harga Alat');
    },
    'db-tx': function () {
      var st = {};
      pkYearTx().forEach(function (t) { st[t.status] = (st[t.status] || 0) + 1; });
      return '<p class="pk-label">Total order</p><p class="pk-val num">' + MH.num(state.data.counts.transactions) + '</p>' +
        '<p class="pk-sec">Status ' + state.year + ' (selain Batal)</p>' +
        '<ul class="pk-list">' + Object.keys(st).map(function (k) { return '<li><span>' + esc(k) + '</span><b>' + st[k] + '</b></li>'; }).join('') + '</ul>' +
        pkFoot('transaksi.php', 'Buka Transaksi');
    },
    upc: function (card) {
      var e = (state.data.upcoming || [])[Number(card.dataset.i)];
      if (!e) return null;
      var jam = [['Standby', e.standby_time], ['Loading in', e.load_in_time], ['Ready', e.ready_time], ['Running', e.running_time], ['Loading out', e.load_out_time]]
        .filter(function (j) { return j[1]; });
      return '<p class="pk-label">' + esc(MH.date(e.event_date)) + ' · ' + esc(e.status) + '</p><p class="pk-val" style="font-size:18px">' + esc(e.event_name || 'Event belum diberi nama') + '</p>' +
        '<span class="pk-delta">' + esc([e.customer_name, e.location].filter(Boolean).join(' · ') || e.invoice_no) + '</span>' +
        (jam.length ? '<p class="pk-sec">Jam</p><ul class="pk-list">' + jam.map(function (j) { return '<li><span>' + j[0] + '</span><b>' + MH.jam(j[1]) + '</b></li>'; }).join('') + '</ul>' : '') +
        ((e.crew || []).length ? '<p class="pk-sec">Crew</p><ul class="pk-list">' + e.crew.map(function (c) { return '<li><span>' + esc(c.name || '—') + '</span><b>' + esc(c.role || '') + '</b></li>'; }).join('') + '</ul>' : '') +
        ((e.conflicts || []).length ? '<p class="pk-empty">⚠ Ada bentrok jadwal.</p>' : '') +
        pkFoot('transaksi.php?inv=' + encodeURIComponent(e.invoice_no), 'Buka transaksi');
    }
  });

  if (MH.peek) {
    // Satu pendaftaran untuk SEMUA kotak bertanda data-peek di halaman (termasuk yang dirender ulang)
    $('.mpick__card').setAttribute('data-peek', 'bulan');
    MH.peek(document.querySelector('main') || document.body, {
      selector: '[data-peek]',
      content: function (card) { var f = PEEK[card.dataset.peek]; return f && state.data ? f(card) : null; },
      label: function (card) { return 'Detail ' + (card.querySelector('span') ? card.querySelector('span').textContent : 'kartu'); }
    });
  }

  // Tombol ‹ › / dropdown di kartu Bulan dipakai → tutup pop-up (isinya untuk bulan lama)
  $('.mpick__card').addEventListener('click', function (e) { if (e.target.closest('button') && MH.peek && MH.peek.close) MH.peek.close(); });

  /* ---------- Rasio operasional per transaksi (batas 30% & 40% dari revenue) ---------- */
  var OP_TIER = [
    { k: 'aman', label: 'Aman', sub: '≤ 30%', test: function (p) { return p <= 30; } },
    { k: 'o30', label: 'Di atas 30%', sub: '30–40%', test: function (p) { return p > 30 && p <= 40; } },
    { k: 'o40', label: 'Di atas 40%', sub: '> 40%', test: function (p) { return p > 40; } }
  ];
  var opFilter = 'over', opAll = false;
  function opTier(p) { return p > 40 ? 'o40' : p > 30 ? 'o30' : 'aman'; }
  function renderOp() {
    var rows = (state.data.op_tx || []).filter(function (t) { return !state.month || t.month === state.month; });
    var n = { aman: 0, o30: 0, o40: 0 };
    rows.forEach(function (t) { n[opTier(t.pct)]++; });
    $('#op-sub').textContent = 'Operasional ÷ revenue · ' + periodLabel() + ' · ' + rows.length + ' transaksi';
    $('#op-sum').innerHTML = OP_TIER.map(function (x) {
      var on = opFilter === x.k || (opFilter === 'over' && x.k !== 'aman');
      return '<button type="button" class="op-chip op-chip--' + x.k + (on ? ' is-active' : '') + '" data-peek="op" data-op="' + x.k + '" aria-pressed="' + on + '">' +
        '<span>' + x.label + ' <small>' + x.sub + '</small></span><strong class="num">' + n[x.k] + '</strong></button>';
    }).join('');
    var list = rows.filter(function (t) { var k = opTier(t.pct); return opFilter === 'over' ? k !== 'aman' : k === opFilter; });
    var shown = opAll ? list : list.slice(0, 6);
    $('#op-list').innerHTML = shown.length ? shown.map(function (t) {
      var k = opTier(t.pct), w = Math.min(100, t.pct);
      return '<li class="op-row op-row--' + k + '"><a href="transaksi.php?inv=' + encodeURIComponent(t.invoice_no) + '">' +
        '<span class="op-row__txt"><strong>' + esc(t.event) + '</strong><small>' + esc([t.invoice_no, MH.date(t.tanggal), t.status].join(' · ')) + '</small></span>' +
        '<span class="op-row__val"><strong class="num">' + String(t.pct).replace('.', ',') + '%</strong>' +
          (k !== 'aman' ? '<em>' + (k === 'o40' ? 'Over 40%' : 'Over 30%') + '</em>' : '<em class="is-ok">Aman</em>') + '</span>' +
        '<small class="op-row__rp num">Operasional ' + rp(t.operational) + ' dari revenue ' + rp(t.revenue) + '</small>' +
        '<span class="op-bar" aria-hidden="true"><i style="width:' + w + '%"></i><b style="left:30%"></b><b style="left:40%"></b></span></a></li>';
    }).join('') + (list.length > 6 ? '<li class="op-more"><button type="button" class="card__link" id="op-more">' +
      (opAll ? 'Tampilkan lebih sedikit' : 'Tampilkan semua (' + list.length + ')') + '</button></li>' : '')
      : '<li class="op-empty">' + (rows.length ? (opFilter === 'aman' ? 'Belum ada transaksi dengan operasional ≤ 30%.' : 'Tidak ada transaksi yang over — semua operasional ≤ 30% 👍')
        : 'Belum ada transaksi dengan revenue di ' + periodLabel() + '.') + '</li>';
  }
  $('#op-sum').addEventListener('click', function (e) {
    var b = e.target.closest('[data-op]');
    if (!b) return;
    var k = b.dataset.op;
    opFilter = opFilter === k ? 'over' : k;   // klik lagi → kembali ke semua yang over
    opAll = false;
    renderOp();
  });
  $('#op-list').addEventListener('click', function (e) { if (e.target.closest('#op-more')) { opAll = !opAll; renderOp(); } });

  function renderMonthStats() {
    var m = state.month ? state.data.months[state.month - 1] : yearTotal(state.data);
    $('#m-stats').innerHTML =
      stat('Revenue', rp(m.revenue), 'revenue') +
      stat('Operasional', rp(m.operational), 'operasional') +
      stat('Laba', signed(m.profit), 'laba') +
      stat('Margin · Transaksi', MH.pct(m.profit, m.revenue, 1) + ' · ' + m.count, 'margin');
  }

  function renderYearSelect() {
    var years = state.data.years.slice();
    if (years.indexOf(state.year) === -1) years.push(state.year);
    years.sort(function (a, b) { return b - a; });
    $('#m-year').innerHTML = years.map(function (y) {
      return '<option value="' + y + '"' + (y === state.year ? ' selected' : '') + '>' + y + '</option>';
    }).join('');
  }
  $('#m-year').addEventListener('change', function () { select(Number(this.value), state.month); });

  function renderTable() {
    var months = state.data.months.filter(function (m) { return m.count > 0; });
    var body = $('#m-body'), foot = $('#m-foot');
    if (!months.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty">Belum ada transaksi di tahun ini.</td></tr>';
      foot.innerHTML = '';
      return;
    }
    body.innerHTML = months.map(function (m) {
      return '<tr><td>' + MH.BULAN[m.month - 1] + '</td>' +
        '<td class="r">' + m.count + '</td><td class="r">' + rp(m.revenue) + '</td>' +
        '<td class="r">' + rp(m.operational) + '</td><td class="r">' + signed(m.profit) + '</td>' +
        '<td class="r">' + MH.pct(m.profit, m.revenue, 1) + '</td></tr>';
    }).join('');
    var T = yearTotal(state.data);
    foot.innerHTML = '<tr><td>Total ' + state.year + '</td>' +
      '<td class="r">' + T.count + '</td><td class="r">' + rp(T.revenue) + '</td>' +
      '<td class="r">' + rp(T.operational) + '</td><td class="r">' + signed(T.profit) + '</td>' +
      '<td class="r">' + MH.pct(T.profit, T.revenue, 1) + '</td></tr>';
  }

  /* ---------------- Grafik ---------------- */
  /** Batang dengan ujung atas membulat 4px, dasar persegi */
  var plot = $('#m-plot'), tip = $('#m-tip'), chart = $('#m-chart');

  /*
   * Kurva halus monoton (Fritsch–Carlson): melewati tepat setiap titik data dan tidak "melendung"
   * melebihi nilai di antara dua bulan (tidak ada puncak/lembah palsu, tidak turun di bawah 0 sendiri).
   */
  function smoothPath(pts) {
    var n = pts.length;
    if (!n) return '';
    if (n === 1) return 'M' + pts[0][0] + ',' + pts[0][1];
    var dx = [], dy = [], m = [], t = [];
    for (var i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dy[i] / dx[i]; }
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
  /** Langkah sumbu Y yang "rapi" (1/2/2,5/5 × 10^n) */
  function niceStep(range, ticks) {
    var raw = range / ticks, p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  var chartGeo = null, drawn = {};

  function renderChart() {
    var months = state.data.months;
    var W = Math.max(320, plot.clientWidth), H = 280;
    var pad = { l: 52, r: 16, t: 18, b: 30 };
    var pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;

    // Bulan yang belum terjadi (tahun berjalan) tidak digambar — kurva tidak "anjlok" ke 0 palsu
    var now = new Date(), last = 12;
    if (state.year === now.getFullYear()) last = now.getMonth() + 1;
    else if (state.year > now.getFullYear()) last = 0;
    months.forEach(function (m) { if (m.count && m.month > last) last = m.month; });   // ada job terjadwal → tetap tampil
    // Mulai satu bulan sebelum transaksi pertama (titik awal 0) — bulan kosong sebelumnya tidak jadi garis datar panjang
    var first = 1;
    for (var f = 0; f < 12; f++) if (months[f].count) { first = Math.max(1, f); break; }

    var max = 0, min = 0;
    months.forEach(function (m) { if (m.month <= last && m.month >= first) { max = Math.max(max, m.revenue, m.profit); min = Math.min(min, m.profit); } });
    var step = niceStep(Math.max(5e6, max - min), 4);
    var top = Math.max(step, Math.ceil(max / step) * step), bot = min < 0 ? Math.floor(min / step) * step : 0;
    var y = function (v) { return pad.t + ph - ((v - bot) / (top - bot)) * ph; };
    // Sumbu X mulai dari bulan data pertama (min. 6 bulan terlihat) → kurva memakai seluruh lebar grafik
    var start = Math.min(first, 7), cols = 13 - start;
    var band = pw / cols, xc = function (i) { return pad.l + band * (i - (start - 1)) + band / 2; };

    var svg = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="Kurva revenue dan laba per bulan ' + state.year + '">' +
      '<defs><linearGradient id="rev-fill" x1="0" x2="0" y1="0" y2="1">' +
      '<stop offset="0%" class="chart__fill-top"/><stop offset="100%" class="chart__fill-bot"/></linearGradient></defs>';
    for (var v = bot; v <= top + 1; v += step) {
      var gy = Math.round(y(v)) + .5;
      svg += '<line class="chart__grid' + (v === 0 ? ' chart__grid--base' : '') + '" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + gy + '" y2="' + gy + '"/>' +
             '<text class="chart__ytick" x="' + (pad.l - 10) + '" y="' + gy + '" dy="0.32em" text-anchor="end">' + jt(v) + '</text>';
    }
    // Pita per bulan (klik/keyboard pilih bulan) + label bulan
    months.forEach(function (m, i) {
      if (m.month < start) return;
      var sel = m.month === state.month, future = m.month > last, kosong = m.month < first;
      svg += '<g class="chart__month' + (sel ? ' is-selected' : '') + (future ? ' is-future' : '') + (kosong ? ' is-empty' : '') + '" data-m="' + m.month + '" tabindex="0" role="button" ' +
        'aria-pressed="' + sel + '" aria-label="' + MH.BULAN[i] + ': revenue ' + rp(m.revenue) + ', laba ' + signed(m.profit) + '">' +
        '<rect class="chart__band" x="' + (xc(i) - band / 2 + 2) + '" y="' + pad.t + '" width="' + (band - 4) + '" height="' + (ph + pad.b - 4) + '" rx="8"/>' +
        '<text class="chart__xtick" x="' + xc(i) + '" y="' + (H - 9) + '" text-anchor="middle">' + MH.BULAN_PENDEK[i] + '</text></g>';
    });
    var shown = months.filter(function (m) { return m.month <= last && m.month >= first; });
    var rev = shown.map(function (m) { return [xc(m.month - 1), y(m.revenue)]; });
    var pro = shown.map(function (m) { return [xc(m.month - 1), y(m.profit)]; });
    if (rev.length) {
      var revPath = smoothPath(rev), base = y(Math.max(0, bot));
      svg += '<path class="chart__area" d="' + revPath + 'L' + rev[rev.length - 1][0].toFixed(1) + ',' + base + 'L' + rev[0][0].toFixed(1) + ',' + base + 'Z"/>' +
             '<path class="chart__line chart__line--profit" d="' + smoothPath(pro) + '"/>' +
             '<path class="chart__line chart__line--rev" d="' + revPath + '"/>';
      // Label langsung di ujung kurva
      var lr = rev[rev.length - 1], lp = pro[pro.length - 1], gap = Math.abs(lr[1] - lp[1]) < 14 ? 8 : 0;
      svg += '<text class="chart__end" x="' + (lr[0] + 8) + '" y="' + (lr[1] - gap) + '" dy="0.32em">Revenue</text>' +
             '<text class="chart__end chart__end--muted" x="' + (lp[0] + 8) + '" y="' + (lp[1] + gap) + '" dy="0.32em">Laba</text>';
      // Titik bulan terpilih
      if (state.month && state.month <= last && state.month >= first) {
        var sm = months[state.month - 1], sx = xc(state.month - 1);
        svg += '<line class="chart__guide" x1="' + sx + '" x2="' + sx + '" y1="' + pad.t + '" y2="' + (pad.t + ph) + '"/>' +
               '<circle class="chart__pt chart__pt--profit" cx="' + sx + '" cy="' + y(sm.profit) + '" r="4.5"/>' +
               '<circle class="chart__pt chart__pt--rev" cx="' + sx + '" cy="' + y(sm.revenue) + '" r="5"/>';
      }
    }
    // Lapisan hover (crosshair + 2 titik)
    svg += '<g class="chart__hover" id="m-hover" hidden><line class="chart__cross" y1="' + pad.t + '" y2="' + (pad.t + ph) + '"/>' +
           '<circle class="chart__pt chart__pt--profit" r="4.5"/><circle class="chart__pt chart__pt--rev" r="5"/></g>';
    svg += '</svg>';
    plot.innerHTML = svg;
    if (!rev.length) plot.insertAdjacentHTML('beforeend', '<p class="chart__none">Belum ada data di ' + state.year + '.</p>');
    chartGeo = { y: y, xc: xc, last: last, first: first };

    // Animasi gambar garis sekali per tahun (tidak tiap ganti bulan)
    var line = plot.querySelector('.chart__line--rev');
    if (line && !drawn[state.year] && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      drawn[state.year] = true;
      var len = line.getTotalLength();
      line.style.strokeDasharray = len; line.style.strokeDashoffset = len;
      line.getBoundingClientRect();
      line.style.transition = 'stroke-dashoffset .9s cubic-bezier(.22,1,.36,1)';
      line.style.strokeDashoffset = 0;
      setTimeout(function () { line.style.strokeDasharray = ''; line.style.transition = ''; }, 950);
    }
  }

  function showTip(g) {
    var m = state.data.months[Number(g.dataset.m) - 1];
    var future = chartGeo && m.month > chartGeo.last;
    var kosong = chartGeo && m.month < chartGeo.first;
    tip.innerHTML = '<strong>' + MH.BULAN[m.month - 1] + ' ' + state.year + '</strong>' + (future || kosong
      ? '<span class="chart__tip-muted">' + (future ? 'Bulan belum berjalan' : 'Belum ada transaksi') + '</span>'
      : '<span><i class="legend__line"></i>Revenue<b class="num">' + rp(m.revenue) + '</b></span>' +
        '<span><i class="legend__line legend__line--dash"></i>Laba<b class="num">' + signed(m.profit) + '</b></span>' +
        '<span class="chart__tip-muted">' + m.count + ' transaksi' + (m.revenue ? ' · margin ' + MH.pct(m.profit, m.revenue, 1) : '') + '</span>');
    tip.hidden = false;
    // Crosshair + titik di kedua kurva
    var hv = plot.querySelector('#m-hover');
    if (hv && chartGeo) {
      if (future || kosong) hv.setAttribute('hidden', '');
      else {
        var x = chartGeo.xc(m.month - 1);
        hv.removeAttribute('hidden');
        hv.querySelector('line').setAttribute('x1', x); hv.querySelector('line').setAttribute('x2', x);
        hv.querySelector('.chart__pt--rev').setAttribute('cx', x); hv.querySelector('.chart__pt--rev').setAttribute('cy', chartGeo.y(m.revenue));
        hv.querySelector('.chart__pt--profit').setAttribute('cx', x); hv.querySelector('.chart__pt--profit').setAttribute('cy', chartGeo.y(m.profit));
      }
    }
    var cr = chart.getBoundingClientRect(), br = g.querySelector('.chart__band').getBoundingClientRect();
    var ty = future || kosong || !chartGeo ? br.top - cr.top + 20 : (plot.getBoundingClientRect().top - cr.top) + chartGeo.y(Math.max(m.revenue, m.profit)) - 12;
    var left = br.left - cr.left + br.width / 2 - tip.offsetWidth / 2;
    left = Math.max(0, Math.min(left, cr.width - tip.offsetWidth));
    tip.style.left = left + 'px';
    tip.style.top = Math.max(0, ty - tip.offsetHeight) + 'px';
  }
  function hideTip() { tip.hidden = true; var hv = plot.querySelector('#m-hover'); if (hv) hv.setAttribute('hidden', ''); }

  plot.addEventListener('mouseover', function (e) { var g = e.target.closest('.chart__month'); if (g) showTip(g); });
  plot.addEventListener('mouseleave', hideTip);
  plot.addEventListener('focusin', function (e) { var g = e.target.closest('.chart__month'); if (g) showTip(g); });
  plot.addEventListener('focusout', hideTip);

  // Klik / keyboard di grafik → ganti bulan di kartu
  function chartSelect(m) {
    select(state.year, m).then(function () {
      var g = plot.querySelector('[data-m="' + m + '"]');
      if (g) { g.focus(); showTip(g); }
    });
  }
  plot.addEventListener('click', function (e) { var g = e.target.closest('.chart__month'); if (g) chartSelect(Number(g.dataset.m)); });
  plot.addEventListener('keydown', function (e) {
    var g = e.target.closest('.chart__month');
    if (!g) return;
    var m = Number(g.dataset.m);
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chartSelect(m); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); chartSelect(m % 12 + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); chartSelect((m + 10) % 12 + 1); }
  });

  if ('ResizeObserver' in window) new ResizeObserver(function () { if (state.data) renderChart(); }).observe(plot);

  /* ---------------- Laba vs Target (tahun terpilih) ----------------
     Ringkasan progres (laba kumulatif, bar terealisasi + proyeksi, penanda target) + grafik laba per bulan
     dengan satu garis target per bulan (target tahunan ÷ jumlah bulan aktif).
     Target disimpan lewat api/optarget.php (pengaturan target_laba_<tahun>). */
  var otPlot = $('#ot-plot'), otTip = $('#ot-tip'), otChart = $('#ot-chart'), otGeo = null;
  function rpIn(n) { return n == null ? '' : MH.num(n); }   // 75000000 → "75.000.000" untuk kolom input
  /** Data tahun terpilih (op_target[0]); laba aktual = tanggal event ≤ hari ini, proyeksi = event terjadwal sesudahnya */
  function otYear() { return (state.data.op_target || [])[0] || null; }
  /** Deret 12 bulan: {y, m, i, count, profit, proj*, cum (kumulatif aktual), has (ada transaksi aktual/terjadwal)} */
  function otSeries(Y) {
    var cum = 0;
    return Y.months.map(function (m, i) {
      cum += m.profit;
      return {
        y: Y.year, m: m.month, i: i, count: m.count, rev: m.revenue, ops: m.operational, profit: m.profit,
        proj: m.proj_profit || 0, projCount: m.proj_count || 0, projRev: m.proj_revenue || 0, projOps: m.proj_operational || 0,
        cum: cum, has: !!(m.count || m.proj_count)
      };
    });
  }
  /** 16000000 → "Rp 16 jt" (negatif → "− Rp 2 jt") */
  function otJt(n) { return (n < 0 ? '− ' : '') + 'Rp ' + jt(Math.abs(n)); }

  /* Ringkasan progres: angka besar laba kumulatif + bar 2 segmen (terealisasi solid, proyeksi arsir) + penanda target */
  function renderTarget() {
    var Y = otYear();
    if (!Y) return;
    var S = otSeries(Y), laba = 0, n = 0, proj = 0, pn = 0;
    S.forEach(function (p) { laba += p.profit; n += p.count; proj += p.proj; pn += p.projCount; });
    var T = Y.target, akhir = laba + proj;
    var html = '<div class="ot-sum">' +
      '<div class="ot-sum__top">' +
        '<div class="ot-sum__big"><strong class="num">' + otJt(laba) + '</strong>' +
          '<span>' + (T ? 'dari target <b class="num">' + otJt(T) + '</b>' : 'laba bersih ' + Y.year) + '</span></div>' +
        '<label class="ot-sum__in"><span>Target ' + Y.year + '</span><span class="ot-goal__in"><i>Rp</i>' +
          '<input class="input ot-input num" data-y="' + Y.year + '" type="text" inputmode="numeric" placeholder="mis. 75.000.000" value="' + rpIn(T) + '" ' +
          'aria-label="Target laba bersih ' + Y.year + ' (rupiah)"></span></label>' +
      '</div>';
    if (T) {
      var scale = Math.max(T, akhir, 1);
      var wA = Math.max(0, laba) / scale * 100;
      var wP = Math.max(0, Math.max(0, akhir) / scale * 100 - wA);
      var mk = T / scale * 100, pct = Math.max(0, laba * 100 / T);
      var note = laba >= T ? '<b>Target tercapai</b> · laba sudah ' + otJt(laba)
        : akhir >= T ? '<b>Diproyeksikan tercapai</b> · proyeksi akhir tahun ' + otJt(akhir)
        : 'Proyeksi akhir tahun: <b class="num">' + otJt(akhir) + '</b> — kurang <b class="num">' + otJt(T - akhir) + '</b> dari target';
      html += '<div class="ot-pbar" role="img" aria-label="Terealisasi ' + rp(laba) + ', proyeksi ' + rp(proj) + ', target ' + rp(T) + '">' +
          '<i class="ot-pbar__act" style="width:' + wA.toFixed(2) + '%"></i>' +
          (wP > 0 ? '<i class="ot-pbar__proj" style="left:' + wA.toFixed(2) + '%;width:' + wP.toFixed(2) + '%"></i>' : '') +
          '<i class="ot-pbar__mark" style="left:' + mk.toFixed(2) + '%"></i>' +
        '</div>' +
        '<div class="ot-sum__leg">' +
          '<span><i class="ot-leg-bar"></i>Terealisasi ' + pct.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '% · ' + n + ' transaksi</span>' +
          (pn ? '<span><i class="ot-leg-bar is-proj"></i>Proyeksi ' + (proj < 0 ? '' : '+') + otJt(proj) + ' · ' + pn + ' event terjadwal</span>' : '') +
          '<span><i class="ot-leg-mark"></i>Target</span>' +
        '</div>' +
        '<p class="ot-sum__note' + (akhir >= T ? ' is-ok' : '') + '">' + note + '</p>';
    } else {
      html += '<p class="ot-sum__note">Isi target ' + Y.year + ' untuk melihat progres.' +
        (pn ? ' Proyeksi dari ' + pn + ' event terjadwal: ' + otJt(proj) + '.' : '') + '</p>';
    }
    $('#ot-goals').innerHTML = html + '</div>';
    $('#ot-title').textContent = 'Laba vs Target ' + Y.year;
    $('#ot-sub').textContent = 'Laba bersih ' + Y.year + ' terhadap target tahunan';
    renderTargetChart();
  }

  /* Grafik area interaktif (gaya shadcn "Area Chart - Interactive"): laba aktual (hitam) + proyeksi event terjadwal
     (abu) ditumpuk, isi gradasi, kurva halus; grid horizontal saja; tooltip ber-titik; legend di bawah.
     Rentang: 12 / 6 / 3 bulan terakhir s/d Desember (#ot-range). Garis merah = target per bulan
     (target tahunan ÷ bulan aktif: dari bulan pertama berdata, min. 6 bulan). */
  var otRangeSel = $('#ot-range');
  function renderTargetChart() {
    var Y = otYear();
    if (!Y) return;
    var all = otSeries(Y), first = -1;
    for (var i = 0; i < 12; i++) if (all[i].has) { first = i; break; }
    var aktif = 12 - (first < 0 ? 0 : Math.min(first, 6));
    var monthly = Y.target ? Y.target / aktif : null;
    if (!otRangeSel.dataset.user) otRangeSel.value = aktif > 6 ? '12' : '6';   // default otomatis, sampai user memilih
    var n = Number(otRangeSel.value) || 12, S = all.slice(12 - n);

    var W = Math.max(320, otPlot.clientWidth), H = 250;
    var pad = { l: 44, r: 16, t: 12, b: 28 };
    var pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
    var A = function (p) { return Math.max(0, p.count ? p.profit : 0); };
    var P = function (p) { return Math.max(0, p.projCount ? p.proj : 0); };
    var max = monthly || 0;
    S.forEach(function (p) { max = Math.max(max, A(p) + P(p)); });
    var step = niceStep(Math.max(5e6, max), 4), top = Math.max(step, Math.ceil(max * 1.1 / step) * step);
    var y = function (v) { return pad.t + ph - (v / top) * ph; };
    var x = function (k) { return pad.l + (n > 1 ? pw * k / (n - 1) : pw / 2); };
    var y0 = y(0);

    var svg = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="Area laba bersih per bulan ' + Y.year + ' (aktual dan proyeksi) terhadap target per bulan">' +
      '<defs>' +
        '<linearGradient id="ot-fill-act" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" style="stop-color:var(--ink);stop-opacity:.8"/><stop offset="95%" style="stop-color:var(--ink);stop-opacity:.1"/></linearGradient>' +
        '<linearGradient id="ot-fill-proj" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" style="stop-color:var(--bar);stop-opacity:.55"/><stop offset="95%" style="stop-color:var(--bar);stop-opacity:.06"/></linearGradient>' +
      '</defs>';
    for (var v = 0; v <= top + 1; v += step) {
      var gy = Math.round(y(v)) + .5;
      svg += '<line class="chart__grid' + (v === 0 ? ' chart__grid--base' : '') + '" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + gy + '" y2="' + gy + '"/>' +
             '<text class="chart__ytick" x="' + (pad.l - 8) + '" y="' + gy + '" dy="0.32em" text-anchor="end">' + jt(v) + '</text>';
    }
    var ptsA = S.map(function (p, k) { return [x(k), y(A(p))]; });
    var ptsT = S.map(function (p, k) { return [x(k), y(A(p) + P(p))]; });
    var close = function (pts) { return 'L' + pts[pts.length - 1][0].toFixed(1) + ',' + y0.toFixed(1) + 'L' + pts[0][0].toFixed(1) + ',' + y0.toFixed(1) + 'Z'; };
    var dA = smoothPath(ptsA), dT = smoothPath(ptsT);
    var anyProj = S.some(function (p) { return P(p) > 0; });
    // Tumpukan: area total (proyeksi) dulu, lalu area aktual ditutup latar kartu supaya warna tidak bercampur
    if (anyProj) svg += '<path class="ot-area-proj" d="' + dT + close(ptsT) + '"/><path class="ot-stroke-proj" d="' + dT + '"/>';
    svg += '<path class="ot-area-mask" d="' + dA + close(ptsA) + '"/>' +
           '<path class="ot-area-act" d="' + dA + close(ptsA) + '"/><path class="ot-stroke-act" d="' + dA + '"/>';
    if (monthly) {
      var ty = Math.round(y(monthly)) + .5;
      svg += '<line class="ot-target" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + ty + '" y2="' + ty + '"/>' +
             '<text class="ot-target__lbl" x="' + (pad.l + 6) + '" y="' + (ty - 6) + '">Target/bln ' + jt(Math.round(monthly)) + '</text>';
    }
    // Label bulan (jarak minimal ~32px seperti minTickGap)
    var every = Math.max(1, Math.ceil(32 / Math.max(1, pw / Math.max(1, n - 1)) - 0.01));
    S.forEach(function (p, k) {
      if (k % every) return;
      svg += '<text class="chart__xtick" x="' + x(k) + '" y="' + (H - 8) + '" text-anchor="' + (k === 0 && n > 1 ? 'start' : k === n - 1 && n > 1 ? 'end' : 'middle') + '">' +
        MH.BULAN_PENDEK[p.m - 1] + '</text>';
    });
    svg += '<g class="chart__hover" id="ot-hover" hidden>' +
        '<circle class="ot-dot ot-dot--proj" r="4"/><circle class="ot-dot ot-dot--act" r="4"/></g>' +
      '<rect class="ot-hit" x="' + pad.l + '" y="' + pad.t + '" width="' + pw + '" height="' + (ph + pad.b) + '" tabindex="0" ' +
        'aria-label="Grafik laba per bulan — geser dengan panah kiri/kanan"/></svg>';
    otPlot.innerHTML = svg;
    if (first < 0) otPlot.insertAdjacentHTML('beforeend', '<p class="chart__none">Belum ada transaksi di ' + Y.year + '.</p>');
    otGeo = { S: S, x: x, y: y, A: A, P: P, n: n, pad: pad, pw: pw, monthly: monthly, k: -1 };
  }

  function otShowTip(k) {
    if (!otGeo || k < 0 || k >= otGeo.n) return;
    otGeo.k = k;
    var p = otGeo.S[k], mo = otGeo.monthly, a = otGeo.A(p), b = otGeo.P(p);
    var row = function (cls, label, val) {
      return '<span><i class="ot-tipdot ' + cls + '"></i>' + label + '<b class="num">' + val + '</b></span>';
    };
    var html = '<strong>' + MH.BULAN[p.m - 1] + ' ' + p.y + '</strong>' +
      row('is-act', 'Laba aktual', p.count ? signed(p.profit) : '—') +
      row('is-proj', 'Proyeksi', p.projCount ? signed(p.proj) : '—') +
      row('is-cum', 'Kumulatif', signed(p.cum));
    if (p.count || p.projCount) html += '<span class="chart__tip-muted">' + (p.count ? p.count + ' transaksi' : '') +
      (p.count && p.projCount ? ' · ' : '') + (p.projCount ? p.projCount + ' event terjadwal' : '') + '</span>';
    if (mo) {
      var tot = (p.count ? p.profit : 0) + (p.projCount ? p.proj : 0);
      html += '<span class="chart__tip-muted">Target/bln ' + rp(Math.round(mo)) + (p.has ? (tot >= mo ? ' · tercapai' : ' · kurang ' + rp(Math.round(mo - tot))) : '') + '</span>';
    }
    otTip.innerHTML = html;
    otTip.hidden = false;
    var px = otGeo.x(k), hv = otPlot.querySelector('#ot-hover');
    if (hv) {
      hv.removeAttribute('hidden');
      var ca = hv.querySelector('.ot-dot--act'), cp = hv.querySelector('.ot-dot--proj');
      ca.setAttribute('cx', px); ca.setAttribute('cy', otGeo.y(a));
      cp.setAttribute('cx', px); cp.setAttribute('cy', otGeo.y(a + b));
      cp.toggleAttribute('hidden', !(b > 0));
    }
    // Kartu di samping titik (kanan; pindah ke kiri bila tidak muat)
    var cr = otChart.getBoundingClientRect(), plr = otPlot.getBoundingClientRect();
    var ax = plr.left - cr.left + px, tw = otTip.offsetWidth;
    var left = ax + 14 + tw <= cr.width ? ax + 14 : ax - 14 - tw;
    otTip.style.left = Math.max(0, left) + 'px';
    otTip.style.top = (plr.top - cr.top + otGeo.pad.t) + 'px';
  }
  function otHideTip() {
    otTip.hidden = true;
    if (otGeo) otGeo.k = -1;
    var hv = otPlot.querySelector('#ot-hover'); if (hv) hv.setAttribute('hidden', '');
  }
  /** Indeks bulan terdekat dari posisi kursor */
  function otIndexAt(clientX) {
    var r = otPlot.getBoundingClientRect(), g = otGeo;
    if (!g || g.n < 2) return 0;
    return Math.max(0, Math.min(g.n - 1, Math.round((clientX - r.left - g.pad.l) / (g.pw / (g.n - 1)))));
  }
  otPlot.addEventListener('mousemove', function (e) {
    if (!otGeo || !e.target.closest('.ot-hit')) return;
    var k = otIndexAt(e.clientX);
    if (k !== otGeo.k) otShowTip(k);
  });
  otPlot.addEventListener('mouseleave', otHideTip);
  otPlot.addEventListener('focusin', function (e) { if (e.target.closest('.ot-hit') && otGeo) otShowTip(otGeo.k < 0 ? otGeo.n - 1 : otGeo.k); });
  otPlot.addEventListener('focusout', otHideTip);
  otPlot.addEventListener('keydown', function (e) {
    if (!otGeo || !e.target.closest('.ot-hit')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      otShowTip(Math.max(0, Math.min(otGeo.n - 1, (otGeo.k < 0 ? 0 : otGeo.k) + (e.key === 'ArrowRight' ? 1 : -1))));
    } else if (e.key === 'Enter' && otGeo.k >= 0) { var p = otGeo.S[otGeo.k]; select(p.y, p.m); }
  });
  // Klik di grafik → pilih bulan itu di kartu Bulan
  otPlot.addEventListener('click', function (e) {
    if (!otGeo || !e.target.closest('.ot-hit')) return;
    var p = otGeo.S[otIndexAt(e.clientX)];
    select(p.y, p.m);
  });
  otRangeSel.addEventListener('change', function () { otRangeSel.dataset.user = '1'; otHideTip(); renderTargetChart(); });

  // Simpan target (Enter / keluar dari kolom). Input boleh "75.000.000", "75000000", atau "75 jt"
  function parseRp(s) {
    s = String(s).trim().toLowerCase();
    if (!s) return null;
    var m = s.match(/^(?:rp\.?\s*)?([\d.,]+)\s*(jt|juta|m|miliar|rb|ribu)?$/);
    if (!m) return NaN;
    var unit = { jt: 1e6, juta: 1e6, m: 1e9, miliar: 1e9, rb: 1e3, ribu: 1e3 }[m[2]] || 1;
    var num = unit > 1 ? parseFloat(m[1].replace(/\./g, '').replace(',', '.')) : parseInt(m[1].replace(/[.,]/g, ''), 10);
    return Math.round(num * unit);
  }
  function saveTarget(inp) {
    var yr = Number(inp.dataset.y), val = parseRp(inp.value);
    var cur = (state.data.op_target || []).find(function (Y) { return Y.year === yr; });
    if (val !== null && !(val > 0)) { MH.toast('Isi target laba dalam rupiah, mis. 75.000.000'); inp.value = rpIn(cur && cur.target); return; }
    if (cur && cur.target === val) { inp.value = rpIn(val); return; }
    inp.disabled = true;
    MH.api('api/optarget.php', { method: 'PUT', body: { year: yr, target: val } }).then(function (d) {
      // Perbarui semua tahun di cache yang memuat tahun ini (tahun X tampil di data X dan X−1)
      Object.keys(cache).forEach(function (k) {
        (cache[k].op_target || []).forEach(function (Y) { if (Y.year === yr) Y.target = d.target; });
      });
      MH.toast(d.target == null ? 'Target laba ' + yr + ' dihapus' : 'Target laba ' + yr + ' disimpan: ' + rp(d.target));
      renderTarget();
    }).catch(function (err) {
      inp.disabled = false;
      MH.toast(err.message || 'Gagal menyimpan target');
    });
  }
  $('#ot-goals').addEventListener('change', function (e) { if (e.target.matches('.ot-input')) saveTarget(e.target); });
  $('#ot-goals').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.matches('.ot-input')) { e.preventDefault(); e.target.blur(); }
  });

  if ('ResizeObserver' in window) new ResizeObserver(function () { if (state.data && state.data.op_target) renderTargetChart(); }).observe(otPlot);

  /* ---------------- Mulai ---------------- */
  function showError(err) {
    var box = $('#dash-error');
    box.innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
    box.hidden = false;
  }

  // Baca ?year=&month= dari URL
  var p = new URLSearchParams(location.search);
  var y0 = parseInt(p.get('year'), 10);
  if (!(y0 >= MIN_Y && y0 <= MAX_Y)) y0 = NOW_Y;
  var mRaw = p.get('month');
  var m0 = mRaw === 'all' ? 0 : parseInt(mRaw, 10);
  var hasMonth = mRaw === 'all' || (m0 >= 1 && m0 <= 12);

  fetchYear(y0).then(function (d) {
    renderStatic(d);
    if (!hasMonth) {
      // Default: bulan berjalan; tahun lain → bulan terakhir yang ada transaksi
      m0 = 1;
      if (y0 === NOW_Y) m0 = NOW_M;
      else for (var i = 11; i >= 0; i--) if (d.months[i].count) { m0 = i + 1; break; }
    }
    return select(y0, m0);
  }).catch(showError);
})();
