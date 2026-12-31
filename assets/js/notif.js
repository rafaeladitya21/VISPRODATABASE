/* Notifikasi crew (karyawan in-house / freelance & magang) — lonceng di topbar (includes/layout.php).
   Sumber: api/notif.php (dibuat tx_save() saat akun diplot ke event, includes/notif.php).
   - Dicek tiap 20 detik + saat tab kembali aktif. Notifikasi BARU → bunyi "ting" (dua nada lonceng, disintesis
     Web Audio — bukan rekaman) dan notifikasi SISTEM HP / laptop (banner di luar aplikasi; tanpa pop-up di dalam halaman).
   - Browser baru mengizinkan suara setelah pengguna menyentuh halaman sekali; tombol "Aktifkan suara & notifikasi HP"
     di panel sekaligus meminta izin notifikasi sistem.
   - id notifikasi terakhir yang sudah "berbunyi" disimpan per akun di localStorage → tidak berbunyi dua kali.
   - Web Push: setelah izin diberikan, HP didaftarkan (sw.js + api/push.php) → notifikasi tetap masuk saat HP terkunci,
     browser / aplikasi ditutup, atau HP baru dinyalakan. iPhone: harus dipasang dulu lewat Tambah ke Layar Utama. */
(function () {
  'use strict';
  var root = document.querySelector('.nt');
  if (!root || !window.MH) return;
  var btn = document.getElementById('nt-btn'), panel = document.getElementById('nt-panel'), list = document.getElementById('nt-list');
  var badge = document.getElementById('nt-badge'), allBtn = document.getElementById('nt-all'), enableBtn = document.getElementById('nt-enable');
  var KEY = 'mh-notif-last-' + root.getAttribute('data-uid'), POLL_MS = 20000, esc = MH.esc;
  var items = [], seen = +(localStorage.getItem(KEY) || 0), busy = false, firstLoad = true;
  var iosBtn = document.getElementById('nt-ios'), tesBtn = document.getElementById('nt-tes');

  /* ---------- Web Push: daftarkan HP ini supaya notifikasi masuk walau HP terkunci / aplikasi ditutup ---------- */
  var pushOn = false, PUSH_SYNC = 'mh-push-' + root.getAttribute('data-uid');
  var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var STANDALONE = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  function pushBisa() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext; }
  function kunci(b64) {
    var s = (b64 + '===='.slice((b64.length + 3) % 4 + 1)).replace(/-/g, '+').replace(/_/g, '/'), raw = atob(s), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  /* iPhone (Safari) hanya mau subscribe() LANGSUNG di dalam ketukan pengguna → service worker & kunci VAPID
     disiapkan lebih dulu (swReg, vapidKey), lalu tombol "Aktifkan notifikasi HP" memanggil subscribe() tanpa menunggu jaringan.
     Android / desktop: subscribe otomatis saat halaman dibuka sudah cukup. Kegagalan dilaporkan ke log server. */
  var swReg = null, vapidKey = null, pushGagal = '', pushMintaKlik = false;
  function siapkanPush() {
    return navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; })
      .then(function (reg) {
        swReg = reg;
        if (vapidKey) return reg;
        // fetch langsung (bukan MH.api) supaya isi jawaban yang rusak ikut dilaporkan ke log
        return fetch('api/push.php', { credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json' } })
          .then(function (r) {
            return r.text().then(function (t) {
              var d = null;
              try { d = JSON.parse(t.replace(/^﻿/, '').slice(t.indexOf('{'))); } catch (e) {}
              if (!d || !d.key) throw new Error('kunci ' + r.status + ' [' + t.length + '] ' + t.replace(/\s+/g, ' ').slice(0, 160));
              vapidKey = kunci(d.key);
              return reg;
            });
          });
      });
  }
  function simpanPush(sub, paksa) {
    var j = sub.toJSON();
    pushOn = true; pushGagal = ''; pushMintaKlik = false;
    renderEnable();
    try { if (!paksa && sessionStorage.getItem(PUSH_SYNC) === j.endpoint) return Promise.resolve(true); } catch (e) {}
    return MH.api('api/push.php', { method: 'POST', body: { endpoint: j.endpoint, keys: j.keys }, timeout: 15000 }).then(function () {
      try { sessionStorage.setItem(PUSH_SYNC, j.endpoint); } catch (e) {}
      return true;
    }, function (e) { throw new Error('simpan ' + (e.status || '') + ': ' + e.message); });
  }
  function gagalPush(e) {
    pushGagal = ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e);
    if (window.console) console.warn('[push]', e);
    try {
      if (sessionStorage.getItem('mh-push-lapor') !== pushGagal) {
        sessionStorage.setItem('mh-push-lapor', pushGagal);
        MH.api('api/push.php', { method: 'POST', body: { gagal: pushGagal.slice(0, 300) }, timeout: 15000 }).then(null, function () {});
      }
    } catch (x) {}
    renderEnable();
    return false;
  }
  function pasangPush(paksa) {
    if (!pushBisa() || Notification.permission !== 'granted') return Promise.resolve(false);
    return siapkanPush()
      .then(function (reg) {
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) return simpanPush(sub, paksa);
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey }).then(function (s) { return simpanPush(s, paksa); });
        });
      })
      .catch(function (e) {
        // Belum terdaftar & ditolak tanpa ketukan (iPhone) → minta pengguna mengetuk tombol Aktifkan
        if (swReg && vapidKey) { pushMintaKlik = true; mintaKlik(); }
        return gagalPush(e);
      });
  }
  /* Dipanggil langsung dari klik (tanpa jeda jaringan) supaya iPhone mengizinkan */
  function pushDariKlik() {
    if (!pushBisa()) {   // browser tanpa Web Push → cukup izin notifikasi biasa
      return 'Notification' in window && Notification.permission === 'default' ? Promise.resolve(Notification.requestPermission()) : Promise.resolve(false);
    }
    var mulai = function () {
      if (!swReg || !vapidKey) return pasangPush(true);
      return swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey })
        .then(function (s) { return simpanPush(s, true); })
        .then(function () { MH.toast('Notifikasi HP aktif — tetap masuk walau HP terkunci'); return true; }, gagalPush);
    };
    if (Notification.permission === 'granted') return mulai();
    return Promise.resolve(Notification.requestPermission()).then(function (p) {
      if (p !== 'granted') { MH.toast('Notifikasi diblokir. Izinkan di Pengaturan HP › Notifikasi › Visual Prod.'); return false; }
      return pasangPush(true);
    });
  }
  /* Jendela "Satu langkah lagi" — muncul sekali per sesi bila HP belum terdaftar push */
  function mintaKlik() {
    try { if (sessionStorage.getItem('mh-push-minta')) return; sessionStorage.setItem('mh-push-minta', '1'); } catch (e) {}
    if (document.querySelector('dialog[open]')) return;
    var dlg = document.createElement('dialog');
    dlg.className = 'modal nt-ask';
    dlg.setAttribute('aria-labelledby', 'nt-push-title');
    dlg.innerHTML = '<div class="nt-ask__body"><h2 id="nt-push-title">Aktifkan Notifikasi HP</h2>' +
      '<p>Satu ketukan lagi supaya notifikasi tugas &amp; jadwal tetap masuk saat HP terkunci atau aplikasi ditutup.</p></div>' +
      '<div class="nt-ask__btns"><button type="button" id="nt-push-later">Nanti</button>' +
      '<button type="button" class="is-main" id="nt-push-go" autofocus>Aktifkan</button></div>';
    document.body.appendChild(dlg);
    var tutup = function () { MH.closeModal(dlg); setTimeout(function () { dlg.remove(); }, 300); };
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); tutup(); });
    dlg.querySelector('#nt-push-later').addEventListener('click', tutup);
    dlg.querySelector('#nt-push-go').addEventListener('click', function () { pushDariKlik(); tutup(); });
    MH.openModal(dlg);
  }
  /* iPhone di Safari biasa: Web Push hanya jalan setelah aplikasi dipasang ke Layar Utama → tampilkan panduan */
  function panduanIos(paksa) {
    if (!IOS || STANDALONE) return false;
    try { if (!paksa && sessionStorage.getItem('mh-ios-tawar')) return true; sessionStorage.setItem('mh-ios-tawar', '1'); } catch (e) {}
    var dlg = document.createElement('dialog');
    dlg.className = 'modal nt-ask';
    dlg.setAttribute('aria-labelledby', 'nt-ios-title');
    dlg.innerHTML = '<div class="nt-ask__body"><h2 id="nt-ios-title">Pasang Aplikasi untuk Notifikasi</h2>' +
      '<p>Supaya notifikasi tugas &amp; jadwal tetap masuk saat iPhone terkunci:</p>' +
      '<ol class="nt-ask__steps"><li>Ketuk tombol <b>Bagikan</b> <i class="ri-share-box-line" aria-hidden="true"></i> di Safari</li>' +
      '<li>Pilih <b>Tambah ke Layar Utama</b></li><li>Buka <b>Visual Prod</b> dari Layar Utama, lalu ketuk <b>Izinkan</b></li></ol></div>' +
      '<div class="nt-ask__btns nt-ask__btns--one"><button type="button" class="is-main" id="nt-ios-ok" autofocus>Mengerti</button></div>';
    document.body.appendChild(dlg);
    var tutup = function () { MH.closeModal(dlg); setTimeout(function () { dlg.remove(); }, 300); };
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); tutup(); });
    dlg.querySelector('#nt-ios-ok').addEventListener('click', tutup);
    MH.openModal(dlg);
    return true;
  }

  /* ---------- Bunyi "ting": dua nada lonceng pendek (E6 → A6) ---------- */
  var AC = window.AudioContext || window.webkitAudioContext, ctx = null;
  function audio() {
    if (!AC) return null;
    if (!ctx) { try { ctx = new AC(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  /* Suara aktif otomatis di sentuhan / klik PERTAMA di mana saja (browser melarang suara sebelum itu),
     lalu "ting" yang tertunda (notif masuk sebelum disentuh) diputar. Izin notifikasi sistem → jendela Aktifkan di bawah. */
  var tertunda = false;
  function aktifkan() {
    ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { document.removeEventListener(ev, aktifkan, true); });
    var c = audio();
    if (c && c.state !== 'running') c.resume();
    if (tertunda) { tertunda = false; setTimeout(ting, 80); }
    setTimeout(renderEnable, 120);
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { document.addEventListener(ev, aktifkan, true); });

  /* Jendela "Aktifkan notifikasi" saat login: muncul selama izin notifikasi browser BELUM diputuskan.
     Setelah diizinkan, izin tersimpan permanen di browser ini → jendela tidak muncul lagi.
     "Nanti saja" → muncul lagi di login / sesi berikutnya (sessionStorage). */
  var SESI = 'mh-notif-tawar';
  function tawarkan() {
    if (panduanIos(false)) return;
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    try { if (sessionStorage.getItem(SESI)) return; } catch (e) {}
    var dlg = document.createElement('dialog');
    dlg.className = 'modal nt-ask';
    dlg.setAttribute('aria-labelledby', 'nt-ask-title');
    // Gaya alert iOS: judul tebal, teks kecil, dua tombol bergaris tipis (Nanti | Izinkan)
    dlg.innerHTML = '<div class="nt-ask__body">' +
      '<h2 id="nt-ask-title">“Visual Production” Ingin Mengirimi Anda Notifikasi</h2>' +
      '<p>Dapat kabar dan bunyi “ting” saat Anda diplot ke event, mendapat tugas, dan saat deadline mendekat.</p></div>' +
      '<div class="nt-ask__btns">' +
      '<button type="button" id="nt-ask-later">Nanti</button>' +
      '<button type="button" class="is-main" id="nt-ask-go" autofocus>Izinkan</button></div>';
    document.body.appendChild(dlg);
    var tutup = function () { try { sessionStorage.setItem(SESI, '1'); } catch (e) {} MH.closeModal(dlg); setTimeout(function () { dlg.remove(); }, 300); };
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); tutup(); });
    dlg.querySelector('#nt-ask-later').addEventListener('click', tutup);
    dlg.querySelector('#nt-ask-go').addEventListener('click', function () {
      audio();
      var sekali = false;
      var selesai = function () {
        if (sekali) return;   // Safari lama memanggil callback DAN promise
        sekali = true;
        tutup();
        renderEnable();
        setTimeout(ting, 120);
        if (Notification.permission === 'granted') {
          // iPhone: subscribe di sini sering ditolak (ketukan sudah habis) → pasangPush memunculkan jendela "Aktifkan"
          pasangPush(true).then(function (ok) { if (ok) MH.toast('Notifikasi aktif — tetap masuk walau HP terkunci'); });
        }
        else if (Notification.permission === 'denied') MH.toast('Notifikasi diblokir browser. Buka pengaturan situs untuk mengizinkan.');
      };
      try { var p = Notification.requestPermission(selesai); if (p && p.then) p.then(selesai, selesai); } catch (e) { selesai(); }
    });
    MH.openModal(dlg);
  }
  function nada(c, freq, mulai, lama, vol) {
    var o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), t = c.currentTime + mulai;
    o.type = 'sine'; o.frequency.value = freq;
    o2.type = 'sine'; o2.frequency.value = freq * 2.01;          // harmonik tipis → kesan lonceng kaca
    var g2 = c.createGain(); g2.gain.value = 0.18;
    o2.connect(g2); g2.connect(g);
    o.connect(g); g.connect(c.destination);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + lama);
    o.start(t); o2.start(t); o.stop(t + lama + 0.05); o2.stop(t + lama + 0.05);
  }
  function ting() {
    var c = audio();
    if (!c || c.state !== 'running') return false;
    nada(c, 1318.5, 0, 0.32, 0.22);
    nada(c, 1760, 0.13, 0.55, 0.2);
    if (navigator.vibrate) try { navigator.vibrate([60, 40, 60]); } catch (e) {}
    return true;
  }

  /* ---------- Tampilan ---------- */
  function renderBadge(unread) {
    badge.hidden = !unread;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    btn.setAttribute('aria-label', unread ? 'Notifikasi, ' + unread + ' belum dibaca' : 'Notifikasi');
    allBtn.hidden = !unread;
  }
  /* Daftar ala kotak masuk HP: dikelompokkan per hari, jam di kanan, tanpa emoji & tanpa kartu */
  function tglOf(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
  }
  function grupOf(d) {
    if (!d) return 'Sebelumnya';
    var h = new Date(); h.setHours(0, 0, 0, 0);
    var selisih = Math.round((h - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    return selisih <= 0 ? 'Hari ini' : selisih === 1 ? 'Kemarin' : selisih < 7 ? 'Minggu ini' : 'Sebelumnya';
  }
  function jamOf(d) {
    if (!d) return '';
    var menit = Math.round((Date.now() - d) / 60000);
    if (menit < 1) return 'Baru saja';
    if (menit < 60) return menit + ' mnt';
    var hm = String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0');
    var g = grupOf(d);
    return g === 'Hari ini' || g === 'Kemarin' ? hm : d.getDate() + ' ' + MH.BULAN_PENDEK[d.getMonth()];
  }
  function judulOf(t) {
    t = String(t || '');
    try { t = t.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, ''); } catch (e) {}   // buang emoji di depan
    return t.replace(/^([A-Z]{4,})\b/, function (w) { return w.charAt(0) + w.slice(1).toLowerCase(); });   // "TERLAMBAT" → "Terlambat"
  }
  function renderList() {
    var grup = '';
    list.innerHTML = items.length ? items.map(function (n) {
      var d = tglOf(n.at), g = grupOf(d), telat = n.jenis === 'tugas_ingat' && /terlambat/i.test(n.judul);
      var head = g !== grup ? '<li class="nt__grp">' + g + '</li>' : '';
      grup = g;
      // Ikon garis kecil per jenis: plot = jadwal, tugas = penugasan, tugas_ingat = pengingat deadline, slip = slip gaji
      var ic = n.jenis === 'pengingat' ? 'ri-alarm-line' : n.jenis === 'tugas_ingat' ? 'ri-time-line' : n.jenis === 'tugas' ? 'ri-task-line' : n.jenis === 'slip' ? 'ri-file-list-3-line' : n.jenis === 'pesan' ? 'ri-chat-3-line' : 'ri-calendar-line';
      return head + '<li><a class="nt__item' + (n.dibaca ? '' : ' is-new') + (telat ? ' is-late' : '') + '" href="' + esc(n.link || '#') + '" data-nt="' + n.id + '">' +
        '<i class="nt__ic ' + ic + '" aria-hidden="true"></i>' +
        '<span class="nt__txt"><span class="nt__top"><b>' + esc(judulOf(n.judul)) + '</b><em class="num">' + esc(jamOf(d)) + '</em></span>' +
        (n.isi ? '<small>' + esc(n.isi) + '</small>' : '') + '</span></a></li>';
    }).join('') : '<li class="nt__empty">' + (root.getAttribute('data-area') === 'admin'
      ? 'Belum ada notifikasi. Kamu akan dikabari saat crew diplot, tugas diberikan, deadline diubah, hasil dikumpulkan, slip gaji diajukan, dan ada yang terlambat.'
      : 'Belum ada notifikasi. Kamu akan diberi tahu saat diplot ke event atau mendapat tugas.') + '</li>';
  }
  function renderEnable() {
    var perluIzin = 'Notification' in window && Notification.permission === 'default';
    var perluPush = pushBisa() && Notification.permission === 'granted' && !pushOn;   // izin ada, HP belum terdaftar push
    enableBtn.hidden = !(perluIzin || perluPush || (AC && (!ctx || ctx.state !== 'running')));
    enableBtn.lastChild.textContent = perluPush ? 'Aktifkan notifikasi saat HP terkunci' : 'Aktifkan suara & notifikasi HP';
    enableBtn.title = perluPush && pushGagal ? pushGagal : '';
    if (iosBtn) iosBtn.hidden = !(IOS && !STANDALONE);
    if (tesBtn) tesBtn.hidden = !pushOn;
  }

  /* Notifikasi SISTEM HP / laptop (banner di luar aplikasi, juga di layar kunci) — tidak ada pop-up buatan di dalam halaman.
     Web Push aktif → sw.js yang menampilkannya (walau HP terkunci / aplikasi ditutup), di sini dilewati supaya tidak dobel.
     Tanpa push → ditampilkan lewat service worker (Android Chrome menolak new Notification()), cadangan new Notification(). */
  function notifSistem(n) {
    if (pushOn || !('Notification' in window) || Notification.permission !== 'granted') return;
    var judul = n.judul, opsi = { body: n.isi || '', icon: 'assets/img/icon/android-chrome-192x192.png', badge: 'assets/img/icon/badge-96.png',
      tag: 'mh-notif-' + n.id, vibrate: [80, 40, 80], data: { url: new URL(n.link || './', location.href).href, id: n.id } };
    var biasa = function () {
      try {
        var s = new Notification(judul, opsi);
        s.onclick = function () { window.focus(); location.href = opsi.data.url; s.close(); };
      } catch (e) {}
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg) return reg.showNotification(judul, opsi);
        biasa();
      }).catch(biasa);
    } else biasa();
  }

  /* ---------- Data ---------- */
  function load() {
    if (busy) return;
    busy = true;
    MH.api('api/notif.php?since=' + seen, { timeout: 15000 }).then(function (d) {
      items = d.items || [];
      renderBadge(d.unread || 0);
      if (!panel.hidden) renderList();
      var baru = (d.baru || []).slice().reverse();          // terlama dulu
      if (baru.length) {
        // Saat halaman baru dibuka: notifikasi lama sudah ada di lonceng (dan sudah masuk lewat push) → tidak dimunculkan lagi
        if (!firstLoad) baru.forEach(notifSistem);
        if (!ting()) tertunda = true;   // suara masih terkunci → bunyi di sentuhan pertama
      }
      if (d.last_id > seen) { seen = d.last_id; try { localStorage.setItem(KEY, String(seen)); } catch (e) {} }
      firstLoad = false;
    }, function () {}).then(function () { busy = false; });
  }
  function baca(ids) {
    return MH.api('api/notif.php?aksi=baca', { method: 'POST', body: { ids: ids || [] }, timeout: 15000 })
      .then(function (d) {
        items.forEach(function (n) { if (!ids || ids.indexOf(n.id) !== -1) n.dibaca = true; });
        renderBadge(d.unread || 0);
        renderList();
      }, function () {});
  }

  /* ---------- Interaksi ---------- */
  /* Panel dipindah ke <body>: di dalam topbar (sticky, z-index 40) panel tertutup bar menu bawah & isi halaman.
     HP (≤ 900px) → layar penuh seperti halaman pengaturan (tombol ‹ kembali); laptop → dropdown di bawah lonceng. */
  document.body.appendChild(panel);
  var HP = window.matchMedia ? matchMedia('(max-width: 900px)') : { matches: false };
  function buka(on) {
    panel.hidden = !on;
    document.body.classList.toggle('nt-open', on && HP.matches);
    panel.style.top = panel.style.left = panel.style.right = '';
    if (on && !HP.matches) {   // rata kanan dengan lonceng, tapi selalu muat di layar
      var r = btn.getBoundingClientRect(), w = panel.offsetWidth, vw = document.documentElement.clientWidth;
      panel.style.top = Math.round(r.bottom + 8) + 'px';
      panel.style.right = 'auto';
      panel.style.left = Math.max(8, Math.min(Math.round(r.right - w), vw - w - 8)) + 'px';
    }
    btn.setAttribute('aria-expanded', on);
    if (on) { renderList(); renderEnable(); }
  }
  document.getElementById('nt-close').addEventListener('click', function () { buka(false); btn.focus(); });
  btn.addEventListener('click', function (e) { e.stopPropagation(); buka(panel.hidden); });
  document.addEventListener('click', function (e) { if (!panel.hidden && !root.contains(e.target) && !panel.contains(e.target)) buka(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { buka(false); btn.focus(); } });
  allBtn.addEventListener('click', function () { baca(null); });
  enableBtn.addEventListener('click', function () {
    audio();
    // pushDariKlik langsung di dalam ketukan → iPhone mengizinkan pendaftaran push
    var p = 'Notification' in window ? pushDariKlik() : Promise.resolve(false);
    p.then(null, function () {}).then(function () { setTimeout(function () { ting(); renderEnable(); }, 60); });
  });
  // Klik notifikasi (panel atau pop-up) → tandai dibaca lalu buka tautannya
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-nt]');
    if (!a) return;
    var id = +a.getAttribute('data-nt'), n = items.filter(function (x) { return x.id === id; })[0];
    if (n && !n.dibaca) {
      e.preventDefault();
      var href = a.getAttribute('href');
      baca([id]).then(function () { if (href && href !== '#') location.href = href; });
    }
  });

  if (iosBtn) iosBtn.addEventListener('click', function () { panduanIos(true); });
  if (tesBtn) tesBtn.addEventListener('click', function () {
    tesBtn.disabled = true;
    MH.api('api/push.php', { method: 'POST', body: { tes: true }, timeout: 20000 }).then(function (d) {
      MH.toast(d.ok ? 'Notifikasi tes dikirim — kunci HP untuk mencoba' : 'Notifikasi tes gagal dikirim. Coba izinkan ulang.');
    }, function (e) { MH.toast(e.message); }).then(function () { tesBtn.disabled = false; });
  });

  /* ---------- Kirim pesan ke tim (khusus Admin) — api/notif.php?aksi=penerima / ?aksi=kirim ---------- */
  var kirimBtn = document.getElementById('nt-kirim');
  if (kirimBtn) kirimBtn.addEventListener('click', function () { buka(false); tulisPesan(); });
  function tulisPesan() {
    var dlg = document.createElement('dialog');
    dlg.className = 'modal nt-tulis';
    dlg.setAttribute('aria-labelledby', 'nt-tulis-title');
    dlg.innerHTML =
      '<div class="window__bar"><span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="window__name" id="nt-tulis-title">Kirim pesan</span>' +
      '<button class="btn-icon modal__close" type="button" data-x aria-label="Tutup">' + MH.icon('x') + '</button></div>' +
      '<form class="window__body" novalidate autocomplete="off">' +
        '<div class="field"><div class="nt-tulis__lbl"><label class="field__label" for="nt-cari">Kepada</label><span class="nt-tulis__n num" id="nt-n"></span></div>' +
          '<div class="nt-tulis__grup" id="nt-grup" role="group" aria-label="Pilih per grup"></div>' +
          '<input class="input" id="nt-cari" type="search" placeholder="Cari nama…" autocomplete="off" data-form-type="other">' +
          '<div class="nt-tulis__list" id="nt-orang"><p class="nt-tulis__info">Memuat…</p></div>' +
          '<p class="nt-tulis__hp" id="nt-hp" aria-live="polite" hidden></p></div>' +
        '<div class="field" id="nt-judul-f" hidden><label class="field__label" for="nt-judul">Judul</label>' +
          '<input class="input" id="nt-judul" maxlength="100" placeholder="Pesan dari ' + esc(root.getAttribute('data-nama') || 'Admin') + '"></div>' +
        '<div class="field"><div class="nt-tulis__lbl"><label class="field__label" for="nt-pesan">Pesan</label><button type="button" class="nt-tulis__link" id="nt-judul-b">Tambah judul</button></div>' +
          '<textarea class="input" id="nt-pesan" rows="3" maxlength="500" placeholder="Tulis pesan…"></textarea>' +
          '<span class="nt-tulis__n nt-tulis__sisa num" id="nt-sisa" hidden></span></div>' +
        '<div class="field__msg" id="nt-err" aria-live="polite"></div>' +
        '<button class="btn btn--primary nt-tulis__go" type="submit" id="nt-go" disabled><span class="spinner btn__spinner" aria-hidden="true"></span><span>Kirim</span></button>' +
      '</form>';
    document.body.appendChild(dlg);
    var $q = function (s) { return dlg.querySelector(s); };
    var orang = [], pilih = {}, q = '';
    var tutup = function () { MH.closeModal(dlg); setTimeout(function () { dlg.remove(); }, 300); };
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); tutup(); });
    $q('[data-x]').addEventListener('click', tutup);

    function ids() { return Object.keys(pilih).map(Number); }
    function anggota(g) { return g === 'Semua' ? orang : orang.filter(function (o) { return o.grup === g; }); }
    function penuh(g) { return anggota(g).every(function (o) { return pilih[o.id]; }); }
    function sync() {
      var n = ids().length, isi = $q('#nt-pesan').value;
      var tanpa = orang.filter(function (o) { return pilih[o.id] && !o.hp; }).length;
      $q('#nt-n').textContent = n ? n + ' dipilih' : '';
      $q('#nt-sisa').hidden = isi.length < 400;   // hitungan huruf baru tampil saat mendekati batas
      $q('#nt-sisa').textContent = isi.length + '/500';
      $q('#nt-go').disabled = !n || !isi.trim();
      $q('#nt-go').lastChild.textContent = n ? 'Kirim ke ' + n + ' orang' : 'Kirim';
      $q('#nt-hp').hidden = !tanpa;
      $q('#nt-hp').textContent = tanpa + ' dari ' + n + ' orang belum mengaktifkan notifikasi HP. Pesan tetap masuk ke lonceng.';
      $q('#nt-grup').querySelectorAll('[data-grup]').forEach(function (b) { b.setAttribute('aria-pressed', String(penuh(b.getAttribute('data-grup')))); });
    }
    function renderGrup() {
      var nama = orang.map(function (o) { return o.grup; }).filter(function (g, i, a) { return a.indexOf(g) === i; });
      $q('#nt-grup').innerHTML = orang.length ? ['Semua'].concat(nama).map(function (g) {
        return '<button type="button" class="nt-chip" data-grup="' + esc(g) + '" aria-pressed="false">' + esc(g) + '</button>';
      }).join('') : '';
    }
    function renderOrang() {
      var cari = q.toLowerCase(), rows = orang.filter(function (o) { return !cari || o.name.toLowerCase().indexOf(cari) >= 0; });
      $q('#nt-orang').innerHTML = rows.length ? rows.map(function (o) {
        return '<label class="nt-tulis__row"><input type="checkbox" value="' + o.id + '"' + (pilih[o.id] ? ' checked' : '') + '><span>' + esc(o.name) + '</span><small>' + esc(o.grup) + '</small></label>';
      }).join('') : '<p class="nt-tulis__info">' + (orang.length ? 'Tidak ada nama yang cocok.' : 'Belum ada penerima.') + '</p>';
    }
    $q('#nt-orang').addEventListener('change', function (e) {
      if (e.target.type !== 'checkbox') return;
      if (e.target.checked) pilih[e.target.value] = 1; else delete pilih[e.target.value];
      sync();
    });
    // Ketuk grup = pilih semua anggotanya; ketuk lagi = batal
    $q('#nt-grup').addEventListener('click', function (e) {
      var b = e.target.closest('[data-grup]');
      if (!b) return;
      var g = b.getAttribute('data-grup'), lepas = penuh(g);
      anggota(g).forEach(function (o) { if (lepas) delete pilih[o.id]; else pilih[o.id] = 1; });
      renderOrang(); sync();
    });
    $q('#nt-judul-b').addEventListener('click', function () {
      this.hidden = true;
      $q('#nt-judul-f').hidden = false;
      $q('#nt-judul').focus();
    });
    $q('#nt-cari').addEventListener('input', function () { q = this.value.trim(); renderOrang(); });
    $q('#nt-pesan').addEventListener('input', sync);
    $q('form').addEventListener('submit', function (e) {
      e.preventDefault();
      var go = $q('#nt-go');
      if (go.disabled) return;
      go.disabled = true; go.classList.add('is-loading'); $q('#nt-err').textContent = '';
      MH.api('api/notif.php?aksi=kirim', { method: 'POST', timeout: 60000, body: { ke: ids(), judul: $q('#nt-judul').value, pesan: $q('#nt-pesan').value } })
        .then(function (d) { hasil(d); },
              function (err) { $q('#nt-err').textContent = err.message; go.disabled = false; })
        .then(function () { go.classList.remove('is-loading'); });
    });
    /* Ringkasan setelah kirim: siapa yang notifikasinya masuk ke HP, siapa yang hanya di lonceng */
    function hasil(d) {
      var ok = d.hp_ok || [], tanpa = d.tanpa_hp || [], gagal = d.hp_gagal || [];
      if (!tanpa.length && !gagal.length) { tutup(); MH.toast('Pesan terkirim ke ' + d.terkirim + ' orang · masuk ke HP'); return; }
      var daftar = function (judul, arr, cls) {
        return arr.length ? '<div class="nt-hasil__grp ' + cls + '"><p>' + judul + '</p><ul>' +
          arr.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></div>' : '';
      };
      $q('form').innerHTML =
        '<p class="nt-hasil__top"><i class="ri-check-line" aria-hidden="true"></i>Pesan masuk ke lonceng ' + d.terkirim + ' orang.</p>' +
        daftar('Masuk ke HP', ok, 'is-ok') +
        daftar('Tidak masuk ke HP — notifikasi HP belum diaktifkan', tanpa, 'is-no') +
        daftar('Gagal dikirim ke HP — coba lagi nanti', gagal, 'is-no') +
        (tanpa.length ? '<p class="nt-hasil__tip">Supaya masuk ke HP, minta mereka buka aplikasi → ketuk lonceng → <b>Aktifkan suara &amp; notifikasi HP</b> lalu izinkan. ' +
          'iPhone: buka di Safari → Bagikan → <b>Tambah ke Layar Utama</b>, buka dari ikon itu, baru aktifkan.</p>' : '') +
        '<button type="button" class="btn btn--primary nt-tulis__go" data-ok>Selesai</button>';
      $q('[data-ok]').addEventListener('click', tutup);
    }
    MH.openModal(dlg);
    MH.api('api/notif.php?aksi=penerima').then(function (d) { orang = d.items || []; renderGrup(); renderOrang(); sync(); },
      function (err) { $q('#nt-orang').innerHTML = '<p class="nt-tulis__info">' + esc(err.message) + '</p>'; });
  }

  load();
  pasangPush(false);           // izin sudah ada → pastikan HP ini terdaftar ke akun yang login
  setTimeout(tawarkan, 600);   // jendela Aktifkan notifikasi (sekali per login sampai diizinkan)
  // Keluar → "Nanti saja" dilupakan, jadi jendela muncul lagi di login berikutnya
  var keluar = document.querySelector('.topbar__form');
  var lepas = false;
  if (keluar) keluar.addEventListener('submit', function (e) {
    try { sessionStorage.removeItem(SESI); sessionStorage.removeItem(PUSH_SYNC); } catch (x) {}
    // HP dilepas dari akun ini dulu (maks. 1,5 detik) supaya notifikasinya tidak masuk ke orang lain yang login di HP yang sama
    if (lepas || !pushBisa() || !navigator.serviceWorker.controller) return;
    e.preventDefault();
    lepas = true;
    var sudah = false, lanjut = function () { if (sudah) return; sudah = true; keluar.submit(); };
    var batas = setTimeout(lanjut, 1500);
    navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return;
      return fetch('api/push.php', { method: 'DELETE', keepalive: true, credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': MH.csrf() }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    }).catch(function () {}).then(function () { clearTimeout(batas); lanjut(); });
  });
  setInterval(load, POLL_MS);   // tetap jalan saat tab di belakang → notifikasi sistem HP / laptop
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
  // Push masuk (sw.js) → lonceng langsung diperbarui tanpa menunggu 20 detik
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.mhPush) load(); });
})();
