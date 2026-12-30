/* =========================================================
   Helper bersama untuk semua halaman aplikasi (window.MH)
   ========================================================= */
(function () {
  'use strict';

  var MH = {};

  /** Token CSRF dari <meta name="csrf-token"> (dicetak includes/layout.php) */
  MH.csrf = function () {
    var m = document.querySelector('meta[name="csrf-token"]');
    return m ? m.content : '';
  };

  /* --- Fetch JSON ke API. Melempar Error(message) bila gagal. --- */
  MH.api = function (url, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'Accept': 'application/json' } };
    if (init.method !== 'GET') init.headers['X-CSRF-Token'] = MH.csrf();
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    if (opts.signal) init.signal = opts.signal;
    // opts.timeout (ms): request yang tidak dijawab dalam batas waktu dibatalkan → Error yang jelas
    var timer = null, timedOut = false;
    if (opts.timeout && window.AbortController) {
      var ctl = new AbortController();
      if (opts.signal) opts.signal.addEventListener('abort', function () { ctl.abort(); });
      init.signal = ctl.signal;
      timer = setTimeout(function () { timedOut = true; ctl.abort(); }, opts.timeout);
    }
    function done() { if (timer) clearTimeout(timer); }

    return fetch(url, init).then(function (r) {
      if (r.status === 401) { window.location.href = 'login.php'; throw new Error('Sesi berakhir.'); }
      if (r.status === 423 && !opts.allowLocked) { window.location.reload(); throw new Error('Laporan terkunci.'); }
      return r.json().catch(function () { return { ok: false, message: 'Respons server tidak valid.' }; })
        .then(function (data) {
          if (!r.ok || data.ok === false) {
            var er = new Error(data.message || 'Terjadi kesalahan.');
            er.data = data; er.status = r.status;   // detail tambahan (mis. penolakan lokasi absen)
            throw er;
          }
          return data;
        });
    }, function (err) {
      if (timedOut) {
        var te = new Error('Server tidak merespons dalam ' + Math.round(opts.timeout / 1000) + ' detik.');
        te.timeout = true;
        throw te;
      }
      if (err && err.name === 'AbortError') throw err;
      throw new Error('Server tidak dapat dihubungi.');
    }).then(function (d) { done(); return d; }, function (e) {
      done();
      if (timedOut && !e.timeout) {   // batas waktu habis saat membaca isi respons
        var te2 = new Error('Server tidak merespons dalam ' + Math.round(opts.timeout / 1000) + ' detik.');
        te2.timeout = true;
        throw te2;
      }
      throw e;
    });
  };

  /* --- Format angka --- */
  var fmt = new Intl.NumberFormat('id-ID');
  MH.num = function (n) { return fmt.format(Math.round(Number(n) || 0)); };
  MH.rupiah = function (n) { return 'Rp ' + MH.num(n); };

  /* --- Runway kas: rumus kartu Runway kas di Laporan ---
     harian = api/kas.php → harian [[tanggal, masuk, keluar, …], …] (seluruh buku aktif); ref = 'YYYY-MM-DD' (default hari ini).
     saldo = semua masuk − keluar s/d ref · burn = pengeluaran 3 bulan terakhir (> ref−3 bln, ≤ ref) ÷ 3
     bulan = saldo ÷ burn (saldo ≤ 0 → 0; belum ada pengeluaran → Infinity, tampil "12+") */
  MH.runway = function (harian, ref) {
    var iso = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
    var d = ref ? new Date(ref + 'T00:00:00') : new Date();
    var t = iso(d), tiga = iso(new Date(d.getFullYear(), d.getMonth() - 3, d.getDate()));
    var saldo = 0, keluar = 0;
    (harian || []).forEach(function (h) {
      if (h[0] <= t) saldo += h[1] - h[2];
      if (h[0] > tiga && h[0] <= t) keluar += h[2];
    });
    var burn = keluar / 3, bulan = saldo <= 0 ? 0 : burn > 0 ? saldo / burn : Infinity;
    var status = bulan >= 6 ? 'aman' : bulan >= 3 ? 'waspada' : 'kritis';
    return {
      saldo: saldo, burn: burn, bulan: bulan, kosong: !saldo && !burn,
      status: status, label: { aman: 'Aman', waspada: 'Waspada', kritis: 'Kritis' }[status],
      angka: bulan === Infinity ? '12+' : (Math.floor(bulan * 10) / 10).toFixed(1).replace('.', ',')
    };
  };
  MH.parseRupiah = function (s) {
    var d = String(s == null ? '' : s).replace(/\D+/g, '').slice(0, 15);
    return d ? parseInt(d, 10) : 0;
  };
  /** Persen dengan n desimal, "—" bila pembagi 0 */
  MH.pct = function (part, whole, dec) {
    if (!whole) return '—';
    return (part / whole * 100).toLocaleString('id-ID', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + '%';
  };

  /** Harga sewa per tarif: d30 = 70% normal, d50 = 50% normal (d70 = 30% normal, hanya transaksi lama) */
  MH.tierPrice = function (normal, tier) {
    normal = Number(normal) || 0;
    if (tier === 'd70') return Math.round(normal * 0.3);
    if (tier === 'd30') return Math.round(normal * 0.7);
    if (tier === 'd50') return Math.round(normal * 0.5);
    return normal;
  };

  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  MH.BULAN = BULAN;
  MH.BULAN_PENDEK = BULAN.map(function (b) { return b.slice(0, 3); });
  /** Nama hari, indeks = Date.getDay() (0 = Minggu) */
  MH.HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  MH.HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  /** "07:30" / "07:30:00" → "07.30"; kosong → '' */
  MH.jam = function (hm) { return hm ? String(hm).slice(0, 5).replace(':', '.') : ''; };

  /** "2026-05-25" atau "2026-05-25 10:00:00" → "25 Mei 2026" */
  MH.date = function (s) {
    if (!s) return '—';
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return s;
    return Number(m[3]) + ' ' + BULAN[Number(m[2]) - 1].slice(0, 3) + ' ' + m[1];
  };
  /** "2026-05-25 10:00:00" → "25/05/2026" */
  MH.dateShort = function (s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '—';
  };
  /** Waktu relatif singkat untuk kolom "Diperbarui" */
  MH.when = function (s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return '—';
    var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    var now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Hari ini ' + m[4] + '.' + m[5];
    return MH.dateShort(s);
  };

  /* --- Util --- */
  /** Label metode bayar dari value tersimpan (daftar: PAYMENT_METHODS di includes/config.php) */
  MH.payLabel = function (v) {
    var map = (window.MH_DATA && MH_DATA.payment) || {};
    return v ? (map[v] || '') : '';
  };

  MH.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  MH.debounce = function (fn, ms) {
    var t;
    var d = function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms);
    };
    d.cancel = function () { clearTimeout(t); };
    return d;
  };
  MH.$ = function (sel, root) { return (root || document).querySelector(sel); };
  MH.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /** Ikon SVG inline */
  var ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    down: '<path d="M12 4v12M6 11l6 6 6-6M5 20h14"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    retry: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
    warn: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2h.01"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    print: '<path d="M7 9V3h10v6M7 18H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-3"/><path d="M7 14h10v7H7z"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'
  };
  MH.icon = function (name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  };

  /** Pesan error monokrom (ikon + teks) */
  MH.errorHtml = function (msg) {
    return '<p class="field__error">' + MH.icon('alert') + '<span>' + MH.esc(msg) + '</span></p>';
  };

  /** Badge tipe karyawan: In-house = hitam solid, Freelance = putih border putus-putus, Intern = putih border hitam */
  MH.tipeBadge = function (t) {
    if (t === 'intern') return '<span class="badge badge--outline">Intern</span>';
    if (t === 'guru') return '<span class="badge badge--guru">Guru</span>';
    return t === 'freelance' ? '<span class="badge badge--muted">Freelance</span>' : '<span class="badge badge--solid">In-house</span>';
  };

  /* --- Jurnal magang (dipakai halaman magang & admin) --- */
  /** Nama chip link hasil kerja (sama dengan link_label() di includes/magang.php) */
  MH.linkLabel = function (url) {
    var h = '';
    try { h = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return 'Link'; }
    var end = function (d) { return h === d || h.slice(-(d.length + 1)) === '.' + d; };
    if (end('drive.google.com') || end('docs.google.com')) return 'Google Drive';
    if (end('instagram.com')) return 'Instagram';
    if (end('tiktok.com')) return 'TikTok';
    if (end('youtube.com') || h === 'youtu.be') return 'YouTube';
    return 'Link';
  };
  MH.linkOk = function (url) { return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(url) && url.length <= 500; };
  MH.KET_JURNAL = { selesai: 'Selesai', proses: 'Masih proses', kendala: 'Ada kendala' };
  MH.ketBadge = function (k) {
    var cls = k === 'selesai' ? 'badge--solid' : k === 'kendala' ? 'badge--danger' : '';
    return '<span class="badge ' + cls + '">' + MH.esc(MH.KET_JURNAL[k] || k) + '</span>';
  };
  /**
   * Kartu jurnal: tanggal, jumlah kegiatan, badge keterangan, daftar kegiatan, cerita, chip link,
   * komentar mentor/admin (atau "Menunggu dilihat mentor" / "Dilihat").
   * opts.tanpaKaki = tanpa komentar / status dilihat. opts.head = HTML tambahan di header (mis. nama intern di halaman admin)
   */
  MH.jurnalCard = function (j, opts) {
    opts = opts || {};
    var esc = MH.esc;
    var d = new Date(j.tanggal + 'T00:00:00');
    var tgl = MH.HARI[d.getDay()] + ', ' + d.getDate() + ' ' + MH.BULAN[d.getMonth()] + ' ' + d.getFullYear();
    var links = (j.links || []).map(function (l) {
      return '<a class="jr-chip" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(l.url) + '">' +
        MH.icon('ext') + '<span>' + esc(l.label || MH.linkLabel(l.url)) + '</span></a>';
    }).join('');
    // Catatan guru: "{Nama} · Guru Pendamping". opts.canDelete(k) → tombol hapus (catatan milik sendiri)
    var kom = (j.komentar || []).map(function (k) {
      var del = opts.canDelete && opts.canDelete(k)
        ? ' <button type="button" class="jr-kom__del" data-del-kom="' + k.id + '">Hapus</button>' : '';
      return '<li' + (k.peran === 'guru' ? ' class="is-guru"' : '') + '><strong>' + esc(k.nama) + (k.peran === 'guru' ? ' · Guru Pendamping' : '') + '</strong> ' +
        '<small class="muted">' + esc(MH.when(k.created_at)) + '</small>' + del + '<p>' + esc(k.isi) + '</p></li>';
    }).join('');
    var foot = kom ? '<ul class="jr-kom">' + kom + '</ul>'
      : '<p class="jr-seen">' + (j.dilihat_at ? MH.icon('check') + 'Dilihat ' + esc(MH.when(j.dilihat_at)) : 'Menunggu dilihat mentor') + '</p>';
    return '<article class="card jr-card">' +
      '<header class="jr-card__head"><div>' + (opts.head || '') + '<h3 class="jr-card__date">' + esc(tgl) + '</h3>' +
        '<p class="card__sub num">' + j.kegiatan.length + ' kegiatan</p></div>' + MH.ketBadge(j.keterangan) + '</header>' +
      '<ol class="jr-card__list">' + j.kegiatan.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ol>' +
      (j.cerita ? '<p class="jr-card__story">' + esc(j.cerita) + '</p>' : '') +
      (links ? '<div class="jr-card__links">' + links + '</div>' : '') +
      (opts.tanpaKaki ? '' : '<footer class="jr-card__foot">' + foot + '</footer>') +
    '</article>';
  };

  /*
   * Riwayat kehadiran (daftar, bukan tabel — tanpa scroll horizontal). Dipakai panel guru & Beranda magang.
   * rows = baris absen_rows() terbaru di atas. Default 5 hari terakhir; "Lihat semua riwayat" → halaman per 20.
   */
  var ABSEN_CLS = { hadir: 'badge--solid', job: 'badge--solid', terlambat: '', izin: 'badge--muted', sakit: 'badge--muted', alpa: 'badge--danger', belum: 'badge--ghost' };
  MH.absenHistory = function (box, rows) {
    var esc = MH.esc, PER = 20, st = { all: false, page: 1 };
    function dot(hm) { return hm ? hm.replace(':', '.') : null; }
    function item(r) {
      var d = new Date(r.tanggal + 'T00:00:00');
      var full = MH.HARI[d.getDay()] + ', ' + d.getDate() + ' ' + MH.BULAN[d.getMonth()] + ' ' + d.getFullYear();
      var jam = r.jam_masuk
        ? 'Masuk ' + dot(r.jam_masuk) + (r.jam_pulang ? ' · Pulang ' + dot(r.jam_pulang) : '')
        : (r.status_hari === 'belum' ? 'Belum absen' : r.status_hari === 'alpa' ? 'Tidak ada absen' : r.status_hari === 'job' ? 'Job di jadwal' : 'Ditandai Admin');
      // Lokasi: objek masuk_lokasi/pulang_lokasi (absen_rows) atau string lokasi_masuk/lokasi_pulang (api/guru.php)
      var m = r.masuk_lokasi ? r.masuk_lokasi.nama : r.lokasi_masuk, p = r.pulang_lokasi ? r.pulang_lokasi.nama : r.lokasi_pulang;
      var lok = m || p ? (m && p && m !== p ? m + ' → ' + p : m || p) : '';
      return '<li class="ah-row">' +
        '<span class="ah-date" title="' + esc(full) + '"><small>' + MH.HARI_PENDEK[d.getDay()] + '</small><strong class="num">' + d.getDate() + '</strong>' +
          '<span class="sr-only">' + esc(full) + '</span></span>' +
        '<span class="ah-main"><span class="ah-jam num">' + esc(jam) + '</span>' +
          '<small class="ah-sub">' + MH.BULAN_PENDEK[d.getMonth()] + ' ' + d.getFullYear() +
          (lok ? ' · ' + MH.icon('pin', 'icon--sm') + esc(lok.charAt(0).toUpperCase() + lok.slice(1)) : '') +
          (r.dikoreksi ? ' · dikoreksi Admin' : '') + '</small></span>' +
        '<span class="badge ah-badge ' + (ABSEN_CLS[r.status_hari] || 'badge--muted') + '">' + esc(r.status_label) + '</span>' +
      '</li>';
    }
    function render() {
      if (!rows.length) { box.innerHTML = '<p class="upc__empty" style="margin:0">Belum ada riwayat absen.</p>'; return; }
      var pages = Math.max(1, Math.ceil(rows.length / PER));
      st.page = Math.min(Math.max(1, st.page), pages);
      var show = st.all ? rows.slice((st.page - 1) * PER, st.page * PER) : rows.slice(0, 5);
      var pager = st.all && pages > 1
        ? '<div class="ah-pager"><button type="button" class="btn btn--secondary" data-ah="prev"' + (st.page === 1 ? ' disabled' : '') + '>Sebelumnya</button>' +
          '<span class="num">' + ((st.page - 1) * PER + 1) + '–' + Math.min(st.page * PER, rows.length) + ' dari ' + rows.length + '</span>' +
          '<button type="button" class="btn btn--secondary" data-ah="next"' + (st.page === pages ? ' disabled' : '') + '>Berikutnya</button></div>' : '';
      box.innerHTML = '<ul class="ah-list">' + show.map(item).join('') + '</ul>' + pager +
        (rows.length > 5 ? '<button type="button" class="ah-more" data-ah="toggle">' +
          (st.all ? 'Tampilkan lebih sedikit' : 'Lihat semua riwayat (' + rows.length + ' hari kerja)') + '</button>' : '');
    }
    box.onclick = function (e) {
      var b = e.target.closest('[data-ah]');
      if (!b) return;
      var a = b.dataset.ah;
      if (a === 'toggle') { st.all = !st.all; st.page = 1; }
      else st.page += a === 'next' ? 1 : -1;
      render();
      if (a !== 'toggle' || !st.all) box.scrollIntoView({ block: 'nearest' });
    };
    render();
  };

  /* --- Input rupiah: pemisah ribuan otomatis, kursor tetap di posisi wajar --- */
  MH.moneyInput = function (input) {
    if (input.dataset.money) return;
    input.dataset.money = '1';
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'off');
    input.addEventListener('input', function () {
      var pos = input.selectionStart || 0;
      var digitsBefore = input.value.slice(0, pos).replace(/\D/g, '').length;
      var n = MH.parseRupiah(input.value);
      input.value = input.value.replace(/\D/g, '') === '' ? '' : MH.num(n);
      // kembalikan kursor setelah jumlah digit yang sama
      var i = 0, seen = 0;
      while (i < input.value.length && seen < digitsBefore) { if (/\d/.test(input.value[i])) seen++; i++; }
      try { input.setSelectionRange(i, i); } catch (e) {}
    });
  };
  MH.setMoney = function (input, n) { input.value = n ? MH.num(n) : ''; };

  /* --- Stagger animasi masuk: tiap .fbu dalam root diberi delay 80ms --- */
  MH.stagger = function (root, base) {
    MH.$$('.fbu', root).forEach(function (el, i) {
      if (!el.style.getPropertyValue('--d')) el.style.setProperty('--d', (base || 0) + i * 80 + 'ms');
    });
  };

  /* --- Tombol "Lihat semua": <button data-expand="#list"> membuka/menutup [data-more] di dalam #list --- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-expand]');
    if (!b) return;
    var list = document.querySelector(b.dataset.expand);
    if (!list) return;
    var open = b.getAttribute('aria-expanded') !== 'true';
    MH.$$('[data-more]', list).forEach(function (el) { el.hidden = !open; });
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!b.dataset.labelClosed) b.dataset.labelClosed = b.textContent;
    b.textContent = open ? (b.dataset.labelOpen || 'Tutup') : b.dataset.labelClosed;
  });

  /* --- Peta (Leaflet + OpenStreetMap), dimuat saat dibutuhkan --- */
  var leafletP = null;
  MH.leaflet = function () {
    if (window.L) return Promise.resolve(window.L);
    if (leafletP) return leafletP;
    leafletP = new Promise(function (res, rej) {
      var css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = '';
      document.head.appendChild(css);
      var s = document.createElement('script');
      s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; s.crossOrigin = '';
      s.onload = function () { res(window.L); };
      s.onerror = function () { leafletP = null; rej(new Error('Peta gagal dimuat. Periksa koneksi internet.')); };
      document.head.appendChild(s);
    });
    return leafletP;
  };
  /** Peta dasar OSM di elemen el */
  MH.map = function (L, el, center, zoom) {
    var m = L.map(el, { scrollWheelZoom: false }).setView(center || [-7.9666, 112.6326], zoom || 15);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(m);
    return m;
  };
  /** Pin monokrom (label 1–2 huruf opsional; variant: '' hitam, 'light' putih, 'bad' merah) */
  MH.pinIcon = function (L, label, variant) {
    return L.divIcon({
      className: 'mh-pin' + (variant ? ' mh-pin--' + variant : ''),
      html: '<span><b>' + (label ? MH.esc(label) : '') + '</b></span>', iconSize: [30, 30], iconAnchor: [15, 30], tooltipAnchor: [0, -26]
    });
  };
  MH.mapsUrl = function (lat, lng) { return 'https://www.google.com/maps?q=' + lat + ',' + lng; };
  /** 230 → "230 m", 1234 → "1,2 km" (sama dengan jarak_label di server) */
  MH.jarak = function (m) {
    if (m === null || m === undefined) return '—';
    var r = Math.round(m);
    return r < 1000 ? r + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
  };

  /* --- Modal (<dialog>) --- */
  MH.openModal = function (dlg) {
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    var f = dlg.querySelector('[autofocus]') || dlg.querySelector('input, select, textarea, button');
    if (f) setTimeout(function () { f.focus(); }, 30);
  };
  MH.closeModal = function (dlg) {
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
  };
  /* --- Notifikasi hitam di atas halaman, hilang sendiri setelah 3,5 detik --- */
  var toastEl = null, toastTimer = null;
  MH.toast = function (msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'mh-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    void toastEl.offsetWidth;
    toastEl.classList.add('is-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-in'); }, 3500);
  };

  /* ---------------------------------------------------------
     Dialog konfirmasi hapus + kode sandi — dipakai SEMUA halaman admin.
       MH.confirmDelete({
         window:  'Hapus Customer',                  // teks bilah judul
         name:    'Titi',                            // → judul "Hapus Titi?"
         meta:    ['CUST-022', 'Haraka', '0812…'],   // dipisah " · " (yang kosong dilewati)
         desc:    'Data customer ini akan dihapus permanen.',
         blocked: 'Masih punya transaksi…',          // opsional: tidak bisa dihapus (kolom sandi disembunyikan)
         confirm: 'Hapus',                           // opsional: label tombol
         toast:   'Customer dihapus',                // notifikasi setelah berhasil
         action:  function (pin) { return MH.api(…, { method: 'DELETE', body: { pin: pin } }); },
         done:    function (result) { … },           // setelah dialog tertutup
         // opsional (dialog kode sandi umum, mis. buka Laporan — alias MH.pinDialog):
         //   label, cancelLabel, error (pesan saat dibuka), cancel: fn (ditutup tanpa berhasil),
         //   action boleh resolve { next: {…opsi langkah berikutnya} } → dialog tetap terbuka
       });
     Kode salah (403) / terkunci (429) → kolom oranye, dikosongkan, fokus lagi.
     --------------------------------------------------------- */
  var cd = null;
  function cdBuild() {
    var d = document.createElement('dialog');
    d.className = 'cdlg';
    d.setAttribute('aria-labelledby', 'cdlg-title');
    d.setAttribute('aria-describedby', 'cdlg-desc');
    d.innerHTML =
      '<div class="cdlg__bar"><span class="cdlg__dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '<span class="cdlg__window" id="cdlg-window"></span></div>' +
      '<form class="cdlg__body" method="dialog" novalidate autocomplete="off">' +
        '<h2 class="cdlg__title" id="cdlg-title"></h2>' +
        '<p class="cdlg__meta num" id="cdlg-meta"></p>' +
        '<p class="cdlg__desc" id="cdlg-desc"></p>' +
        '<div class="cdlg__block" id="cdlg-block" hidden></div>' +
        '<div class="cdlg__field" id="cdlg-field">' +
          '<label class="cdlg__label" for="cdlg-pin">Kode sandi</label>' +
          '<input class="cdlg__pin num" id="cdlg-pin" name="cdlg_k" type="password" inputmode="numeric" pattern="[0-9]*"' +
            ' maxlength="6" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"' +
            ' data-lpignore="true" data-1p-ignore data-form-type="other" placeholder="••••••" aria-describedby="cdlg-err">' +
          '<p class="cdlg__err" id="cdlg-err" role="alert"></p>' +
        '</div>' +
        '<div class="cdlg__actions">' +
          '<button class="cdlg__btn cdlg__btn--ghost" type="button" data-cdlg-cancel>Batal</button>' +
          '<button class="cdlg__btn cdlg__btn--danger" type="submit" id="cdlg-ok">' +
            '<span class="spinner btn__spinner" aria-hidden="true"></span><span id="cdlg-ok-label">Hapus</span></button>' +
        '</div>' +
      '</form>';
    document.body.appendChild(d);
    cd = {
      dlg: d, form: d.querySelector('form'), pin: d.querySelector('#cdlg-pin'), err: d.querySelector('#cdlg-err'),
      ok: d.querySelector('#cdlg-ok'), field: d.querySelector('#cdlg-field'), block: d.querySelector('#cdlg-block'),
      opts: null, busy: false
    };

    function setErr(msg, invalid) {
      cd.err.textContent = msg || '';
      cd.pin.classList.toggle('is-invalid', !!invalid);
      cd.pin.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    }
    cd.setErr = setErr;

    cd.pin.addEventListener('input', function () {
      var v = cd.pin.value.replace(/\D/g, '').slice(0, 6);
      if (v !== cd.pin.value) cd.pin.value = v;
      if (cd.err.textContent) setErr('', false);
    });
    cd.form.addEventListener('submit', function (e) {   // Enter = Hapus
      e.preventDefault();
      if (cd.busy || cd.ok.disabled || !cd.opts) return;
      var pin = cd.pin.value;
      if (!pin && !cd.opts.noPin) { setErr('Masukkan kode sandi.', true); cd.pin.focus(); return; }
      cd.busy = true;
      cd.dlg.classList.add('is-busy');
      cd.ok.disabled = true; cd.ok.classList.add('is-loading');
      var o = cd.opts;
      Promise.resolve().then(function () { return o.action(pin); }).then(function (res) {
        // action boleh mengembalikan { next: {…opsi} } → lanjut ke langkah berikutnya tanpa menutup dialog
        if (res && res.next) { cd.busy = false; cdRender(res.next); return; }
        cdClose(true, true);
        if (o.toast) MH.toast(o.toast);
        if (o.done) o.done(res);
      }, function (err) {
        var wrongPin = err && (err.status === 403 || err.status === 429);
        cd.pin.value = '';
        setErr(wrongPin ? (err.message || 'Kode sandi salah.') : ((err && err.message) || 'Gagal menghapus.'), true);
        cd.pin.focus();
      }).then(function () {
        cd.busy = false;
        cd.dlg.classList.remove('is-busy');
        cd.ok.classList.remove('is-loading');
        cd.ok.disabled = !!(cd.opts && cd.opts.blocked);
      });
    });
    d.querySelector('[data-cdlg-cancel]').addEventListener('click', function () { cdClose(); });
    d.addEventListener('cancel', function (e) { e.preventDefault(); cdClose(); });   // Esc = Batal
    d.addEventListener('click', function (e) {                                        // klik area gelap = Batal
      if (e.target !== d) return;
      var r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) cdClose();
    });
  }
  function cdClose(force, ok) {
    if (!cd || (cd.busy && !force)) return;
    var o = cd.opts;
    if (cd.dlg.open) cd.dlg.close();
    cd.pin.value = '';
    var back = cd.returnFocus;
    cd.opts = null;
    if (back && back.isConnected && !document.querySelector('dialog[open]')) back.focus();
    if (!ok && o && o.cancel) o.cancel();   // ditutup tanpa berhasil (Batal / Esc / klik luar)
  }
  /** Isi dialog dari opsi (dipakai saat buka dan saat pindah langkah tanpa menutup) */
  function cdRender(o) {
    cd.opts = o;
    cd.dlg.querySelector('#cdlg-window').textContent = o.window || 'Hapus Data';
    cd.dlg.querySelector('#cdlg-title').textContent = o.title || ('Hapus ' + (o.name || 'data ini') + '?');
    var meta = (o.meta || []).filter(function (x) { return x !== null && x !== undefined && String(x).trim() !== ''; }).join(' · ');
    var metaEl = cd.dlg.querySelector('#cdlg-meta');
    metaEl.textContent = meta;
    metaEl.hidden = !meta;
    cd.dlg.querySelector('#cdlg-desc').textContent = o.desc || 'Data ini akan dihapus permanen.';
    cd.dlg.querySelector('#cdlg-ok-label').textContent = o.confirm || 'Hapus';
    cd.dlg.querySelector('.cdlg__label').textContent = o.label || 'Kode sandi';
    cd.dlg.querySelector('[data-cdlg-cancel]').textContent = o.cancelLabel || 'Batal';
    cd.block.textContent = o.blocked || '';
    cd.block.hidden = !o.blocked;
    cd.field.hidden = !!o.blocked || !!o.noPin;   // noPin: konfirmasi biasa tanpa kode sandi
    cd.ok.disabled = !!o.blocked;
    cd.ok.classList.remove('is-loading');
    cd.dlg.classList.remove('is-busy');
    cd.pin.value = '';
    cd.setErr(o.error || '', !!o.error);
    setTimeout(function () { (o.blocked ? cd.dlg.querySelector('[data-cdlg-cancel]') : o.noPin ? cd.ok : cd.pin).focus(); }, 30);
  }
  function cdOpen(o) {
    if (!cd) cdBuild();
    cd.busy = false;
    cd.returnFocus = document.activeElement;
    cdRender(o);
    if (!cd.dlg.open) { if (typeof cd.dlg.showModal === 'function') cd.dlg.showModal(); else cd.dlg.setAttribute('open', ''); }
  }
  /** Hapus: cukup konfirmasi "Anda yakin?" Ya / Tidak — TANPA kode sandi (needPin: true = tetap minta kode sandi, mis. tutup buku) */
  MH.confirmDelete = function (o) {
    if (o.needPin) { cdOpen(o); return; }
    cdOpen(Object.assign({}, o, {
      noPin: true,
      title: o.title || ('Anda yakin ingin menghapus ' + (o.name || 'data ini') + '?'),
      confirm: !o.confirm || o.confirm === 'Hapus' ? 'Ya, hapus' : o.confirm,
      cancelLabel: o.cancelLabel || 'Tidak'
    }));
  };
  /** Dialog kode sandi yang bukan hapus (mis. buka Laporan) — komponen yang sama, kolom kode sandi tampil */
  MH.pinDialog = cdOpen;

  // Klik backdrop menutup modal
  document.addEventListener('click', function (e) {
    var d = e.target;
    if (d.tagName === 'DIALOG' && d.classList.contains('modal')) {
      var r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) MH.closeModal(d);
    }
    var c = e.target.closest('[data-close]');
    if (c) MH.closeModal(c.closest('dialog'));
  });

  /* ---------------------------------------------------------
     Combobox yang bisa diketik (dipakai di Transaksi)

     Satu dropdown BERSAMA ditempel ke <body> (position: fixed, z-index 1000),
     sehingga tidak terpotong overflow tabel, tidak tertutup kolom sticky,
     dan tidak ikut bergeser karena leluhur yang punya transform/animasi.

     Event delegation — listener dipasang SEKALI di container:
       MH.comboDelegate(container, {
         match:    '[data-field="equipment"]',     // selector input (atau function(el) → bool)
         source:   function (input) { return array },
         filter:   function (item, q) { return bool },
         render:   function (item) { return html },
         onSelect: function (item, input, row) {},  // row = input.closest('[data-row]')
         limit: 50, minWidth: 0,
         addLabel: function (q) { return html },  // opsional: baris aksi bila tidak ada yang cocok (mis. "Daftarkan customer baru")
         onAdd:    function (q, input) {}
       })
     Untuk satu input saja: MH.combobox(input, opts) (pembungkus comboDelegate).
     --------------------------------------------------------- */
  var cb = { list: null, input: null, o: null, items: [], active: -1 };

  function cbList() {
    if (cb.list) return cb.list;
    var list = document.createElement('ul');
    list.className = 'combo__list';
    list.id = 'combo-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    document.body.appendChild(list);

    // mousedown + preventDefault: input tidak blur, pilihan menang dari handler blur
    list.addEventListener('mousedown', function (e) {
      e.preventDefault();
      var add = e.target.closest('[data-combo-add]');
      if (add) { var inp = cb.input, o = cb.o, q = inp ? inp.value.trim() : ''; cbClose(); if (o && o.onAdd) o.onAdd(q, inp); return; }
      var li = e.target.closest('.combo__opt');
      if (li) cbChoose(Number(li.dataset.i));
    });
    // Klik di luar input & daftar → tutup
    document.addEventListener('mousedown', function (e) {
      if (!cb.input || list.hidden) return;
      if (e.target === cb.input || list.contains(e.target)) return;
      cbClose();
    }, true);
    // Esc di mana pun → tutup (tanpa ikut menutup modal / hal lain)
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && cb.input && !list.hidden) { e.stopPropagation(); e.preventDefault(); cbClose(); }
    }, true);
    window.addEventListener('scroll', function (e) {
      if (!list.hidden && !list.contains(e.target)) cbPlace();
    }, true);
    window.addEventListener('resize', function () { if (!list.hidden) cbPlace(); });

    cb.list = list;
    return list;
  }

  /** Posisi dari getBoundingClientRect input aktif; ruang bawah sempit → buka ke atas */
  function cbPlace() {
    var list = cb.list, input = cb.input;
    if (!input || !input.isConnected) { cbClose(); return; }
    var r = input.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { cbClose(); return; }  // input keluar layar
    var w = Math.min(Math.max(r.width, cb.o.minWidth || 0), window.innerWidth - 16);
    list.style.width = w + 'px';
    list.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    var below = window.innerHeight - r.bottom, above = r.top;
    var want = Math.min(300, list.scrollHeight + 2);
    if (below < want + 12 && above > below) {
      list.style.top = 'auto';
      list.style.bottom = (window.innerHeight - r.top + 4) + 'px';
      list.style.maxHeight = Math.min(300, above - 12) + 'px';
    } else {
      list.style.bottom = 'auto';
      list.style.top = (r.bottom + 4) + 'px';
      list.style.maxHeight = Math.min(300, below - 12) + 'px';
    }
  }

  function cbOpen(input, o) {
    var list = cbList();
    if (cb.input && cb.input !== input) cbClose();
    cb.input = input; cb.o = o;
    var all = o.source(input) || [];
    var q = input.value.trim().toLowerCase();
    cb.items = all.filter(function (it) { return !q || o.filter(it, q); }).slice(0, o.limit || 50);
    list.innerHTML = cb.items.length
      ? cb.items.map(function (it, i) {
          return '<li class="combo__opt" role="option" id="combo-opt-' + i + '" data-i="' + i + '">' + o.render(it) + '</li>';
        }).join('')
      : '<li class="combo__empty">' + (all.length ? 'Tidak ditemukan' : 'Memuat data…') + '</li>';
    // Aksi tambah (mis. daftarkan customer baru) saat tidak ada yang cocok dengan ketikan
    if (!cb.items.length && q && o.onAdd) {
      list.innerHTML += '<li class="combo__opt combo__add" role="option" data-combo-add>' +
        (o.addLabel ? o.addLabel(input.value.trim()) : 'Tambah baru') + '</li>';
    }
    cb.active = -1;
    list.style.maxHeight = '300px';
    list.hidden = false;
    list.scrollTop = 0;
    cbPlace();
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', 'combo-list');
  }

  function cbClose() {
    if (cb.list) cb.list.hidden = true;
    if (cb.input) {
      cb.input.setAttribute('aria-expanded', 'false');
      cb.input.removeAttribute('aria-activedescendant');
    }
    cb.input = null; cb.o = null; cb.items = []; cb.active = -1;
  }

  function cbHighlight(i) {
    var opts = cb.list.querySelectorAll('.combo__opt');
    if (!opts.length) return;
    cb.active = (i + opts.length) % opts.length;
    opts.forEach(function (el, k) { el.classList.toggle('is-active', k === cb.active); });
    opts[cb.active].scrollIntoView({ block: 'nearest' });
    cb.input.setAttribute('aria-activedescendant', opts[cb.active].id);
  }

  function cbChoose(i) {
    var it = cb.items[i], input = cb.input, o = cb.o;
    if (!it || !input) return;
    cbClose();
    o.onSelect(it, input, input.closest('[data-row]'));
  }

  MH.comboDelegate = function (root, o) {
    var match = typeof o.match === 'function' ? o.match : function (el) { return !!(el.matches && el.matches(o.match)); };
    function target(e) { return e.target && match(e.target) ? e.target : null; }

    // Atribut ARIA dipasang saat input pertama kali disentuh (berlaku juga untuk baris baru)
    function prep(input) {
      if (input.dataset.comboReady) return;
      input.dataset.comboReady = '1';
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'false');
      input.setAttribute('autocomplete', 'off');
    }
    MH.$$('input', root).forEach(function (el) { if (match(el)) prep(el); });

    root.addEventListener('focusin', function (e) { var t = target(e); if (t) { prep(t); cbOpen(t, o); } });
    root.addEventListener('input', function (e) { var t = target(e); if (t) cbOpen(t, o); });
    root.addEventListener('mousedown', function (e) {
      // Klik input yang sudah fokus tapi daftarnya tertutup (mis. setelah memilih) → buka lagi
      var t = target(e);
      if (t && document.activeElement === t && cb.input !== t) cbOpen(t, o);
    });
    root.addEventListener('keydown', function (e) {
      var t = target(e);
      if (!t) return;
      var isOpen = cb.input === t && cb.list && !cb.list.hidden;
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!isOpen) cbOpen(t, o); cbHighlight(cb.active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (!isOpen) cbOpen(t, o); cbHighlight(cb.active - 1); }
      else if (e.key === 'Enter') {
        if (!isOpen) return;
        e.preventDefault();
        if (!cb.items.length && cb.o && cb.o.onAdd && t.value.trim()) {   // tidak ada hasil → Enter = tambah baru
          var oo = cb.o, qq = t.value.trim(); cbClose(); oo.onAdd(qq, t); return;
        }
        if (cb.active < 0 && cb.items.length === 1) cb.active = 0;   // satu hasil → langsung pilih
        if (cb.active >= 0) cbChoose(cb.active);
      }
      else if (e.key === 'Tab') { if (isOpen) cbClose(); }
    });
    root.addEventListener('focusout', function (e) {
      var t = target(e);
      if (t) setTimeout(function () { if (cb.input === t && document.activeElement !== t) cbClose(); }, 0);
    });
  };

  MH.combobox = function (input, o) {
    MH.comboDelegate(input.parentNode, Object.assign({}, o, { match: function (el) { return el === input; } }));
  };

  /* ---------------------------------------------------------
     Anti-autofill untuk kolom cari & combobox ([data-noac]).
     Input dirender readonly → Chrome Password Manager tidak menawarkan
     login; readonly dilepas saat pointerdown/focus, dipasang lagi saat blur.
     Delegasi di document → berlaku juga untuk baris yang ditambah belakangan.
     --------------------------------------------------------- */
  function noacUnlock(e) {
    var t = e.target;
    if (t && t.hasAttribute && t.hasAttribute('data-noac')) t.removeAttribute('readonly');
  }
  document.addEventListener('pointerdown', noacUnlock, true);
  document.addEventListener('focusin', noacUnlock, true);
  document.addEventListener('focusout', function (e) {
    var t = e.target;
    if (t && t.hasAttribute && t.hasAttribute('data-noac')) t.setAttribute('readonly', '');
  }, true);

  /* --- Tema terang / gelap (pilihan di sidebar, disimpan per browser) --- */
  var THEME_KEY = 'mh-theme';
  var root = document.documentElement;
  var themeAnimTimer = null;

  function savedTheme() {
    try { var t = localStorage.getItem(THEME_KEY); return t === 'dark' || t === 'light' ? t : null; } catch (e) { return null; }
  }

  function syncThemeButtons() {
    var cur = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-theme-set') === cur ? 'true' : 'false');
    });
    // Saklar geser (.tema-sw, role="switch"): aria-checked = mode gelap aktif
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.setAttribute('aria-checked', cur === 'dark' ? 'true' : 'false');
    });
  }

  /**
   * Ganti tema. origin = {x, y} titik klik → tema baru "menyebar" berupa lingkaran dari titik itu.
   * Pakai View Transitions bila ada (halus, di GPU); selain itu warna memudar biasa.
   */
  MH.setTheme = function (theme, persist, origin) {
    if (theme !== 'dark' && theme !== 'light') return;
    if (persist) { try { localStorage.setItem(THEME_KEY, theme); } catch (e) {} }

    var apply = function () { root.setAttribute('data-theme', theme); syncThemeButtons(); };
    if (root.getAttribute('data-theme') === theme) { apply(); return; }

    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { apply(); return; }

    if (document.startViewTransition) {
      var x = origin ? origin.x : window.innerWidth / 2;
      var y = origin ? origin.y : window.innerHeight / 2;
      var r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      var vt = document.startViewTransition(apply);
      vt.ready.then(function () {
        root.animate(
          { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 650, easing: 'cubic-bezier(.65, 0, .35, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(function () {});
      return;
    }

    root.classList.add('theme-anim');
    clearTimeout(themeAnimTimer);
    apply();
    themeAnimTimer = setTimeout(function () { root.classList.remove('theme-anim'); }, 350);
  };

  /** temaGelap() → true bila mode gelap aktif · setTema('light'|'dark') → ganti & simpan (dipakai saklar .tema-sw) */
  window.temaGelap = function () { return root.getAttribute('data-theme') === 'dark'; };
  window.setTema = function (theme, origin) { MH.setTheme(theme, true, origin); };

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-theme-toggle]');
    if (t) {   // saklar geser: terang ⇄ gelap, lingkaran tema menyebar dari saklar
      var rt = t.getBoundingClientRect();
      window.setTema(window.temaGelap() ? 'light' : 'dark', { x: rt.left + rt.width / 2, y: rt.top + rt.height / 2 });
      syncThemeButtons();
      return;
    }
    var b = e.target.closest && e.target.closest('[data-theme-set]');
    if (!b) return;
    var rect = b.getBoundingClientRect();
    MH.setTheme(b.getAttribute('data-theme-set'), true, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  });

  /* --- Menu HP: drawer sidebar (☰ di header). Tutup: ✕, area gelap, Esc, pilih menu, layar melebar. --- */
  (function () {
    var body = document.body, openBtn = document.querySelector('[data-nav-open]'), side = document.getElementById('sidebar');
    if (!openBtn || !side) return;
    function setNav(open) {
      body.classList.toggle('nav-open', open);
      openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { side.setAttribute('tabindex', '-1'); side.focus({ preventScroll: true }); }   // fokus ke panel (tanpa cincin fokus di menu)
      else if (side.contains(document.activeElement)) openBtn.focus();
    }
    openBtn.addEventListener('click', function () { setNav(true); });
    document.addEventListener('click', function (e) {
      if (!body.classList.contains('nav-open')) return;
      if (e.target.closest('[data-nav-close]') || e.target.closest('.sidebar__link')) setNav(false);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && body.classList.contains('nav-open')) setNav(false); });
    if (window.matchMedia) {
      var wide = matchMedia('(min-width: 901px)');
      var onWide = function (ev) { if (ev.matches) setNav(false); };
      if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide);
    }
  })();

  // Belum pernah memilih → ikut perubahan tema sistem
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    var onSystem = function (ev) { if (!savedTheme()) MH.setTheme(ev.matches ? 'dark' : 'light', false); };
    if (mq.addEventListener) mq.addEventListener('change', onSystem); else if (mq.addListener) mq.addListener(onSystem);
  }

  // Tab lain mengganti tema → samakan
  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY && (e.newValue === 'dark' || e.newValue === 'light')) MH.setTheme(e.newValue, false);
  });

  window.MH = MH;

  // Animasi masuk untuk isi halaman
  syncThemeButtons();
  document.addEventListener('DOMContentLoaded', function () {
    var main = document.getElementById('main');
    if (main) MH.stagger(main);
  });
})();

