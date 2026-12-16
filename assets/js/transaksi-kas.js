/* Bagian "Keluar Masuk" di halaman Laporan — tabel Tanggal · Nama · Customer · Vendor · Total · Type (Pemasukan / Pengeluaran),
   DIKELOMPOKKAN PER PROJECT: tiap grup punya baris judul (nama project, jumlah catatan, total masuk / keluar / selisih)
   dan bisa dilipat. Catatan yang belum dipilih projectnya masuk grup "Tanpa project" (paling atas).
   Project dipilih manual per catatan lewat dropdown kecil di kolom Nama (+ Project baru…) → POST api/kas.php?aksi=project.
   Data: api/kas.php?semua=1 (buku kas aktif: catatan manual, transaksi, biaya tetap) + daftar project, terbaru dulu.
   Kotak Cari ikut menyaring (nama, customer, vendor, project). Dimuat ulang saat data kas berubah (stamp / tab lain).
   Simpan / hapus / pindah project → event mh:kas-changed (kartu & grafik Laporan di halaman yang sama ikut terbarui). */
(function () {
  'use strict';
  var body = document.getElementById('tx-kas-body'), search = document.getElementById('tx-search');
  if (!body) return;
  var rows = [], projects = [], stamp = null, esc = MH.esc;
  var tutup = {};   // grup yang sedang dilipat: { key: true }
  var BARU = 'baru';

  function nama(r) { return r.keterangan || r.kategori || r.no_invoice || '—'; }
  function namaProject(id) {
    for (var i = 0; i < projects.length; i++) if (projects[i].id === id) return projects[i].nama;
    return '';
  }
  function rp(n) { return 'Rp ' + MH.num(n); }
  function kabari() {
    try { localStorage.setItem('mh-kas-changed', String(Date.now())); } catch (er) {}   // Laporan di tab lain ikut terbarui
    document.dispatchEvent(new CustomEvent('mh:kas-changed'));                       // kartu & grafik Laporan di halaman ini
  }

  /** <option> project: Tanpa project · daftar project · + Project baru… */
  function projectOptions(sel) {
    return '<option value="0"' + (!sel ? ' selected' : '') + '>Tanpa project</option>' +
      projects.map(function (p) { return '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.nama) + '</option>'; }).join('') +
      '<option value="' + BARU + '">+ Project baru…</option>';
  }

  function barisHtml(r) {
    var masuk = r.jenis === 'masuk', manual = r.sumber === 'manual';
    // tx-kas__sub: baris kecil Tanggal · Customer · Vendor — hanya tampil di HP (kolomnya disembunyikan di sana)
    var sub = [MH.date(r.tanggal), r.customer, r.vendor].filter(Boolean).map(esc).join(' · ');
    var pilih = manual
      ? '<label class="tk-proj"><span class="sr-only">Project untuk ' + esc(nama(r)) + '</span>' +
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

  function render() {
    var q = (search && search.value || '').trim().toLowerCase();
    var list = q ? rows.filter(function (r) {
      return (nama(r) + ' ' + (r.no_invoice || '') + ' ' + r.kategori + ' ' + (r.customer || '') + ' ' + (r.vendor || '') + ' ' +
              namaProject(r.project_id)).toLowerCase().indexOf(q) !== -1;
    }) : rows;
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="7" class="tx-kas__empty">' + (q ? 'Tidak ada yang cocok dengan pencarian.' : 'Belum ada pemasukan atau pengeluaran.') + '</td></tr>';
      return;
    }
    // Kelompokkan per project (urutan baris di dalam grup tetap: terbaru dulu)
    var grup = {}, urut = [];
    list.forEach(function (r) {
      var key = r.project_id ? String(r.project_id) : '0';
      if (!grup[key]) { grup[key] = { key: key, nama: r.project_id ? namaProject(r.project_id) || 'Project' : 'Tanpa project', rows: [], masuk: 0, keluar: 0, akhir: r.tanggal }; urut.push(grup[key]); }
      var g = grup[key];
      g.rows.push(r);
      if (r.jenis === 'masuk') g.masuk += r.nominal; else g.keluar += r.nominal;
      if (r.tanggal > g.akhir) g.akhir = r.tanggal;
    });
    // "Tanpa project" paling atas (perlu dipilihkan), lalu project dengan catatan terbaru dulu
    urut.sort(function (a, b) {
      if (a.key === '0') return -1;
      if (b.key === '0') return 1;
      return a.akhir < b.akhir ? 1 : a.akhir > b.akhir ? -1 : a.nama.localeCompare(b.nama);
    });
    body.innerHTML = urut.map(function (g) {
      var lipat = !q && tutup[g.key], selisih = g.masuk - g.keluar, tanpa = g.key === '0';
      return '<tr class="tk-grp' + (tanpa ? ' is-none' : '') + '"><td colspan="7"><div class="tk-grp__in">' +
        '<button type="button" class="tk-grp__tog" data-grp="' + g.key + '" aria-expanded="' + !lipat + '">' +
        '<i class="ri-arrow-down-s-line" aria-hidden="true"></i><strong>' + esc(g.nama) + '</strong>' +
        '<small class="num">' + g.rows.length + ' catatan' + (tanpa ? ' · pilih project di tiap baris' : '') + '</small></button>' +
        '<span class="tk-grp__sum num"><span class="is-in">Masuk ' + rp(g.masuk) + '</span><span class="is-out">Keluar ' + rp(g.keluar) + '</span>' +
        '<span class="tk-grp__net' + (selisih < 0 ? ' is-neg' : '') + '">Selisih ' + (selisih < 0 ? '−' : '') + rp(Math.abs(selisih)) + '</span></span>' +
        '</div></td></tr>' + (lipat ? '' : g.rows.map(barisHtml).join(''));
    }).join('');
  }

  function load() {
    MH.api('api/kas.php?semua=1', { timeout: 20000 }).then(function (d) {
      stamp = d.stamp;
      projects = d.projects || [];
      rows = (d.items || []).slice().reverse();   // API: terlama dulu → tampil terbaru dulu
      render();
      isiPilihanForm();
    }, function (err) {
      body.innerHTML = '<tr><td colspan="7" class="tx-kas__empty">Gagal memuat: ' + esc(err.message) + '</td></tr>';
    });
  }

  if (search) search.addEventListener('input', MH.debounce(render, 150));

  // Lipat / buka grup project
  body.addEventListener('click', function (e) {
    var t = e.target.closest('[data-grp]');
    if (!t) return;
    var k = t.getAttribute('data-grp');
    tutup[k] = !tutup[k];
    render();
  });

  /* ---- Pilih project per catatan (manual) ---- */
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
    if (s.value === BARU) { bukaProjectBaru(id); return; }
    pindahProject(id, { project_id: +s.value }).then(function (d) {
      MH.toast(d.item && d.item.project_id ? 'Masuk project ' + namaProject(d.item.project_id) : 'Dikeluarkan dari project');
    }, function (err) { MH.toast(err.message); render(); });
  });

  // Project baru dari dropdown baris → catatan itu langsung masuk project baru
  var tp = document.getElementById('tp-modal'), tpForm = document.getElementById('tp-form'), tpErr = document.getElementById('tp-error'),
      tpSave = document.getElementById('tp-save'), tpId = 0;
  function bukaProjectBaru(id) {
    var r = rows.filter(function (x) { return x.sumber === 'manual' && x.id === id; })[0];
    tpId = id;
    tpForm.reset();
    tpErr.hidden = true;
    document.getElementById('tp-for').textContent = r ? 'Untuk: ' + nama(r) + ' · ' + rp(r.nominal) : '';
    MH.openModal(tp);
    setTimeout(function () { tpForm.elements.nama.focus(); }, 50);
  }
  if (tp) {
    // Ditutup tanpa simpan → dropdown kembali ke project semula
    tp.addEventListener('close', function () { if (tpId) { tpId = 0; render(); } });
    tpForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var n = tpForm.elements.nama.value.trim();
      if (!n) { tpErr.innerHTML = MH.errorHtml('Nama project wajib diisi.'); tpErr.hidden = false; tpForm.elements.nama.focus(); return; }
      tpSave.disabled = true; tpSave.classList.add('is-loading');
      var id = tpId;
      pindahProject(id, { project_baru: n }).then(function (d) {
        tpId = 0;
        MH.closeModal(tp);
        MH.toast('Masuk project ' + (d.item ? namaProject(d.item.project_id) : n));
      }, function (err) { tpErr.innerHTML = MH.errorHtml(err.message); tpErr.hidden = false; })
        .then(function () { tpSave.disabled = false; tpSave.classList.remove('is-loading'); });
    });
  }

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

  /* ---- Transaksi Baru = catat uang masuk / keluar (+ project opsional) ---- */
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
  // "+ Project baru…" → kotak nama project muncul di bawah pilihan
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
    projSel.value = '0';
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
    if (projSel.value === BARU && !baru) return error('Nama project baru wajib diisi.', projBaru);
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
