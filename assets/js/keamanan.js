/* =========================================================
   Pengaturan → tab Keamanan: CCTV Hikvision / Hik-Connect (api/security.php).
   Konfigurasi sambungan (secret tidak pernah dikirim balik), tes koneksi, daftar perangkat, log event.
   Data dimuat saat tab pertama kali dibuka.
   ========================================================= */
(function () {
  'use strict';
  var panel = document.getElementById('tab-keamanan');
  if (!panel) return;
  var $ = MH.$, $$ = MH.$$, esc = MH.esc, API = 'api/security.php';
  var S = { data: null, loaded: false };
  var cfg = $('#sec-cfg'), modal = $('#sec-modal'), form = $('#sec-form');

  function dt(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    return m ? Number(m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1] + ' ' + m[1] + (m[4] ? ' · ' + m[4] + '.' + m[5] : '') : '—';
  }
  function busy(btn, on) { btn.disabled = on; btn.classList.toggle('is-loading', on); }
  function msg(box, text, ok) {
    box.innerHTML = !text ? '' : ok ? '<p class="sec-ok">' + MH.icon('check') + '<span>' + esc(text) + '</span></p>' : MH.errorHtml(text);
  }

  function load() {
    S.loaded = true;
    return MH.api(API).then(apply).catch(function (err) {
      var box = $('#sec-error');
      box.innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
      box.hidden = false;
    });
  }

  function apply(d) {
    S.data = d;
    $('#sec-error').hidden = true;
    renderCfg(d.config, false);
    renderStats(d);
    renderDevices(d.devices);
    renderEvents(d.events);
    return d;
  }

  /* ---------------- Ringkasan ---------------- */
  function renderStats(d) {
    var c = d.config, aktif = d.devices.filter(function (x) { return x.aktif; });
    $('#sec-st-conn').textContent = c.tersambung ? 'Tersambung' : c.lengkap ? 'Siap disambung' : 'Belum diatur';
    $('#sec-st-dev').textContent = aktif.length + (d.devices.length > aktif.length ? ' / ' + d.devices.length : '');
    $('#sec-st-ch').textContent = aktif.reduce(function (n, x) { return n + x.channel; }, 0);
    var unread = d.events.filter(function (e) { return !e.dibaca; }).length;
    $('#sec-st-ev').textContent = unread;
    $('#sec-read').hidden = !unread;
  }

  /* ---------------- Konfigurasi ---------------- */
  function renderCfg(c, keepInputs) {
    var badge = $('#sec-conn-badge');
    badge.className = 'sec-badge' + (c.tersambung ? ' is-on' : c.lengkap ? ' is-ready' : '');
    badge.textContent = c.tersambung ? 'Tersambung' : c.lengkap ? 'Konfigurasi lengkap' : 'Belum diatur';
    if (!keepInputs) {
      cfg.elements.api_url.value = c.api_url || '';
      cfg.elements.app_key.value = c.app_key || '';
      cfg.elements.app_secret.value = '';
      cfg.elements.aktif.checked = !!c.aktif;
    }
    cfg.elements.app_secret.placeholder = c.secret_ada ? '•••••••• (tersimpan — isi untuk mengganti)' : 'Belum diisi';
    var last = $('#sec-last'), t = c.last_test;
    last.hidden = !t;
    if (t) last.innerHTML = '<span class="sec-dot' + (t.ok ? ' is-on' : '') + '" aria-hidden="true"></span>Tes terakhir ' + esc(dt(t.waktu)) + ' — ' + esc(t.pesan);
  }

  cfg.addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#sec-save'), box = $('#sec-cfg-msg');
    var url = cfg.elements.api_url.value.trim();
    if (url && !/^https:\/\//i.test(url)) { msg(box, 'Alamat API harus diawali https://'); cfg.elements.api_url.focus(); return; }
    busy(btn, true); msg(box, '');
    MH.api(API + '?config=1', { method: 'PUT', body: {
      api_url: url, app_key: cfg.elements.app_key.value.trim(), app_secret: cfg.elements.app_secret.value, aktif: cfg.elements.aktif.checked
    } }).then(function (d) { apply(d); msg(box, 'Konfigurasi disimpan.', true); })
      .catch(function (err) { msg(box, err.message); })
      .finally(function () { busy(btn, false); });
  });

  $('#sec-test').addEventListener('click', function () {
    var btn = this, box = $('#sec-cfg-msg');
    busy(btn, true); msg(box, '');
    MH.api(API + '?action=test', { method: 'POST', body: {} }).then(function (d) {
      apply(d);
      msg(box, d.test.pesan, d.test.ok);
    }).catch(function (err) { msg(box, err.message); }).finally(function () { busy(btn, false); });
  });

  $('#sec-sync').addEventListener('click', function () {
    var btn = this;
    busy(btn, true);
    MH.api(API + '?action=sync', { method: 'POST', body: {} }).then(function (d) {
      apply(d);
      MH.toast(d.sync.pesan);
    }).catch(function (err) { MH.toast(err.message); }).finally(function () { busy(btn, false); });
  });
  $('#sec-read').addEventListener('click', function () {
    MH.api(API + '?action=read', { method: 'POST', body: {} }).then(apply).catch(function (err) { MH.toast(err.message); });
  });

  /* ---------------- Event ---------------- */
  function renderEvents(list) {
    var box = $('#sec-events');
    if (!list.length) {
      var c = S.data.config;
      box.innerHTML = '<li class="sec-empty"><strong>Belum ada event</strong><span>' +
        (c.tersambung ? 'Belum ada alarm atau gerakan yang tercatat.' : 'Event akan masuk otomatis setelah Hik-Connect tersambung.') + '</span></li>';
      return;
    }
    box.innerHTML = list.map(function (e) {
      return '<li class="sec-ev' + (e.dibaca ? '' : ' is-new') + '">' +
        '<span class="sec-ev__dot" aria-hidden="true"></span>' +
        '<div><p class="sec-ev__t"><strong>' + esc(e.label) + '</strong>' + (e.device ? ' · ' + esc(e.device) : '') + (e.channel ? ' <span class="muted">CH ' + e.channel + '</span>' : '') + '</p>' +
        '<p class="sec-ev__m">' + esc(dt(e.waktu)) + (e.lokasi ? ' · ' + esc(e.lokasi) : '') + (e.keterangan ? ' · ' + esc(e.keterangan) : '') + '</p></div></li>';
    }).join('');
  }

  /* ---------------- Perangkat ---------------- */
  function statusHtml(x) {
    if (!x.aktif) return '<span class="badge badge--muted">Nonaktif</span>';
    if (x.status === 'online') return '<span class="badge badge--solid">Online</span>';
    if (x.status === 'offline') return '<span class="badge badge--danger">Offline</span>';
    return '<span class="badge badge--muted" title="Status muncul setelah Hik-Connect tersambung">Belum tersinkron</span>';
  }
  function renderDevices(list) {
    var body = $('#sec-devices'), J = S.data.jenis;
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty">Belum ada perangkat. Klik <strong>Tambah Perangkat</strong> dan isi nomor seri NVR / kamera.</td></tr>';
      return;
    }
    body.innerHTML = list.map(function (x) {
      return '<tr' + (x.aktif ? '' : ' class="is-off"') + '>' +
        '<td><strong>' + esc(x.nama) + '</strong><small class="sec-sub">' + esc(J[x.jenis] || x.jenis) + (x.catatan ? ' · ' + esc(x.catatan) : '') + '</small></td>' +
        '<td class="num nw">' + esc(x.serial_no) + (x.ada_kode ? ' <span class="muted" title="Kode verifikasi tersimpan">' + MH.icon('lock') + '</span>' : '') + '</td>' +
        '<td>' + (x.lokasi ? esc(x.lokasi) : '<span class="muted">—</span>') + '</td>' +
        '<td class="r">' + x.channel + '</td>' +
        '<td>' + statusHtml(x) + (x.last_seen ? '<small class="sec-sub">' + esc(dt(x.last_seen)) + '</small>' : '') + '</td>' +
        '<td class="r nw"><button type="button" class="btn-icon" data-sec-edit="' + x.id + '" aria-label="Ubah ' + esc(x.nama) + '">' +
          '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg></button>' +
          '<button type="button" class="btn-icon" data-sec-del="' + x.id + '" aria-label="Hapus ' + esc(x.nama) + '">' + MH.icon('trash') + '</button></td>' +
      '</tr>';
    }).join('');
  }

  function byId(id) { return S.data.devices.find(function (x) { return x.id === id; }); }

  function openForm(x) {
    form.reset();
    var f = form.elements;
    f.jenis.innerHTML = Object.keys(S.data.jenis).map(function (k) { return '<option value="' + k + '">' + esc(S.data.jenis[k]) + '</option>'; }).join('');
    f.id.value = x ? x.id : '';
    f.nama.value = x ? x.nama : '';
    f.jenis.value = x ? x.jenis : 'nvr';
    f.channel.value = x ? x.channel : 4;
    f.serial_no.value = x ? x.serial_no : '';
    f.kode_verif.value = '';
    f.kode_verif.placeholder = x && x.ada_kode ? '•••••• (tersimpan — isi untuk mengganti)' : '';
    f.lokasi.value = x ? (x.lokasi || '') : '';
    f.catatan.value = x ? (x.catatan || '') : '';
    f.aktif.checked = x ? x.aktif : true;
    $('#sec-modal-title').textContent = x ? 'Ubah Perangkat' : 'Tambah Perangkat';
    $('#sec-form-err').innerHTML = '';
    MH.openModal(modal);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements, btn = $('#sec-f-save'), err = $('#sec-form-err');
    if (!f.nama.value.trim()) { err.innerHTML = MH.errorHtml('Nama perangkat wajib diisi.'); f.nama.focus(); return; }
    if (!f.serial_no.value.trim()) { err.innerHTML = MH.errorHtml('Nomor seri wajib diisi.'); f.serial_no.focus(); return; }
    var body = {
      nama: f.nama.value, jenis: f.jenis.value, channel: Number(f.channel.value), serial_no: f.serial_no.value,
      kode_verif: f.kode_verif.value, lokasi: f.lokasi.value, catatan: f.catatan.value, aktif: f.aktif.checked
    };
    if (f.id.value) body.id = Number(f.id.value);
    busy(btn, true); err.innerHTML = '';
    MH.api(API, { method: f.id.value ? 'PUT' : 'POST', body: body }).then(function (d) {
      apply(d);
      MH.closeModal(modal);
      MH.toast(f.id.value ? 'Perangkat diperbarui' : 'Perangkat ditambahkan');
    }).catch(function (e2) { err.innerHTML = MH.errorHtml(e2.message); }).finally(function () { busy(btn, false); });
  });

  $('#sec-add').addEventListener('click', function () { openForm(null); });
  $('#sec-devices').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sec-edit]');
    if (b) { openForm(byId(Number(b.dataset.secEdit))); return; }
    b = e.target.closest('[data-sec-del]');
    if (!b) return;
    var x = byId(Number(b.dataset.secDel));
    if (!x) return;
    MH.confirmDelete({
      window: 'Hapus Perangkat',
      name: x.nama,
      meta: [x.serial_no, x.lokasi],
      desc: 'Perangkat dihapus dari daftar. Event lama tetap tersimpan tanpa nama perangkat.',
      toast: x.nama + ' dihapus',
      action: function (pin) { return MH.api(API + '?id=' + x.id, { method: 'DELETE', body: { pin: pin } }); },
      done: function (d) { if (d && d.devices) apply(d); else load(); }
    });
  });

  /* ---------------- Muat saat tab dibuka ---------------- */
  if (!panel.hidden) load();
  var tabBtn = document.getElementById('tabbtn-keamanan');
  if (tabBtn) tabBtn.addEventListener('click', function () { if (!S.loaded) load(); });
  document.getElementById('ptabs').addEventListener('keydown', function () { setTimeout(function () { if (!panel.hidden && !S.loaded) load(); }, 0); });
})();
