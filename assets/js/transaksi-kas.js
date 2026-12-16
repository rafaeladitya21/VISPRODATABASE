/* Laporan › "Keluar Masuk per Project" — transaksi dikelompokkan dalam FOLDER (satu folder = satu project).
   Tampilan awal  : kotak folder — nama, jumlah transaksi, uang masuk / keluar, sisa + bar kecil.
                    "Belum dipilah" (transaksi tanpa folder) paling depan bila ada isinya.
   Folder dibuka  : 3 angka (Uang masuk · Uang keluar = X% dari uang masuk · Sisa = Y%) + bar merah/hijau,
                    tabel ringkas Tanggal · Nama transaksi · Jumlah (+ hijau / − merah).
                    Centang transaksi → "Pindahkan ke [folder]" (banyak sekaligus). Ganti nama / Hapus folder.
   Kotak Cari     : tampilan awal → menyaring folder (nama folder atau isinya); di dalam folder → menyaring transaksi.
   Folder yang dibuka disimpan di alamat (#folder=12) supaya tidak hilang saat halaman dimuat ulang.
   API: api/kas.php?semua=1 (+ projects = folder); ?aksi=project {ids, project_id|project_baru};
        ?aksi=folder | folder_ubah | folder_hapus. Setiap perubahan → event mh:kas-changed (kartu & grafik Laporan ikut). */
