/* Akun Karyawan — admin (api/staff.php): in-house, freelance, intern (anak magang) */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var TIPE_LABEL = { inhouse: 'in-house', freelance: 'freelance', intern: 'intern', guru: 'guru pendamping', baru: 'yang baru terdaftar lewat form' };
  var items = [], filter = 'semua', tarifFree = [], tarifIn = [], mentors = [], gurus = [], bimb = [];
  var SATUAN = { hari: '/hari', project: '/project', jam: '/jam' };
  var body = $('#st-body'), modal = $('#st-modal'), form = $('#st-form'), save = $('#st-save'), formErr = $('#st-form-error');
  var f = form.elements, gpField = $('#st-gp-field'), khususBox = $('#st-khusus'), khususList = $('#st-khusus-list');
  var internBox = $('#st-intern'), guruBox = $('#st-guru'), jobRow = $('#st-job-row'), gpRow = $('#st-gp-row'), rekBox = $('#st-rek');
  MH.moneyInput(f.gaji_pokok);

  /* Logo bank: assets/img/bank/{kunci}.png ("Bank BCA" = "BCA", "Jatim" = "Bank Jatim") */
  var BANK_LOGO = {};
  try { BANK_LOGO = JSON.parse($('#bank-logo').textContent) || {}; } catch (e) { BANK_LOGO = {}; }
  function bankLogo(b) {
    var k = String(b || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!k) return null;
    return BANK_LOGO[k] || BANK_LOGO[k.replace(/^bank/, '')] || BANK_LOGO['bank' + k] || null;
  }
  function bankHtml(b) {
    var src = bankLogo(b);
    // Ada logo → logo saja (nama bank jadi alt/title); belum ada logo → nama bank
    return src ? '<img class="bk-mini" src="' + esc(src) + '" alt="' + esc(b) + '" title="' + esc(b) + '">' : esc(b || '');
  }
  function initials(n) {
    return String(n || '').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
  }
  function tglPendek(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? Number(m[3]) + ' ' + MH.BULAN_PENDEK[Number(m[2]) - 1] + ' ' + m[1] : '—';
  }

  /** Nama sekolah dinormalisasi (huruf kecil, spasi dirapikan) untuk penautan otomatis intern → guru */
  function normSekolah(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  /** Satu-satunya guru dengan sekolah sama → guru itu; 0 atau >1 → null */
  function guruBySekolah(s) {
    var n = normSekolah(s);
    if (!n) return null;
    var m = gurus.filter(function (g) { return normSekolah(g.sekolah) === n; });
    return m.length === 1 ? m[0] : null;
  }


  function renderTabs() {
    var n = { semua: items.length, inhouse: 0, freelance: 0, intern: 0, guru: 0, baru: 0 };
    items.forEach(function (k) { n[k.tipe] = (n[k.tipe] || 0) + 1; if (k.daftar_at) n.baru++; });
    $$('[data-tipe]', $('#st-tabs')).forEach(function (b) {
      var on = b.dataset.tipe === filter;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      $('[data-count]', b).textContent = n[b.dataset.tipe] || 0;
    });
  }

  /* ---------- Direktori kartu ---------- */
  var TIPE_CHIP = { inhouse: 'In-house', freelance: 'Freelance', intern: 'Intern', guru: 'Guru' };
  var q = '';
  // Guru utama + guru tambahan yang ikut memantau
  function guruNama(k) { return [k.guru].concat((k.guru_tambahan || []).map(function (g) { return g.name; })).filter(Boolean).join(', '); }
  function ava(k) {
    return '<span class="ak-ava' + (k.foto ? ' has-foto' : '') + '" aria-hidden="true">' +
      (k.foto ? '<img src="' + esc(k.foto) + '" alt="" loading="lazy">' : esc(initials(k.name))) + '</span>';
  }
  function fakta(label, val) { return '<div><dt>' + label + '</dt><dd>' + val + '</dd></div>'; }
  var I_WA = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.9z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.6-2-1-1 .9a4 4 0 0 1-1.8-1.8l.9-1-1-2z"/></svg>';
  /** "Videographer · Videographer" → "Videographer" (role & jabatan sama tidak diulang) */
  function peranKerja(k) {
    var a = String(k.role_kerja || '').trim(), b = String(k.jabatan || '').trim();
    if (a && b && a.toLowerCase() === b.toLowerCase()) b = '';
    return [a, b].filter(Boolean).join(' · ') || 'Belum ada jabatan';
  }
  function card(k) {
    var intern = k.tipe === 'intern', guru = k.tipe === 'guru';
    var peran = intern ? [k.divisi || 'Intern', k.kelas].filter(Boolean).join(' · ')
      : guru ? (k.sekolah || 'Guru pendamping') : peranKerja(k);
    var facts = [], meta = [];
    if (k.tipe === 'inhouse') { facts.push(fakta('Gaji pokok', '<span class="num">' + MH.rupiah(k.gaji_pokok) + '</span>')); facts.push(fakta('Job', '<span class="num">' + k.jobs + '</span>')); }
    if (k.tipe === 'freelance') { facts.push(fakta('Job tercatat', '<span class="num">' + k.jobs + '</span>')); if (!k.pendaftar) facts.push(fakta('KPI', '<span class="ak-kpi" data-kpi-slot="' + k.id + '">…</span>')); }
    if ((k.tipe === 'freelance' || guru) && !k.whatsapp && !k.pendaftar) meta.push('<span class="ak-warn">WhatsApp belum diisi</span>');
    if (k.pendaftar && intern) facts = [fakta('Sekolah', k.sekolah ? esc(k.sekolah) : '<span class="ak-warn">Belum diisi</span>'), fakta('Guru', k.guru ? esc(guruNama(k)) : '<span class="ak-warn">Pilih saat aktivasi</span>')];
    else if (k.pendaftar) facts = [fakta('Rekening', k.no_rekening ? bankHtml(k.bank) + ' <span class="num">' + esc(k.no_rekening) + '</span>' : '<span class="ak-warn">Belum diisi</span>'), fakta('Daftar', '<span class="num">' + esc(tglPendek(k.daftar_at)) + '</span>')];
    if (intern) {
      facts.push(fakta('Periode', '<span class="num">' + esc(tglPendek(k.magang_mulai) + ' – ' + tglPendek(k.magang_selesai)) + '</span>'));
      facts.push(fakta('Guru', k.guru ? esc(guruNama(k)) : '<span class="ak-warn">Belum ada</span>'));
    }
    if (guru) facts.push(fakta('Siswa', '<span class="num">' + k.siswa + '</span> bimbingan'));
    // Aksi: satu baris tombol setinggi sama — utama (teks) + ikon WA / logo bank
    var chips = [];
    if (k.pendaftar) chips.push('<span class="ak-chip is-solid">Periksa &amp; aktifkan</span>');
    else if (k.tipe === 'freelance') chips.push('<button type="button" class="ak-chip is-solid" data-kpi="' + k.id + '">Nilai KPI</button>');
    if (k.pending) chips.push('<a class="ak-chip is-solid" href="slip-gaji.php">' + k.pending + ' slip diajukan</a>');
    if (intern && k.guru_wa_url) chips.push('<a class="ak-chip" href="' + esc(k.guru_wa_url) + '" target="_blank" rel="noopener">' + I_WA + 'Guru</a>');
    if (k.wa_url) chips.push('<a class="ak-chip ak-chip--ico" href="' + esc(k.wa_url) + '" target="_blank" rel="noopener" title="Chat WhatsApp" aria-label="Chat WhatsApp ' + esc(k.name) + '">' + I_WA + 'WA</a>');
    if (!k.pendaftar && k.no_rekening && !intern && !guru) chips.push('<span class="ak-chip ak-chip--bank" title="' + esc((k.bank || '') + ' ' + k.no_rekening + (k.atas_nama ? ' a.n. ' + k.atas_nama : '')) + '">' + bankHtml(k.bank) + '</span>');
    if (!k.pendaftar && k.form_update_at) meta.push('<span title="Nilai lama tercatat di log aktivitas">Diperbarui lewat form · <span class="num">' + esc(tglPendek(k.form_update_at)) + '</span></span>');
    var badge = k.pendaftar ? '<span class="ak-baru">Pendaftar baru</span>' : k.aktif ? '<span class="ak-edit" aria-hidden="true">Ubah' + MH.icon('chev') + '</span>' : '<span class="ak-off">Nonaktif</span>';
    return '<article class="ak-card' + (k.aktif || k.pendaftar ? '' : ' is-off') + '" data-edit="' + k.id + '" tabindex="0" role="button" aria-label="Ubah akun ' + esc(k.name) + '">' +
      '<span class="ak-tipe ak-tipe--' + esc(k.tipe) + '">' + esc(TIPE_CHIP[k.tipe] || k.tipe) + '</span>' + badge +
      ava(k) +
      '<h3 class="ak-name" title="' + esc(k.name) + '">' + esc(k.name) + '</h3>' +
      '<p class="ak-role" title="' + esc(peran) + '">' + esc(peran) + '</p>' +
      '<p class="ak-mail" title="' + esc(k.email) + '">' + esc(k.email) + '</p>' +
      '<div class="ak-bottom">' +
        (facts.length ? '<dl class="ak-facts">' + facts.join('') + '</dl>' : '') +
        (chips.length ? '<div class="ak-chips">' + chips.join('') + '</div>' : '') +
        (meta.length ? '<p class="ak-meta">' + meta.join(' · ') + '</p>' : '') +
      '</div>' +
    '</article>';
  }

  function renderBaru() {
    var n = items.filter(function (k) { return k.pendaftar; }).length, box = $('#st-baru');
    box.hidden = !n;
    if (n) box.innerHTML = '<span><strong class="num">' + n + '</strong> pendaftar baru dari form menunggu diperiksa. Buka kartunya, lengkapi data (gaji pokok untuk in-house), lalu centang <strong>Akun aktif</strong>.</span>';
  }
  function render() {
    renderTabs();
    renderBaru();
    var needle = q.trim().toLowerCase();
    var list = items.filter(function (k) {
      // Baru Terdaftar = akun yang dibuat lewat form pendaftaran (yang belum diaktifkan tampil paling atas)
      if (filter === 'baru') { if (!k.daftar_at) return false; }
      else if (filter !== 'semua' && k.tipe !== filter) return false;
      if (!needle) return true;
      return [k.name, k.email, k.jabatan, k.role_kerja, k.alamat, k.divisi, k.sekolah].filter(Boolean).join(' ').toLowerCase().indexOf(needle) !== -1;
    });
    // Baru Terdaftar: belum diaktifkan dulu, lalu yang paling baru mendaftar
    if (filter === 'baru') list.sort(function (a, b) { return (b.pendaftar - a.pendaftar) || String(b.daftar_at).localeCompare(String(a.daftar_at)); });
    if (!list.length) {
      body.innerHTML = '<p class="ak-empty">' + (needle ? 'Tidak ada yang cocok dengan "' + esc(q.trim()) + '".'
        : items.length ? 'Tidak ada karyawan ' + TIPE_LABEL[filter] + '.'
        : 'Belum ada akun karyawan. Klik <strong>Tambah Karyawan</strong>.') + '</p>';
      return;
    }
    body.innerHTML = list.map(card).join('');
    document.dispatchEvent(new CustomEvent('ak:render'));   // KPI freelance (kpi-freelance.js) mengisi slot di kartu
  }
  $('#st-q').addEventListener('input', function (e) { q = e.target.value; render(); });

  function load() {
    MH.api('api/staff.php').then(function (d) {
      items = d.items; tarifFree = d.tarif_freelance || []; tarifIn = d.tarif_inhouse || []; fillRoleList(); mentors = d.mentors || []; gurus = d.gurus || [];
      render();
    }).catch(function (err) {
      $('#st-error').innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
      $('#st-error').hidden = false;
    });
  }

  $('#st-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tipe]');
    if (!b) return;
    filter = b.dataset.tipe;
    render();
  });

  /*
   * In-house → gaji pokok wajib (default Rp 1.000.000) · Freelance → tanpa gaji pokok, ada tarif khusus
   * Intern → tanpa gaji & tarif, tampil data magang (divisi, periode wajib, jam kerja, mentor)
   */
  function tipeValue() { var v = f.tipe.value; return v === 'freelance' || v === 'intern' || v === 'guru' ? v : 'inhouse'; }
  function syncTipe() {
    var t = tipeValue();
    gpField.hidden = t !== 'inhouse';
    f.gaji_pokok.required = t === 'inhouse' && f.aktif.checked;
    khususBox.hidden = t !== 'freelance';
    internBox.hidden = t !== 'intern';
    guruBox.hidden = t !== 'guru';
    f.sekolah.required = t === 'guru';
    jobRow.hidden = t === 'intern' || t === 'guru';
    gpRow.hidden = gpField.hidden;
    rekBox.hidden = t === 'intern' || t === 'guru';
    if (t !== 'inhouse') clearErr(f.gaji_pokok);
    $('#st-name-hint').hidden = t === 'guru';
    f.magang_mulai.required = f.magang_selesai.required = t === 'intern';
  }
  $$('input[name="tipe"]', form).forEach(function (r) { r.addEventListener('change', function () { syncTipe(); fillRoleList(); syncJabatan(); syncRoleTarif(true); }); });

  function renderMentors(k) {
    var cur = k ? k.mentor_id : null;
    f.mentor_id.innerHTML = '<option value="">— Tanpa mentor —</option>' + mentors.filter(function (m) { return !k || m.id !== k.id; }).map(function (m) {
      return '<option value="' + m.id + '"' + (m.id === cur ? ' selected' : '') + '>' + esc(m.name) + ' · ' + esc(m.label) + '</option>';
    }).join('');
  }

  function renderGurus(k) {
    var cur = k ? k.guru_id : null;
    f.guru_id.innerHTML = '<option value="">— Belum ada guru pendamping —</option>' + gurus.map(function (g) {
      return '<option value="' + g.id + '"' + (g.id === cur ? ' selected' : '') + '>' + esc(g.name) + (g.sekolah ? ' · ' + esc(g.sekolah) : '') + (g.aktif ? '' : ' (nonaktif)') + '</option>';
    }).join('');
  }

  /* Siswa bimbingan (form guru): bimb = id intern yang tertaut; disimpan bersama akun guru (siswa_ids) */
  var bimbList = $('#st-bimb-list'), bimbPick = $('#st-bimb-pick');
  function internById(id) { return items.find(function (k) { return k.id === id && k.tipe === 'intern'; }); }
  function renderBimb() {
    var gid = Number(f.id.value) || null;
    bimbList.innerHTML = bimb.length ? bimb.map(function (id) {
      var k = internById(id);
      return k ? '<li><span><strong>' + esc(k.name) + '</strong> <small class="muted">' + esc([k.kelas, k.sekolah].filter(Boolean).join(' · ') || (k.aktif ? 'Intern' : 'Nonaktif')) + '</small></span>' +
        '<button type="button" class="jr-kom__del" data-lepas="' + id + '">Lepas</button></li>' : '';
    }).join('') : '<li class="muted">Belum ada siswa bimbingan.</li>';
    var calon = items.filter(function (k) { return k.tipe === 'intern' && k.aktif && bimb.indexOf(k.id) < 0; });
    bimbPick.innerHTML = calon.length
      ? calon.map(function (k) {
          return '<label class="check"><input type="checkbox" value="' + k.id + '"><span>' + esc(k.name) +
            (k.guru && k.guru_id !== gid ? ' <small class="muted">· tetap juga dibimbing ' + esc(k.guru) + '</small>' : '') + '</span></label>';
        }).join('') + '<button type="button" class="btn btn--primary" id="st-bimb-add">Tautkan terpilih</button>'
      : '<p class="field__hint">Semua intern aktif sudah tertaut ke guru ini.</p>';
  }
  $('#st-tautkan').addEventListener('click', function () { bimbPick.hidden = !bimbPick.hidden; });
  guruBox.addEventListener('click', function (e) {
    var l = e.target.closest('[data-lepas]');
    if (l) { bimb = bimb.filter(function (id) { return id !== Number(l.dataset.lepas); }); renderBimb(); return; }
    if (e.target.closest('#st-bimb-add')) {
      $$('input:checked', bimbPick).forEach(function (c) { bimb.push(Number(c.value)); });
      bimbPick.hidden = true;
      renderBimb();
    }
  });
  // Asal sekolah intern → pilih guru otomatis bila belum dipilih dan hanya ada satu guru dari sekolah itu
  f.sekolah_intern.addEventListener('change', function () {
    var g = guruBySekolah(f.sekolah_intern.value);
    if (g && !f.guru_id.value) f.guru_id.value = String(g.id);
  });

  /*
   * Logo sekolah (guru): dibaca di browser sebagai data URL lalu dikirim bersama form (api/staff.php memeriksa
   * ulang jenis & ukuran). logo.data = gambar baru, logo.del = hapus logo lama, logo.url = logo tersimpan.
   */
  var LOGO_MAX = 1048576, LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  var logo = { url: null, data: null, del: false, bawaan: null };
  var logoInput = $('#st-logo'), logoPrev = $('#st-logo-preview'), logoDel = $('#st-logo-del'), logoHint = $('#st-logo-hint');
  var LOGO_HINT = logoHint.textContent;
  function sekolahInisial(s) {
    return String(s || '').trim().split(/\s+/).filter(Boolean).slice(0, 4).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || '—';
  }
  function renderLogo() {
    // Upload baru → logo tersimpan → logo bawaan sekolah (assets/img) → inisial
    var own = logo.data || (logo.del ? null : logo.url);
    var src = own || logo.bawaan;
    logoPrev.innerHTML = src ? '<img src="' + esc(src) + '" alt="">' : '<span>' + esc(sekolahInisial(f.sekolah.value)) + '</span>';
    logoPrev.classList.toggle('is-empty', !src);
    logoDel.hidden = !own;
  }
  logoInput.addEventListener('change', function () {
    var file = logoInput.files && logoInput.files[0];
    logoHint.textContent = LOGO_HINT;
    logoHint.classList.remove('is-error');
    if (!file) return;
    var err = LOGO_TYPES.indexOf(file.type) < 0 ? 'Logo harus berupa gambar PNG, JPG, atau WebP.'
      : file.size > LOGO_MAX ? 'Ukuran logo maksimal 1 MB (file ini ' + (file.size / 1048576).toFixed(1).replace('.', ',') + ' MB).' : '';
    logoInput.value = '';
    if (err) { logoHint.textContent = err; logoHint.classList.add('is-error'); return; }
    var rd = new FileReader();
    rd.onload = function () { logo.data = String(rd.result); logo.del = false; renderLogo(); };
    rd.readAsDataURL(file);
  });
  logoDel.addEventListener('click', function () { logo.data = null; logo.del = true; renderLogo(); });
  f.sekolah.addEventListener('input', function () { if (logoPrev.classList.contains('is-empty')) renderLogo(); });

  /* Tarif khusus (freelance): satu baris per tarif freelance aktif; kosong = tarif umum */
  function renderKhusus(k) {
    var own = (k && k.tarif_khusus) || {};
    if (!tarifFree.length) {
      khususList.innerHTML = '<p class="field__hint">Belum ada tarif freelance aktif. Tambahkan di Pengaturan → Tarif Freelance.</p>';
      return;
    }
    khususList.innerHTML = tarifFree.map(function (t) {
      var v = own[t.id] || {};
      var fee = typeof v === 'number' ? v : v.fee;
      // Dipakai = tersimpan untuk orang ini; tarif lain tidak terlihat oleh freelancer.
      // Karyawan baru: tarif yang namanya cocok dengan jabatan dicentang otomatis (lihat syncJabatan)
      var tampil = !!own[t.id] && !(typeof v === 'object' && v.tampil === false);
      return '<div class="tk__row" data-row="' + t.id + '">' +
        '<span class="tk__name"><strong>' + esc(t.nama) + '</strong>' +
        '<small>' + (t.fee ? 'tarif umum ' + MH.rupiah(t.fee) + SATUAN[t.satuan] : 'tarif umum belum diatur') + '</small></span>' +
        '<input class="input input--money" data-tid="' + t.id + '" placeholder="Harga khusus" value="' + (fee ? MH.num(fee) : '') + '" aria-label="Harga khusus ' + esc(t.nama) + '">' +
        '<label class="check tk__show"><input type="checkbox" data-show="' + t.id + '"' + (tampil ? ' checked' : '') + '><span>Dipakai</span></label>' +
        '</div>';
    }).join('');
    $$('[data-tid]', khususList).forEach(MH.moneyInput);
  }
  /** {tarif_id: {fee, tampil: true}} — hanya tarif yang dicentang "Dipakai" */
  function collectKhusus() {
    var out = {};
    $$('[data-row]', khususList).forEach(function (r) {
      if (!$('[data-show]', r).checked) return;
      var fee = MH.parseRupiah($('[data-tid]', r).value);
      out[r.dataset.row] = { fee: fee > 0 ? fee : null, tampil: true };
    });
    return out;
  }
  /* Nama tarif ↔ jabatan: "Videografer" cocok dengan VIDEOGRAPHER (PH = F, abaikan spasi/tanda baca) */
  function normRole(s) { return String(s || '').toUpperCase().replace(/PH/g, 'F').replace(/[^A-Z0-9]/g, ''); }
  function roleMatch(jabatan, nama) {
    var j = normRole(jabatan), n = normRole(nama);
    return !!j && !!n && (j.indexOf(n) >= 0 || n.indexOf(j) >= 0);
  }
  /* Belum ada tarif yang dicentang → centang otomatis tarif yang cocok dengan jabatan (Admin tetap bisa mengubah) */
  function syncJabatan() {
    if (tipeValue() !== 'freelance') return;
    var boxes = $$('[data-show]', khususList);
    if (boxes.some(function (c) { return c.checked; })) return;
    boxes.forEach(function (c) {
      var t = tarifFree.find(function (x) { return String(x.id) === c.dataset.show; });
      if (t && (roleMatch(f.role_kerja.value, t.nama) || roleMatch(f.jabatan.value, t.nama))) c.checked = true;
    });
  }
  f.jabatan.addEventListener('change', syncJabatan);
  var bankImg = $('#st-bank-logo');
  function syncBankLogo() { var src = bankLogo(f.bank.value); bankImg.hidden = !src; if (src) bankImg.src = src; else bankImg.removeAttribute('src'); }
  f.bank.addEventListener('input', syncBankLogo);
  /* ---------- Role ↔ tarif: pilih role → harga langsung tampil & tarif freelance ikut tercentang ---------- */
  var roleHint = $('#st-role-tarif'), roleSel = f.role_kerja, prevTarifId = null;
  var ROLE_BAWAAN = [];
  try { ROLE_BAWAAN = JSON.parse(roleSel.dataset.bawaan || '[]'); } catch (e) { ROLE_BAWAAN = []; }
  function judulRole(s) { return String(s || '').toLowerCase().replace(/(^|[\s/+-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function tarifList() { var t = tipeValue(); return t === 'freelance' ? tarifFree : t === 'inhouse' ? tarifIn : []; }
  /** Tarif paling cocok untuk role: nama sama persis dulu, lalu yang paling mirip panjangnya (CAMPERS LIVECAM ≠ CAMPERS) */
  function bestTarif(role, list) {
    var n = normRole(role);
    if (!n) return null;
    var exact = list.filter(function (t) { return normRole(t.nama) === n; })[0];
    if (exact) return exact;
    var c = list.filter(function (t) { var m = normRole(t.nama); return m && (n.indexOf(m) >= 0 || m.indexOf(n) >= 0); });
    c.sort(function (a, b) { return Math.abs(normRole(a.nama).length - n.length) - Math.abs(normRole(b.nama).length - n.length); });
    return c[0] || null;
  }
  /**
   * Dropdown Role (tanpa ketik manual): tarif sesuai tipe karyawan (dengan harga) lalu role lain dari form pendaftaran.
   * Role lama yang tidak ada di daftar tetap dipertahankan sebagai pilihan "(saat ini)".
   */
  function fillRoleList(keep) {
    var cur = keep !== undefined ? keep : roleSel.value, seen = {}, tarif = [], lain = [];
    function opt(v, label) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }
    tarifList().forEach(function (t) {
      var nm = judulRole(t.nama), k = normRole(nm);
      if (seen[k]) return;
      seen[k] = 1;
      tarif.push(opt(nm, nm + ' — ' + (t.fee ? MH.rupiah(t.fee) + SATUAN[t.satuan] : 'harga belum diatur')));
    });
    ROLE_BAWAAN.forEach(function (r) { if (!seen[normRole(r)]) { seen[normRole(r)] = 1; lain.push(opt(r, r)); } });
    var ada = !cur || seen[normRole(cur)];
    roleSel.innerHTML = '<option value="">— Pilih role —</option>' +
      (!ada ? opt(cur, cur + ' (saat ini)') : '') +
      (tarif.length ? '<optgroup label="Role dengan tarif">' + tarif.join('') + '</optgroup>' : '') +
      (lain.length ? '<optgroup label="Role lain (belum ada tarif)">' + lain.join('') + '</optgroup>' : '');
    // Nilai tersimpan ditulis beda huruf besar/kecil (mis. "campers livecam") → pilih opsi yang setara
    if (cur && roleSel.value !== cur) {
      var o = $$('option', roleSel).filter(function (x) { return normRole(x.value) === normRole(cur); })[0];
      if (o) roleSel.value = o.value;
    }
  }
  /** Tampilkan harga tarif role; dariUser = role baru saja diganti → pindahkan centang tarif freelance */
  function syncRoleTarif(dariUser) {
    var t = tipeValue(), role = f.role_kerja.value.trim();
    var tar = bestTarif(role, tarifList());
    roleHint.hidden = !role || (t !== 'freelance' && t !== 'inhouse');
    if (t === 'freelance' && dariUser) {
      $$('[data-row]', khususList).forEach(function (r) {
        var id = Number(r.dataset.row), box = $('[data-show]', r), fee = MH.parseRupiah($('[data-tid]', r).value);
        if (tar && id === tar.id) box.checked = true;
        else if (id === prevTarifId && !(fee > 0)) box.checked = false;   // tarif role lama dilepas (kecuali punya harga khusus)
      });
    }
    $$('[data-row]', khususList).forEach(function (r) { r.classList.toggle('is-role', !!tar && Number(r.dataset.row) === tar.id); });
    prevTarifId = tar ? tar.id : null;
    if (roleHint.hidden) return;
    if (!tar) {
      roleHint.innerHTML = '<span class="ak-warn">Belum ada tarif untuk role ini</span> — tambahkan di Pengaturan › Tarif ' + (t === 'freelance' ? 'Freelance' : 'In-house') + '.';
      return;
    }
    var khusus = t === 'freelance' ? MH.parseRupiah(($('[data-tid="' + tar.id + '"]', khususList) || {}).value || '') : 0;
    roleHint.innerHTML = 'Tarif <b>' + esc(tar.nama) + '</b>: ' +
      (khusus > 0 ? '<s>' + MH.rupiah(tar.fee) + '</s> <b>' + MH.rupiah(khusus) + SATUAN[tar.satuan] + '</b> (harga khusus)'
        : tar.fee ? '<b>' + MH.rupiah(tar.fee) + SATUAN[tar.satuan] + '</b>' : '<span class="ak-warn">harga belum diatur</span>') +
      (t === 'freelance' ? ' · otomatis dipakai di slip gaji' : '');
  }
  f.role_kerja.addEventListener('change', function () { syncRoleTarif(true); syncJabatan(); });
  khususList.addEventListener('input', function () { syncRoleTarif(false); });
  khususList.addEventListener('change', function () { syncRoleTarif(false); });
  // Harga khusus diisi → otomatis dicentang "Dipakai"
  khususList.addEventListener('input', function (e) {
    var inp = e.target.closest('[data-tid]');
    if (inp && MH.parseRupiah(inp.value) > 0) $('[data-show="' + inp.dataset.tid + '"]', khususList).checked = true;
  });

  function open(k) {
    form.reset();
    formErr.hidden = true;
    clearErrs();
    showPass(false);
    editing = k || null;
    $('#st-del').hidden = !k;
    f.id.value = k ? k.id : '';
    f.tipe.value = k ? k.tipe : (filter === 'intern' || filter === 'guru' ? filter : 'inhouse');
    f.name.value = k ? k.name : '';
    f.email.value = k ? k.email : '';
    f.jabatan.value = k ? (k.jabatan || '') : '';
    f.role_kerja.value = k && k.role_kerja ? k.role_kerja : '';
    f.alamat.value = k && k.alamat ? k.alamat : '';
    f.darurat_wa.value = k && k.darurat_wa ? k.darurat_wa : '';
    f.darurat_nama.value = k && k.darurat_nama ? k.darurat_nama : '';
    f.bank.value = k && k.bank ? k.bank : '';
    f.no_rekening.value = k && k.no_rekening ? k.no_rekening : '';
    f.atas_nama.value = k && k.atas_nama ? k.atas_nama : '';
    syncBankLogo();
    if (k && k.tipe === 'inhouse' && k.gaji_pokok) MH.setMoney(f.gaji_pokok, k.gaji_pokok); else f.gaji_pokok.value = '';
    f.divisi.value = k && k.divisi ? k.divisi : '';
    f.magang_mulai.value = k && k.magang_mulai ? k.magang_mulai : '';
    f.magang_selesai.value = k && k.magang_selesai ? k.magang_selesai : '';
    f.jam_masuk.value = k && k.jam_masuk ? k.jam_masuk : '08:00';
    f.jam_pulang.value = k && k.jam_pulang ? k.jam_pulang : '16:00';
    f.kelas.value = k && k.kelas ? k.kelas : '';
    f.whatsapp.value = k && k.whatsapp ? k.whatsapp : '';
    f.sekolah.value = k && k.tipe === 'guru' && k.sekolah ? k.sekolah : '';
    f.kota_sekolah.value = k && k.tipe === 'guru' && k.kota_sekolah ? k.kota_sekolah : '';
    logo = { url: k && k.tipe === 'guru' ? k.logo_sekolah || null : null, data: null, del: false,
             bawaan: k && k.tipe === 'guru' ? k.logo_bawaan || null : null };
    logoHint.textContent = LOGO_HINT;
    logoHint.classList.remove('is-error');
    renderLogo();
    f.sekolah_intern.value = k && k.tipe === 'intern' && k.sekolah ? k.sekolah : '';
    bimb = k && k.tipe === 'guru' ? items.filter(function (x) { return x.tipe === 'intern' && (x.guru_id === k.id || (x.guru_tambahan || []).some(function (g) { return g.id === k.id; })); }).map(function (x) { return x.id; }) : [];
    bimbPick.hidden = true;
    f.panggilan.value = k && k.tipe === 'guru' ? (k.panggilan || '') : 'Pak';
    f.aktif.checked = k ? k.aktif : true;
    renderGurus(k);
    renderBimb();
    f.password.required = !k;
    renderMentors(k);
    renderKhusus(k);
    syncTipe();
    fillRoleList(k && k.role_kerja ? k.role_kerja : '');   // dropdown role sesuai tipe, nilai tersimpan dipilih
    prevTarifId = null;
    syncRoleTarif(false);
    resetSandi(k);
    $('#st-modal-title').textContent = k ? 'Ubah Karyawan' : 'Tambah Karyawan';
    $('#st-modal-sub').textContent = k && k.pendaftar ? 'Pendaftar dari form. Periksa datanya' + (k.tipe === 'inhouse' ? ', isi gaji pokok' : k.tipe === 'intern' ? ', pastikan guru pendamping terpilih' : '') + ', lalu centang "Akun aktif" dan simpan.' : k ? 'Ubah data akun ' + k.name + '.' : 'Isi data karyawan baru. Akun bisa langsung dipakai untuk login.';
    setSaving(false);
    $('#st-pass-label').textContent = k ? 'Kata sandi baru (opsional)' : 'Kata sandi awal';
    $('#st-pass-hint').textContent = k ? 'Kosongkan bila tidak ingin mengganti. Minimal 8 karakter.' : 'Minimal 8 karakter. Berikan ke karyawan secara langsung.';
    MH.openModal(modal);
    modal.querySelector('.mform__body').scrollTop = 0;
  }

  $('#st-add').addEventListener('click', function () { open(null); });
  body.addEventListener('click', function (e) {
    if (e.target.closest('a, [data-kpi]')) return;   // chip slip / WhatsApp / KPI → bukan buka form ubah
    var b = e.target.closest('[data-edit]');
    if (b) open(items.find(function (k) { return k.id === Number(b.dataset.edit); }));
  });
  body.addEventListener('keydown', function (e) {
    var b = e.target.closest('[data-edit]');
    if (b && e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(items.find(function (k) { return k.id === Number(b.dataset.edit); })); }
  });

  function fail(msg, input) {
    // Pesan server tentang email (mis. sudah terdaftar) → tampil di bawah field email
    if (!input && /email/i.test(msg)) { setErr(f.email, msg); f.email.focus(); return; }
    formErr.innerHTML = MH.errorHtml(msg);
    formErr.hidden = false;
    if (input) input.focus(); else formErr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* --- Error per field (merah kecil di bawah field) --- */
  var ERR = { name: '#st-name-err', email: '#st-email-err', gaji_pokok: '#st-gp-err', password: '#st-pass-err' };
  function setErr(input, msg) {
    var el = $(ERR[input.name]);
    el.textContent = msg; el.hidden = false;
    input.classList.add('is-invalid'); input.setAttribute('aria-invalid', 'true');
  }
  function clearErr(input) {
    var el = $(ERR[input.name]);
    if (el) { el.textContent = ''; el.hidden = true; }
    input.classList.remove('is-invalid'); input.removeAttribute('aria-invalid');
  }
  function clearErrs() { [f.name, f.email, f.gaji_pokok, f.password].forEach(clearErr); }
  [f.name, f.email, f.gaji_pokok, f.password].forEach(function (i) { i.addEventListener('input', function () { clearErr(i); }); });

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  /** Validasi field dasar; mengembalikan input pertama yang salah (atau null) */
  function validateBasic(tipe) {
    clearErrs();
    var bad = [];
    var name = f.name.value.trim(), email = f.email.value.trim().toLowerCase(), pass = f.password.value;
    if (!name) { setErr(f.name, 'Nama lengkap wajib diisi.'); bad.push(f.name); }
    if (!email) { setErr(f.email, 'Email wajib diisi.'); bad.push(f.email); }
    else if (!EMAIL_RE.test(email)) { setErr(f.email, 'Format email tidak valid.'); bad.push(f.email); }
    else if (items.some(function (k) { return String(k.email).toLowerCase() === email && (!editing || k.id !== editing.id); })) {
      setErr(f.email, 'Email ini sudah terdaftar.'); bad.push(f.email);
    }
    if (tipe === 'inhouse' && f.aktif.checked && !MH.parseRupiah(f.gaji_pokok.value)) { setErr(f.gaji_pokok, 'Gaji pokok wajib diisi untuk karyawan in-house.'); bad.push(f.gaji_pokok); }
    if (!editing && !pass) { setErr(f.password, 'Kata sandi wajib diisi.'); bad.push(f.password); }
    else if (pass && pass.length < 8) { setErr(f.password, 'Kata sandi minimal 8 karakter.'); bad.push(f.password); }
    return bad[0] || null;
  }

  /* --- Kata sandi: tampil/sembunyi + buat otomatis --- */
  var eyeBtn = $('#st-pass-eye');
  function showPass(on) {
    f.password.type = on ? 'text' : 'password';
    eyeBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    eyeBtn.setAttribute('aria-label', on ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
    $('[data-eye="show"]', eyeBtn).hidden = on;
    $('[data-eye="hide"]', eyeBtn).hidden = !on;
  }
  eyeBtn.addEventListener('click', function () { showPass(f.password.type === 'password'); });
  // 10 karakter acak tanpa huruf/angka yang mirip (0/O, 1/l/I) supaya mudah didiktekan
  var PASS_CHARS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  $('#st-pass-gen').addEventListener('click', function () {
    var buf = new Uint32Array(10), out = '';
    (window.crypto || window.msCrypto).getRandomValues(buf);
    for (var i = 0; i < buf.length; i++) out += PASS_CHARS.charAt(buf[i] % PASS_CHARS.length);
    f.password.value = out;
    clearErr(f.password);
    showPass(true);
    f.password.focus();
    f.password.select();
  });

  /* --- Kata sandi tersimpan (terkini + riwayat), hanya saat mengubah akun --- */
  var sandiBox = $('#st-sandi'), sandiBtn = $('#st-sandi-btn'), sandiList = $('#st-sandi-box'), sandiSeq = 0;
  var SUMBER = { dibuat: 'Dibuat admin', diganti: 'Diganti admin', login: 'Tercatat saat login' };
  function sumberLabel(r) { return r.sumber === 'dibuat' && !r.oleh ? 'Dibuat sendiri (form pendaftaran)' : (SUMBER[r.sumber] || r.sumber); }
  function resetSandi(k) {
    sandiSeq++;
    sandiBox.hidden = !k;
    sandiList.hidden = true;
    sandiList.innerHTML = ''; sandiVals = [];
    sandiBtn.textContent = 'Lihat';
    sandiBtn.disabled = false;
    sandiBtn.setAttribute('aria-expanded', 'false');
  }
  function waktuSandi(s) {
    var d = new Date(String(s || '').replace(' ', 'T'));
    return isNaN(d) ? '' : d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  /* Kata sandi disembunyikan (titik); tombol mata = tampilkan / sembunyikan. Nilai asli disimpan di sandiVals, bukan di HTML. */
  var sandiVals = [];
  var EYE_SHOW = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_HIDE = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.7-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  var MASK = '••••••••';
  function sandiTeks(p) {
    if (p === null) return '<span class="sandi__na">Tidak bisa dibuka</span>';
    var i = sandiVals.push(p) - 1;
    return '<code class="sandi__pw is-masked" data-pw="' + i + '">' + MASK + '</code>' +
      '<button type="button" class="sandi__eye" data-mata="' + i + '" aria-label="Tampilkan kata sandi" aria-pressed="false">' + EYE_SHOW + '</button>' +
      '<button type="button" class="mform__link" data-salin="' + i + '">Salin</button>';
  }
  function sandiMeta(r) {
    return r ? '<span class="sandi__meta">' + esc(sumberLabel(r)) + (r.oleh ? ' (' + esc(r.oleh) + ')' : '') +
               ' · ' + esc(waktuSandi(r.waktu)) + '</span>' : '';
  }
  function renderSandi(d) {
    sandiVals = [];
    var riwayat = d.riwayat || [], html;
    if (d.tersimpan) {
      html = '<div class="sandi__item sandi__item--now"><div class="sandi__row"><span class="sandi__tag">Sekarang</span>' +
             sandiTeks(d.sekarang) + '</div>' + sandiMeta(riwayat[0]) + '</div>';
    } else {
      html = '<p class="field__hint">Belum tersimpan. Kata sandi akun ini dibuat sebelum fitur ini ada — akan tercatat otomatis saat ' +
             'karyawan login berikutnya, atau isi kata sandi baru di atas lalu simpan.</p>';
    }
    var lama = riwayat.slice(d.tersimpan ? 1 : 0);
    if (lama.length) {
      html += '<p class="sandi__sub">Kata sandi sebelumnya</p>' + lama.map(function (r) {
        return '<div class="sandi__item"><div class="sandi__row">' + sandiTeks(r.sandi) + '</div>' + sandiMeta(r) + '</div>';
      }).join('');
    }
    sandiList.innerHTML = html;
  }
  sandiBtn.addEventListener('click', function () {
    if (!sandiList.hidden) {
      sandiList.hidden = true; sandiList.innerHTML = ''; sandiVals = [];
      sandiBtn.textContent = 'Lihat'; sandiBtn.setAttribute('aria-expanded', 'false');
      return;
    }
    if (!editing) return;
    var seq = ++sandiSeq;
    sandiBtn.disabled = true;
    sandiBtn.textContent = 'Memuat…';
    MH.api('api/staff.php?sandi=' + editing.id).then(function (d) {
      if (seq !== sandiSeq) return;
      renderSandi(d);
      sandiList.hidden = false;
      sandiBtn.textContent = 'Sembunyikan';
      sandiBtn.setAttribute('aria-expanded', 'true');
    }).catch(function (err) {
      if (seq !== sandiSeq) return;
      sandiList.innerHTML = '<p class="mform__err">' + esc(err.message || 'Gagal memuat kata sandi.') + '</p>';
      sandiList.hidden = false;
      sandiBtn.textContent = 'Lihat';
    }).then(function () { if (seq === sandiSeq) sandiBtn.disabled = false; });
  });
  sandiList.addEventListener('click', function (e) {
    var m = e.target.closest('[data-mata]');
    if (m) {
      var code = $('[data-pw="' + m.dataset.mata + '"]', sandiList), show = m.getAttribute('aria-pressed') !== 'true';
      code.textContent = show ? sandiVals[Number(m.dataset.mata)] : MASK;
      code.classList.toggle('is-masked', !show);
      m.setAttribute('aria-pressed', show ? 'true' : 'false');
      m.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
      m.innerHTML = show ? EYE_HIDE : EYE_SHOW;
      return;
    }
    var b = e.target.closest('[data-salin]');
    if (!b) return;
    var txt = sandiVals[Number(b.dataset.salin)];
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () {
      MH.toast('Kata sandi disalin');
    }).catch(function () { MH.toast('Gagal menyalin — salin manual'); });
  });

  var editing = null;
  function setSaving(on) {
    save.disabled = on;
    save.textContent = on ? 'Menyimpan…' : (editing ? 'Simpan Perubahan' : 'Simpan Karyawan');
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var tipe = tipeValue();
    formErr.hidden = true;
    var bad = validateBasic(tipe);
    if (bad) { bad.focus(); return; }
    var gp = tipe === 'inhouse' ? MH.parseRupiah(f.gaji_pokok.value) : 0;
    if (tipe === 'intern') {
      if (!f.magang_mulai.value || !f.magang_selesai.value) return fail('Isi tanggal mulai dan selesai magang.', f.magang_mulai.value ? f.magang_selesai : f.magang_mulai);
      if (f.magang_selesai.value < f.magang_mulai.value) return fail('Tanggal selesai magang harus sesudah tanggal mulai.', f.magang_selesai);
      if (f.jam_pulang.value <= f.jam_masuk.value) return fail('Jam pulang harus sesudah jam masuk.', f.jam_pulang);
      if (!f.guru_id.value) {
        var auto = guruBySekolah(f.sekolah_intern.value);
        if (!auto) return fail('Pilih guru pendamping (atau isi asal sekolah yang sama dengan satu akun guru).', f.guru_id);
        f.guru_id.value = String(auto.id);
      }
    }
    if (tipe === 'guru' && !f.sekolah.value.trim()) return fail('Asal sekolah wajib diisi untuk guru pendamping.', f.sekolah);
    var id = Number(f.id.value) || null;
    var data = {
      id: id, tipe: tipe, name: f.name.value, email: f.email.value, jabatan: tipe === 'intern' || tipe === 'guru' ? '' : f.jabatan.value,
      gaji_pokok: gp, password: f.password.value, aktif: f.aktif.checked, whatsapp: f.whatsapp.value,
      tarif_khusus: tipe === 'freelance' ? collectKhusus() : {},
      alamat: f.alamat.value,
      darurat_wa: f.darurat_wa.value, darurat_nama: f.darurat_nama.value,
      role_kerja: tipe === 'intern' || tipe === 'guru' ? '' : f.role_kerja.value,
      bank: tipe === 'intern' || tipe === 'guru' ? '' : f.bank.value,
      no_rekening: tipe === 'intern' || tipe === 'guru' ? '' : f.no_rekening.value,
      atas_nama: tipe === 'intern' || tipe === 'guru' ? '' : f.atas_nama.value
    };
    if (tipe === 'intern') {
      data.divisi = f.divisi.value;
      data.magang_mulai = f.magang_mulai.value;
      data.magang_selesai = f.magang_selesai.value;
      data.jam_masuk = f.jam_masuk.value;
      data.jam_pulang = f.jam_pulang.value;
      data.mentor_id = f.mentor_id.value ? Number(f.mentor_id.value) : null;
      data.guru_id = f.guru_id.value ? Number(f.guru_id.value) : null;
      data.kelas = f.kelas.value;
      data.sekolah = f.sekolah_intern.value;
    }
    if (tipe === 'guru') {
      data.sekolah = f.sekolah.value;
      data.panggilan = f.panggilan.value;
      data.siswa_ids = bimb;
      data.kota_sekolah = f.kota_sekolah.value;
      if (logo.data) data.logo_sekolah = logo.data;
      else if (logo.del) data.hapus_logo = true;
    }
    setSaving(true); formErr.hidden = true;
    MH.api('api/staff.php', { method: id ? 'PUT' : 'POST', body: data })
      .then(function (d) { items = d.items; tarifFree = d.tarif_freelance || tarifFree; tarifIn = d.tarif_inhouse || tarifIn; mentors = d.mentors || mentors; gurus = d.gurus || gurus; render(); MH.closeModal(modal); })
      .catch(function (err) { fail(err.message); })
      .finally(function () { setSaving(false); });
  });

  f.aktif.addEventListener('change', function () { syncTipe(); if (!f.aktif.checked) clearErr(f.gaji_pokok); });

  /* ---------- Hapus akun (permanen, wajib kode sandi hapus) ----------
     Akun yang punya riwayat (job, slip, absen, jurnal, tugas) tidak bisa dihapus → nonaktifkan saja. */
  $('#st-del').addEventListener('click', function () {
    var k = editing;
    if (!k) return;
    MH.confirmDelete({
      window: 'Hapus Akun',
      name: k.name,
      meta: [TIPE_LABEL[k.tipe] || k.tipe, k.email],
      desc: 'Akun ini akan dihapus permanen dan tidak bisa login lagi. Tindakan ini tidak bisa dibatalkan.',
      blocked: k.riwayat ? 'Akun ini punya riwayat (' + k.riwayat + '). Nonaktifkan saja (hapus centang "Akun aktif") supaya riwayatnya tetap utuh.' : '',
      toast: 'Akun dihapus',
      action: function (pin) {
        return MH.api('api/staff.php?id=' + k.id, { method: 'DELETE', body: { pin: pin } });
      },
      done: function (d) {
        if (d && d.items) { items = d.items; tarifFree = d.tarif_freelance || tarifFree; tarifIn = d.tarif_inhouse || tarifIn; mentors = d.mentors || mentors; gurus = d.gurus || gurus; }
        else items = items.filter(function (x) { return x.id !== k.id; });
        render();
        MH.closeModal(modal);
      }
    });
  });

  /* ---------- Form pendaftaran (link publik daftar.php?k=…) ---------- */
  var dl = $('#dl-modal'), dlToken = '', dlBusy = false;
  function dlUrl() { return new URL('daftar.php?k=' + encodeURIComponent(dlToken), window.location.href).href; }
  function dlRender() {
    var on = !!dlToken;
    $('#dl-status').textContent = on ? 'Form terbuka — siapa pun yang punya link bisa mendaftar' : 'Form ditutup';
    $('#dl-status').classList.toggle('is-on', on);
    $('#dl-link-box').hidden = !on;
    $('#dl-link').value = on ? dlUrl() : '';
    $('#dl-preview').hidden = $('#dl-ganti').hidden = $('#dl-tutup').hidden = !on;
    $('#dl-preview').href = on ? dlUrl() : '#';
    $('#dl-buka').hidden = on;
  }
  function dlFail(err) { $('#dl-error').innerHTML = MH.errorHtml(err.message); $('#dl-error').hidden = false; }
  function dlSet(body, msg) {
    if (dlBusy) return;
    dlBusy = true; $('#dl-error').hidden = true;
    MH.api('api/staff.php', { method: 'PATCH', body: body })
      .then(function (d) { dlToken = d.token || ''; dlRender(); MH.toast(msg); })
      .catch(dlFail).then(function () { dlBusy = false; });
  }
  $('#dl-open').addEventListener('click', function () {
    $('#dl-error').hidden = true;
    $('#dl-status').textContent = 'Memuat…';
    MH.openModal(dl);
    MH.api('api/staff.php?daftar=1').then(function (d) { dlToken = d.token || ''; dlRender(); }).catch(dlFail);
  });
  $('#dl-buka').addEventListener('click', function () { dlSet({ buka: true }, 'Form pendaftaran dibuka'); });
  $('#dl-tutup').addEventListener('click', function () { dlSet({ buka: false }, 'Form pendaftaran ditutup'); });
  $('#dl-ganti').addEventListener('click', function () { dlSet({ buka: true, ganti: true }, 'Link baru dibuat — link lama tidak berlaku'); });
  $('#dl-copy').addEventListener('click', function () {
    var inp = $('#dl-link');
    (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(function () { MH.toast('Link disalin'); })
      .catch(function () { inp.select(); MH.toast('Tekan Ctrl+C untuk menyalin'); });
  });
  // Pendaftar baru masuk saat halaman terbuka → muat ulang daftar ketika tab dibuka lagi
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !modal.open) load(); });

  load();
})();
