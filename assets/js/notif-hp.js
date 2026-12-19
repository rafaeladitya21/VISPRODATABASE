/* Pengaturan › Notifikasi HP — daftar Belum aktif / Sudah aktif dirender server (pengaturan.php).
   Di sini: "Salin daftar" (pesan siap-forward ke grup WA: nama yang belum aktif + cara mengaktifkan) dan
   "Ingatkan" (2 ketukan) → pesan lonceng berisi cara mengaktifkan lewat api/notif.php?aksi=kirim. */
(function () {
  'use strict';
  var root = document.querySelector('.nh');
  if (!root || !window.MH) return;

  /* ---------- Salin daftar ---------- */
  var salin = document.getElementById('nh-salin');
  function pesanWA() {
    var grup = {}, urut = [], no = 0;
    root.querySelectorAll('#nh-off li').forEach(function (li) {
      var g = li.dataset.grup;
      if (!grup[g]) { grup[g] = []; urut.push(g); }
      grup[g].push(li.dataset.name);
    });
    var total = urut.reduce(function (n, g) { return n + grup[g].length; }, 0);
    var baris = ['*Mohon aktifkan notifikasi aplikasi Visual Production* 🔔', '',
      'Supaya info jadwal event, plotting, tugas, dan pesan tim langsung masuk ke HP (walau HP terkunci), tolong aktifkan notifikasinya ya.', '',
      '*Yang belum aktif (' + total + ' orang):*'];
    urut.forEach(function (g) {
      baris.push('', '*' + g + '*');
      grup[g].forEach(function (n) { baris.push((++no) + '. ' + n); });
    });
    baris.push('', '*Cara mengaktifkan:*', '',
      '📱 *Android*', '1. Buka ' + location.host + ' di Chrome, lalu login', '2. Ketuk ikon lonceng 🔔 di kanan atas',
      '3. Ketuk *Aktifkan suara & notifikasi HP*', '4. Pilih *Izinkan*', '',
      '🍎 *iPhone* (wajib lewat Safari)', '1. Buka ' + location.host + ' di *Safari*', '2. Ketuk tombol *Bagikan* (kotak dengan panah ke atas)',
      '3. Pilih *Tambah ke Layar Utama*', '4. Buka *Visual Prod* dari ikon di Layar Utama, lalu login',
      '5. Ketuk lonceng 🔔 lalu *Aktifkan notifikasi*, dan pilih *Izinkan*', '',
      'Kalau notifikasi sudah terlanjur diblokir: buka Pengaturan HP › Notifikasi › Visual Prod/Chrome › Izinkan.', '', 'Terima kasih 🙏');
    return baris.join('\n');
  }
  function salinTeks(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (ok, gagal) {   // cadangan bila clipboard API tidak tersedia
      var ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? ok() : gagal(new Error('Gagal menyalin')); } catch (e) { gagal(e); }
      ta.remove();
    });
  }
  if (salin) salin.addEventListener('click', function () {
    var lbl = salin.querySelector('span');
    salinTeks(pesanWA()).then(function () {
      MH.toast('Daftar disalin — tinggal tempel di grup WhatsApp');
      lbl.textContent = 'Tersalin';
      salin.classList.add('is-done');
      setTimeout(function () { lbl.textContent = 'Salin daftar'; salin.classList.remove('is-done'); }, 2500);
    }, function () { MH.toast('Gagal menyalin. Coba lagi.'); });
  });

  /* ---------- Ingatkan: ketukan pertama → "Kirim ke N orang?", ketukan kedua → kirim pesan lonceng ---------- */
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
      label.textContent = 'Kirim ke ' + ids.length + ' orang?';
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
      label.textContent = 'Terkirim';
      ingat.classList.remove('is-armed');
      ingat.classList.add('is-done');
    }, function (err) { MH.toast(err.message); reset(); ingat.disabled = false; })
      .then(function () { busy = false; ingat.classList.remove('is-loading'); });
  });
})();
