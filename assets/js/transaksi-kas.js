/* Bagian "Keluar Masuk" di halaman Laporan — transaksi per project dalam FOLDER.
   Tampilan awal  : kotak folder (satu per project, + "Tanpa project" paling depan bila ada isinya): jumlah catatan,
                    masuk / keluar / selisih, tanggal terakhir. Klik → folder dibuka.
   Folder dibuka  : tabel Tanggal · Nama · Customer · Vendor · Total · Type; tiap catatan manual punya dropdown
                    "pindah folder" (+ Folder baru…). Ganti nama / Hapus folder (isinya pindah ke "Tanpa project").
   Kotak Cari     : di tampilan awal menyaring folder (nama folder atau isinya); di dalam folder menyaring catatan.
   Data: api/kas.php?semua=1 (buku kas aktif) + projects (= folder). Folder: POST api/kas.php?aksi=folder|folder_ubah|folder_hapus,
   pindah catatan: ?aksi=project. Simpan / hapus / pindah → event mh:kas-changed (kartu & grafik Laporan ikut terbarui). */
(function () {
  'use strict';
  var body = document.getElementById('tx-kas-body'), search = document.getElementById('tx-search');
  var foldersBox = document.getElementById('tk-folders');
  if (!body || !foldersBox) return;
  var isiHead = document.getElementById('tk-isi-head'), isiTabel = document.getElementById('tk-isi-tabel');
  var rows = [], projects = [], stamp = null, esc = MH.esc;
  var buka = null;   // folder yang sedang dibuka: null = tampilan awal, '0' = Tanpa project, '12' = project id 12
  var BARU = 'baru';

  function nama(r) { return r.keterangan || r.kategori || r.no_invoice || '—'; }
  function namaProject(id) {
    for (var i = 0; i < projects.length; i++) if (projects[i].id === id) return projects[i].nama;
    return '';
  }
  function keyOf(r) { return r.project_id ? String(r.project_id) : '0'; }
  function namaFolder(key) { return key === '0' ? 'Tanpa project' : namaProject(+key) || 'Folder'; }
  function rp(n) { return 'Rp ' + MH.num(n); }
  function selisihHtml(n) { return '<span class="tk-net' + (n < 0 ? ' is-neg' : '') + '">' + (n < 0 ? '−' : '') + rp(Math.abs(n)) + '</span>'; }
  function cocok(r, q) {
    return (nama(r) + ' ' + (r.no_invoice || '') + ' ' + r.kategori + ' ' + (r.customer || '') + ' ' + (r.vendor || '')).toLowerCase().indexOf(q) !== -1;
  }
  function kabari() {
    try { localStorage.setItem('mh-kas-changed', String(Date.now())); } catch (er) {}   // Laporan di tab lain ikut terbarui
    document.dispatchEvent(new CustomEvent('mh:kas-changed'));                       // kartu & grafik Laporan di halaman ini
  }

  /** <option> folder: Tanpa project · daftar folder · + Folder baru… */
  function projectOptions(sel) {
    return '<option value="0"' + (!sel ? ' selected' : '') + '>Tanpa project</option>' +
      projects.map(function (p) { return '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.nama) + '</option>'; }).join('') +
      '<option value="' + BARU + '">+ Folder baru…</option>';
  }

  /** Ringkasan semua folder: { key: {key, nama, rows, masuk, keluar, akhir} } — folder kosong ikut */
  function ringkas() {
    var g = {};
    function folder(key) {
      return g[key] || (g[key] = { key: key, nama: namaFolder(key), rows: [], masuk: 0, keluar: 0, akhir: '' });
    }
    projects.forEach(function (p) { folder(String(p.id)); });
    rows.forEach(function (r) {
      var f = folder(keyOf(r));
      f.rows.push(r);
      if (r.jenis === 'masuk') f.masuk += r.nominal; else f.keluar += r.nominal;
      if (r.tanggal > f.akhir) f.akhir = r.tanggal;
    });
    return g;
  }

  /* ---------------- Tampilan awal: kotak folder ---------------- */
  function renderFolders() {
    var q = (search && search.value || '').trim().toLowerCase();
    var g = ringkas(), list = Object.keys(g).map(function (k) { return g[k]; });
    // Tanpa project hanya tampil bila ada isinya; lalu folder dengan catatan terbaru dulu, folder kosong di belakang
    list = list.filter(function (f) { return f.key !== '0' || f.rows.length; });
    list.sort(function (a, b) {
      if (a.key === '0') return -1;
      if (b.key === '0') return 1;
      return a.akhir < b.akhir ? 1 : a.akhir > b.akhir ? -1 : a.nama.localeCompare(b.nama);
    });
    if (q) list = list.filter(function (f) {
      f.hit = f.rows.filter(function (r) { return cocok(r, q); }).length;
      return f.nama.toLowerCase().indexOf(q) !== -1 || f.hit;
    });
    if (!list.length) {
      foldersBox.innerHTML = '<p class="tx-kas__empty">' + (q ? 'Tidak ada folder atau transaksi yang cocok.' : 'Belum ada transaksi. Buat folder project lalu catat transaksinya.') + '</p>';
      return;
    }
    foldersBox.innerHTML = '<ul class="tk-grid">' + list.map(function (f) {
      var tanpa = f.key === '0', n = f.rows.length;
      var meta = n ? n + ' catatan' + (f.akhir ? ' · terakhir ' + MH.date(f.akhir) : '') : 'Folder kosong';
      if (q && f.hit) meta = f.hit + ' cocok dari ' + n + ' catatan';
      return '<li><button type="button" class="tk-fold' + (tanpa ? ' is-none' : '') + (n ? '' : ' is-empty') + '" data-open="' + f.key + '">' +
        '<span class="tk-fold__top"><i class="' + (tanpa ? 'ri-folder-unknow-line' : 'ri-folder-3-fill') + '" aria-hidden="true"></i>' +
        '<span class="tk-fold__name">' + esc(f.nama) + '</span></span>' +
        '<span class="tk-fold__meta num">' + esc(meta) + (tanpa ? ' · perlu dipilihkan folder' : '') + '</span>' +
        '<span class="tk-fold__sum num"><span class="is-in">Masuk ' + rp(f.masuk) + '</span><span class="is-out">Keluar ' + rp(f.keluar) + '</span></span>' +
        '<span class="tk-fold__net num">Selisih ' + selisihHtml(f.masuk - f.keluar) + '</span>' +
        '</button></li>';
    }).join('') + '</ul>';
  }

  /* ---------------- Folder dibuka: tabel isi ---------------- */
  function barisHtml(r) {
    var masuk = r.jenis === 'masuk', manual = r.sumber === 'manual';
    // tx-kas__sub: baris kecil Tanggal · Customer · Vendor — hanya tampil di HP (kolomnya disembunyikan di sana)
    var sub = [MH.date(r.tanggal), r.customer, r.vendor].filter(Boolean).map(esc).join(' · ');
    var pilih = manual
      ? '<label class="tk-proj"><span class="sr-only">Pindah folder untuk ' + esc(nama(r)) + '</span>' +
        '<select class="input ab-select--sm" data-proj-kas="' + r.id + '">' + projectOptions(r.project_id) + '</select></label>'
      : '';
    return '<tr><td class="num tx-kas__tgl">' + esc(MH.date(r.tanggal)) + '</td>' +
      '<td class="tx-kas__nama"><span class="tx-kas__name">' + esc(nama(r)) + '</span><span class="tx-kas__sub num">' + sub + '</span>' + pilih + '</td>' +
      '<td>' + (r.customer ? esc(r.customer) : '<span class="tx-kas__dash">—</span>') + '</td>' +
      '<td>' + (r.vendor ? esc(r.vendor) : '<span class="tx-kas__dash">—</span>') + '</td>' +
      '<td class="r num">' + rp(r.nominal) + '</td>' +
      '<td><span class="tx-kas__type ' + (masuk ? 'is-in' : 'is-out') + '">' +
      '<i class="' + (masuk ? 'ri-arrow-left-down-line' : 'ri-arrow-right-up-line') + '" aria-hidden="true"></i>' +
      (masuk ? 'Pemasukan' : 'Pengeluaran') + '</span></td>' +
      // Hapus hanya untuk catatan manual; baris otomatis (dari Transaksi Customer / Biaya Tetap) dihapus di sumbernya
      '<td class="tx-kas__aksi">' + (manual
        ? '<button type="button" class="btn-icon" data-del-kas="' + r.id + '" aria-label="Hapus ' + esc(nama(r)) + '">' + MH.icon('trash') + '</button>'
        : '') + '</td></tr>';
  }

  /** Persen 1 desimal gaya Indonesia (12,5%) */
  function pct(n) { return (Math.round(n * 10) / 10).toLocaleString('id-ID') + '%'; }
  /**
   * Persentase uang di dalam folder:
   *   bar  = porsi pemasukan vs pengeluaran dari total uang yang bergerak (masuk + keluar = 100%)
   *   teks = pengeluaran sebagai % dari pemasukan (biaya project) · margin = selisih ÷ pemasukan
   */
  function persenHtml(masuk, keluar) {
    var total = masuk + keluar;
    if (!total) return '<div class="tk-pct is-empty">Belum ada uang masuk atau keluar di folder ini.</div>';
    var pIn = masuk * 100 / total, pOut = 100 - pIn;
    var biaya = masuk ? pct(keluar * 100 / masuk) + ' dari pemasukan' : 'belum ada pemasukan';
    var margin = masuk ? (masuk - keluar) * 100 / masuk : null;
    return '<div class="tk-pct">' +
      '<div class="tk-pct__bar" role="img" aria-label="Pemasukan ' + pct(pIn) + ', pengeluaran ' + pct(pOut) + '">' +
        (pIn ? '<i class="is-in" style="width:' + pIn.toFixed(2) + '%"></i>' : '') +
        (pOut ? '<i class="is-out" style="width:' + pOut.toFixed(2) + '%"></i>' : '') + '</div>' +
      '<div class="tk-pct__legend num">' +
        '<span class="is-in"><b>' + pct(pIn) + '</b> Pemasukan</span>' +
        '<span class="is-out"><b>' + pct(pOut) + '</b> Pengeluaran</span>' +
        '<span>Pengeluaran = <b>' + biaya + '</b></span>' +
        (margin === null ? '' : '<span>Margin <b class="tk-net' + (margin < 0 ? ' is-neg' : '') + '">' + pct(margin) + '</b></span>') +
      '</div></div>';
  }

  function renderIsi() {
    var q = (search && search.value || '').trim().toLowerCase();
    var f = ringkas()[buka] || { key: buka, nama: namaFolder(buka), rows: [], masuk: 0, keluar: 0 };
    var tanpa = buka === '0';
    document.getElementById('tk-isi-nama').textContent = f.nama;
    document.getElementById('tk-isi-acts').hidden = tanpa;   // "Tanpa project" bukan folder sungguhan
    document.getElementById('tk-isi-sum').innerHTML =
      '<span>' + f.rows.length + ' catatan</span><span class="is-in">Masuk ' + rp(f.masuk) + '</span>' +
      '<span class="is-out">Keluar ' + rp(f.keluar) + '</span><span>Selisih ' + selisihHtml(f.masuk - f.keluar) + '</span>' +
      persenHtml(f.masuk, f.keluar);
    var list = q ? f.rows.filter(function (r) { return cocok(r, q); }) : f.rows;
    body.innerHTML = list.length ? list.map(barisHtml).join('') :
      '<tr><td colspan="7" class="tx-kas__empty">' + (q ? 'Tidak ada yang cocok dengan pencarian.' :
        tanpa ? 'Semua transaksi sudah masuk folder.' : 'Folder ini masih kosong. Pindahkan transaksi ke sini lewat pilihan folder di tiap baris, atau klik Transaksi Baru.') + '</td></tr>';
  }

  function render() {
    // Folder yang dibuka sudah tidak ada (dihapus admin lain / Tanpa project kosong) → kembali ke tampilan awal
    if (buka && buka !== '0' && !namaProject(+buka)) buka = null;
    foldersBox.hidden = !!buka;
    isiHead.hidden = isiTabel.hidden = !buka;
    if (buka) renderIsi(); else renderFolders();
  }
  function bukaFolder(key) {
    buka = key;
    if (search) search.value = '';
    render();
    document.getElementById('tx-kas-title').scrollIntoView({ block: 'nearest' });
  }

  function load() {
    MH.api('api/kas.php?semua=1', { timeout: 20000 }).then(function (d) {
      stamp = d.stamp;
      projects = d.projects || [];
      rows = (d.items || []).slice().reverse();   // API: terlama dulu → tampil terbaru dulu
      render();
      isiPilihanForm();
    }, function (err) {
      foldersBox.hidden = false;
      foldersBox.innerHTML = '<p class="tx-kas__empty">Gagal memuat: ' + esc(err.message) + '</p>';
    });
  }

  if (search) search.addEventListener('input', MH.debounce(render, 150));
  foldersBox.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]');
    if (b) bukaFolder(b.getAttribute('data-open'));
  });
  document.getElementById('tk-back').addEventListener('click', function () { bukaFolder(null); });

  /* ---------------- Pindah folder per catatan ---------------- */
  function pindahProject(id, data) {
    return MH.api('api/kas.php?aksi=project', { method: 'POST', timeout: 20000, body: Object.assign({ id: id }, data) })
      .then(function (d) {
        projects = d.projects || projects;
        rows.forEach(function (r) { if (r.sumber === 'manual' && r.id === id) r.project_id = d.item ? d.item.project_id : null; });
        render();
        isiPilihanForm();
        kabari();
        return d;
      });
  }
  body.addEventListener('change', function (e) {
    var s = e.target.closest('[data-proj-kas]');
    if (!s) return;
    var id = +s.getAttribute('data-proj-kas');
    if (s.value === BARU) { bukaFolderDialog('pindah', id); return; }
    pindahProject(id, { project_id: +s.value }).then(function (d) {
      MH.toast(d.item && d.item.project_id ? 'Dipindah ke folder ' + namaProject(d.item.project_id) : 'Dipindah ke Tanpa project');
    }, function (err) { MH.toast(err.message); render(); });
  });

  /* ---------------- Pop-up folder: baru · ganti nama · baru dari baris (langsung pindah) ---------------- */
  var tp = document.getElementById('tp-modal'), tpForm = document.getElementById('tp-form'), tpErr = document.getElementById('tp-error'),
      tpSave = document.getElementById('tp-save'), tpMode = null, tpId = 0;
  function bukaFolderDialog(mode, id) {
    tpMode = mode; tpId = id || 0;
    tpForm.reset();
    tpErr.hidden = true;
    var r = mode === 'pindah' ? rows.filter(function (x) { return x.sumber === 'manual' && x.id === id; })[0] : null;
    document.getElementById('tp-title').textContent = mode === 'ubah' ? 'Ganti nama folder' : 'Folder baru';
    document.getElementById('tp-for').textContent = r ? 'Transaksi ' + nama(r) + ' · ' + rp(r.nominal) + ' langsung masuk folder ini.' : '';
    document.getElementById('tp-for').hidden = !r;
    if (mode === 'ubah') tpForm.elements.nama.value = namaFolder(buka);
    MH.openModal(tp);
    setTimeout(function () { tpForm.elements.nama.focus(); tpForm.elements.nama.select(); }, 50);
  }
  function tpError(msg) { tpErr.innerHTML = MH.errorHtml(msg); tpErr.hidden = false; tpForm.elements.nama.focus(); }
  // Ditutup tanpa simpan dari dropdown baris → dropdown kembali ke folder semula
  tp.addEventListener('close', function () { if (tpMode === 'pindah') render(); tpMode = null; });
  tpForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var n = tpForm.elements.nama.value.trim(), mode = tpMode;
    if (!n) return tpError('Nama folder wajib diisi.');
    tpSave.disabled = true; tpSave.classList.add('is-loading');
    var job = mode === 'pindah'
      ? pindahProject(tpId, { project_baru: n }).then(function (d) { return 'Dipindah ke folder ' + (d.item ? namaProject(d.item.project_id) : n); })
      : MH.api('api/kas.php?aksi=' + (mode === 'ubah' ? 'folder_ubah' : 'folder'), { method: 'POST', timeout: 20000, body: { id: +buka || 0, nama: n } })
        .then(function (d) {
          projects = d.projects || projects;
          isiPilihanForm();
          kabari();
          if (mode === 'baru') { buka = String(d.id); }   // folder baru langsung dibuka
          render();
          return mode === 'ubah' ? 'Nama folder diganti' : 'Folder ' + n + ' dibuat';
        });
    job.then(function (msg) { tpMode = null; MH.closeModal(tp); MH.toast(msg); }, function (err) { tpError(err.message); })
      .then(function () { tpSave.disabled = false; tpSave.classList.remove('is-loading'); });
  });
  document.getElementById('tk-folder-new').addEventListener('click', function () { bukaFolderDialog('baru'); });
  document.getElementById('tk-folder-ubah').addEventListener('click', function () { if (buka && buka !== '0') bukaFolderDialog('ubah'); });
  document.getElementById('tk-folder-hapus').addEventListener('click', function () {
    if (!buka || buka === '0') return;
    var f = ringkas()[buka], id = +buka, n = f ? f.rows.length : 0;
    MH.confirmDelete({
      window: 'Hapus Folder',
      name: 'folder ' + namaFolder(buka),
      meta: [n + ' catatan'],
      desc: n ? 'Transaksi di dalamnya TIDAK ikut terhapus — semuanya pindah ke "Tanpa project".' : 'Folder ini kosong.',
      toast: 'Folder dihapus',
      action: function () { return MH.api('api/kas.php?aksi=folder_hapus', { method: 'POST', body: { id: id }, timeout: 20000 }); },
      done: function () { buka = null; kabari(); load(); }
    });
  });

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
      meta: [MH.date(r.tanggal), r.customer || '', (r.jenis === 'masuk' ? 'Pemasukan ' : 'Pengeluaran ') + rp(r.nominal)],
      desc: 'Transaksi ini akan dihapus dari buku kas dan saldo dihitung ulang.',
      toast: 'Transaksi dihapus',
      action: function (pin) { return MH.api('api/kas.php?id=' + id, { method: 'DELETE', body: { pin: pin }, timeout: 20000 }); },
      done: function () { kabari(); load(); }
    });
  });

  function cek() {
    if (document.hidden || stamp === null) return;
    MH.api('api/kas.php?stamp=1', { timeout: 10000 }).then(function (d) { if (d.stamp !== stamp) load(); }, function () {});
  }
  setInterval(cek, 20000);
  document.addEventListener('visibilitychange', cek);
  // Laporan / tab lain menyimpan catatan kas → muat ulang langsung
  window.addEventListener('storage', function (e) { if (e.key === 'mh-kas-changed') load(); });

  /* ---------------- Transaksi Baru = catat uang masuk / keluar (+ folder; di dalam folder → folder itu) ---------------- */
  var modal = document.getElementById('tk-modal');
  var form = modal && document.getElementById('tk-form'), errBox = document.getElementById('tk-error'), saveBtn = document.getElementById('tk-save');
  var projSel = document.getElementById('tk-proj'), projBaru = document.getElementById('tk-proj-baru');
  var jenis = 'masuk';

  function isiPilihanForm() {
    if (!projSel) return;
    var v = projSel.value;
    projSel.innerHTML = projectOptions(0);
    if (v && projSel.querySelector('option[value="' + v + '"]')) projSel.value = v;
  }

  load();
  if (!modal) return;
  MH.moneyInput(form.elements.nominal);

  // Customer & Vendor (opsional): diketik bebas — TIDAK ditautkan ke data Customer (disimpan sebagai teks di kas)
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function setJenis(j) {
    jenis = j;
    form.querySelectorAll('[data-jenis]').forEach(function (b) {
      var on = b.getAttribute('data-jenis') === j;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    modal.classList.toggle('is-keluar', j === 'keluar');   // Pengeluaran → latar merah (beda dengan Pemasukan)
    // Pengeluaran → label "Nama pengeluaran transaksi"; Pemasukan → "Nama event"
    document.getElementById('tk-ket-label').textContent = j === 'keluar' ? 'Nama pengeluaran transaksi' : 'Nama event';
    form.elements.keterangan.placeholder = j === 'keluar' ? 'Mis. Bensin, sewa lighting, makan crew' : 'Mis. Wedding Rani & Dafa';
    document.getElementById('tk-cust-field').hidden = j === 'keluar';   // Nama customer hanya untuk Pemasukan
  }
  function error(msg, input) {
    errBox.innerHTML = MH.errorHtml(msg);
    errBox.hidden = false;
    if (input) { input.classList.add('is-invalid'); input.focus(); }
  }
  // "+ Folder baru…" → kotak nama folder muncul di bawah pilihan
  projSel.addEventListener('change', function () {
    projBaru.hidden = projSel.value !== BARU;
    if (!projBaru.hidden) projBaru.focus();
  });

  document.getElementById('tx-new').addEventListener('click', function () {
    form.reset();
    errBox.hidden = true;
    form.querySelectorAll('.is-invalid').forEach(function (el) { el.classList.remove('is-invalid'); });
    setJenis('masuk');
    isiPilihanForm();
    projSel.value = buka && buka !== '0' ? buka : '0';   // sedang di dalam folder → transaksi masuk folder itu
    projBaru.hidden = true;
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
    var baru = projSel.value === BARU ? projBaru.value.trim() : '';
    if (!ket) return error(jenis === 'keluar' ? 'Nama pengeluaran transaksi wajib diisi.' : 'Nama event wajib diisi.', f.keterangan);
    if (projSel.value === BARU && !baru) return error('Nama folder baru wajib diisi.', projBaru);
    if (!(nominal > 0)) return error('Total harus lebih dari Rp 0.', f.nominal);
    if (!f.tanggal.value) return error('Tanggal wajib diisi.', f.tanggal);
    saveBtn.disabled = true; saveBtn.classList.add('is-loading');
    MH.api('api/kas.php', { method: 'POST', timeout: 20000,
      body: { jenis: jenis, keterangan: ket, nominal: nominal, tanggal: f.tanggal.value, kategori: 'Lain-lain',   // pilihan Kategori dihapus dari form → otomatis "Lain-lain"
              customer_nama: jenis === 'keluar' ? '' : f.customer_nama.value.trim(),
              project_id: baru ? 0 : +projSel.value || 0, project_baru: baru } })
      .then(function () {
        MH.closeModal(modal);
        MH.toast((jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran') + ' tersimpan');
        kabari();
        load();
      }, function (err) { error(err.message); })
      .then(function () { saveBtn.disabled = false; saveBtn.classList.remove('is-loading'); });
  });
})();
