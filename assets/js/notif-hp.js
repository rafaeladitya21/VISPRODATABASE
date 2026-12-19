/* Pengaturan › Notifikasi HP — siapa yang sudah mengaktifkan notifikasi HP (Web Push). Daftar dirender server (pengaturan.php);
   di sini: filter Semua / Aktif / Belum, cari nama, dan "Ingatkan yang belum" (2 ketukan) → pesan lonceng berisi cara mengaktifkan
   lewat api/notif.php?aksi=kirim. */
(function () {
  'use strict';
  var root = document.querySelector('.nh');
  if (!root || !window.MH) return;
  var rows = Array.prototype.slice.call(root.querySelectorAll('.nh-row'));
  var grps = Array.prototype.slice.call(root.querySelectorAll('[data-grp]'));
  var filterBar = document.getElementById('nh-filter'), q = document.getElementById('nh-q'), empty = document.getElementById('nh-empty');
  var f = 'semua';

  function apply() {
    var cari = (q.value || '').trim().toLowerCase(), shown = 0;
    rows.forEach(function (r) {
      var ok = (f === 'semua' || (f === 'on') === (r.dataset.on === '1')) && (!cari || r.dataset.name.indexOf(cari) >= 0);
      r.hidden = !ok;
      if (ok) shown++;
    });
    // Judul grup disembunyikan bila semua barisnya tersembunyi
    grps.forEach(function (g) {
      var el = g.nextElementSibling, ada = false;
      while (el && !el.hasAttribute('data-grp')) { if (el.classList.contains('nh-row') && !el.hidden) { ada = true; break; } el = el.nextElementSibling; }
      g.hidden = !ada;
    });
    empty.hidden = shown > 0;
    empty.textContent = cari ? 'Tidak ada nama yang cocok.' : (f === 'off' ? 'Semua sudah mengaktifkan notifikasi HP.' : 'Belum ada yang mengaktifkan notifikasi HP.');
  }
  filterBar.addEventListener('click', function (e) {
    var b = e.target.closest('[data-f]');
    if (!b) return;
    f = b.dataset.f;
    Array.prototype.forEach.call(filterBar.querySelectorAll('[data-f]'), function (x) {
      var on = x === b;
      x.setAttribute('aria-selected', on ? 'true' : 'false');
      x.tabIndex = on ? 0 : -1;
    });
    apply();
  });
  q.addEventListener('input', MH.debounce(apply, 120));

  /* Ingatkan yang belum: ketukan pertama → "Kirim ke N orang?", ketukan kedua → kirim pesan lonceng */
  var ingat = document.getElementById('nh-ingat');
  if (!ingat) return;
  var ids = (ingat.dataset.ids || '').split(',').map(Number).filter(Boolean);
  var label = ingat.querySelector('span'), awal = label.textContent, timer = null, busy = false;
  if (!ids.length) { ingat.hidden = true; return; }
  function reset() { clearTimeout(timer); ingat.classList.remove('is-armed'); label.textContent = awal; }
  ingat.addEventListener('click', function () {
    if (busy) return;
    if (!ingat.classList.contains('is-armed')) {
      ingat.classList.add('is-armed');
      label.textContent = 'Kirim pengingat ke ' + ids.length + ' orang?';
      timer = setTimeout(reset, 4000);
      return;
    }
    clearTimeout(timer);
    busy = true; ingat.disabled = true; ingat.classList.add('is-loading');
    MH.api('api/notif.php?aksi=kirim', { method: 'POST', timeout: 60000, body: {
      ke: ids,
      judul: 'Aktifkan notifikasi HP',
      pesan: 'Supaya kabar jadwal, tugas & pesan langsung muncul di HP: ketuk lonceng → "Aktifkan suara & notifikasi HP" → izinkan. ' +
             'iPhone: buka di Safari → Bagikan → Tambah ke Layar Utama, buka dari ikon itu, lalu aktifkan.'
    } }).then(function (d) {
      MH.toast('Pengingat terkirim ke lonceng ' + d.terkirim + ' orang');
      label.textContent = 'Pengingat terkirim';
      ingat.classList.remove('is-armed');
      ingat.classList.add('is-done');
    }, function (err) { MH.toast(err.message); reset(); ingat.disabled = false; })
      .then(function () { busy = false; ingat.classList.remove('is-loading'); });
  });
})();
