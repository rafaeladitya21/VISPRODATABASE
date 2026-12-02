/* Transaksi › Runway — set up saldo awal kas + ringkasan runway saat ini.
   Saldo awal = catatan kas manual (masuk, "Lain-lain", keterangan "Saldo awal kas"); sudah ada → diubah (PUT).
   Runway = saldo kas sampai hari ini ÷ rata-rata pengeluaran 3 bulan terakhir (sama dengan Laporan). */
(function () {
  'use strict';
  var form = document.getElementById('rw-form');
  if (!form) return;
  var KET = 'Saldo awal kas';
  var errBox = document.getElementById('rw-error'), saveBtn = document.getElementById('rw-save');
  var awal = null;   // catatan saldo awal yang sudah ada (buku aktif)
  MH.moneyInput(form.elements.nominal);

  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  function render(d) {
    var R = MH.runway(d.harian);   // rumus yang sama dengan kartu Runway kas di Laporan (app.js)
    document.getElementById('rw-saldo').textContent = (R.saldo < 0 ? '− ' : '') + 'Rp ' + MH.num(Math.abs(R.saldo));
    document.getElementById('rw-burn').textContent = 'Rp ' + MH.num(Math.round(R.burn));
    document.getElementById('rw-bulan').textContent = R.kosong ? '–' : R.angka;   // belum ada data → strip (Laporan: "Belum ada data kas")
    var badge = document.getElementById('rw-badge'), card = document.querySelector('.rw-now');
    badge.hidden = R.kosong;
    badge.textContent = R.label;
    card.className = 'card rw-now lk-rw' + (R.kosong ? '' : ' is-' + R.status);

    awal = (d.items || []).filter(function (r) { return r.sumber === 'manual' && r.jenis === 'masuk' && r.keterangan === KET; }).pop() || null;
    document.getElementById('rw-awal-now').textContent = awal ? 'Rp ' + MH.num(awal.nominal) + ' · ' + MH.date(awal.tanggal) : 'Belum diisi';
    document.getElementById('rw-save-txt').textContent = awal ? 'Perbarui saldo awal' : 'Simpan saldo awal';
  }

  function load(isiForm) {
    MH.api('api/kas.php?semua=1', { timeout: 20000 }).then(function (d) {
      render(d);
      if (isiForm) {
        MH.setMoney(form.elements.nominal, awal ? awal.nominal : 0);
        form.elements.tanggal.value = awal ? awal.tanggal : iso(new Date());
        form.elements.tanggal.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, function (err) {
      errBox.innerHTML = MH.errorHtml('Gagal memuat data kas: ' + err.message);
      errBox.hidden = false;
    });
  }

  form.addEventListener('input', function (e) { e.target.classList.remove('is-invalid'); errBox.hidden = true; });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements, nominal = MH.parseRupiah(f.nominal.value);
    if (!(nominal > 0)) { errBox.innerHTML = MH.errorHtml('Saldo awal harus lebih dari Rp 0.'); errBox.hidden = false; f.nominal.classList.add('is-invalid'); return; }
    if (!f.tanggal.value) { errBox.innerHTML = MH.errorHtml('Tanggal wajib diisi.'); errBox.hidden = false; return; }
    var body = { jenis: 'masuk', kategori: 'Lain-lain', keterangan: KET, nominal: nominal, tanggal: f.tanggal.value };
    if (awal) body.id = awal.id;
    saveBtn.disabled = true; saveBtn.classList.add('is-loading');
    MH.api('api/kas.php', { method: awal ? 'PUT' : 'POST', body: body, timeout: 20000 }).then(function () {
      MH.toast(awal ? 'Saldo awal diperbarui' : 'Saldo awal tersimpan');
      try { localStorage.setItem('mh-kas-changed', String(Date.now())); } catch (e) {}   // Laporan di tab lain ikut terbarui
      load(false);
    }, function (err) {
      errBox.innerHTML = MH.errorHtml(err.message);
      errBox.hidden = false;
    }).then(function () { saveBtn.disabled = false; saveBtn.classList.remove('is-loading'); });
  });

  window.addEventListener('storage', function (e) { if (e.key === 'mh-kas-changed') load(false); });
  load(true);
})();