/* Foto profil sendiri: klik avatar di sidebar → pilih gambar → dipotong kotak tengah & diperkecil
   (maks. 400 px, JPEG) di browser → api/foto.php. Semua avatar milik sendiri di halaman ikut berganti. */
(function () {
  'use strict';
  var openBtn = document.getElementById('pf-open'), modal = document.getElementById('pf-modal');
  if (!openBtn || !modal) return;
  var file = document.getElementById('pf-file'), pick = document.getElementById('pf-pick'), pickLbl = document.getElementById('pf-pick-lbl');
  var del = document.getElementById('pf-del'), prev = document.getElementById('pf-preview'), err = document.getElementById('pf-error');
  var SIZE = 400;

  function showErr(msg) { err.innerHTML = msg ? MH.errorHtml(msg) : ''; err.hidden = !msg; }
  function busy(btn, on) { btn.disabled = on; btn.classList.toggle('is-loading', on); }

  /** Pasang URL foto (atau null) ke avatar sidebar + pratinjau */
  function apply(url) {
    var ini = openBtn.dataset.inisial;
    openBtn.classList.toggle('has-foto', !!url);
    openBtn.innerHTML = (url ? '<img src="' + MH.esc(url) + '" alt="">' : MH.esc(ini)) + openBtn.querySelector('.avatar__cam').outerHTML;
    prev.classList.toggle('has-foto', !!url);
    var img = prev.querySelector('img');
    if (url) { if (!img) { img = document.createElement('img'); img.alt = ''; prev.prepend(img); } img.src = url; }
    else if (img) img.remove();
    pickLbl.textContent = url ? 'Ganti foto' : 'Pasang foto';
    del.hidden = !url;
  }

  /** File gambar → dataURL JPEG persegi SIZE×SIZE (potong tengah) */
  function toSquare(f) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(f), im = new Image();
      im.onload = function () {
        var s = Math.min(im.naturalWidth, im.naturalHeight), out = Math.min(SIZE, s);
        var c = document.createElement('canvas'); c.width = out; c.height = out;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out, out);
        ctx.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, out, out);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.86));
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('File bukan gambar yang bisa dibaca.')); };
      im.src = url;
    });
  }

  openBtn.addEventListener('click', function () { showErr(''); MH.openModal(modal); });
  pick.addEventListener('click', function () { file.click(); });
  file.addEventListener('change', function () {
    var f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { showErr('Pilih gambar JPG, PNG, atau WebP.'); return; }
    if (f.size > 15 * 1024 * 1024) { showErr('Ukuran file terlalu besar (maks. 15 MB).'); return; }
    showErr(''); busy(pick, true);
    toSquare(f)
      .then(function (data) { return MH.api('api/foto.php', { method: 'POST', body: { foto: data } }); })
      .then(function (d) { apply(d.foto); MH.toast('Foto profil tersimpan'); })
      .catch(function (e) { showErr(e.message); })
      .finally(function () { busy(pick, false); });
  });
  del.addEventListener('click', function () {
    showErr(''); busy(del, true);
    MH.api('api/foto.php', { method: 'POST', body: { hapus: true } })
      .then(function () { apply(null); MH.toast('Foto profil dihapus'); })
      .catch(function (e) { showErr(e.message); })
      .finally(function () { busy(del, false); });
  });
})();
