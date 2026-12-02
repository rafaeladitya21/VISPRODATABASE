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
      return (nama(r) + ' ' + (r.no_invoice || '') + ' ' + r.kategori + ' ' + (r.customer || '') + ' ' + (r.vendor || '')).toLowerCase().indexOf(q) !== -1;
    }) : rows;
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="7" class="tx-kas__empty">' + (q ? 'Tidak ada yang cocok dengan pencarian.' : 'Belum ada pemasukan atau pengeluaran.') + '</td></tr>';
      return;
    }
    body.innerHTML = list.map(function (r) {
      var masuk = r.jenis === 'masuk';
      return '<tr><td class="num tx-kas__tgl">' + esc(MH.date(r.tanggal)) + '</td><td>' + esc(nama(r)) + '</td>' +
        '<td>' + (r.customer ? esc(r.customer) : '<span class="tx-kas__dash">—</span>') + '</td>' +
        '<td>' + (r.vendor ? esc(r.vendor) : '<span class="tx-kas__dash">—</span>') + '</td>' +
        '<td class="r num">Rp ' + MH.num(r.nominal) + '</td>' +
        '<td><span class="tx-kas__type ' + (masuk ? 'is-in' : 'is-out') + '">' +
        '<i class="' + (masuk ? 'ri-arrow-left-down-line' : 'ri-arrow-right-up-line') + '" aria-hidden="true"></i>' +
        (masuk ? 'Pemasukan' : 'Pengeluaran') + '</span></td>' +
        // Hapus hanya untuk catatan manual; baris otomatis (dari Transaksi Customer / Biaya Tetap) dihapus di sumbernya
        '<td class="tx-kas__aksi">' + (r.sumber === 'manual'
          ? '<button type="button" class="btn-icon" data-del-kas="' + r.id + '" aria-label="Hapus ' + esc(nama(r)) + '">' + MH.icon('trash') + '</button>'
          : '') + '</td></tr>';
    }).join('');
  }

  function load() {
    MH.api('api/kas.php?semua=1', { timeout: 20000 }).then(function (d) {
      stamp = d.stamp;
      rows = (d.items || []).slice().reverse();   // API: terlama dulu → tampil terbaru dulu
      render();
    }, function (err) {
      body.innerHTML = '<tr><td colspan="7" class="tx-kas__empty">Gagal memuat: ' + esc(err.message) + '</td></tr>';
    });
  }

  if (search) search.addEventListener('input', MH.debounce(render, 150));
  // Hapus catatan (soft delete di api/kas.php) — konfirmasi Ya / Tidak
  body.addEventListener('click', function (e) {
    var b = e.target.closest('[data-del-kas]');
    if (!b) return;
    var id = +b.getAttribute('data-del-kas');
    var r = rows.filter(function (x) { return x.sumber === 'manual' && x.id === id; })[0];
    if (!r) return;
    MH.confirmDelete({
      window: 'Hapus Transaksi',
      name: nama(r),
      meta: [MH.date(r.tanggal), r.customer || '', (r.jenis === 'masuk' ? 'Pemasukan ' : 'Pengeluaran ') + 'Rp ' + MH.num(r.nominal)],
      desc: 'Transaksi ini akan dihapus dari buku kas dan saldo dihitung ulang.',
      toast: 'Transaksi dihapus',
      action: function (pin) { return MH.api('api/kas.php?id=' + id, { method: 'DELETE', body: { pin: pin }, timeout: 20000 }); },
      done: function () {
        try { localStorage.setItem('mh-kas-changed', String(Date.now())); } catch (er) {}   // Laporan di tab lain ikut terbarui
        load();
      }
    });
  });
  // Editor transaksi ditutup → data mungkin berubah
  if (editor && window.MutationObserver) {
    new MutationObserver(function () { if (editor.hidden) load(); }).observe(editor, { attributes: true, attributeFilter: ['hidden'] });
  }
  function cek() {
    if (document.hidden || stamp === null) return;
    MH.api('api/kas.php?stamp=1', { timeout: 10000 }).then(function (d) { if (d.stamp !== stamp) load(); }, function () {});
  }
  setInterval(cek, 20000);
  document.addEventListener('visibilitychange', cek);
  // Laporan / Transaksi di tab lain menyimpan catatan kas → muat ulang langsung
  window.addEventListener('storage', function (e) { if (e.key === 'mh-kas-changed') load(); });
  load();

  /* ---- Mode kas (Admin tanpa "Input Transaksi Client", mis. Irfani): Transaksi Baru = catat uang masuk / keluar ---- */
  var modal = document.getElementById('tk-modal');
  if (!modal) return;
  var form = document.getElementById('tk-form'), errBox = document.getElementById('tk-error'), saveBtn = document.getElementById('tk-save');
  var jenis = 'masuk';
  MH.moneyInput(form.elements.nominal);

  // Customer (opsional): combobox dari api/customers.php; Vendor ikut terisi
  var customers = [], cust = null, custIn = document.getElementById('tk-cust'), vendorIn = document.getElementById('tk-vendor');
  MH.api('api/customers.php').then(function (d) { customers = d.items || []; }, function () {});
  function setCust(c) {
    cust = c;
    custIn.value = c ? c.name + ' (' + c.code + ')' : '';
    vendorIn.value = c ? (c.vendor || '') : '';
  }
  MH.combobox(custIn, {
    source: function () { return customers; },
    filter: function (c, q) { return (c.code + ' ' + c.name + ' ' + (c.vendor || '')).toLowerCase().indexOf(q) !== -1; },
    render: function (c) {
      return '<span class="combo__code num">' + esc(c.code) + '</span><span class="combo__name">' + esc(c.name) + '</span>' +
             '<span class="combo__meta">' + esc(c.vendor || '') + '</span>';
    },
    onSelect: function (c) { setCust(c); }
  });
  custIn.addEventListener('blur', function () {   // ketikan yang tidak dipilih → kembali ke pilihan (kosong = tanpa customer)
    setTimeout(function () { if (!custIn.value.trim()) setCust(null); else setCust(cust); }, 150);
  });
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function setJenis(j) {
    jenis = j;
    form.querySelectorAll('[data-jenis]').forEach(function (b) {
      var on = b.getAttribute('data-jenis') === j;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
  }
  function error(msg, input) {
    errBox.innerHTML = MH.errorHtml(msg);
    errBox.hidden = false;
    if (input) { input.classList.add('is-invalid'); input.focus(); }
  }

  document.getElementById('tx-new').addEventListener('click', function () {
    form.reset();
    errBox.hidden = true;
    form.querySelectorAll('.is-invalid').forEach(function (el) { el.classList.remove('is-invalid'); });
    setJenis('masuk');
    setCust(null);
    form.elements.tanggal.value = today();
    MH.openModal(modal);
    setTimeout(function () { form.elements.keterangan.focus(); }, 50);
  });
  form.querySelector('.tk-jenis').addEventListener('click', function (e) {
    var b = e.target.closest('[data-jenis]');
    if (b) setJenis(b.getAttribute('data-jenis'));
  });
  form.addEventListener('input', function (e) { e.target.classList.remove('is-invalid'); errBox.hidden = true; });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements, ket = f.keterangan.value.trim(), nominal = MH.parseRupiah(f.nominal.value);
    if (!ket) return error('Nama transaksi wajib diisi.', f.keterangan);
    if (!(nominal > 0)) return error('Total harus lebih dari Rp 0.', f.nominal);
    if (!f.tanggal.value) return error('Tanggal wajib diisi.', f.tanggal);
    saveBtn.disabled = true; saveBtn.classList.add('is-loading');
    MH.api('api/kas.php', { method: 'POST', timeout: 20000,
      body: { jenis: jenis, keterangan: ket, nominal: nominal, tanggal: f.tanggal.value, kategori: 'Lain-lain',   // pilihan Kategori dihapus dari form → otomatis "Lain-lain"
              customer_id: cust ? cust.id : null } })
      .then(function () {
        MH.closeModal(modal);
        MH.toast((jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran') + ' tersimpan');
        try { localStorage.setItem('mh-kas-changed', String(Date.now())); } catch (e) {}   // Laporan di tab lain ikut terbarui
        load();
      }, function (err) { error(err.message); })
      .then(function () { saveBtn.disabled = false; saveBtn.classList.remove('is-loading'); });
  });
})();