(function () {
  'use strict';
  var body = document.getElementById('tx-kas-body'), search = document.getElementById('tx-search');
  var foldersBox = document.getElementById('tk-folders'), isiBox = document.getElementById('tk-isi');
  if (!body || !foldersBox || !isiBox) return;
  var bulk = document.getElementById('tk-bulk'), bulkTo = document.getElementById('tk-bulk-to'), cekAll = document.getElementById('tk-cek-all');
  var rows = [], projects = [], stamp = null, esc = MH.esc;
  // folder yang sedang dibuka: null = tampilan awal, '0' = belum dipilah, '12' = folder (project) id 12
  var buka = (/[#&]folder=(\d+)/.exec(location.hash) || [])[1] || null;
  var dipilih = {};   // id transaksi yang dicentang
  var BARU = 'baru', TANPA = 'Belum dipilah';

  /* ---------------- Bantuan ---------------- */
  function nama(r) { return r.keterangan || r.kategori || r.no_invoice || '—'; }
  function namaProject(id) {
    for (var i = 0; i < projects.length; i++) if (projects[i].id === id) return projects[i].nama;
    return '';
  }
  function keyOf(r) { return r.project_id ? String(r.project_id) : '0'; }
  function namaFolder(key) { return key === '0' ? TANPA : namaProject(+key) || 'Folder'; }
  function rp(n) { return 'Rp ' + MH.num(n); }
  function pct(n) { return (Math.round(n * 10) / 10).toLocaleString('id-ID') + '%'; }
  function cari() { return (search && search.value || '').trim().toLowerCase(); }
  function cocok(r, q) {
    return (nama(r) + ' ' + (r.no_invoice || '') + ' ' + r.kategori + ' ' + (r.customer || '') + ' ' + (r.vendor || '')).toLowerCase().indexOf(q) !== -1;
  }
  function kabari() {
    try { localStorage.setItem('mh-kas-changed', String(Date.now())); } catch (er) {}   // Laporan di tab lain ikut terbarui
    document.dispatchEvent(new CustomEvent('mh:kas-changed'));                       // kartu & grafik Laporan di halaman ini
  }
  function folderOptions(sel, kecuali) {
    return (kecuali === '0' ? '' : '<option value="0"' + (sel === '0' ? ' selected' : '') + '>' + TANPA + ' (tanpa folder)</option>') +
      projects.filter(function (p) { return String(p.id) !== kecuali; })
        .map(function (p) { return '<option value="' + p.id + '"' + (String(p.id) === sel ? ' selected' : '') + '>' + esc(p.nama) + '</option>'; }).join('') +
      '<option value="' + BARU + '">+ Folder baru…</option>';
  }

  /** Semua folder + isinya: { key: {key, nama, rows, masuk, keluar, akhir} } — folder kosong ikut */
  function ringkas() {
    var g = {};
    function folder(key) { return g[key] || (g[key] = { key: key, nama: namaFolder(key), rows: [], masuk: 0, keluar: 0, akhir: '' }); }
    projects.forEach(function (p) { folder(String(p.id)); });
    rows.forEach(function (r) {
      var f = folder(keyOf(r));
      f.rows.push(r);
      if (r.jenis === 'masuk') f.masuk += r.nominal; else f.keluar += r.nominal;
      if (r.tanggal > f.akhir) f.akhir = r.tanggal;
    });
    return g;
  }

  /**
   * Satu cara membaca persen: dari uang masuk (100%), berapa persen terpakai (keluar) dan berapa persen sisa.
   * → { pakai: % keluar dari masuk, sisa: % sisa (bisa negatif), lebih: keluar > masuk }
   */
  function porsi(masuk, keluar) {
    if (!masuk) return { pakai: null, sisa: null, lebih: keluar > 0 };
    var pakai = keluar * 100 / masuk;
    return { pakai: pakai, sisa: 100 - pakai, lebih: keluar > masuk };
  }
  function barHtml(masuk, keluar, besar) {
    var p = porsi(masuk, keluar);
    if (!masuk && !keluar) return '<div class="tk-bar is-empty"' + (besar ? '' : ' aria-hidden="true"') + '></div>';
    var merah = p.pakai === null || p.lebih ? 100 : p.pakai;
    var label = p.pakai === null ? 'Belum ada uang masuk' : 'Terpakai ' + pct(p.pakai) + ' dari uang masuk';
    return '<div class="tk-bar' + (besar ? ' tk-bar--big' : '') + '" role="img" aria-label="' + label + '">' +
      (merah ? '<i class="is-out" style="width:' + merah.toFixed(2) + '%"></i>' : '') +
      (merah < 100 ? '<i class="is-in" style="width:' + (100 - merah).toFixed(2) + '%"></i>' : '') + '</div>';
  }

  /* ---------------- Tampilan awal: kotak folder ---------------- */
  function renderFolders() {
    var q = cari(), g = ringkas();
    var list = Object.keys(g).map(function (k) { return g[k]; })
      .filter(function (f) { return f.key !== '0' || f.rows.length; });
    // Belum dipilah paling depan, lalu folder dengan transaksi terbaru, folder kosong di belakang
    list.sort(function (a, b) {
      if (a.key === '0') return -1;
      if (b.key === '0') return 1;
      return a.akhir < b.akhir ? 1 : a.akhir > b.akhir ? -1 : a.nama.localeCompare(b.nama);
    });
    if (q) list = list.filter(function (f) {
      f.hit = f.rows.filter(function (r) { return cocok(r, q); }).length;
      return f.nama.toLowerCase().indexOf(q) !== -1 || f.hit;
    });
    document.getElementById('tk-box-sub').textContent = 'Setiap project punya folder sendiri. Klik folder untuk melihat transaksinya.';
    if (!list.length) {
      foldersBox.innerHTML = '<p class="tk-empty">' + (q ? 'Tidak ada folder atau transaksi yang cocok.' :
        'Belum ada transaksi. Klik <b>Folder Baru</b> untuk membuat folder project, lalu <b>Transaksi Baru</b>.') + '</p>';
      return;
    }
    foldersBox.innerHTML = '<ul class="tk-grid">' + list.map(function (f) {
      var tanpa = f.key === '0', n = f.rows.length, sisa = f.masuk - f.keluar, p = porsi(f.masuk, f.keluar);
      var jml = q && f.hit ? f.hit + ' cocok' : n ? n + ' transaksi' : 'Masih kosong';
      return '<li><button type="button" class="tk-fold' + (tanpa ? ' is-none' : '') + (n ? '' : ' is-empty') + '" data-open="' + f.key + '">' +
        '<span class="tk-fold__top"><i class="' + (tanpa ? 'ri-inbox-unarchive-line' : 'ri-folder-3-fill') + '" aria-hidden="true"></i>' +
          '<span class="tk-fold__name">' + esc(f.nama) + '</span><span class="tk-fold__n num">' + jml + '</span></span>' +
        (tanpa ? '<span class="tk-fold__note">Transaksi ini belum masuk folder project mana pun. Buka untuk memilahnya.</span>' : '') +
        (n ? '<span class="tk-fold__rows num"><span>Masuk</span><b class="is-in">' + rp(f.masuk) + '</b>' +
             '<span>Keluar</span><b class="is-out">' + rp(f.keluar) + '</b></span>' +
             barHtml(f.masuk, f.keluar) +
             '<span class="tk-fold__sisa num">Sisa <b class="' + (sisa < 0 ? 'is-neg' : '') + '">' + (sisa < 0 ? '−' : '') + rp(Math.abs(sisa)) + '</b>' +
               (p.sisa === null ? '' : ' <small>(' + pct(p.sisa) + ')</small>') + '</span>'
           : '') +
        '</button></li>';
    }).join('') + '</ul>';
  }

  /* ---------------- Folder dibuka ---------------- */
  function statsHtml(f) {
    var p = porsi(f.masuk, f.keluar), sisa = f.masuk - f.keluar;
    var subKeluar = p.pakai === null ? (f.keluar ? 'belum ada uang masuk' : '—') : pct(p.pakai) + ' dari uang masuk';
    var subSisa = p.sisa === null ? '—' : p.lebih ? 'rugi ' + pct(-p.sisa) + ' dari uang masuk' : pct(p.sisa) + ' dari uang masuk';
    return '<div class="tk-stat"><span>Uang masuk</span><strong class="num is-in">' + rp(f.masuk) + '</strong><small>' + f.rows.filter(function (r) { return r.jenis === 'masuk'; }).length + ' transaksi</small></div>' +
      '<div class="tk-stat"><span>Uang keluar</span><strong class="num is-out">' + rp(f.keluar) + '</strong><small class="num">' + subKeluar + '</small></div>' +
      '<div class="tk-stat tk-stat--sisa' + (sisa < 0 ? ' is-neg' : '') + '"><span>' + (sisa < 0 ? 'Rugi' : 'Sisa (untung)') + '</span>' +
        '<strong class="num">' + (sisa < 0 ? '−' : '') + rp(Math.abs(sisa)) + '</strong><small class="num">' + subSisa + '</small></div>' +
      (f.masuk || f.keluar ? '<div class="tk-stats__bar">' + barHtml(f.masuk, f.keluar, true) +
        '<div class="tk-legend num"><span><i class="is-out"></i>Terpakai' + (p.pakai === null ? '' : ' ' + pct(Math.min(p.pakai, 100))) + '</span>' +
        (p.sisa > 0 ? '<span><i class="is-in"></i>Sisa ' + pct(p.sisa) + '</span>' : '') + '</div></div>' : '');
  }

  function barisHtml(r) {
    var masuk = r.jenis === 'masuk', manual = r.sumber === 'manual', on = !!dipilih[r.id];
    var sub = [r.customer ? (masuk ? 'dari ' : 'ke ') + r.customer : '', r.vendor || '', !manual ? 'otomatis' : ''].filter(Boolean).map(esc).join(' · ');
    return '<tr class="' + (on ? 'is-sel' : '') + '">' +
      '<td class="tk-cek">' + (manual ? '<input type="checkbox" data-cek="' + r.id + '"' + (on ? ' checked' : '') + ' aria-label="Pilih ' + esc(nama(r)) + '">' : '') + '</td>' +
      '<td class="tk-tgl num">' + esc(MH.date(r.tanggal)) + '</td>' +
      '<td class="tk-nama"><span>' + esc(nama(r)) + '</span>' + (sub ? '<small>' + sub + '</small>' : '') +
        '<small class="tk-tgl-hp num">' + esc(MH.date(r.tanggal)) + '</small></td>' +
      '<td class="r tk-jml num ' + (masuk ? 'is-in' : 'is-out') + '">' + (masuk ? '+' : '−') + ' ' + rp(r.nominal) + '</td>' +
      '<td class="tk-aksi">' + (manual ? '<button type="button" class="btn-icon" data-del-kas="' + r.id + '" aria-label="Hapus ' + esc(nama(r)) + '">' + MH.icon('trash') + '</button>' : '') + '</td></tr>';
  }

  function renderIsi() {
    var q = cari(), tanpa = buka === '0';
    var f = ringkas()[buka] || { key: buka, nama: namaFolder(buka), rows: [], masuk: 0, keluar: 0 };
    document.getElementById('tk-isi-nama').textContent = f.nama;
    document.getElementById('tk-isi-ikon').className = tanpa ? 'ri-inbox-unarchive-line' : 'ri-folder-3-fill';
    document.getElementById('tk-isi-acts').hidden = tanpa;   // "Belum dipilah" bukan folder sungguhan
    document.getElementById('tk-box-sub').textContent = tanpa
      ? 'Centang transaksi lalu pilih folder project tujuannya.'
      : 'Isi folder project ' + f.nama + '.';
    document.getElementById('tk-stats').innerHTML = statsHtml(f);
    var list = q ? f.rows.filter(function (r) { return cocok(r, q); }) : f.rows;
    body.innerHTML = list.length ? list.map(barisHtml).join('') :
      '<tr><td colspan="5" class="tk-empty">' + (q ? 'Tidak ada transaksi yang cocok.' :
        tanpa ? 'Semua transaksi sudah masuk folder project.' : 'Folder ini masih kosong. Klik Transaksi Baru, atau pindahkan transaksi dari "' + TANPA + '".') + '</td></tr>';
    var bisa = list.filter(function (r) { return r.sumber === 'manual'; });
    cekAll.disabled = !bisa.length;
    cekAll.checked = bisa.length > 0 && bisa.every(function (r) { return dipilih[r.id]; });
    document.getElementById('tk-hint').textContent = list.length && bisa.length
      ? 'Tip: centang beberapa transaksi untuk memindahkannya ke folder lain sekaligus.' : '';
    renderBulk();
  }
  function renderBulk() {
    var ids = Object.keys(dipilih);
    bulk.hidden = !ids.length;
    if (!ids.length) return;
    document.getElementById('tk-bulk-n').textContent = ids.length + ' transaksi dipilih';
    var v = bulkTo.value;
    bulkTo.innerHTML = '<option value="" disabled' + (v ? '' : ' selected') + '>Pilih folder…</option>' + folderOptions(v, buka);
    if (v && bulkTo.querySelector('option[value="' + v + '"]')) bulkTo.value = v;
  }

  function render() {
    // Folder yang dibuka sudah tidak ada (dihapus admin lain) → kembali ke tampilan awal
    if (buka && buka !== '0' && !namaProject(+buka)) buka = null;
    foldersBox.hidden = !!buka;
    isiBox.hidden = !buka;
    if (buka) renderIsi(); else renderFolders();
  }
  function bukaFolder(key) {
    buka = key;
    dipilih = {};
    try { history.replaceState(null, '', key === null ? location.pathname + location.search : '#folder=' + key); } catch (er) {}
    if (search) search.value = '';
    render();
    document.getElementById('tx-kas-title').scrollIntoView({ block: 'nearest' });
  }

  function load() {
    MH.api('api/kas.php?semua=1', { timeout: 20000 }).then(function (d) {
      stamp = d.stamp;
      projects = d.projects || [];
      rows = (d.items || []).slice().reverse();   // API: terlama dulu → tampil terbaru dulu
      // centang yang transaksinya sudah tidak ada dibuang
      var ada = {};
      rows.forEach(function (r) { if (r.sumber === 'manual') ada[r.id] = 1; });
      Object.keys(dipilih).forEach(function (id) { if (!ada[id]) delete dipilih[id]; });
      render();
      isiPilihanForm();
    }, function (err) {
      foldersBox.hidden = false; isiBox.hidden = true;
      foldersBox.innerHTML = '<p class="tk-empty">Gagal memuat: ' + esc(err.message) + '</p>';
    });
  }

  if (search) search.addEventListener('input', MH.debounce(render, 150));
  foldersBox.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]');
    if (b) bukaFolder(b.getAttribute('data-open'));
  });
  document.getElementById('tk-back').addEventListener('click', function () { bukaFolder(null); });

  /* ---------------- Centang & pindahkan ke folder ---------------- */
  body.addEventListener('change', function (e) {
    var c = e.target.closest('[data-cek]');
    if (!c) return;
    if (c.checked) dipilih[c.getAttribute('data-cek')] = 1; else delete dipilih[c.getAttribute('data-cek')];
    renderIsi();
  });
  cekAll.addEventListener('change', function () {
    var q = cari(), f = ringkas()[buka];
    (f ? f.rows : []).forEach(function (r) {
      if (r.sumber !== 'manual' || (q && !cocok(r, q))) return;
      if (cekAll.checked) dipilih[r.id] = 1; else delete dipilih[r.id];
    });
    renderIsi();
  });
  document.getElementById('tk-bulk-batal').addEventListener('click', function () { dipilih = {}; renderIsi(); });
  function pindahkan(data) {
    var ids = Object.keys(dipilih).map(Number);
    return MH.api('api/kas.php?aksi=project', { method: 'POST', timeout: 20000, body: Object.assign({ ids: ids }, data) })
      .then(function (d) {
        projects = d.projects || projects;
        rows.forEach(function (r) { if (r.sumber === 'manual' && dipilih[r.id]) r.project_id = d.project_id || null; });
        dipilih = {};
        render();
        isiPilihanForm();
        kabari();
        return d.pindah + ' transaksi dipindah ke ' + (d.project_id ? 'folder ' + namaProject(d.project_id) : TANPA);
      });
  }
  bulkTo.addEventListener('change', function () { if (bulkTo.value === BARU) bukaFolderDialog('pindah'); });
  var goBtn = document.getElementById('tk-bulk-go');
  goBtn.addEventListener('click', function () {
    if (!bulkTo.value) { MH.toast('Pilih folder tujuan dulu.'); return; }
    if (bulkTo.value === BARU) { bukaFolderDialog('pindah'); return; }
    goBtn.disabled = true;
    pindahkan({ project_id: +bulkTo.value }).then(MH.toast, function (err) { MH.toast(err.message); })
      .then(function () { goBtn.disabled = false; });
  });

  /* ---------------- Pop-up folder: baru · ganti nama · baru lalu pindahkan yang dicentang ---------------- */
  var tp = document.getElementById('tp-modal'), tpForm = document.getElementById('tp-form'), tpErr = document.getElementById('tp-error'),
      tpSave = document.getElementById('tp-save'), tpMode = null;
  function bukaFolderDialog(mode) {
    tpMode = mode;
    tpForm.reset();
    tpErr.hidden = true;
    var n = Object.keys(dipilih).length, info = document.getElementById('tp-for');
    document.getElementById('tp-title').textContent = mode === 'ubah' ? 'Ganti nama folder' : 'Folder baru';
    info.textContent = mode === 'pindah' ? n + ' transaksi yang dicentang langsung masuk folder ini.' : '';
    info.hidden = mode !== 'pindah';
    if (mode === 'ubah') tpForm.elements.nama.value = namaFolder(buka);
    MH.openModal(tp);
    setTimeout(function () { tpForm.elements.nama.focus(); tpForm.elements.nama.select(); }, 50);
  }
  function tpError(msg) { tpErr.innerHTML = MH.errorHtml(msg); tpErr.hidden = false; tpForm.elements.nama.focus(); }
  // Ditutup tanpa simpan saat memilih "+ Folder baru…" → pilihan tujuan dikosongkan lagi
  tp.addEventListener('close', function () { if (tpMode === 'pindah') { bulkTo.value = ''; renderBulk(); } tpMode = null; });
  tpForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var n = tpForm.elements.nama.value.trim(), mode = tpMode;
    if (!n) return tpError('Nama folder wajib diisi.');
    tpSave.disabled = true; tpSave.classList.add('is-loading');
    var job = mode === 'pindah'
      ? pindahkan({ project_baru: n })
      : MH.api('api/kas.php?aksi=' + (mode === 'ubah' ? 'folder_ubah' : 'folder'), { method: 'POST', timeout: 20000, body: { id: +buka || 0, nama: n } })
        .then(function (d) {
          projects = d.projects || projects;
          isiPilihanForm();
          kabari();
          if (mode === 'baru') { tpMode = null; bukaFolder(String(d.id)); } else render();   // folder baru langsung dibuka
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
      meta: [n + ' transaksi'],
      desc: n ? 'Transaksinya TIDAK ikut terhapus — semuanya kembali ke "' + TANPA + '".' : 'Folder ini kosong.',
      toast: 'Folder dihapus',
      action: function () { return MH.api('api/kas.php?aksi=folder_hapus', { method: 'POST', body: { id: id }, timeout: 20000 }); },
      done: function () { bukaFolder(null); kabari(); load(); }
    });
  });

  // Hapus transaksi (soft delete di api/kas.php) — konfirmasi Ya / Tidak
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
      done: function () { delete dipilih[id]; kabari(); load(); }
    });
  });

  function cek() {
    if (document.hidden || stamp === null) return;
    MH.api('api/kas.php?stamp=1', { timeout: 10000 }).then(function (d) { if (d.stamp !== stamp) load(); }, function () {});
  }
  setInterval(cek, 20000);
  document.addEventListener('visibilitychange', cek);
  window.addEventListener('storage', function (e) { if (e.key === 'mh-kas-changed') load(); });

  /* ---------------- Transaksi Baru = catat uang masuk / keluar (di dalam folder → otomatis masuk folder itu) ---------------- */
  var modal = document.getElementById('tk-modal');
  var form = modal && document.getElementById('tk-form'), errBox = document.getElementById('tk-error'), saveBtn = document.getElementById('tk-save');
  var projSel = document.getElementById('tk-proj'), projBaru = document.getElementById('tk-proj-baru');
  var jenis = 'masuk';

  function isiPilihanForm() {
    if (!projSel) return;
    var v = projSel.value;
    projSel.innerHTML = folderOptions(v || '0');
    if (v && projSel.querySelector('option[value="' + v + '"]')) projSel.value = v;
  }

  load();
  if (!modal) return;
  MH.moneyInput(form.elements.nominal);

  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function setJenis(j) {
    jenis = j;
    form.querySelectorAll('[data-jenis]').forEach(function (b) {
      var on = b.getAttribute('data-jenis') === j;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on);
    });
    modal.classList.toggle('is-keluar', j === 'keluar');   // Pengeluaran → latar merah (beda dengan Pemasukan)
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
    projSel.value = buka || '0';   // sedang di dalam folder → transaksi masuk folder itu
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
