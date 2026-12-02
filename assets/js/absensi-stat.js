/* Statistik kehadiran anak magang — halaman Absensi (api/absensi.php?statistik=1).
   Semua grafik satu seri (monokrom), garis/batang tipis, tooltip saat hover, tabel data di bawahnya. */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc;
  var D = window.MH_DATA || {};
  var HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  var bulanIn = $('#as-bulan'), userIn = $('#as-user');
  if (!bulanIn) return;
  bulanIn.value = String(D.today || '').slice(0, 7) || new Date().toISOString().slice(0, 7);
  var data = null, seq = 0;

  function pct(v) { return v === null || v === undefined ? '—' : String(v).replace('.', ',') + '%'; }
  function jam(m) { return m === null || m === undefined ? '—' : String(Math.floor(m / 60)).padStart(2, '0') + '.' + String(m % 60).padStart(2, '0'); }
  function tgl(s) { var d = new Date(s + 'T00:00:00'); return HARI[d.getDay()] + ', ' + d.getDate() + ' ' + MH.BULAN_PENDEK[d.getMonth()]; }
  function barPath(x, yBase, w, h) {
    if (h <= 0) return '';
    var r = Math.min(4, w / 2, h), y = yBase - h;
    return 'M' + x + ',' + yBase + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
           'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + yBase + 'Z';
  }
  function tipHtml(title, rows) {
    return '<strong>' + esc(title) + '</strong>' + rows.map(function (r) {
      return '<span>' + esc(r[0]) + '<b>' + esc(String(r[1])) + '</b></span>';
    }).join('');
  }
  /* Tooltip bersama per grafik: diposisikan di dalam .chart, tidak keluar tepi */
  function tip(box) {
    var el = box.querySelector('.chart__tip');
    if (!el) { el = document.createElement('div'); el.className = 'chart__tip'; el.hidden = true; box.appendChild(el); }
    return {
      show: function (html, x, y) {
        el.innerHTML = html; el.hidden = false;
        var w = el.offsetWidth, h = el.offsetHeight, bw = box.clientWidth;
        el.style.left = Math.max(0, Math.min(bw - w, x + 12)) + 'px';
        el.style.top = Math.max(0, y - h - 10) + 'px';
      },
      hide: function () { el.hidden = true; }
    };
  }

  /* ---------- KPI ---------- */
  function renderKpi(k) {
    var tiles = [
      ['Kehadiran', pct(k.kehadiran), k.hari ? (k.hadir + k.terlambat + k.job) + ' dari ' + k.hari + ' hari kerja' : 'Belum ada data', true],
      ['Tepat waktu', pct(k.tepat), (k.hadir + k.terlambat) ? k.terlambat + ' kali terlambat' : '—'],
      ['Rata-rata jam masuk', jam(k.rata_masuk), k.rata_telat ? 'telat rata-rata ' + k.rata_telat + ' menit' : 'jam masuk ' + MH.jam(data.jam_masuk_default)],
      ['Izin · Sakit · Alpa', k.izin + ' · ' + k.sakit + ' · ' + k.alpa, k.job ? k.job + ' hari ngejob' : (k.intern + ' anak magang')]
    ];
    $('#as-kpis').innerHTML = tiles.map(function (t) {
      return '<article class="card kpi' + (t[3] ? ' kpi--dark' : '') + '"><span class="kpi__label">' + t[0] + '</span>' +
        '<span class="kpi__value num">' + esc(t[1]) + '</span><span class="kpi__sub">' + esc(t[2]) + '</span></article>';
    }).join('');
  }

  /* ---------- Kurva harian (garis, 0–100%) ---------- */
  function renderHarian() {
    var box = $('#as-harian'), rows = data.harian, W = Math.max(280, box.clientWidth), H = 220;
    var pad = { t: 16, r: 14, b: 26, l: 38 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
    var ada = rows.filter(function (r) { return r.kehadiran !== null; });
    if (!ada.length) { box.innerHTML = '<p class="as-empty">Belum ada hari kerja tercatat di bulan ini.</p>'; return; }
    var n = rows.length, x = function (i) { return pad.l + (n === 1 ? pw / 2 : i * pw / (n - 1)); }, y = function (v) { return pad.t + ph - v / 100 * ph; };
    var svg = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="Kurva kehadiran harian ' + esc(data.bulan_label) + '">';
    [0, 25, 50, 75, 100].forEach(function (v) {
      svg += '<line class="chart__grid' + (v === 0 ? ' chart__grid--base' : '') + '" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
             '<text class="chart__ytick" x="' + (pad.l - 8) + '" y="' + y(v) + '" dy="0.32em" text-anchor="end">' + v + '%</text>';
    });
    var step = n > 20 ? 5 : n > 10 ? 3 : 1;
    rows.forEach(function (r, i) {
      var d = Number(r.tanggal.slice(8));
      if ((d - 1) % step === 0 || i === n - 1) svg += '<text class="chart__xtick" x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + d + '</text>';
    });
    // Rata-rata bulan (referensi)
    var avg = data.kpi.kehadiran;
    if (avg !== null) svg += '<line class="as-ref" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y(avg) + '" y2="' + y(avg) + '"/>' +
      '<text class="as-ref__label as-ref__label--halo" x="' + (pad.l + 4) + '" y="' + (avg > 85 ? y(avg) + 13 : y(avg) - 5) + '">rata-rata ' + pct(avg) + '</text>';
    // Garis: putus di hari tanpa data (libur)
    var d = '', pen = false;
    rows.forEach(function (r, i) {
      if (r.kehadiran === null) { pen = false; return; }
      d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(r.kehadiran).toFixed(1); pen = true;
    });
    svg += '<path class="as-line" d="' + d + '"/>';
    rows.forEach(function (r, i) { if (r.kehadiran !== null) svg += '<circle class="as-dot" cx="' + x(i) + '" cy="' + y(r.kehadiran) + '" r="2.5"/>'; });
    svg += '<line class="as-cross" id="as-cross" y1="' + pad.t + '" y2="' + (pad.t + ph) + '" x1="-10" x2="-10"/>' +
           '<circle class="as-focus" id="as-focus" r="5" cx="-10" cy="-10"/>' +
           '<rect class="as-hit" x="' + pad.l + '" y="0" width="' + pw + '" height="' + H + '"/></svg>';
    box.innerHTML = svg;
    var t = tip(box), cross = $('#as-cross', box), focus = $('#as-focus', box);
    var hit = box.querySelector('.as-hit');
    function move(ev) {
      var rect = box.getBoundingClientRect(), mx = ev.clientX - rect.left;
      var i = Math.max(0, Math.min(n - 1, Math.round((mx - pad.l) / (n === 1 ? 1 : pw / (n - 1)))));
      var r = rows[i];
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
      if (r.kehadiran === null) {
        focus.setAttribute('cx', -10);
        t.show(tipHtml(tgl(r.tanggal), [['Tidak ada hari kerja', '']]), x(i), pad.t + 20);
        return;
      }
      focus.setAttribute('cx', x(i)); focus.setAttribute('cy', y(r.kehadiran));
      t.show(tipHtml(tgl(r.tanggal), [['Kehadiran', pct(r.kehadiran) + ' (' + r.present + '/' + r.basis + ')'], ['Tepat waktu', r.hadir],
        ['Terlambat', r.terlambat], ['Ngejob', r.job], ['Izin', r.izin], ['Sakit', r.sakit], ['Alpa', r.alpa]]), x(i), y(r.kehadiran));
    }
    hit.addEventListener('mousemove', move);
    hit.addEventListener('mouseleave', function () { t.hide(); cross.setAttribute('x1', -10); cross.setAttribute('x2', -10); focus.setAttribute('cx', -10); });
    $('#as-harian-sub').textContent = '% anak magang yang hadir tiap hari kerja · ' + data.bulan_label;
  }

  /* ---------- Tren 6 bulan (batang) ---------- */
  function renderTren() {
    var box = $('#as-tren'), rows = data.tren, W = Math.max(260, box.clientWidth), H = 220;
    var pad = { t: 22, r: 8, b: 26, l: 38 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
    var y = function (v) { return pad.t + ph - v / 100 * ph; }, band = pw / rows.length, bw = Math.min(36, band * 0.55), base = pad.t + ph;
    var svg = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="Tren kehadiran 6 bulan">';
    [0, 50, 100].forEach(function (v) {
      svg += '<line class="chart__grid' + (v === 0 ? ' chart__grid--base' : '') + '" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
             '<text class="chart__ytick" x="' + (pad.l - 8) + '" y="' + y(v) + '" dy="0.32em" text-anchor="end">' + v + '%</text>';
    });
    rows.forEach(function (r, i) {
      var cx = pad.l + band * i + band / 2, m = Number(r.bulan.slice(5)) - 1, cur = r.bulan === data.bulan;
      svg += '<g class="as-bar' + (cur ? ' is-current' : '') + '" data-i="' + i + '">' +
        '<rect class="as-bar__hit" x="' + (cx - band / 2) + '" y="' + pad.t + '" width="' + band + '" height="' + ph + '"/>' +
        (r.kehadiran !== null ? '<path class="as-bar__fill" d="' + barPath(cx - bw / 2, base, bw, base - y(r.kehadiran)) + '"/>' +
          '<text class="as-bar__val" x="' + cx + '" y="' + (y(r.kehadiran) - 6) + '" text-anchor="middle">' + Math.round(r.kehadiran) + '%</text>' : '') +
        '<text class="chart__xtick' + (cur ? ' is-current' : '') + '" x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle">' + MH.BULAN_PENDEK[m] + '</text></g>';
    });
    box.innerHTML = svg + '</svg>';
    var t = tip(box);
    box.querySelectorAll('.as-bar').forEach(function (g) {
      g.addEventListener('mouseenter', function () {
        var r = rows[Number(g.dataset.i)], cx = pad.l + band * Number(g.dataset.i) + band / 2;
        t.show(tipHtml(MH.BULAN_PENDEK[Number(r.bulan.slice(5)) - 1] + ' ' + r.bulan.slice(0, 4), r.hari ? [['Kehadiran', pct(r.kehadiran)], ['Tepat waktu', pct(r.tepat)],
          ['Hari kerja', r.hari], ['Terlambat', r.terlambat], ['Izin · Sakit · Alpa', r.izin + ' · ' + r.sakit + ' · ' + r.alpa]] : [['Belum ada data', '']]),
          cx, r.kehadiran !== null ? y(r.kehadiran) : base);
      });
      g.addEventListener('mouseleave', t.hide);
    });
  }

  /* ---------- Per anak magang (batang horizontal, HTML) ---------- */
  function renderOrang() {
    var rows = data.per_intern;
    $('#as-orang-sub').textContent = data.bulan_label + ' · urut dari kehadiran tertinggi';
    $('#as-orang').innerHTML = rows.length ? rows.map(function (p) {
      var v = p.kehadiran || 0;
      return '<div class="as-person"><div class="as-person__top"><strong>' + esc(p.name) + '</strong><span class="num">' + pct(p.kehadiran) + '</span></div>' +
        '<div class="as-track" role="img" aria-label="Kehadiran ' + esc(p.name) + ' ' + pct(p.kehadiran) + '"><i style="width:' + v + '%"></i></div>' +
        '<small>Tepat waktu ' + pct(p.tepat) + ' · masuk rata-rata ' + jam(p.rata_masuk) + ' (jam masuk ' + MH.jam(p.jam_kerja) + ')' +
        ' · terlambat ' + p.terlambat + ' · izin ' + p.izin + ' · sakit ' + p.sakit + ' · alpa ' + p.alpa + (p.job ? ' · ngejob ' + p.job : '') + '</small></div>';
    }).join('') : '<p class="as-empty">Tidak ada anak magang di bulan ini.</p>';
  }

  /* ---------- Sebaran jam masuk (histogram 15 menit) ---------- */
  function renderJam() {
    var box = $('#as-jam'), rows = data.jam_masuk, W = Math.max(260, box.clientWidth), H = 220;
    var total = rows.reduce(function (s, r) { return s + r.n; }, 0);
    if (!total) { box.innerHTML = '<p class="as-empty">Belum ada absen masuk di bulan ini.</p>'; return; }
    var pad = { t: 16, r: 8, b: 26, l: 30 }, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b, base = pad.t + ph;
    var max = Math.max.apply(null, rows.map(function (r) { return r.n; })), top = Math.max(2, Math.ceil(max / 2) * 2);
    var y = function (v) { return base - v / top * ph; }, band = pw / rows.length, bw = Math.max(4, band - 2);
    var svg = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="Sebaran jam masuk">';
    [0, top / 2, top].forEach(function (v) {
      svg += '<line class="chart__grid' + (v === 0 ? ' chart__grid--base' : '') + '" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
             '<text class="chart__ytick" x="' + (pad.l - 6) + '" y="' + y(v) + '" dy="0.32em" text-anchor="end">' + v + '</text>';
    });
    rows.forEach(function (r, i) {
      var x0 = pad.l + band * i;
      svg += '<g class="as-bar" data-i="' + i + '"><rect class="as-bar__hit" x="' + x0 + '" y="' + pad.t + '" width="' + band + '" height="' + ph + '"/>' +
        (r.n ? '<path class="as-bar__fill" d="' + barPath(x0 + 1, base, bw, base - y(r.n)) + '"/>' : '') + '</g>';
      if (r.menit % 60 === 0) svg += '<text class="chart__xtick" x="' + x0 + '" y="' + (H - 8) + '" text-anchor="middle">' + jam(r.menit) + '</text>';
    });
    // Garis jam masuk (orang terpilih, atau default 08.00)
    // Jam masuk yang paling banyak dipakai anak magang yang ditampilkan (bawaan 08.00 bila belum ada)
    var hit = {}, sel = data.jam_masuk_default, best = 0;
    data.per_intern.forEach(function (p) { if (p.jam_kerja) hit[p.jam_kerja] = (hit[p.jam_kerja] || 0) + 1; });
    Object.keys(hit).forEach(function (k) { if (hit[k] > best) { best = hit[k]; sel = k; } });
    var mm = Number(String(sel).slice(0, 2)) * 60 + Number(String(sel).slice(3, 5));
    var xr = pad.l + (mm - rows[0].menit) / 15 * band;
    if (xr >= pad.l && xr <= W - pad.r) svg += '<line class="as-ref" x1="' + xr + '" x2="' + xr + '" y1="' + pad.t + '" y2="' + base + '"/>' +
      '<text class="as-ref__label" x="' + (xr + 4) + '" y="' + (pad.t + 8) + '">jam masuk ' + MH.jam(sel) + '</text>';
    box.innerHTML = svg + '</svg>';
    var t = tip(box);
    box.querySelectorAll('.as-bar').forEach(function (g) {
      g.addEventListener('mouseenter', function () {
        var i = Number(g.dataset.i), r = rows[i], ujung = i === 0 ? '≤ ' : i === rows.length - 1 ? '≥ ' : '';
        t.show(tipHtml(ujung + jam(r.menit) + '–' + jam(r.menit + 14), [['Absen masuk', r.n + ' kali'], ['Porsi', Math.round(r.n * 100 / total) + '%']]),
          pad.l + band * i + band / 2, r.n ? y(r.n) : base);
      });
      g.addEventListener('mouseleave', t.hide);
    });
  }

  /* ---------- KPI per anak magang (tabel skor + grade + tren 6 bulan) ---------- */
  var GRADE = { A: 'badge--solid', B: 'badge--outline', C: '', D: 'badge--danger' };
  function spark(tren) {
    var W = 84, H = 24, n = tren.length, x = function (i) { return 3 + i * (W - 6) / (n - 1); }, y = function (v) { return H - 3 - v / 100 * (H - 6); };
    var d = '', pen = false, last = null;
    tren.forEach(function (t, i) {
      if (t.skor === null) { pen = false; return; }
      d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(t.skor).toFixed(1); pen = true; last = i;
    });
    if (last === null) return '<span class="muted">—</span>';
    var label = tren.map(function (t) { return MH.BULAN_PENDEK[Number(t.bulan.slice(5)) - 1] + ' ' + (t.skor === null ? '—' : String(t.skor).replace('.', ',')); }).join(' · ');
    return '<svg class="as-spark" width="' + W + '" height="' + H + '" role="img" aria-label="Skor ' + esc(label) + '"><title>' + esc(label) + '</title>' +
      '<line class="chart__grid" x1="0" x2="' + W + '" y1="' + y(90) + '" y2="' + y(90) + '"/>' +
      '<path class="as-line" d="' + d + '"/><circle class="as-dot" cx="' + x(last) + '" cy="' + y(tren[last].skor) + '" r="2.5"/></svg>';
  }
  function cell(v, target) {
    var bawah = v !== null && v !== undefined && target && v < target;
    return '<td class="r num' + (bawah ? ' as-kpi-low' : '') + '"' + (bawah ? ' title="Di bawah target ' + target + '%"' : '') + '>' + pct(v) + '</td>';
  }
  var kpiMode = 'bulan';   // 'bulan' = bulan terpilih · 'awal' = sejak awal magang s.d. hari ini
  function tglPanjang(s) { var d = new Date(s + 'T00:00:00'); return d.getDate() + ' ' + MH.BULAN_PENDEK[d.getMonth()] + ' ' + d.getFullYear(); }
  function renderKpiTabel() {
    var at = data.kpi_aturan || { bobot: {}, target: {}, penalti_alpa: 5 }, tg = at.target, awal = kpiMode === 'awal';
    var kOf = function (p) { return awal ? p.kpi_awal : p.kpi; };
    var rows = data.per_intern.filter(kOf).sort(function (a, b) {
      var sa = kOf(a).skor === null ? -1 : kOf(a).skor, sb = kOf(b).skor === null ? -1 : kOf(b).skor;
      return sb - sa || a.name.localeCompare(b.name);
    });
    $('#as-kpi-sub').textContent = 'Skor 0–100 · ' + (awal ? 'sejak awal masuk magang s.d. hari ini' : data.bulan_label) + ' · urut dari skor tertinggi';
    $('#as-kpi-body').innerHTML = rows.length ? rows.map(function (p) {
      var k = kOf(p), g = k.grade;
      return '<tr><td><strong>' + esc(p.name) + '</strong>' + (p.divisi ? '<br><small class="muted">' + esc(p.divisi) + '</small>' : '') +
        (awal ? '<br><small class="muted">Sejak ' + esc(tglPanjang(k.dari)) + ' · ' + k.hari_hadir + ' hari masuk</small>' : '') + '</td>' +
        '<td class="r num"><strong>' + (k.skor === null ? '—' : String(k.skor).replace('.', ',')) + '</strong></td>' +
        '<td class="c">' + (g ? '<span class="badge ' + GRADE[g] + '">' + g + '</span>' : '<span class="muted">—</span>') + '</td>' +
        cell(k.kehadiran, tg.kehadiran) + cell(k.tepat, tg.tepat) + cell(k.pulang, tg.pulang) +
        '<td class="r num" title="' + k.jurnal_hari + ' dari ' + k.hari_hadir + ' hari hadir">' + (k.jurnal === null ? '—' : pct(k.jurnal)) + '</td>' +
        '<td class="r num' + (k.alpa ? ' as-kpi-low' : '') + '">' + k.alpa + '</td>' +
        '<td class="r num">' + (k.rata_telat === null ? '—' : k.rata_telat + ' mnt') + '</td>' +
        '<td>' + spark(p.kpi_tren) + '</td></tr>';
    }).join('') : '<tr><td colspan="10" class="empty">' + (awal ? 'Belum ada data anak magang.' : 'Tidak ada anak magang di bulan ini.') + '</td></tr>';
    var b = at.bobot;
    $('#as-kpi-note').textContent = 'Skor = kehadiran ' + b.kehadiran + '% + tepat waktu ' + b.tepat + '% + pulang sesuai ' + b.pulang + '% + jurnal ' + b.jurnal +
      '% − ' + at.penalti_alpa + ' poin per alpa. Kehadiran = (hadir + terlambat + ngejob) ÷ (itu + alpa); izin & sakit tidak mengurangi skor. ' +
      'Target: kehadiran ≥ ' + tg.kehadiran + '%, tepat waktu ≥ ' + tg.tepat + '%, pulang ≥ ' + tg.pulang + '%, jurnal ≥ ' + tg.jurnal + '% (angka di bawah target ditandai). ' +
      'Grade A ≥ 90 · B 80–89 · C 70–79 · D < 70.';
  }

  function renderTable() {
    $('#as-tbody').innerHTML = data.harian.filter(function (r) { return r.basis; }).map(function (r) {
      return '<tr><td>' + esc(tgl(r.tanggal)) + '</td><td class="r num">' + pct(r.kehadiran) + '</td><td class="r num">' + r.hadir + '</td><td class="r num">' + r.terlambat +
        '</td><td class="r num">' + r.job + '</td><td class="r num">' + r.izin + '</td><td class="r num">' + r.sakit + '</td><td class="r num">' + r.alpa + '</td></tr>';
    }).join('') || '<tr><td colspan="8" class="empty">Belum ada data.</td></tr>';
  }

  var modeBox = $('#as-kpi-mode');
  if (modeBox) modeBox.addEventListener('click', function (e) {
    var b = e.target.closest('[data-kpi-mode]');
    if (!b || b.dataset.kpiMode === kpiMode) return;
    kpiMode = b.dataset.kpiMode;
    modeBox.querySelectorAll('[data-kpi-mode]').forEach(function (x) {
      var on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on));
    });
    if (data) renderKpiTabel();
  });

  function renderAll() {
    if (!data) return;
    renderKpi(data.kpi); renderHarian(); renderTren(); renderOrang(); renderJam(); renderKpiTabel(); renderTable();
  }
  function load() {
    var s = ++seq;
    $('#as-kpis').classList.add('is-loading');
    MH.api('api/absensi.php?statistik=1&bulan=' + encodeURIComponent(bulanIn.value) + (userIn.value ? '&user_id=' + userIn.value : ''))
      .then(function (d) {
        if (s !== seq) return;
        // Pilihan anak magang: diisi sekali dari respons pertama
        if (userIn.options.length === 1) userIn.insertAdjacentHTML('beforeend', (d.interns || []).map(function (i) {
          return '<option value="' + i.id + '">' + esc(i.name) + (i.aktif ? '' : ' (selesai)') + '</option>';
        }).join(''));
        data = d; renderAll();
      })
      .catch(function (e) { if (s === seq) $('#as-kpis').innerHTML = MH.errorHtml(e.message); })
      .then(function () { if (s === seq) $('#as-kpis').classList.remove('is-loading'); });
  }
  bulanIn.addEventListener('change', function () { if (bulanIn.value) load(); });
  userIn.addEventListener('change', load);
  var rt = null;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(renderAll, 150); });
  load();
})();
