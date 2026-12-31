/* Pengaturan — admin: tarif output per tipe (api/tarif.php) + pesan karyawan (api/settings.php) */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var SATUAN = { hari: 'Per hari', project: 'Per project', jam: 'Per jam' };
  var TIPE = { inhouse: 'In-house', freelance: 'Freelance' };

  /* ---------- Tarif ---------- */
  var tarif = [], tab = 'inhouse';
  var body = $('#tf-body'), modal = $('#tf-modal'), form = $('#tf-form'), f = form.elements;
  var save = $('#tf-save'), formErr = $('#tf-form-error'), listErr = $('#tf-error');
  MH.moneyInput(f.fee_per_hari);

  MH.satuanLabel = function (s) { return SATUAN[s] || SATUAN.hari; };

  function renderTabs() {
    var n = { inhouse: 0, freelance: 0 };
    tarif.forEach(function (t) { n[t.tipe]++; });
    $$('[data-tipe]', $('#tf-tabs')).forEach(function (b) {
      var on = b.dataset.tipe === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      $('[data-count]', b).textContent = n[b.dataset.tipe];
    });
    $('#tf-sub').textContent = tab === 'freelance'
      ? 'Hanya untuk freelance. Fee 0 = belum diatur (tidak tampil ke karyawan). Harga per orang: Akun Karyawan → Ubah. Perubahan harga hanya untuk pekerjaan baru.'
      : 'Hanya terlihat oleh karyawan in-house. Perubahan harga hanya berlaku untuk pekerjaan baru.';
  }

  function satuanOptions(cur) {
    return Object.keys(SATUAN).map(function (k) {
      return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + SATUAN[k] + '</option>';
    }).join('');
  }

  /** Tab Freelance: tiap baris langsung bisa diedit (fee, satuan, aktif) + Simpan per baris */
  function renderInline(list) {
    body.innerHTML = list.map(function (t) {
      var unset = !t.fee_per_hari;
      var meta = [];
      if (t.dipakai) meta.push('dipakai di ' + t.dipakai + ' baris slip');
      if (t.khusus) meta.push(t.khusus + ' pengaturan per orang');
      return '<tr data-row="' + t.id + '"' + (t.aktif ? '' : ' class="muted"') + '>' +
        '<td><div class="tf-name"><strong>' + esc(t.nama) + '</strong>' + (unset ? '<span class="badge badge--danger">Belum diatur</span>' : '') + '</div>' +
          (unset ? '<small class="tf-note">Tidak tampil di slip freelance sampai harga diisi.</small>' : '') +
          (meta.length ? '<small class="muted">' + esc(meta.join(' · ')) + '</small>' : '') + '</td>' +
        '<td class="r"><input class="input input--money tf-in" data-f="fee" value="' + (t.fee_per_hari ? MH.num(t.fee_per_hari) : '') + '" placeholder="0" aria-label="Fee ' + esc(t.nama) + '"></td>' +
        '<td><select class="input tf-in" data-f="satuan" aria-label="Satuan ' + esc(t.nama) + '">' + satuanOptions(t.satuan) + '</select></td>' +
        '<td><label class="switch"><input type="checkbox" data-f="aktif"' + (t.aktif ? ' checked' : '') + '><span class="switch__track" aria-hidden="true"></span><span>Aktif</span></label></td>' +
        '<td><div class="adm-actions"><button type="button" class="btn btn--primary" data-save="' + t.id + '"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span></button></div></td>' +
        '</tr>';
    }).join('');
    $$('[data-f="fee"]', body).forEach(MH.moneyInput);
  }

  function render() {
    renderTabs();
    $('#tf-add-label').textContent = tab === 'freelance' ? 'Tambah tarif freelance' : 'Tambah';
    var list = tarif.filter(function (t) { return t.tipe === tab; });
    if (list.length && tab === 'freelance') { renderInline(list); return; }
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="5" class="empty">Belum ada tarif ' + TIPE[tab].toLowerCase() + '. Klik <strong>Tambah</strong>.</td></tr>';
      return;
    }
    body.innerHTML = list.map(function (t) {
      var meta = [];
      if (t.dipakai) meta.push('dipakai di ' + t.dipakai + ' baris slip');
      if (t.khusus) meta.push(t.khusus + ' fee khusus');
      return '<tr' + (t.aktif ? '' : ' class="muted"') + '>' +
        '<td class="strong">' + esc(t.nama) + (meta.length ? '<br><small class="muted">' + esc(meta.join(' · ')) + '</small>' : '') + '</td>' +
        '<td class="r">' + (t.fee_per_hari ? MH.rupiah(t.fee_per_hari) : '<span class="muted">Belum diisi</span>') + '</td>' +
        '<td>' + esc(SATUAN[t.satuan]) + '</td>' +
        '<td><span class="badge' + (t.aktif ? '' : ' badge--muted') + '">' + (t.aktif ? 'Aktif' : 'Nonaktif') + '</span></td>' +
        '<td><div class="adm-actions">' +
          '<button type="button" class="btn btn--secondary" data-edit="' + t.id + '">Ubah</button>' +
          '<button type="button" class="btn btn--danger-ghost" data-toggle="' + t.id + '">' + (t.aktif ? 'Nonaktifkan' : 'Aktifkan') + '</button>' +
        '</div></td></tr>';
    }).join('');
  }
  function showErr(box, err) { box.innerHTML = MH.errorHtml(err.message); box.hidden = false; }
  function find(id) { return tarif.find(function (t) { return t.id === Number(id); }); }

  MH.api('api/tarif.php').then(function (d) { tarif = d.items; render(); }).catch(function (e) { showErr(listErr, e); });

  $('#tf-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tipe]');
    if (!b) return;
    tab = b.dataset.tipe;
    render();
  });

  var editTipe = 'inhouse';
  function open(t) {
    form.reset(); formErr.hidden = true;
    editTipe = t ? t.tipe : tab;
    f.tid.value = t ? t.id : '';
    f.nama.value = t ? t.nama : '';
    MH.setMoney(f.fee_per_hari, t ? t.fee_per_hari : 0);
    f.satuan.value = t ? t.satuan : 'hari';
    f.aktif.checked = t ? t.aktif : true;
    $('#tf-modal-title').textContent = (t ? 'Ubah' : 'Tambah') + ' Tarif ' + TIPE[editTipe];
    $('#tf-form-tipe').textContent = 'Tarif ini hanya bisa dipilih karyawan ' + TIPE[editTipe].toLowerCase() + '.';
    MH.openModal(modal);
  }

  $('#tf-add').addEventListener('click', function () { open(null); });

  function put(t, changes) {
    return MH.api('api/tarif.php', { method: 'PUT', body: Object.assign({
      id: t.id, nama: t.nama, fee_per_hari: t.fee_per_hari, satuan: t.satuan, aktif: t.aktif
    }, changes) }).then(function (d) { tarif = d.items; render(); });
  }

  body.addEventListener('click', function (e) {
    var sv = e.target.closest('[data-save]');
    if (sv) {
      var tr = sv.closest('[data-row]'), t = find(sv.dataset.save);
      sv.disabled = true; sv.classList.add('is-loading'); listErr.hidden = true;
      put(t, {
        fee_per_hari: MH.parseRupiah($('[data-f="fee"]', tr).value),
        satuan: $('[data-f="satuan"]', tr).value,
        aktif: $('[data-f="aktif"]', tr).checked
      }).then(function () {
        var b = body.querySelector('[data-save="' + t.id + '"]');
        if (b) { $('span:last-child', b).textContent = 'Tersimpan'; setTimeout(function () { if (b.isConnected) $('span:last-child', b).textContent = 'Simpan'; }, 1500); }
      }).catch(function (err) { showErr(listErr, err); sv.disabled = false; sv.classList.remove('is-loading'); });
      return;
    }
    var b = e.target.closest('[data-edit]');
    if (b) return open(find(b.dataset.edit));
    var tg = e.target.closest('[data-toggle]');
    if (!tg) return;
    var t = find(tg.dataset.toggle);
    tg.disabled = true; listErr.hidden = true;
    put(t, { aktif: !t.aktif }).catch(function (err) { showErr(listErr, err); tg.disabled = false; });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var id = Number(f.tid.value) || null;
    var data = { nama: f.nama.value, fee_per_hari: MH.parseRupiah(f.fee_per_hari.value), satuan: f.satuan.value, aktif: f.aktif.checked };
    save.disabled = true; save.classList.add('is-loading'); formErr.hidden = true;
    var req = id ? put(find(id), data)
                 : MH.api('api/tarif.php', { method: 'POST', body: Object.assign({ tipe: editTipe }, data) })
                     .then(function (d) { tarif = d.items; render(); });
    req.then(function () { MH.closeModal(modal); })
      .catch(function (err) { showErr(formErr, err); })
      .finally(function () { save.disabled = false; save.classList.remove('is-loading'); });
  });

  /* ---------- Pesan ---------- */
  var ps = $('#ps-form'), pe = ps.elements, psSave = $('#ps-save'), psErr = $('#ps-error'), saved = $('#ps-saved');
  function fillSettings(s) {
    pe.pesan_semangat.value = s.pesan_semangat || '';
    pe.pesan_semangat_intern.value = s.pesan_semangat_intern || '';
    pe.wa_admin.value = s.wa_admin || '';
    pe.info_bayar_freelance.value = s.info_bayar_freelance || '';
    pe.info_invoice.value = s.info_invoice || '';
    saved.textContent = s.updated_at ? 'Terakhir disimpan ' + MH.when(s.updated_at) + ' oleh ' + (s.updated_by || 'Admin') : '';
  }
  MH.api('api/settings.php').then(function (d) { fillSettings(d.settings); }).catch(function (e) { showErr(psErr, e); });

  ps.addEventListener('submit', function (e) {
    e.preventDefault();
    psSave.disabled = true; psSave.classList.add('is-loading'); psErr.hidden = true;
    MH.api('api/settings.php', { method: 'PUT', body: { pesan_semangat: pe.pesan_semangat.value, pesan_semangat_intern: pe.pesan_semangat_intern.value, wa_admin: pe.wa_admin.value, info_bayar_freelance: pe.info_bayar_freelance.value, info_invoice: pe.info_invoice.value } })
      .then(function (d) { fillSettings(d.settings); })
      .catch(function (err) { showErr(psErr, err); })
      .finally(function () { psSave.disabled = false; psSave.classList.remove('is-loading'); });
  });

  // Navbar pesan: satu isian tampil satu waktu; Simpan tetap menyimpan semuanya
  $('#ps-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-p]');
    if (!b) return;
    $$('[data-p]', this).forEach(function (x) { x.classList.toggle('is-active', x === b); x.setAttribute('aria-selected', x === b); });
    $$('.field[data-p]', ps).forEach(function (x) { x.hidden = x.dataset.p !== b.dataset.p; });
  });

  /* ---------- Layanan & Tugas Standar (Jadwal › Tugas) ----------
     State = [{key, label, tugas: [{judul, hari}]}]; 'umum' selalu pertama & tidak bisa dihapus. */
  var ly = [], lyOn = 0, lyTabs = $('#ly-tabs'), lyList = $('#ly-list'), lyErr = $('#ly-error'), lySaved = $('#ly-saved'), lySave = $('#ly-save');
  var lyEsc = MH.esc;
  var I_TRASH = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  var I_PLUS = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

  function lyRenderTabs() {
    lyTabs.innerHTML = ly.map(function (g, gi) {
      return '<button type="button" class="seg__btn' + (gi === lyOn ? ' is-active' : '') + '" role="tab" aria-selected="' + (gi === lyOn) + '" data-ly="' + gi + '">' + lyEsc(g.label.trim() || 'Tanpa nama') + '</button>';
    }).join('');
  }
  lyTabs.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ly]');
    if (b) { lyOn = Number(b.dataset.ly); lyRender(); }
  });
  function lyRender(focusSel) {
    lyOn = Math.max(0, Math.min(lyOn, ly.length - 1));
    lyRenderTabs();
    lyList.innerHTML = ly.map(function (g, gi) {
      if (gi !== lyOn) return '';
      var umum = g.key === 'umum';
      return '<div class="ly-group' + (umum ? ' ly-group--umum' : '') + '" data-g="' + gi + '">' +
        '<div class="ly-group__head">' +
          '<input class="input ly-group__name" data-f="label" value="' + lyEsc(g.label) + '" maxlength="40" aria-label="Nama layanan"' + (umum ? ' readonly' : '') + '>' +
          (umum ? '<span class="ly-tag">Selalu ikut</span>' : '<button type="button" class="btn-icon ly-del" data-del-g aria-label="Hapus layanan ' + lyEsc(g.label) + '">' + I_TRASH + '</button>') +
        '</div>' +
        '<ul class="ly-tasks">' + g.tugas.map(function (t, ti) {
          return '<li class="ly-task" data-t="' + ti + '">' +
            '<input class="input" data-f="judul" value="' + lyEsc(t.judul) + '" maxlength="120" placeholder="Nama tugas" aria-label="Nama tugas">' +
            '<label class="ly-h"><span>H+</span><input class="input num" data-f="hari" type="number" min="0" max="90" value="' + t.hari + '" aria-label="Deadline H+ hari"></label>' +
            '<button type="button" class="btn-icon ly-del" data-del-t aria-label="Hapus tugas">' + I_TRASH + '</button></li>';
        }).join('') + '</ul>' +
        '<button type="button" class="ly-addtask" data-add-t>' + I_PLUS + 'Tambah tugas</button>' +
      '</div>';
    }).join('');
    if (focusSel) { var el = $(focusSel, lyList); if (el) el.focus(); }
  }
  function lyDirty() { lySaved.textContent = 'Belum disimpan'; }

  lyList.addEventListener('input', function (e) {
    var g = e.target.closest('[data-g]'); if (!g) return;
    var grp = ly[Number(g.dataset.g)], t = e.target.closest('[data-t]'), f = e.target.dataset.f;
    if (f === 'label') { grp.label = e.target.value; lyRenderTabs(); }
    else if (t && f === 'judul') grp.tugas[Number(t.dataset.t)].judul = e.target.value;
    else if (t && f === 'hari') grp.tugas[Number(t.dataset.t)].hari = Math.max(0, Math.min(90, parseInt(e.target.value, 10) || 0));
    lyDirty();
  });
  lyList.addEventListener('click', function (e) {
    var g = e.target.closest('[data-g]'); if (!g) return;
    var gi = Number(g.dataset.g), grp = ly[gi];
    if (e.target.closest('[data-add-t]')) {
      grp.tugas.push({ judul: '', hari: 1 });
      lyRender('[data-g="' + gi + '"] [data-t="' + (grp.tugas.length - 1) + '"] [data-f="judul"]'); lyDirty();
    } else if (e.target.closest('[data-del-t]')) {
      grp.tugas.splice(Number(e.target.closest('[data-t]').dataset.t), 1); lyRender(); lyDirty();
    } else if (e.target.closest('[data-del-g]')) {
      var b = e.target.closest('[data-del-g]');
      if (!b.classList.contains('is-armed')) {   // klik dua kali untuk menghapus (tanpa dialog browser)
        b.classList.add('is-armed'); b.title = 'Klik lagi untuk menghapus';
        setTimeout(function () { b.classList.remove('is-armed'); b.title = ''; }, 2500);
        return;
      }
      ly.splice(gi, 1); lyRender(); lyDirty();
    }
  });
  $('#ly-add').addEventListener('click', function () {
    ly.push({ key: 'l' + Date.now().toString(36), label: 'Layanan baru', tugas: [{ judul: '', hari: 1 }] });
    lyOn = ly.length - 1;
    lyRender('[data-g="' + (ly.length - 1) + '"] [data-f="label"]');
    var inp = $('[data-g="' + (ly.length - 1) + '"] [data-f="label"]', lyList); if (inp) inp.select();
    lyDirty();
  });
  lySave.addEventListener('click', function () {
    lyErr.hidden = true; lySave.disabled = true; lySave.classList.add('is-loading');
    MH.api('api/tugas.php', { method: 'PUT', body: { layanan_set: ly } })
      .then(function (d) { ly = d.layanan; lyRender(); lySaved.textContent = 'Tersimpan'; MH.toast('Layanan & tugas standar disimpan'); })
      .catch(function (err) { showErr(lyErr, err); })
      .finally(function () { lySave.disabled = false; lySave.classList.remove('is-loading'); });
  });
  MH.api('api/tugas.php?layanan=1').then(function (d) { ly = d.layanan; lyRender(); })
    .catch(function (e) { lyList.innerHTML = ''; showErr(lyErr, e); });

  /* ---------- WhatsApp (Fonnte): status perangkat + kirim pesan tes ---------- */
  var waStatus = $('#wa-status'), waInfo = $('#wa-info'), waForm = $('#wa-form'), waErr = $('#wa-error'), waOk = $('#wa-ok'), waSend = $('#wa-send');
  function renderWa(f) {
    var esc = MH.esc;
    if (!f.configured) {
      waStatus.textContent = 'Belum disambungkan'; waStatus.className = 'wa-status';
      waInfo.innerHTML = '<ol class="wa-steps">' +
        '<li>Daftar / masuk di <a href="https://md.fonnte.com" target="_blank" rel="noopener">md.fonnte.com</a>, tambah perangkat dengan nomor WA Anda.</li>' +
        '<li>Klik <strong>Connect</strong> lalu scan QR dari WhatsApp di HP (Perangkat tertaut).</li>' +
        '<li>Salin <strong>Token</strong> perangkat itu ke Vercel → Settings → Environment Variables sebagai <code>FONNTE_TOKEN</code>, lalu Redeploy.</li></ol>';
      waForm.hidden = true;
      return;
    }
    if (!f.ok) {
      waStatus.textContent = 'Bermasalah'; waStatus.className = 'wa-status is-bad';
      waInfo.innerHTML = '<p class="wa-note">' + esc(f.reason || 'Token Fonnte tidak valid.') + ' Periksa FONNTE_TOKEN di Vercel.</p>';
      waForm.hidden = true;
      return;
    }
    waStatus.textContent = f.connected ? 'Tersambung' : 'Terputus';
    waStatus.className = 'wa-status' + (f.connected ? ' is-on' : ' is-bad');
    var rows = [['Nomor', f.device || '—'], ['Nama', f.name || '—'], ['Kuota', f.quota || '—'], ['Paket', f.package || '—']];
    waInfo.innerHTML = '<dl class="wa-dl">' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd class="num">' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>' +
      (f.connected ? '' : '<p class="wa-note">WhatsApp terputus dari Fonnte. Buka md.fonnte.com → perangkat → Connect, lalu scan QR lagi.</p>');
    waForm.hidden = false;
    if (!$('#wa-target').value && pe.wa_admin.value) $('#wa-target').value = pe.wa_admin.value;
  }
  MH.api('api/fonnte.php').then(function (d) { renderWa(d.fonnte); })
    .catch(function (e) { waStatus.textContent = 'Gagal memeriksa'; waStatus.className = 'wa-status is-bad'; showErr(waErr, e); waErr.hidden = false; });
  // Grup WhatsApp: tombol "Muat grup" (klik lagi = segarkan dari WA) → isi pilihan; pilih grup = kolom nomor disembunyikan
  var waGroup = $('#wa-group'), waLoad = $('#wa-groups-load'), waGroupsLoaded = false;
  waGroup.addEventListener('change', function () { $('#wa-target-field').hidden = !!waGroup.value; });
  waLoad.addEventListener('click', function () {
    waLoad.disabled = true; waErr.hidden = true; waOk.textContent = '';
    var pilih = waGroup.value;
    MH.api('api/fonnte.php?groups=1' + (waGroupsLoaded ? '&refresh=1' : ''))
      .then(function (d) {
        waGroupsLoaded = true;
        waGroup.innerHTML = '<option value="">Nomor WhatsApp…</option>' + d.groups.map(function (g) {
          return '<option value="' + MH.esc(g.id) + '">Grup: ' + MH.esc(g.name) + '</option>';
        }).join('');
        if (pilih && d.groups.some(function (g) { return g.id === pilih; })) waGroup.value = pilih;
        waLoad.textContent = 'Segarkan grup';
        waOk.textContent = d.groups.length ? d.groups.length + ' grup dimuat — pilih di daftar.' : 'Tidak ada grup. Klik "Segarkan grup" bila baru bergabung.';
        $('#wa-target-field').hidden = !!waGroup.value;
      })
      .catch(function (err) { showErr(waErr, err); })
      .finally(function () { waLoad.disabled = false; });
  });
  waForm.addEventListener('submit', function (e) {
    e.preventDefault();
    waSend.disabled = true; waSend.classList.add('is-loading'); waErr.hidden = true; waOk.textContent = '';
    var keGrup = !!waGroup.value;
    MH.api('api/fonnte.php', { method: 'POST', body: { target: keGrup ? waGroup.value : $('#wa-target').value, message: $('#wa-msg').value } })
      .then(function () { waOk.textContent = keGrup ? 'Pesan tes terkirim ke grup — cek WhatsApp.' : 'Pesan tes terkirim — cek WhatsApp tujuan.'; })
      .catch(function (err) { showErr(waErr, err); })
      .finally(function () { waSend.disabled = false; waSend.classList.remove('is-loading'); });
  });
})();

