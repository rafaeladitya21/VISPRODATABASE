/* Halaman Transaksi — tabel ringkas di bawah kotak Cari: Nama · Total · Type (Pemasukan / Pengeluaran).
   Data: api/kas.php?tahun=… (buku kas aktif: catatan manual, transaksi, biaya tetap), terbaru dulu.
   Kotak Cari ikut menyaring tabel ini. Dimuat ulang saat data kas berubah (stamp) & saat editor ditutup. */
(function () {
  'use strict';
  var body = document.getElementById('tx-kas-body'), search = document.getElementById('tx-search');
  var editor = document.getElementById('tx-editor');
  if (!body) return;
  var rows = [], stamp = null, esc = MH.esc;

  function nama(r) { return r.keterangan || r.kategori || r.no_invoice || '—'; }

  function render() {
    var q = (search && search.value || '').trim().toLowerCase();
    var list = q ? rows.filter(function (r) {
      return (nama(r) + ' ' + (r.no_invoice || '') + ' ' + r.kategori).toLowerCase().indexOf(q) !== -1;
    }) : rows;
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="3" class="tx-kas__empty">' + (q ? 'Tidak ada yang cocok dengan pencarian.' : 'Belum ada pemasukan atau pengeluaran.') + '</td></tr>';
      return;
    }
    body.innerHTML = list.map(function (r) {
      var masuk = r.jenis === 'masuk';
      return '<tr><td>' + esc(nama(r)) + '</td>' +
        '<td class="r num">Rp ' + MH.num(r.nominal) + '</td>' +
        '<td><span class="tx-kas__type ' + (masuk ? 'is-in' : 'is-out') + '">' +
        '<i class="' + (masuk ? 'ri-arrow-left-down-line' : 'ri-arrow-right-up-line') + '" aria-hidden="true"></i>' +
        (masuk ? 'Pemasukan' : 'Pengeluaran') + '</span></td></tr>';
    }).join('');
  }

  function load() {
    MH.api('api/kas.php?tahun=' + new Date().getFullYear(), { timeout: 20000 }).then(function (d) {
      stamp = d.stamp;
      rows = (d.items || []).slice().reverse();   // API: terlama dulu → tampil terbaru dulu
      render();
    }, function (err) {
      body.innerHTML = '<tr><td colspan="3" class="tx-kas__empty">Gagal memuat: ' + esc(err.message) + '</td></tr>';
    });
  }

  if (search) search.addEventListener('input', MH.debounce(render, 150));
  // Editor transaksi ditutup → data mungkin berubah
  if (editor && window.MutationObserver) {
    new MutationObserver(function () { if (editor.hidden) load(); }).observe(editor, { attributes: true, attributeFilter: ['hidden'] });
  }
  setInterval(function () {
    if (document.hidden || stamp === null) return;
    MH.api('api/kas.php?stamp=1', { timeout: 10000 }).then(function (d) { if (d.stamp !== stamp) load(); }, function () {});
  }, 20000);
  load();
})();
