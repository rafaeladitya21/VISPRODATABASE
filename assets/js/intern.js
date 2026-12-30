/* Halaman Intern — tab geser Planning ↔ Absensi ↔ Jurnal (satu halaman, isi semua tab dimuat sekali).
   Tab tersimpan di URL (#rencana / #absensi / #jurnal) supaya bisa ditautkan & tetap saat dimuat ulang.
   Animasi geser dari assets/js/segmented.js (data-tabs-content). */
(function () {
  'use strict';
  var tabs = document.getElementById('in-tabs');
  if (!tabs) return;
  var panes = { rencana: document.getElementById('in-rencana'), absensi: document.getElementById('in-absensi'), jurnal: document.getElementById('in-jurnal') };
  var actions = document.getElementById('in-actions');
  var SUB = {
    rencana: 'Tugas harian anak magang dan siapa yang sudah selesai. Klik tugasnya kalau mau diubah.',
    absensi: 'Kehadiran anak magang. Koreksi hanya oleh Admin, alasan wajib & tercatat.',
    jurnal: 'Jurnal harian anak magang — beri komentar, tandai dilihat.'
  };

  // Batch berikutnya yang belum ada orangnya → Absensi & Jurnal diganti kartu "Belum ada anak magang"; Planning tetap tampil
  var batch = document.getElementById('in-batch'), kartuKosong = document.getElementById('in-kosong');
  var aktif = 'absensi';
  function kosong() { return !!kartuKosong && batch.selectedOptions[0].hasAttribute('data-kosong'); }

  function pilih(name, push) {
    if (!panes[name]) name = kosong() ? 'rencana' : 'absensi';
    aktif = name;
    var k0 = kosong() && name !== 'rencana';
    if (kartuKosong) kartuKosong.hidden = !k0;
    document.getElementById('in-sub').hidden = k0;
    tabs.querySelectorAll('[data-in-tab]').forEach(function (b) {
      var on = b.dataset.inTab === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    Object.keys(panes).forEach(function (k) { panes[k].hidden = k0 || k !== name; });
    if (actions) actions.hidden = k0 || name !== 'absensi';
    document.getElementById('in-sub').textContent = SUB[name];
    if (push !== false && location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    // Grafik absensi diukur dari lebar kontainer → gambar ulang setelah tab tampil
    if (name === 'absensi') window.dispatchEvent(new Event('resize'));
  }

  tabs.addEventListener('click', function (e) {
    var b = e.target.closest('[data-in-tab]');
    if (b) pilih(b.dataset.inTab);
  });
  tabs.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    var btns = Array.prototype.slice.call(tabs.querySelectorAll('[data-in-tab]'));
    var i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    var n = btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length];
    n.focus(); pilih(n.dataset.inTab);
  });
  batch.addEventListener('change', function () { pilih(aktif, false); });
  document.querySelectorAll('[data-buka-batch]').forEach(function (b) {
    b.addEventListener('click', function () {
      batch.value = b.dataset.bukaBatch;
      batch.dispatchEvent(new Event('change', { bubbles: true }));
      window.scrollTo(0, 0);
    });
  });
  window.addEventListener('hashchange', function () { pilih(location.hash.slice(1), false); });

  // Jumlah jurnal belum dilihat (dari jurnal-magang.js → #jm-unseen) ditampilkan juga di tab Jurnal
  var src = document.getElementById('jm-unseen'), dst = document.getElementById('in-unseen');
  if (src && dst) {
    var salin = function () { var n = parseInt(src.textContent, 10) || 0; dst.textContent = n; dst.hidden = !n; };
    new MutationObserver(salin).observe(src, { childList: true, characterData: true, subtree: true });
    salin();
  }

  pilih(location.hash.slice(1), false);
})();
