/* Kartu "Jurnal hari ini" di Beranda karyawan & freelance (api/jurnal.php): satu baris = satu kegiatan. */
(function () {
  'use strict';
  var form = document.getElementById('kj-form');
  if (!form) return;
  var $ = MH.$, f = form.elements, btn = $('#kj-save'), err = $('#kj-error'), ada = $('#kj-ada');
  function gagal(m) { err.innerHTML = MH.errorHtml(m); err.hidden = false; }
  $('#kj-ubah').addEventListener('click', function () { ada.hidden = true; form.hidden = false; f.kegiatan.focus(); });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var keg = f.kegiatan.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!keg.length) { gagal('Tulis minimal satu kegiatan.'); f.kegiatan.focus(); return; }
    btn.disabled = true; err.hidden = true;
    MH.api('api/jurnal.php', { method: 'POST', body: { kegiatan: keg, keterangan: f.keterangan.value, links: f.links.value.split(/\s+/).filter(Boolean) } })
      .then(function (d) {
        $('#kj-list').innerHTML = d.jurnal.kegiatan.map(function (k) { return '<li>' + MH.esc(k) + '</li>'; }).join('');
        form.hidden = true; ada.hidden = false;
        MH.toast('Jurnal hari ini tersimpan');
      })
      .catch(function (x) { gagal(x.message); })
      .then(function () { btn.disabled = false; });
  });
})();
