/* Pengaturan › Buku Kas (khusus Super Admin): tutup buku → buku kas baru mulai Rp 0 → api/kas.php?aksi=tutup_buku.
   Catatan & transaksi lama tidak dihapus — jadi arsip (v.01, v.02, …) yang bisa dibuka di Laporan. */
(function () {
  'use strict';
  var btn = document.getElementById('bk-tutup');
  if (!btn) return;
  btn.addEventListener('click', function () {
    var now = btn.dataset.now, next = btn.dataset.next;
    MH.confirmDelete({
      window: 'Tutup Buku',
      title: 'Tutup buku ' + now + ' dan mulai ' + next + ' dari Rp 0?',
      meta: ['Saldo, uang masuk & uang keluar mulai dari 0'],
      desc: 'Tidak ada yang dihapus. Semua transaksi & catatan yang sudah ada disimpan sebagai arsip buku ' + now +
        '. Transaksi & catatan baru masuk buku ' + next + '.',
      confirm: 'Tutup buku',
      needPin: true,   // tutup buku tetap pakai kode sandi
      action: function (pin) {
        return MH.api('api/kas.php?aksi=tutup_buku', { method: 'POST', body: { pin: pin }, timeout: 20000 });
      },
      done: function () {
        MH.toast('Buku ' + next + ' dimulai dari Rp 0');
        setTimeout(function () { location.reload(); }, 600);
      }
    });
  });
})();