/* Menu halaman Pengaturan (PENGATURAN_MENU di pengaturan.php). Bagian awal dipilih server; di sini hanya
   perpindahan tab + URL ikut berubah (replaceState) supaya refresh tetap di tab yang sama. */
(function () {
  'use strict';
  var bar = document.getElementById('ptabs');
  if (!bar) return;
  var btns = Array.prototype.slice.call(bar.querySelectorAll('[role="tab"]'));

  function select(name, focus) {
    btns.forEach(function (b) {
      var on = b.dataset.tab === name;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      document.getElementById(b.getAttribute('aria-controls')).hidden = !on;
      if (on && focus) b.focus();
      if (on && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;   // HP: menu bisa digeser
    });
    var url = new URL(location.href);
    if (name === btns[0].dataset.tab) url.searchParams.delete('tab'); else url.searchParams.set('tab', name);
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    window.dispatchEvent(new Event('resize'));   // peta Lokasi Absen (Leaflet) dibuat saat tab tersembunyi → hitung ulang ukuran
  }

  bar.addEventListener('click', function (e) {
    var b = e.target.closest('[role="tab"]');
    if (b) select(b.dataset.tab, false);
  });
  if (location.hash === '#lokasi') select('lokasi', false);   // dari banner Dashboard
  else select(bar.querySelector('[aria-selected="true"]').dataset.tab, false);
  // Panah, Home/End antar bagian
  bar.addEventListener('keydown', function (e) {
    var i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    var n = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: btns.length - 1 }[e.key];
    if (n === undefined) return;
    e.preventDefault();
    select(btns[(n + btns.length) % btns.length].dataset.tab, true);
  });
})();
