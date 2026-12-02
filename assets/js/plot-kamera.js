/* =========================================================
   Plotting Kamera Live Cam (Transaksi › tab Plotting Kamera) — denah venue SVG perspektif 3D.
   Klik area denah = taruh kamera · seret kamera = pindah · klik kamera = ubah
   (label, tipe, operator dari daftar crew, arah bidik, catatan).
   Data: transactions.plot_kamera (includes/tx.php → tx_plot), ikut autosave transaksi.
   Dipakai transaksi.js lewat MH.plotKamera: set(data) · get() · onChange(fn) · crew(fn → daftar nama).
   ========================================================= */
(function () {
  'use strict';
  var root = document.getElementById('plot-kamera');
  if (!root) return;
  var $ = MH.$, esc = MH.esc;
  var NS = 'http://www.w3.org/2000/svg';
  var W = 1000, H = 640;   // satuan denah (data kamera tersimpan di sini, tidak terpengaruh tampilan 3D)
  var STAGE = { x: 500, y: 90 };   // titik tengah panggung (arah "hadap panggung")
  // Tipe kamera + warna penanda (sama dengan TX_PLOT_TIPE di includes/tx.php)
  var TIPE = [
    ['Main / Wide', '#111827'], ['Close Up', '#2563EB'], ['Handheld', '#16A34A'], ['Stage Cam', '#DB2777'],
    ['Jib / Crane', '#EA580C'], ['PTZ', '#7C3AED'], ['Gimbal', '#0891B2'], ['Drone', '#DC2626']
  ];
  var warna = {};
  var RISER_TIPE = ['Main / Wide', 'Close Up', 'Stage Cam'];   // tipe yang memakai model operator + riser
  TIPE.forEach(function (t) { warna[t[0]] = t[1]; });

  // Mode lihat-saja (karyawan/plot: operator melihat plot job-nya) — data-readonly di #plot-kamera; data-me = label kamera miliknya
  var RO = root.hasAttribute('data-readonly');
  var ME = (root.getAttribute('data-me') || '').split('|').filter(Boolean);
  var svg = $('#pk-svg', root), layer = $('#pk-cams', root), panel = $('#pk-panel', root), list = $('#pk-list', root);
  var S = { venue: 'konser', cams: [], sel: -1 };
  var changeFn = function () {}, crewFn = function () { return []; };

  /* ---------------- Proyeksi perspektif (tampilan 3D) ----------------
     Denah datar (x 0–1000, y 0–640) → layar: makin jauh (ke panggung) makin kecil.
     sy = Y0 + y·K · sx = 500 + (x − 500)·skala(y). Kebalikannya dipakai untuk klik & seret. */
  var Y0 = 158, K = 0.745, S_FAR = 0.6;
  function sc(y) { return S_FAR + (1 - S_FAR) * (y / H); }
  function P(x, y, z) {   // z = tinggi benda (satuan layar sebelum skala)
    var s = sc(y);
    return [500 + (x - 500) * s, Y0 + y * K - (z || 0) * s];
  }
  function unP(sx, sy) {
    var y = (sy - Y0) / K;
    return { x: 500 + (sx - 500) / sc(y), y: y };
  }
  function pts(arr) { return arr.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); }
  /** Kotak 3D di lantai: [x1,y1]–[x2,y2] setinggi h → muka atas + muka depan (+ sisi) */
  function box(g, x1, y1, x2, y2, h, cls, z0) {   // z0 = ketinggian alas (benda melayang/di atas dek)
    z0 = z0 || 0;
    var zt = z0 + h;
    var top = [P(x1, y1, zt), P(x2, y1, zt), P(x2, y2, zt), P(x1, y2, zt)];
    var front = [P(x1, y2, zt), P(x2, y2, zt), P(x2, y2, z0), P(x1, y2, z0)];
    var sideL = [P(x1, y1, zt), P(x1, y2, zt), P(x1, y2, z0), P(x1, y1, z0)];
    var sideR = [P(x2, y1, zt), P(x2, y2, zt), P(x2, y2, z0), P(x2, y1, z0)];
    if (x1 > 500) g.appendChild(el('polygon', { points: pts(sideL), class: cls + '-side' }));
    if (x2 < 500) g.appendChild(el('polygon', { points: pts(sideR), class: cls + '-side' }));
    g.appendChild(el('polygon', { points: pts(front), class: cls + '-front' }));
    g.appendChild(el('polygon', { points: pts(top), class: cls + '-top' }));
  }

  /* ---------------- Denah venue ---------------- */
  function el(tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text) n.textContent = text;
    return n;
  }
  function txt(g, x, y, z, s, cls) {
    var p = P(x, y, z);
    var t = el('text', { x: p[0].toFixed(1), y: p[1].toFixed(1), class: 'pk-txt ' + (cls || '') }, s);
    g.appendChild(t);
    return t;
  }
  function defs() {
    $('#pk-defs', root).innerHTML =
      '<linearGradient id="pk-g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eef0f4"/></linearGradient>' +
      '<linearGradient id="pk-g-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e4e7ec"/><stop offset="1" stop-color="#eceef2"/></linearGradient>' +
      '<linearGradient id="pk-g-back" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#eef0f3"/><stop offset="1" stop-color="#d9dde3"/></linearGradient>';
  }

  /** Rangka truss (segitiga kisi) antara dua titik layar, lebar w (px layar) */
  function truss(g, A, B, w) {
    var dx = B[0] - A[0], dy = B[1] - A[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len * w / 2, ny = dx / len * w / 2;
    var a1 = [A[0] + nx, A[1] + ny], a2 = [A[0] - nx, A[1] - ny], b1 = [B[0] + nx, B[1] + ny], b2 = [B[0] - nx, B[1] - ny];
    var d = 'M' + pts([a1, b1]).replace(' ', ' L') + ' M' + pts([a2, b2]).replace(' ', ' L');
    var n = Math.max(2, Math.round(len / (w * 1.1)));
    var zig = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, px = A[0] + dx * t, py = A[1] + dy * t, side = i % 2 ? 1 : -1;
      zig.push([px + nx * side, py + ny * side]);
    }
    d += ' M' + pts(zig).split(' ').join(' L');
    g.appendChild(el('path', { d: d, class: 'pk-truss' }));
  }
  /** Tiang truss tegak di titik denah (x, y) dari z1 ke z2 */
  function tower(g, x, y, z1, z2) { truss(g, P(x, y, z1), P(x, y, z2), 7 * sc(y)); }
  /** Truss mendatar antara dua titik denah pada ketinggian z */
  function beam(g, x1, y1, x2, y2, z, z2) { truss(g, P(x1, y1, z), P(x2, y2, z2 === undefined ? z : z2), 6 * sc((y1 + y2) / 2)); }

  /** Garis lengkung zona penonton dari tengah panggung (dipotong di batas area) */
  function arc(g, r) {
    var seg = [], out = [];
    for (var a = -88; a <= 88; a += 2) {
      var t = a * Math.PI / 180, x = 500 + r * Math.sin(t), y = 150 + r * Math.cos(t);
      if (x >= 70 && x <= 930 && y >= 226 && y <= 618) seg.push(P(x, y));
      else if (seg.length) { out.push(seg); seg = []; }
    }
    if (seg.length) out.push(seg);
    out.forEach(function (s) { if (s.length > 1) g.appendChild(el('polyline', { points: pts(s), class: 'pk-zone' })); });
  }

  function drawVenue() {
    defs();
    var g = $('#pk-venue', root);
    g.innerHTML = '';
    g.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#pk-g-sky)' }));
    g.appendChild(el('polygon', { points: pts([P(20, 0), P(980, 0), P(980, H), P(20, H)]), fill: 'url(#pk-g-floor)', class: 'pk-floor' }));
    g.appendChild(el('polygon', { points: pts([P(70, 226), P(930, 226), P(930, 618), P(70, 618)]), class: 'pk-aud' }));
    [170, 260, 350, 440].forEach(function (r) { arc(g, r); });
    g.appendChild(el('polygon', { points: pts([P(200, 156), P(800, 156), P(800, 204), P(200, 204)]), class: 'pk-pit' }));

    /* --- Panggung rangka truss (seperti foto referensi) --- */
    var X1 = 270, X2 = 730, YB = 34, YF = 150, DECK = 30, TOP = 200, RIDGE = 248;
    // Backdrop putih di belakang
    g.appendChild(el('polygon', { points: pts([P(X1, YB, 0), P(X2, YB, 0), P(X2, YB, TOP - 6), P(X1, YB, TOP - 6)]), fill: 'url(#pk-g-back)', class: 'pk-backdrop' }));
    // Tiang belakang
    tower(g, X1, YB, 0, TOP); tower(g, X2, YB, 0, TOP);
    // Dek panggung + rangka scaffolding di muka depan
    box(g, X1 - 10, YB + 6, X2 + 10, YF, DECK, 'pk-deck');
    var sc0 = el('g', { class: 'pk-scaf' });
    for (var sx = X1 - 10, k = 0; sx < X2 + 10; sx += 46, k++) {
      var nx = Math.min(sx + 46, X2 + 10), a = P(sx, YF, 2), b = P(nx, YF, DECK - 3), c = P(sx, YF, DECK - 3), d = P(nx, YF, 2);
      sc0.appendChild(el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }));
      sc0.appendChild(el('line', { x1: c[0], y1: c[1], x2: d[0], y2: d[1] }));
      var v1 = P(sx, YF, 0), v2 = P(sx, YF, DECK);
      sc0.appendChild(el('line', { x1: v1[0], y1: v1[1], x2: v2[0], y2: v2[1], class: 'pk-scaf__post' }));
    }
    g.appendChild(sc0);
    // Monitor wedge & alat di atas dek
    [[330, 128, 372, 142], [470, 128, 530, 140], [628, 128, 670, 142]].forEach(function (w) { box(g, w[0], w[1], w[2], w[3], 7, 'pk-wedge', DECK); });
    // Tiang depan
    tower(g, X1, YF, 0, TOP); tower(g, X2, YF, 0, TOP);
    // Atap: truss keliling atas + atap segitiga (kain) + bubungan
    g.appendChild(el('polygon', { points: pts([P(X1, YB, TOP), P(500, YB, RIDGE), P(500, YF, RIDGE), P(X1, YF, TOP)]), class: 'pk-roof pk-roof--l' }));
    g.appendChild(el('polygon', { points: pts([P(500, YB, RIDGE), P(X2, YB, TOP), P(X2, YF, TOP), P(500, YF, RIDGE)]), class: 'pk-roof pk-roof--r' }));
    beam(g, X1, YB, X2, YB, TOP); beam(g, X1, YB, X1, YF, TOP); beam(g, X2, YB, X2, YF, TOP);
    beam(g, X1, YB, 500, YB, TOP, RIDGE); beam(g, 500, YB, X2, YB, RIDGE, TOP);
    beam(g, 500, YB, 500, YF, RIDGE);
    beam(g, X1, YF, X2, YF, TOP);
    beam(g, X1, YF, 500, YF, TOP, RIDGE); beam(g, 500, YF, X2, YF, RIDGE, TOP);
    // Lampu (moving head) di truss depan
    for (var lx = X1 + 40; lx < X2; lx += 46) {
      var lp = P(lx, YF, TOP - 9);
      g.appendChild(el('circle', { cx: lp[0].toFixed(1), cy: lp[1].toFixed(1), r: (4 * sc(YF)).toFixed(1), class: 'pk-light' }));
    }
    // Tiang sayap + line array tergantung (kiri-kanan)
    [[X1 - 62, -1], [X2 + 62, 1]].forEach(function (s) {
      var wx = s[0];
      tower(g, wx, YF - 8, 0, TOP + 12);
      beam(g, wx, YF - 8, s[1] < 0 ? X1 : X2, YF, TOP + 12, TOP);
      for (var e = 0; e < 7; e++) {
        var z0 = TOP - 18 - e * 15, off = e * e * 0.35 * s[1];
        box(g, wx - 18 + off, YF - 4 + e * 1.5, wx + 18 + off, YF + 8 + e * 1.5, 13, 'pk-la', z0);
      }
    });
    // Subwoofer bertumpuk di lantai
    [[X1 - 120, X1 - 40], [X2 + 40, X2 + 120]].forEach(function (s) {
      box(g, s[0], YF - 34, s[1], YF + 4, 22, 'pk-sub');
      box(g, s[0], YF - 34, s[1], YF + 4, 22, 'pk-sub', 22);
    });

    // Barikade: pagar berdiri
    var fh = 16, f1 = P(150, 204, 0), f2 = P(850, 204, 0), t1 = P(150, 204, fh), t2 = P(850, 204, fh);
    g.appendChild(el('polygon', { points: pts([t1, t2, f2, f1]), class: 'pk-fence' }));
    for (var bx = 150; bx <= 850; bx += 35) {
      var p0 = P(bx, 204, 0), p1 = P(bx, 204, fh);
      g.appendChild(el('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], class: 'pk-post' }));
    }
    g.appendChild(el('line', { x1: t1[0], y1: t1[1], x2: t2[0], y2: t2[1], class: 'pk-rail' }));

    // FOH: platform + meja mixer
    box(g, 430, 440, 570, 500, 8, 'pk-foh');
    box(g, 458, 452, 542, 472, 20, 'pk-desk', 8);

    // Label zona
    txt(g, 500, 92, DECK, 'PANGGUNG', 'pk-txt--stage');
    txt(g, 500, 186, 0, 'PIT', 'pk-lab');
    txt(g, 150, 220, 0, 'BARIKADE', 'pk-lab pk-txt--start');
    txt(g, 500, 520, 0, 'FOH', 'pk-lab');
    txt(g, 500, 608, 0, 'AREA PENONTON', 'pk-lab pk-lab--zone');
  }

  /* ---------------- Kamera ---------------- */
  function hadapPanggung(x, y) {
    var a = Math.atan2(STAGE.x - x, -(STAGE.y - y)) * 180 / Math.PI;   // 0° = ke atas, searah jarum jam
    return Math.round((a + 360) % 360);
  }
  function nextLabel() {
    var n = 1, used = S.cams.map(function (c) { return c.label; });
    while (used.indexOf('CAM ' + n) >= 0) n++;
    return 'CAM ' + n;
  }

  function render() { renderCams(); renderPanel(); renderList(); }

  /** Kamera = pin: bayangan, sorot bidik memudar di lantai, tiang, kepala bernomor, label kapsul */
  function renderCams() {
    if (view3d) { view3d.update(); renderLegend(); return; }   // tampilan 3D aktif (plot-kamera-3d.js)
    layer.innerHTML = '';
    var grads = $('#pk-cone-defs', root);
    if (!grads) { grads = el('defs', { id: 'pk-cone-defs' }); svg.insertBefore(grads, svg.firstChild); }
    grads.innerHTML = '';
    var cones = el('g', {}), pins = el('g', {});
    layer.appendChild(cones); layer.appendChild(pins);
    var order = S.cams.map(function (c, i) { return i; }).sort(function (a, b) { return S.cams[a].y - S.cams[b].y; });   // yang dekat di depan
    order.forEach(function (i) {
      var c = S.cams[i], col = warna[c.tipe] || TIPE[0][1], s = sc(c.y), sel = i === S.sel;
      var base = P(c.x, c.y, 0), head = P(c.x, c.y, 30), R = 105;
      // Sorot bidik: kipas di lantai, memudar ke ujung
      var gid = 'pk-cg-' + i;
      var rg = el('radialGradient', { id: gid, gradientUnits: 'userSpaceOnUse', cx: base[0], cy: base[1], r: (R * s * 1.05).toFixed(1) });
      rg.appendChild(el('stop', { offset: '0', 'stop-color': col, 'stop-opacity': sel ? '.55' : '.38' }));
      rg.appendChild(el('stop', { offset: '1', 'stop-color': col, 'stop-opacity': '0' }));
      grads.appendChild(rg);
      var cone = [base];
      for (var a = -20; a <= 20; a += 4) {
        var r = (c.rot + a) * Math.PI / 180;
        cone.push(P(c.x + Math.sin(r) * R, c.y - Math.cos(r) * R));
      }
      cones.appendChild(el('polygon', { points: pts(cone), fill: 'url(#' + gid + ')', class: 'pk-cone', 'data-i': i }));

      var g = el('g', { class: 'pk-cam' + (sel ? ' is-sel' : ''), 'data-i': i, tabindex: 0,
        role: 'button', 'aria-label': c.label + ' · ' + c.tipe + (c.crew ? ' · ' + c.crew : '') });
      g.appendChild(el('ellipse', { cx: base[0], cy: base[1], rx: (11 * s).toFixed(1), ry: (4 * s).toFixed(1), class: 'pk-shadow' }));
      g.appendChild(el('line', { x1: base[0], y1: base[1], x2: head[0], y2: head[1], class: 'pk-pole' }));
      var hr = 13 * s;
      if (sel) g.appendChild(el('circle', { cx: head[0], cy: head[1], r: (hr + 6).toFixed(1), fill: 'none', stroke: col, class: 'pk-ring' }));
      g.appendChild(el('circle', { cx: head[0], cy: head[1], r: hr.toFixed(1), fill: col, class: 'pk-dot' }));
      var num = el('text', { x: head[0], y: (head[1] + 4.3 * s).toFixed(1), class: 'pk-num' }, String(c.label).replace(/^CAM\s*/i, '').slice(0, 3) || String(i + 1));
      num.style.fontSize = (12.5 * s).toFixed(1) + 'px';
      g.appendChild(num);
      // Label kapsul di atas kepala: "CAM 1 · Andi"
      var tag = el('g', { class: 'pk-tag' });
      var tx = el('text', { x: head[0], y: (head[1] - hr - 9).toFixed(1), class: 'pk-tag__t' }, c.label + (c.crew ? '  ·  ' + c.crew : ''));
      tag.appendChild(tx);
      g.appendChild(tag);
      pins.appendChild(g);
      var w = tx.getComputedTextLength ? tx.getComputedTextLength() : 60;
      tag.insertBefore(el('rect', { x: (head[0] - w / 2 - 7).toFixed(1), y: (head[1] - hr - 22).toFixed(1), width: (w + 14).toFixed(1), height: 18, rx: 9,
        class: 'pk-tag__bg', style: sel ? 'fill:' + col : '' }), tx);
      if (sel) tx.classList.add('is-sel');
    });
    renderLegend();
  }

  /** Legenda warna tipe kamera yang dipakai + jumlahnya */
  function renderLegend() {
    var box = $('#pk-legend', root);
    if (!box) return;
    var n = {};
    S.cams.forEach(function (c) { n[c.tipe] = (n[c.tipe] || 0) + 1; });
    box.innerHTML = TIPE.filter(function (t) { return n[t[0]]; }).map(function (t) {
      return '<span class="pk-leg"><i style="background:' + t[1] + '"></i>' + esc(t[0]) + ' <b class="num">' + n[t[0]] + '</b></span>';
    }).join('');
    box.hidden = !S.cams.length;
  }

  function renderList() {
    $('#pk-count', root).textContent = S.cams.length + ' kamera';
    if (!S.cams.length) {
      list.innerHTML = '<p class="pk-empty">' + (RO ? 'Belum ada kamera di plot ini.' : 'Belum ada kamera.') + '</p>';
      return;
    }
    // Daftar kamera di kolom samping (di bawah panel): ringkas per kamera
    list.innerHTML = '<p class="pk-list__title">Daftar kamera</p><ul class="pk-items" role="list">' +
      S.cams.map(function (c, i) {
        var me = ME.indexOf(c.label) >= 0;
        return '<li class="pk-item is-link' + (i === S.sel ? ' is-sel' : '') + '" data-i="' + i + '" tabindex="0">' +
          '<span class="pk-chip" style="background:' + (warna[c.tipe] || '#0A0A0A') + '"></span>' +
          '<span class="pk-item__txt"><strong>' + esc(c.label) + (me ? ' <span class="pk-ro__me">Anda</span>' : '') + '</strong>' +
            '<small>' + esc(c.tipe) + ' · ' + (c.crew ? esc(c.crew) : '<em>Operator belum ditentukan</em>') + '</small>' +
            (c.note ? '<small class="pk-item__note">' + esc(c.note) + '</small>' : '') + '</span></li>';
      }).join('') + '</ul>';
  }

  function renderPanel() {
    var c = S.cams[S.sel];
    panel.hidden = !c;
    if (!c) { panel.innerHTML = ''; return; }
    if (RO) { renderPanelRO(c); return; }
    var names = crewFn().filter(Boolean);
    if (c.crew && names.indexOf(c.crew) < 0) names.push(c.crew);
    panel.innerHTML =
      '<div class="pk-form">' +
        '<label><span>Label</span><input class="input" data-k="label" maxlength="30" value="' + esc(c.label) + '" data-lpignore="true" autocomplete="off"></label>' +
        '<label><span>Tipe kamera</span><select class="input" data-k="tipe">' + TIPE.map(function (t) {
          return '<option' + (t[0] === c.tipe ? ' selected' : '') + '>' + esc(t[0]) + '</option>'; }).join('') + '</select></label>' +
        '<label><span>Operator</span><select class="input" data-k="crew"><option value="">— Belum ditentukan —</option>' + names.map(function (n) {
          return '<option' + (n === c.crew ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' +
        '<label class="pk-rot"><span>Arah bidik <b class="num" data-rot-val>' + c.rot + '°</b></span>' +
          '<input type="range" min="0" max="359" step="1" data-k="rot" value="' + c.rot + '" aria-label="Arah bidik kamera"></label>' +
        (RISER_TIPE.indexOf(c.tipe) >= 0 ? '<label class="pk-check"><input type="checkbox" data-k="riser"' + (c.riser === true ? ' checked' : '') + '> <span>Pakai panggung (riser) kamera</span></label>' : '') +
        '<label class="pk-note"><span>Catatan <small class="muted">(opsional)</small></span><input class="input" data-k="note" maxlength="120" value="' + esc(c.note || '') + '" placeholder="mis. lensa 70-200, standby lagu ke-3" data-lpignore="true" autocomplete="off"></label>' +
        '<div class="pk-acts">' +
          '<button class="btn btn--secondary" type="button" data-act="face">Hadap panggung</button>' +
          '<button class="btn btn--danger-ghost" type="button" data-act="del">Hapus kamera</button>' +
          '<button class="btn btn--secondary" type="button" data-act="done">Selesai</button>' +
        '</div>' +
      '</div>';
    if (!crewFn().filter(Boolean).length) {
      panel.insertAdjacentHTML('beforeend', '<p class="pk-hint pk-hint--sm">Isi nama crew di tabel <em>Rekap Gaji &amp; Honor Crew</em> supaya bisa dipilih sebagai operator.</p>');
    }
  }

  /** Panel lihat-saja: info kamera terpilih (tanpa form) */
  function renderPanelRO(c) {
    var mine = ME.indexOf(c.label) >= 0;
    var row = function (k, v) { return '<div class="pk-ro__row"><span>' + k + '</span><strong>' + v + '</strong></div>'; };
    panel.innerHTML = '<div class="pk-ro">' +
      '<p class="pk-ro__title"><span class="pk-chip" style="background:' + (warna[c.tipe] || '#0A0A0A') + '"></span>' + esc(c.label) +
        (mine ? ' <span class="pk-ro__me">Kamera Anda</span>' : '') + '</p>' +
      row('Tipe', esc(c.tipe)) +
      row('Operator', c.crew ? esc(c.crew) : '<span class="muted">Belum ditentukan</span>') +
      row('Arah bidik', c.rot + '°') +
      (c.riser ? row('Posisi', 'Di atas panggung (riser)') : '') +
      row('Catatan', c.note ? esc(c.note) : '<span class="muted">—</span>') +
      '<div class="pk-acts"><button class="btn btn--secondary" type="button" data-act="done">Tutup</button></div></div>';
  }

  function changed() { if (!RO) changeFn(); }
  // Pilih kamera → tampilan 3D otomatis medium close-up ke kamera itu (kecuali kamera yang baru ditaruh)
  function select(i, noFocus) {
    S.sel = i; render();
    if (i >= 0 && !noFocus && view3d && view3d.focus) view3d.focus(i);
  }
  function addCam(x, y) {
    if (RO) return;
    S.cams.push({ x: x, y: y, rot: hadapPanggung(x, y), label: nextLabel(), tipe: TIPE[0][0], crew: '', note: '', riser: false });
    select(S.cams.length - 1, true);
    changed();
  }
  function delCam(i) {
    if (RO) return;
    if (!S.cams[i]) return;
    var lbl = S.cams[i].label;
    S.cams.splice(i, 1); S.sel = -1; render(); changed();
    MH.toast(lbl + ' dihapus');
  }

  /* ---------------- Interaksi denah ---------------- */
  function point(ev) {
    var pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    var p = pt.matrixTransform(svg.getScreenCTM().inverse());
    var q = unP(p.x, p.y);   // layar (perspektif) → denah datar
    return { x: Math.max(0, Math.min(W, Math.round(q.x))), y: Math.max(0, Math.min(H, Math.round(q.y))) };
  }

  var drag = null;
  svg.addEventListener('pointerdown', function (ev) {
    if (ev.button !== 0) return;
    var g = ev.target.closest('.pk-cam');
    if (g) {
      var i = Number(g.dataset.i), p = point(ev), c = S.cams[i];
      drag = { i: i, dx: c.x - p.x, dy: c.y - p.y, moved: false, sx: ev.clientX, sy: ev.clientY };
      svg.setPointerCapture(ev.pointerId);
      ev.preventDefault();
      return;
    }
    drag = { add: true, sx: ev.clientX, sy: ev.clientY };
  });
  svg.addEventListener('pointermove', function (ev) {
    if (!drag || drag.add || RO) return;
    if (!drag.moved && Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) < 4) return;
    drag.moved = true;
    var p = point(ev), c = S.cams[drag.i];
    c.x = Math.max(0, Math.min(W, p.x + drag.dx));
    c.y = Math.max(0, Math.min(H, p.y + drag.dy));
    renderCams();
  });
  svg.addEventListener('pointerup', function (ev) {
    if (!drag) return;
    var d = drag;
    drag = null;
    if (d.add) {
      if (Math.abs(ev.clientX - d.sx) + Math.abs(ev.clientY - d.sy) <= 6 && S.sel >= 0) select(-1);   // klik area kosong = lepas pilihan
      return;
    }
    if (d.moved) { render(); changed(); } else select(d.i === S.sel ? -1 : d.i);
  });
  // Klik dua kali di area kosong = taruh kamera baru
  svg.addEventListener('dblclick', function (ev) {
    if (RO || ev.target.closest('.pk-cam')) return;
    var p = point(ev);
    addCam(p.x, p.y);
  });
  svg.addEventListener('keydown', function (ev) {
    var g = ev.target.closest && ev.target.closest('.pk-cam');
    if (g && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); select(Number(g.dataset.i)); }
  });

  /* ---------------- Panel ubah kamera ---------------- */
  panel.addEventListener('input', function (ev) {
    var c = S.cams[S.sel], k = ev.target.dataset.k;
    if (!c || !k) return;
    if (k === 'rot') {
      c.rot = Number(ev.target.value) || 0;
      $('[data-rot-val]', panel).textContent = c.rot + '°';
      renderCams();
    } else if (k === 'label' || k === 'note') {
      c[k] = ev.target.value;
      renderListAndCams();
    }
    changed();
  });
  panel.addEventListener('change', function (ev) {
    var c = S.cams[S.sel], k = ev.target.dataset.k;
    if (!c) return;
    if (k === 'riser') { c.riser = ev.target.checked; renderCams(); changed(); return; }
    if (k !== 'tipe' && k !== 'crew') return;
    c[k] = ev.target.value;
    if (k === 'tipe') render(); else renderListAndCams();   // tipe berubah → opsi riser muncul/hilang
    changed();
  });
  // Field panel diubah: perbarui denah & daftar saja — panel tidak digambar ulang supaya kursor tetap di kolomnya
  function renderListAndCams() { renderCams(); renderList(); }
  panel.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    var c = S.cams[S.sel];
    if (!b || !c) return;
    if (RO && b.dataset.act !== 'done') return;
    if (b.dataset.act === 'face') { c.rot = hadapPanggung(c.x, c.y); render(); changed(); }
    if (b.dataset.act === 'del') delCam(S.sel);
    if (b.dataset.act === 'done') select(-1);
  });
  list.addEventListener('click', function (ev) {
    var tr = ev.target.closest('[data-i]');
    if (tr) select(Number(tr.dataset.i));
  });
  list.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[data-i]')) { ev.preventDefault(); select(Number(ev.target.dataset.i)); }
  });
  // Kosongkan semua: klik dua kali (konfirmasi di tombol itu sendiri, 4 detik)
  var clearBtn = $('#pk-clear', root), clearTimer = null;
  if (clearBtn) clearBtn.addEventListener('click', function () {
    if (!S.cams.length) return;
    if (!clearTimer) {
      clearBtn.textContent = 'Yakin? Klik lagi';
      clearTimer = setTimeout(function () { clearTimer = null; clearBtn.textContent = 'Kosongkan'; }, 4000);
      return;
    }
    clearTimeout(clearTimer); clearTimer = null; clearBtn.textContent = 'Kosongkan';
    S.cams = []; S.sel = -1; render(); changed();
    MH.toast('Plotting dikosongkan');
  });
  document.addEventListener('keydown', function (ev) {
    if (S.sel < 0 || !root.offsetParent) return;   // tidak ada kamera terpilih / tab Plotting tidak tampil
    var t = ev.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (ev.key === 'Escape' && root.contains(document.activeElement)) select(-1);
    else if (ev.key === 'Delete' && !typing && !RO) { ev.preventDefault(); delCam(S.sel); }
  });

  /* ---------------- Tampilan 3D (Three.js / WebGL) ----------------
     plot-kamera-3d.js dimuat sebagai modul; bila berhasil ia memanggil core.attach() dan mengambil alih gambar.
     Gagal (offline / tanpa WebGL) → denah SVG di atas tetap dipakai. */
  var view3d = null;
  MH.plotKameraCore = {
    root: root, S: S, RO: RO, ME: ME, TIPE: TIPE, warna: warna, W: W, H: H,
    hadapPanggung: hadapPanggung, nextLabel: nextLabel, select: select, render: render, changed: changed, addCam: addCam,
    attach: function (v) {
      view3d = v; root.classList.add('is-3d'); renderCams();
      if (S.sel >= 0 && v.focus) v.focus(S.sel);   // halaman operator: langsung close-up ke kameranya
    },
    ready: function () {   // semua model 3D termuat → tampilkan (+ kabari halaman cetak SPK)
      root.classList.remove('is-loading3d');
      root.dispatchEvent(new CustomEvent('pk:ready'));
    }
  };
  (function load3d() {
    var me = document.querySelector('script[src*="plot-kamera.js"]');
    if (!me || !window.WebGLRenderingContext) return;
    // Tutup denah dengan layar loading sampai 3D + model siap — denah 2D / model bawaan tidak sempat terlihat.
    // Cadangan: modul gagal dimuat atau macet → buka lagi (denah 2D / 3D apa adanya).
    root.classList.add('is-loading3d');
    var done = function () { root.classList.remove('is-loading3d'); };
    setTimeout(done, 20000);
    var s3 = document.createElement('script');
    s3.onerror = done;
    s3.type = 'module';
    s3.src = me.src.replace('plot-kamera.js', 'plot-kamera-3d.js');
    document.head.appendChild(s3);
  })();

  /* ---------------- API untuk transaksi.js ---------------- */
  drawVenue();
  render();
  MH.plotKamera = {
    set: function (d) {
      S.venue = (d && d.venue) || 'konser';
      S.cams = d && Array.isArray(d.cams) ? d.cams.map(function (c) {
        return { x: +c.x || 0, y: +c.y || 0, rot: +c.rot || 0, label: c.label || '', tipe: c.tipe || TIPE[0][0], crew: c.crew || '', note: c.note || '', riser: c.riser === true };
      }) : [];
      S.sel = -1;
      if ($('#pk-venue-sel', root)) $('#pk-venue-sel', root).value = S.venue;
      render();
    },
    get: function () { return { venue: S.venue, cams: S.cams.map(function (c) { return Object.assign({}, c); }) }; },
    select: select,
    /** Gambar denah 3D + label (data URL JPEG) untuk dicetak; null bila 3D tidak aktif */
    snap: function (w, h) { return view3d && view3d.snap ? view3d.snap(w, h) : null; },
    onChange: function (fn) { changeFn = fn; },
    crew: function (fn) { crewFn = fn; }
  };
})();
