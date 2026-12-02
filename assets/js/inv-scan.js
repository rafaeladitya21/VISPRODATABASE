/* =========================================================
   Inventaris — scanner QR unit (kamera HP) + kartu unit.
   Mode: Lihat (info + aksi manual) · Check-out (scan beruntun ke 1 invoice) · Check-in (scan beruntun, kondisi baik).
   Deteksi: BarcodeDetector bawaan browser (Android/Chrome), cadangan jsQR (assets/js/vendor) untuk iPhone/Safari.
   Data: api/inventory.php?unit=KODE & ?action=unit_* . Dipanggil juga dari panel alat (MH.invScan.open(kode))
   dan dari URL label inventaris.php?unit=KODE (scan pakai kamera HP biasa).
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var modal = $('#scan-modal');
  if (!modal) return;
  var video = $('#scan-video'), off = $('#scan-off'), camMsg = $('#scan-cam-msg');
  var result = $('#scan-result'), logEl = $('#scan-log'), invSel = $('#scan-inv'), codeIn = $('#scan-code');

  var HINT = {
    lihat: 'Arahkan kamera ke label QR — info unit langsung tampil.',
    out: 'Pilih invoice, lalu scan unit satu per satu — setiap unit langsung di-check-out.',
    in: 'Scan unit yang kembali dari event — langsung di-check-in dengan kondisi baik.'
  };
  var S = { mode: 'lihat', stream: null, detector: null, jsqr: false, timer: 0, busy: false,
            last: '', lastAt: 0, invoices: null, unit: null, canvas: null, audio: null };

  function icon(n) { return MH.icon(n); }
  function dateTime(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    return m ? Number(m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1] + ' ' + m[1] + (m[4] ? ' · ' + m[4] + '.' + m[5] : '') : '—';
  }

  /* ---------------- Mode ---------------- */
  function setMode(m) {
    S.mode = m;
    $$('#scan-mode .seg__btn').forEach(function (b) {
      var on = b.dataset.mode === m;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on);
    });
    $('#scan-hint').textContent = HINT[m];
    $('#scan-inv-field').hidden = m !== 'out';
    if (m === 'out') loadInvoices();
    S.last = '';
  }
  $('#scan-mode').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mode]');
    if (b) setMode(b.dataset.mode);
  });

  function invLabel(v) {
    return v.invoice_no + ' · ' + (v.event_name || 'Event belum diberi nama') + (v.event_date ? ' · ' + MH.date(v.event_date) : '');
  }
  function invOptions(sel) {
    return '<option value="">— Pilih invoice —</option>' + (S.invoices || []).map(function (v) {
      return '<option value="' + esc(v.invoice_no) + '"' + (v.invoice_no === sel ? ' selected' : '') + '>' + esc(invLabel(v)) + '</option>';
    }).join('');
  }
  function loadInvoices() {
    if (S.invoices) return Promise.resolve(S.invoices);
    invSel.innerHTML = '<option value="">Memuat invoice…</option>';
    return MH.api('api/inventory.php?invoices=1').then(function (d) {
      S.invoices = d.invoices;
      invSel.innerHTML = invOptions(invSel.value);
      var cardSel = $('#su-inv', result);
      if (cardSel) cardSel.innerHTML = invOptions(invSel.value);
      return S.invoices;
    }).catch(function (err) { invSel.innerHTML = '<option value="">' + esc(err.message) + '</option>'; });
  }

  /* ---------------- Kamera ---------------- */
  function loadJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise(function (ok, fail) {
      var s = document.createElement('script');
      var me = document.querySelector('script[src*="inv-scan.js"]');
      s.src = (me ? me.src.replace(/inv-scan\.js.*$/, '') : 'assets/js/') + 'vendor/jsQR.min.js';
      s.onload = ok; s.onerror = function () { fail(new Error('Gagal memuat pembaca QR.')); };
      document.head.appendChild(s);
    });
  }
  function prepareDetector() {
    if (S.detector || S.jsqr) return Promise.resolve();
    if ('BarcodeDetector' in window) {
      return window.BarcodeDetector.getSupportedFormats().then(function (f) {
        if (f.indexOf('qr_code') === -1) throw new Error('no qr');
        // QR label + barcode nomor seri pabrik yang umum di badan alat
        var want = ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'data_matrix'];
        S.detector = new window.BarcodeDetector({ formats: want.filter(function (x) { return f.indexOf(x) !== -1; }) });
      }).catch(function () { return loadJsQR().then(function () { S.jsqr = true; }); });
    }
    return loadJsQR().then(function () { S.jsqr = true; });
  }

  function startCam() {
    camMsg.textContent = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      camMsg.textContent = 'Browser ini tidak bisa membuka kamera (butuh HTTPS). Ketik kode di bawah.';
      return;
    }
    if (S.stream) return;
    unlockAudio();
    var btn = $('#scan-start');
    btn.disabled = true;
    Promise.all([
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }),
      prepareDetector()
    ]).then(function (r) {
      if (!modal.open) { r[0].getTracks().forEach(function (t) { t.stop(); }); return; }
      S.stream = r[0];
      video.srcObject = S.stream;
      return video.play().then(function () { off.hidden = true; tick(); });
    }).catch(function (err) {
      camMsg.textContent = err && err.name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Izinkan kamera di pengaturan browser, atau ketik kode di bawah.'
        : 'Kamera tidak bisa dibuka' + (err && err.message ? ' (' + err.message + ')' : '') + '. Ketik kode di bawah.';
      stopCam();
    }).finally(function () { btn.disabled = false; });
  }
  function stopCam() {
    clearTimeout(S.timer);
    if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); });
    S.stream = null;
    video.srcObject = null;
    off.hidden = false;
  }
  $('#scan-start').addEventListener('click', startCam);

  function tick() {
    clearTimeout(S.timer);
    if (!S.stream) return;
    var next = function () { S.timer = setTimeout(tick, 180); };
    if (S.busy || video.readyState < 2) return next();
    if (S.detector) {
      S.detector.detect(video).then(function (codes) {
        if (codes && codes.length) handle(codes[0].rawValue);
      }).catch(function () {}).finally(next);
      return;
    }
    if (S.jsqr && window.jsQR) {
      var w = video.videoWidth, h = video.videoHeight;
      if (w && h) {
        var k = Math.min(1, 720 / Math.max(w, h));
        var cw = Math.round(w * k), ch = Math.round(h * k);
        var c = S.canvas || (S.canvas = document.createElement('canvas'));
        c.width = cw; c.height = ch;
        var ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, cw, ch);
        var img = ctx.getImageData(0, 0, cw, ch);
        var r = window.jsQR(img.data, cw, ch, { inversionAttempts: 'dontInvert' });
        if (r && r.data) handle(r.data);
      }
    }
    next();
  }

  /* ---------------- Umpan balik: getar + bunyi ---------------- */
  function unlockAudio() {
    try { if (!S.audio) S.audio = new (window.AudioContext || window.webkitAudioContext)(); if (S.audio.state === 'suspended') S.audio.resume(); } catch (e) {}
  }
  function beep(ok) {
    if (navigator.vibrate) navigator.vibrate(ok ? 60 : [80, 60, 80]);
    if (!S.audio) return;
    try {
      var o = S.audio.createOscillator(), g = S.audio.createGain(), t = S.audio.currentTime;
      o.frequency.value = ok ? 1320 : 330;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (ok ? 0.12 : 0.3));
      o.connect(g); g.connect(S.audio.destination);
      o.start(t); o.stop(t + 0.32);
    } catch (e) {}
  }

  /* ---------------- Riwayat scan sesi ini ---------------- */
  function logLine(kind, title, msg) {
    var li = document.createElement('li');
    li.className = 'scan-log__item is-' + kind;
    li.innerHTML = '<span class="scan-log__ic" aria-hidden="true">' + icon(kind === 'ok' ? 'check' : kind === 'warn' ? 'warn' : 'alert') + '</span>' +
      '<span class="scan-log__txt"><strong>' + esc(title) + '</strong><small>' + esc(msg) + '</small></span>';
    logEl.insertBefore(li, logEl.firstChild);
    while (logEl.children.length > 40) logEl.removeChild(logEl.lastChild);
    logEl.hidden = false;
  }

  /* ---------------- Scan → aksi ---------------- */
  function handle(raw) {
    raw = String(raw || '').trim();
    if (!raw) return;
    var now = Date.now();
    if (raw === S.last && now - S.lastAt < 3000) return;   // label yang sama masih di depan kamera
    S.last = raw; S.lastAt = now;
    lookup(raw);
  }

  function lookup(raw) {
    if (S.busy) return;
    if (S.mode === 'out' && !invSel.value) {
      beep(false);
      result.innerHTML = MH.errorHtml('Pilih invoice tujuan dulu, lalu scan lagi.');
      invSel.focus();
      return;
    }
    S.busy = true;
    var mode = S.mode, invNo = invSel.value;
    MH.api('api/inventory.php?unit=' + encodeURIComponent(raw)).then(function (d) {
      var u = d.unit, name = d.item.name, title = u.code + ' · ' + name;
      if (mode === 'out') {
        if (u.status !== 'gudang') {
          beep(false);
          logLine('warn', title, u.status === 'dipakai' ? 'Sudah di-check-out ke ' + u.checkout.invoice_no : 'Sedang diservis / rusak');
          return showUnit(d);
        }
        return unitAct(u, 'unit_checkout', { invoice_no: invNo }).then(function () {
          beep(true); logLine('ok', title, 'Check-out ke ' + invNo);
        });
      }
      if (mode === 'in') {
        if (u.status !== 'dipakai') {
          beep(false);
          logLine('warn', title, u.status === 'servis' ? 'Sedang diservis — tidak sedang di event' : 'Sudah di gudang');
          return showUnit(d);
        }
        var from = u.checkout.invoice_no;
        return unitAct(u, 'unit_checkin', { condition: 'baik' }).then(function () {
          beep(true); logLine('ok', title, 'Check-in dari ' + from + ' · kondisi baik');
        });
      }
      beep(true);
      showUnit(d);
    }).catch(function (err) {
      beep(false);
      logLine('err', raw.length > 40 ? raw.slice(0, 40) + '…' : raw, err.message);
      result.innerHTML = MH.errorHtml(err.message);
    }).finally(function () { S.busy = false; });
  }

  $('#scan-manual').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = codeIn.value.trim();
    if (!v) { codeIn.focus(); return; }
    unlockAudio();
    S.last = '';
    lookup(v);
    codeIn.select();
  });

  /** Jalankan aksi unit → kartu & halaman diperbarui */
  function unitAct(u, action, body) {
    return MH.api('api/inventory.php?action=' + action, { method: 'POST', body: Object.assign({ unit_id: u.id }, body || {}) })
      .then(function (d) {
        showUnit(d);
        if (window.MH_INV) window.MH_INV.sync(d);
        return d;
      });
  }

  /* ---------------- Kartu unit ---------------- */
  var STATUS = {
    gudang: ['Di gudang', 'badge'],
    dipakai: ['Dipakai di event', 'badge badge--solid'],
    servis: ['Servis / rusak', 'badge badge--danger']
  };

  function showUnit(d) {
    var u = d.unit, it = d.item;
    S.unit = u; S.item = it;
    var st = STATUS[u.status];
    var where = u.status === 'dipakai'
      ? '<p class="su-where"><strong class="num">' + esc(u.checkout.invoice_no) + '</strong> · ' + esc(u.checkout.event_name || 'Event belum diberi nama') +
        '<small>Keluar ' + esc(dateTime(u.checkout.checked_out_at)) + '</small></p>'
      : u.status === 'servis'
        ? '<p class="su-where">' + esc(u.service.reason || 'Tanpa keterangan') + '<small>Sejak ' + esc(MH.date(u.service.sent_at)) + '</small></p>'
        : '<p class="su-where">' + esc(it.note ? 'Lokasi simpan: ' + it.note : 'Siap dipakai') + '</p>';

    var acts = '';
    if (u.status === 'gudang') {
      if (!S.invoices) loadInvoices();
      acts = '<div class="su-row"><select class="input" id="su-inv" data-native aria-label="Invoice tujuan">' + invOptions(invSel.value) + '</select>' +
        '<button class="btn btn--primary" type="button" data-su="out">Check-out</button></div>' +
        '<div class="su-row"><input class="input" id="su-reason" maxlength="200" placeholder="Keterangan kerusakan (opsional)" aria-label="Keterangan kerusakan" autocomplete="off" data-lpignore="true">' +
        '<button class="btn btn--secondary" type="button" data-su="service">' + icon('warn') + 'Lapor rusak</button></div>';
    } else if (u.status === 'dipakai') {
      acts = '<div class="su-row su-row--2">' +
        '<button class="btn btn--primary" type="button" data-su="in-baik">' + icon('check') + 'Check-in · baik</button>' +
        '<button class="btn btn--secondary" type="button" data-su="in-servis">' + icon('warn') + 'Check-in · perlu servis</button></div>';
    } else {
      acts = '<div class="su-row"><button class="btn btn--primary" type="button" data-su="fixed">' + icon('check') + 'Selesai diperbaiki</button></div>';
    }

    result.innerHTML = '<article class="su-card">' +
      '<header class="su-head"><div><span class="su-code num">' + esc(u.code) + '</span>' +
        '<h3 class="su-name">' + esc(it.name) + '</h3><span class="su-cat">' + esc(it.category) + '</span></div>' +
        '<span class="' + st[1] + '">' + st[0] + '</span></header>' +
      where + acts +
      '<div class="su-row"><input class="input" id="su-sn" maxlength="80" value="' + esc(u.serial_no || '') + '" placeholder="Nomor seri pabrik" aria-label="Nomor seri pabrik" autocomplete="off" spellcheck="false" data-lpignore="true">' +
        '<button class="btn btn--secondary" type="button" data-su="sn">Simpan SN</button></div>' +
      '<div id="su-err"></div>' +
      '<footer class="su-foot"><button type="button" class="su-link" data-su="open">Buka detail alat ' + icon('chev') + '</button>' +
        '<a class="su-link" href="label-inventaris.php?units=' + u.id + '" target="_blank" rel="noopener">' + icon('print') + 'Cetak label</a></footer>' +
    '</article>';
  }

  result.addEventListener('click', function (e) {
    var b = e.target.closest('[data-su]');
    if (!b || !S.unit) return;
    var u = S.unit, k = b.dataset.su, req = null;
    if (k === 'open') {
      var id = S.item.id;
      MH.closeModal(modal);
      if (window.MH_INV) window.MH_INV.open(id);
      return;
    }
    if (k === 'out') {
      var no = $('#su-inv', result).value;
      if (!no) { $('#su-err', result).innerHTML = MH.errorHtml('Pilih invoice tujuan.'); $('#su-inv', result).focus(); return; }
      invSel.value = no;
      req = ['unit_checkout', { invoice_no: no }, 'Check-out ke ' + no];
    }
    if (k === 'service') req = ['unit_service', { reason: $('#su-reason', result).value }, 'Dilaporkan rusak'];
    if (k === 'in-baik') req = ['unit_checkin', { condition: 'baik' }, 'Check-in · kondisi baik'];
    if (k === 'in-servis') req = ['unit_checkin', { condition: 'servis' }, 'Check-in · perlu servis'];
    if (k === 'fixed') req = ['unit_fixed', {}, 'Selesai diperbaiki'];
    if (k === 'sn') req = ['unit_update', { serial_no: $('#su-sn', result).value, note: u.note || '' }, 'Nomor seri disimpan'];
    if (!req) return;
    b.disabled = true; b.classList.add('is-loading');
    unitAct(u, req[0], req[1]).then(function () {
      logLine('ok', u.code + ' · ' + S.item.name, req[2]);
    }).catch(function (err) {
      b.disabled = false; b.classList.remove('is-loading');
      var box = $('#su-err', result);
      if (box) box.innerHTML = MH.errorHtml(err.message);
    });
  });
  result.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'su-sn') { e.preventDefault(); $('[data-su="sn"]', result).click(); }
    if (e.target.id === 'su-reason') { e.preventDefault(); $('[data-su="service"]', result).click(); }
  });

  /* ---------------- Buka / tutup ---------------- */
  modal.addEventListener('close', stopCam);

  /** code: tampilkan unit itu (tanpa menyalakan kamera); tanpa code: langsung nyalakan kamera */
  function open(code) {
    if (!modal.open) {
      result.innerHTML = '';
      MH.openModal(modal);
    }
    if (code) {
      setMode('lihat');
      S.last = '';
      lookup(code);
    } else {
      startCam();
    }
  }
  MH.invScan = { open: open };
  $('#inv-scan').addEventListener('click', function () { open(); });

  // inventaris.php?unit=KODE (label discan pakai kamera HP biasa) → langsung tampilkan unit itu
  var q = new URLSearchParams(location.search), qUnit = q.get('unit');
  if (qUnit) {
    q.delete('unit');
    history.replaceState(null, '', 'inventaris.php' + (q.toString() ? '?' + q : ''));
    open(qUnit);
  }
})();
