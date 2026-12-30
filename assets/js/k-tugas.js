/* Kartu "Tugas saya" — beranda karyawan & intern (api/tugas.php: hanya tugas dengan PIC = akun ini)
   Satu baris per tugas + satu tombol sesuai tahap:
     Belum mulai → "Mulai kerjakan" · Dikerjakan → "Kumpulkan hasil" (lembar bawah: tempel link) ·
     Sudah dikumpulkan → menunggu dicek Admin (boleh ganti link) · Disetujui → terkunci, lihat hasil.
   Selesai hanya oleh Admin. Urutan: terlambat & terdekat dulu, lalu menunggu dicek, lalu disetujui. */
(function () {
  'use strict';
  var card = document.getElementById('kt-card');
  if (!card || !window.MH) return;
  var $ = MH.$, esc = MH.esc, list = $('#kt-list'), items = [];
  var HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  function tgl(ymd) {
    var m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    return HARI[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + ', ' + (+m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1];
  }
  function aktif(t) { return t.status === 'belum' || t.status === 'proses'; }
  function pill(t) {
    if (t.status === 'selesai') return '<span class="kt-pill is-done">✓ Disetujui</span>';
    if (t.status === 'review') return '<span class="kt-pill is-wait">' + (t.klien_status === 'menunggu' ? 'Dicek klien' : 'Dicek Admin') + '</span>';
    var s = t.sisa_hari;
    if (s < 0) return '<span class="kt-pill is-late">Telat ' + (-s) + ' hari</span>';
    if (s === 0) return '<span class="kt-pill is-today">Hari ini</span>';
    if (s === 1) return '<span class="kt-pill is-soon">Besok</span>';
    return '<span class="kt-pill">' + s + ' hari lagi</span>';
  }
  function urut(a, b) {
    var r = function (t) { return aktif(t) ? 0 : t.status === 'review' ? 1 : 2; };
    return r(a) - r(b) || (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.id - b.id);
  }
  function aksi(t) {
    if (t.status === 'selesai') {
      return t.link_hasil ? '<div class="kt-acts"><a class="kt-link" href="' + esc(t.link_hasil) + '" target="_blank" rel="noopener">Lihat hasil ' + MH.icon('ext') + '</a></div>' : '';
    }
    if (t.status === 'review') {
      return '<div class="kt-acts"><span class="kt-state is-ok">' + MH.icon('check') + 'Sudah dikumpulkan</span>' +
        '<button type="button" class="kt-link" data-kumpul="' + t.id + '">Ganti link</button></div>';
    }
    return '<div class="kt-acts">' +
      (t.status === 'belum'
        ? '<button type="button" class="btn btn--secondary kt-btn" data-mulai="' + t.id + '">Mulai kerjakan</button>'
        : '<span class="kt-state">Sedang dikerjakan</span>') +
      '<button type="button" class="btn btn--primary kt-btn" data-kumpul="' + t.id + '">Kumpulkan hasil</button></div>';
  }
  function render(d) {
    items = (d.items || []).slice().sort(urut);
    var jalan = items.filter(aktif), telat = jalan.filter(function (t) { return t.sisa_hari < 0; }).length;
    card.classList.toggle('is-urgent', jalan.some(function (t) { return t.sisa_hari <= 0; }));
    card.hidden = !items.length;
    $('#kt-sub').innerHTML = telat ? '<span class="kt-sub is-late">' + telat + ' terlambat</span>'
      : jalan.length ? '<span class="kt-sub">' + jalan.length + ' belum dikumpulkan</span>'
      : '<span class="kt-sub is-ok">Semua beres 🎉</span>';
    list.innerHTML = items.map(function (t) {
      var ev = t.event || t.invoice_no || '';
      var cls = t.status === 'selesai' ? ' is-done' : t.status === 'review' ? ' is-review' : t.sisa_hari < 0 ? ' is-late' : t.sisa_hari === 0 ? ' is-today' : '';
      var note = t.catatan ? '<p class="kt-note' + (t.revisi ? ' is-rev' : '') + '">' + (t.revisi ? '<b>Revisi ke-' + t.revisi + (t.klien_status === 'revisi' ? ' dari klien' : '') + '</b> · ' : '') + esc(t.catatan) + '</p>' : '';
      return '<li class="kt-item' + cls + '">' +
        '<div class="kt-row"><div class="kt-txt"><strong>' + esc(t.judul) + '</strong>' +
          (ev ? '<small class="kt-ev">' + esc(ev) + '</small>' : '') + '<small>Deadline ' + tgl(t.deadline) + '</small></div>' + pill(t) + '</div>' +
        (t.status === 'selesai' ? '' : note) + aksi(t) +
      '</li>';
    }).join('');
  }
  function load() { MH.api('api/tugas.php').then(render).catch(function () { card.hidden = true; }); }
  function byId(id) { return items.find(function (x) { return x.id === Number(id); }); }
  function put(t, status, link, btn) {
    if (btn) btn.disabled = true;
    return MH.api('api/tugas.php', { method: 'PUT', body: { id: t.id, status: status, link_hasil: link } })
      .then(function (d) { render(d); return true; })
      .catch(function (e) { MH.toast(e.message); if (btn) btn.disabled = false; return false; });
  }

  /* ---------- Lembar "Kumpulkan hasil" (di HP muncul dari bawah) ---------- */
  var sheet = document.createElement('dialog');
  sheet.className = 'modal mform kt-sheet';
  sheet.setAttribute('aria-labelledby', 'kt-sh-title');
  sheet.innerHTML = '<form class="mform__form" novalidate autocomplete="off">' +
    '<header class="mform__head"><div class="mform__heading"><h2 class="mform__title" id="kt-sh-title">Kumpulkan hasil</h2>' +
      '<p class="mform__sub" id="kt-sh-sub"></p></div>' +
      '<button class="mform__close" type="button" data-close aria-label="Tutup">' + MH.icon('x') + '</button></header>' +
    '<div class="mform__body"><div class="field"><label class="field__label" for="kt-sh-link">Link hasil</label>' +
      '<div class="kt-paste"><input class="input" id="kt-sh-link" type="url" inputmode="url" maxlength="500" placeholder="https://drive.google.com/…" required>' +
      '<button type="button" class="btn btn--secondary" id="kt-sh-paste" hidden>Tempel</button></div>' +
      '<p class="field__hint">Link Google Drive / folder hasil. Pastikan aksesnya bisa dibuka Admin.</p></div></div>' +
    '<footer class="mform__foot"><button class="btn btn--secondary" type="button" data-close>Batal</button>' +
      '<button class="btn btn--primary" type="submit" id="kt-sh-save">Kumpulkan</button></footer></form>';
  document.body.appendChild(sheet);
  var shLink = $('#kt-sh-link'), shPaste = $('#kt-sh-paste'), shTask = null;
  if (navigator.clipboard && navigator.clipboard.readText) {
    shPaste.hidden = false;
    shPaste.addEventListener('click', function () {
      navigator.clipboard.readText().then(function (s) { shLink.value = String(s || '').trim(); shLink.focus(); }, function () { shLink.focus(); });
    });
  }
  function kumpulOpen(t) {
    if (!t) return;
    shTask = t;
    shLink.value = t.link_hasil || '';
    $('#kt-sh-title').textContent = t.link_hasil ? 'Ganti link hasil' : 'Kumpulkan hasil';
    $('#kt-sh-sub').textContent = t.judul + (t.event ? ' · ' + t.event : '');
    $('#kt-sh-save').disabled = false;
    MH.openModal(sheet);
    setTimeout(function () { shLink.focus(); }, 80);
  }
  sheet.querySelector('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var link = shLink.value.trim();
    if (!link) { MH.toast('Tempel link hasil dulu'); shLink.focus(); return; }
    if (!MH.linkOk(link)) { MH.toast('Link harus diawali http:// atau https://'); shLink.focus(); return; }
    put(shTask, 'review', link, $('#kt-sh-save')).then(function (ok) {
      if (ok) { MH.closeModal(sheet); MH.toast('Hasil dikumpulkan — menunggu dicek Admin'); }
    });
  });

  list.addEventListener('click', function (e) {
    var m = e.target.closest('[data-mulai]');
    if (m) { var t = byId(m.dataset.mulai); if (t) put(t, 'proses', t.link_hasil || '', m).then(function (ok) { if (ok) MH.toast('Semangat! Status: sedang dikerjakan'); }); return; }
    var k = e.target.closest('[data-kumpul]');
    if (k) kumpulOpen(byId(k.dataset.kumpul));
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !sheet.open) load(); });
  load();
})();
