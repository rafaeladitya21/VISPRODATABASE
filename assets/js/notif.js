/* Notifikasi crew (karyawan in-house / freelance & magang) — lonceng di topbar (includes/layout.php).
   Sumber: api/notif.php (dibuat tx_save() saat akun diplot ke event, includes/notif.php).
   - Dicek tiap 20 detik + saat tab kembali aktif. Notifikasi BARU → bunyi "ting" (dua nada lonceng, disintesis
     Web Audio — bukan rekaman), pop-up kecil di layar, dan notifikasi sistem (HP / laptop) bila diizinkan & tab di belakang.
   - Browser baru mengizinkan suara setelah pengguna menyentuh halaman sekali; tombol "Aktifkan suara & notifikasi HP"
     di panel sekaligus meminta izin notifikasi sistem.
   - id notifikasi terakhir yang sudah "berbunyi" disimpan per akun di localStorage → tidak berbunyi dua kali. */
(function () {
  'use strict';
  var root = document.querySelector('.nt');
  if (!root || !window.MH) return;
  var btn = document.getElementById('nt-btn'), panel = document.getElementById('nt-panel'), list = document.getElementById('nt-list');
  var badge = document.getElementById('nt-badge'), allBtn = document.getElementById('nt-all'), enableBtn = document.getElementById('nt-enable');
  var KEY = 'mh-notif-last-' + root.getAttribute('data-uid'), POLL_MS = 20000, esc = MH.esc;
  var items = [], seen = +(localStorage.getItem(KEY) || 0), busy = false, firstLoad = true;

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
        if (Notification.permission === 'granted') MH.toast('Notifikasi aktif — kamu akan dapat kabar jadwal & tugas');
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
    if (!('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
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
    var selesai = function () { setTimeout(function () { ting(); renderEnable(); }, 60); };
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

  load();
  setTimeout(tawarkan, 600);   // jendela Aktifkan notifikasi (sekali per login sampai diizinkan)
  // Keluar → "Nanti saja" dilupakan, jadi jendela muncul lagi di login berikutnya
  var keluar = document.querySelector('.topbar__form');
  if (keluar) keluar.addEventListener('submit', function () { try { sessionStorage.removeItem(SESI); } catch (e) {} });
  setInterval(load, POLL_MS);   // tetap jalan saat tab di belakang → notifikasi sistem HP / laptop
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
