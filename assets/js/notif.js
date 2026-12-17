/* Notifikasi crew (karyawan in-house / freelance & magang) — lonceng di topbar (includes/layout.php).
   Sumber: api/notif.php (dibuat tx_save() saat akun diplot ke event, includes/notif.php).
   - Dicek tiap 20 detik + saat tab kembali aktif. Notifikasi BARU → bunyi "ting" (dua nada lonceng, disintesis
     Web Audio — bukan rekaman), pop-up kecil di layar, dan notifikasi sistem (HP / laptop) bila diizinkan & tab di belakang.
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
  function pasangPush(paksa) {
    if (!pushBisa() || Notification.permission !== 'granted') return Promise.resolve(false);
    return navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; })
      .then(function (reg) {
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) return sub;
          return MH.api('api/push.php').then(function (d) {
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: kunci(d.key) });
          });
        });
      })
      .then(function (sub) {
        var j = sub.toJSON();
        pushOn = true;
        renderEnable();
        try { if (!paksa && sessionStorage.getItem(PUSH_SYNC) === j.endpoint) return true; } catch (e) {}
        return MH.api('api/push.php', { method: 'POST', body: { endpoint: j.endpoint, keys: j.keys }, timeout: 15000 }).then(function () {
          try { sessionStorage.setItem(PUSH_SYNC, j.endpoint); } catch (e) {}
          return true;
        });
      })
      .catch(function (e) { if (window.console) console.warn('[push]', e); return false; });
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
      var selesai = function () {
        tutup();
        renderEnable();
        setTimeout(ting, 120);
        if (Notification.permission === 'granted') { pasangPush(true); MH.toast('Notifikasi aktif — tetap masuk walau HP terkunci'); }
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
  function waktu(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return '';
    var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), menit = Math.round((Date.now() - d) / 60000);
    if (menit < 1) return 'Baru saja';
    if (menit < 60) return menit + ' menit lalu';
    if (menit < 1440) return Math.floor(menit / 60) + ' jam lalu';
    return (+m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1] + ' ' + m[4] + '.' + m[5];
  }
  function renderBadge(unread) {
    badge.hidden = !unread;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    btn.setAttribute('aria-label', unread ? 'Notifikasi, ' + unread + ' belum dibaca' : 'Notifikasi');
    allBtn.hidden = !unread;
  }
  function renderList() {
    list.innerHTML = items.length ? items.map(function (n) {
      return '<li><a class="nt__item' + (n.dibaca ? '' : ' is-new') + '" href="' + esc(n.link || '#') + '" data-nt="' + n.id + '">' +
        // Ikon per jenis: plot = jadwal, tugas = penugasan/perubahan, tugas_ingat = pengingat deadline (merah bila terlambat)
        '<i class="nt__ic ' + (n.jenis === 'tugas_ingat' ? 'ri-alarm-warning-line' + (/^TERLAMBAT/.test(n.judul) ? ' is-late' : ' is-due') : n.jenis === 'tugas' ? 'ri-task-line' : 'ri-calendar-event-line') + '" aria-hidden="true"></i>' +
        '<span class="nt__txt"><b>' + esc(n.judul) + '</b>' + (n.isi ? '<small>' + esc(n.isi) + '</small>' : '') +
        '<em class="num">' + esc(waktu(n.at)) + '</em></span></a></li>';
    }).join('') : '<li class="nt__empty">Belum ada notifikasi. Kamu akan diberi tahu saat diplot ke event atau mendapat tugas.</li>';
  }
  function renderEnable() {
    var perluIzin = 'Notification' in window && Notification.permission === 'default';
    enableBtn.hidden = !(perluIzin || (AC && (!ctx || ctx.state !== 'running')));
    if (iosBtn) iosBtn.hidden = !(IOS && !STANDALONE);
    if (tesBtn) tesBtn.hidden = !pushOn;
  }

  /* Pop-up kecil di pojok layar (hilang sendiri 8 detik) */
  var toastBox = null;
  function popup(n) {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'nt-toasts';
      toastBox.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastBox);
    }
    var el = document.createElement('a');
    el.className = 'nt-toast';
    el.href = n.link || '#';
    el.setAttribute('data-nt', n.id);
    el.innerHTML = '<span class="nt-toast__app"><img src="assets/img/logo-mark.png" alt="">VISUAL PRODUCTION<em>sekarang</em></span>' +
      '<b>' + esc(n.judul) + '</b>' + (n.isi ? '<small>' + esc(n.isi) + '</small>' : '');
    toastBox.prepend(el);
    setTimeout(function () { el.classList.add('is-out'); setTimeout(function () { el.remove(); }, 400); }, 8000);
  }
  function notifSistem(n) {
    if (pushOn || !('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;   // push → sw.js yang menampilkan
    try {
      var s = new Notification(n.judul, { body: n.isi || '', icon: 'assets/img/logo-mark.png', tag: 'mh-notif-' + n.id });
      s.onclick = function () { window.focus(); location.href = n.link || location.href; s.close(); };
    } catch (e) {}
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
        // Saat halaman baru dibuka: cukup satu pop-up (yang terbaru) supaya tidak menumpuk
        (firstLoad ? baru.slice(-1) : baru).forEach(function (n) { popup(n); notifSistem(n); });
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
  function buka(on) {
    if (on) {
      var r = btn.getBoundingClientRect();
      panel.style.top = Math.round(r.bottom + 8) + 'px';
    }
    panel.hidden = !on;
    if (on) {   // rata kanan dengan lonceng, tapi selalu muat di layar (HP)
      var w = panel.offsetWidth, vw = document.documentElement.clientWidth;
      panel.style.right = 'auto';
      panel.style.left = Math.max(8, Math.min(Math.round(r.right - w), vw - w - 8)) + 'px';
    }
    btn.setAttribute('aria-expanded', on);
    if (on) { renderList(); renderEnable(); }
  }
  btn.addEventListener('click', function (e) { e.stopPropagation(); buka(panel.hidden); });
  document.addEventListener('click', function (e) { if (!panel.hidden && !root.contains(e.target)) buka(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { buka(false); btn.focus(); } });
  allBtn.addEventListener('click', function () { baca(null); });
  enableBtn.addEventListener('click', function () {
    audio();
    var selesai = function () { pasangPush(true); setTimeout(function () { ting(); renderEnable(); }, 60); };
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(selesai, selesai);
    else selesai();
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
