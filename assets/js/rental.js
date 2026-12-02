/* =========================================================
   Pengaturan › Rekanan Rental — tab Omah Visual (data Harga Alat, hanya dibaca) + tab per rekanan,
   filter kategori per tab, daftar alat + harga 8/12/24 jam,
   tambah/ubah/hapus alat & rekanan. Data: api/rental.php (terpisah dari Inventaris).
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc;
  var panel = document.getElementById('tab-rekanan-rental');
  if (!panel) return;

  var OV = 0;   // id tab Omah Visual (bukan rekanan; datanya dari tab Harga Alat)
  var state = { rekanan: [], alat: [], kategori: [], omah: [], omahKat: [], aktif: OV, cat: 'Semua', q: '', loaded: false };
  var chips = $('#rr-chips'), tabs = $('#rr-tabs'), body = $('#rr-body'), card = $('#rr-card'), empty = $('#rr-empty'), errBox = $('#rr-error');
  var search = $('#rr-search');

  function harga(n) { return n === null ? '<span class="muted">—</span>' : MH.rupiah(n); }
  /** Harga setelah diskon (dibulatkan ke rupiah), sama dengan tab Harga Alat: 30% → × 0,7 · 50% → × 0,5 */
  function diskon(n, bayar) { return n === null ? '<span class="muted">—</span>' : MH.rupiah(Math.round(n * bayar)); }
  function rekanan(id) { return state.rekanan.find(function (r) { return r.id === id; }) || null; }
  /** Alat di tab aktif (Omah Visual = data Harga Alat) */
  function tabItems() {
    return state.aktif === OV ? state.omah : state.alat.filter(function (a) { return a.rekanan_id === state.aktif; });
  }

  function apply(d, pilih) {
    state.rekanan = d.rekanan; state.alat = d.alat; state.kategori = d.kategori; state.loaded = true;
    state.omah = d.omah || []; state.omahKat = d.omah_kategori || [];
    if (pilih) state.aktif = pilih;
    if (state.aktif !== OV && !rekanan(state.aktif)) state.aktif = OV;
    render();
  }

  function load() {
    return MH.api('api/rental.php').then(function (d) { errBox.hidden = true; apply(d); }).catch(function (err) {
      errBox.innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
      errBox.hidden = false;
    });
  }

  function render() {
    tabs.innerHTML = [{ id: OV, nama: 'Omah Visual', jumlah: state.omah.length }].concat(state.rekanan).map(function (r) {
      var on = r.id === state.aktif;
      return '<button type="button" class="seg__btn' + (on ? ' is-active' : '') + '" role="tab" aria-selected="' + on + '" data-id="' + r.id + '">' +
        esc(r.nama) + ' <small class="num">' + r.jumlah + '</small></button>';
    }).join('');
    var ov = state.aktif === OV, r = ov ? null : rekanan(state.aktif);
    // Kolom 8 / 12 jam disembunyikan bila tidak ada satu pun alat rekanan ini yang punya harganya
    var ada = punya(tabItems());
    empty.hidden = true;
    card.hidden = !state.loaded;
    $('#rr-title').textContent = ov ? 'Omah Visual' : r.nama;
    $('#rr-sub').textContent = ov ? state.omah.length + ' alat · harga sewa milik sendiri per 24 jam (data tab Harga Alat) · Diskon 30% = bayar 70% · Diskon 50% = bayar setengah'
      : r.jumlah + ' alat · harga sewa per ' + ['8', '12', '24'].filter(function (j) { return j === '24' || ada['h' + j]; }).join(' / ') + ' jam' + (r.diskon ? ' · Diskon ' + r.diskon + '% = bayar ' + (100 - r.diskon) + '% dari harga 24 jam' : '');
    // Omah Visual: harga normal 24 jam + diskon 30% (bayar 70%) & 50% (bayar setengah), sama seperti tab Harga Alat
    $('#rr-th1').textContent = ov ? 'Harga Normal / 24 jam' : '8 Jam';
    $('#rr-th2').textContent = ov ? 'Diskon 30%' : '12 Jam';
    $('#rr-th3').textContent = ov ? 'Diskon 50%' : '24 Jam';
    $('#rr-th1').hidden = !ov && !ada.h8;
    $('#rr-th2').hidden = !ov && !ada.h12;
    var dk = r && r.diskon;   // diskon rekanan (persen dari harga 24 jam), mis. Kamera Malang 30%
    $('#rr-th4').hidden = !dk;
    $('#rr-th4').textContent = dk ? 'Diskon ' + dk + '% / 24 jam' : '';
    $('#rr-add').hidden = ov; $('#rr-edit-rek').hidden = ov; $('#rr-to-eq').hidden = !ov;
    renderChips();
    renderTable();
  }

  /** Filter kategori tab aktif (seperti Harga Alat): Semua + kategori yang punya alat, dengan jumlahnya */
  /** Harga 8 / 12 jam mana yang dipakai di daftar alat ini */
  function punya(items) {
    return {
      h8: items.some(function (a) { return a.harga_8 !== null; }),
      h12: items.some(function (a) { return a.harga_12 !== null; })
    };
  }

  function renderChips() {
    var items = tabItems(), counts = { 'Semua': items.length };
    items.forEach(function (a) { counts[a.kategori] = (counts[a.kategori] || 0) + 1; });
    if (!counts[state.cat]) state.cat = 'Semua';
    var urut = (state.aktif === OV ? state.omahKat : state.kategori).slice();
    Object.keys(counts).forEach(function (k) { if (k !== 'Semua' && urut.indexOf(k) < 0) urut.push(k); });
    chips.innerHTML = ['Semua'].concat(urut.filter(function (k) { return counts[k]; })).map(function (k) {
      var on = k === state.cat;
      return '<button type="button" class="seg__btn' + (on ? ' is-active' : '') + '" data-cat="' + esc(k) + '" aria-pressed="' + on + '">' +
        esc(k) + ' <small>' + counts[k] + '</small></button>';
    }).join('');
  }

  function renderTable() {
    var q = state.q.toLowerCase();
    var ov = state.aktif === OV, rk = ov ? null : rekanan(state.aktif), dk = rk && rk.diskon, ada = punya(tabItems());
    var cols = 3 + (ov || ada.h8 ? 1 : 0) + (ov || ada.h12 ? 1 : 0) + (dk ? 1 : 0);
    var rows = tabItems().filter(function (a) {
      return (state.cat === 'Semua' || a.kategori === state.cat) && (!q || (a.nama + ' ' + a.kategori + ' ' + (a.catatan || '')).toLowerCase().indexOf(q) !== -1);
    });
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="' + cols + '" class="empty">' + (q || state.cat !== 'Semua' ? 'Tidak ada alat yang cocok.' : ov ? 'Belum ada alat di Harga Alat.' : 'Belum ada alat — klik <strong>Tambah Alat</strong>.') + '</td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (a) {
      var sub = ov ? a.unit + ' unit' : a.catatan;
      return (ov ? '<tr>' : '<tr class="is-link" tabindex="0" data-id="' + a.id + '" aria-label="Ubah ' + esc(a.nama) + '">') +
        '<td><strong class="strong">' + esc(a.nama) + '</strong>' + (sub ? '<small class="eq-unit">' + esc(sub) + '</small>' : '') + '</td>' +
        '<td><span class="badge">' + esc(a.kategori) + '</span></td>' +
        (ov ? '<td class="r">' + harga(a.harga_24) + '</td>' +
              '<td class="r">' + diskon(a.harga_24, 0.7) + '</td>' +
              '<td class="r">' + diskon(a.harga_24, 0.5) + '</td>'
            : (ada.h8 ? '<td class="r">' + harga(a.harga_8) + '</td>' : '') +
              (ada.h12 ? '<td class="r">' + harga(a.harga_12) + '</td>' : '') +
              '<td class="r">' + harga(a.harga_24) + '</td>' +
              (dk ? '<td class="r">' + diskon(a.harga_24, (100 - dk) / 100) + '</td>' : '')) +
      '</tr>';
    }).join('');
  }

  tabs.addEventListener('click', function (e) {
    var b = e.target.closest('.seg__btn');
    if (!b) return;
    state.aktif = Number(b.dataset.id);
    state.cat = 'Semua';
    render();
  });
  chips.addEventListener('click', function (e) {
    var b = e.target.closest('.seg__btn');
    if (!b) return;
    state.cat = b.dataset.cat;
    renderChips();
    renderTable();
  });
  // Omah Visual hanya dibaca di sini — ubah harganya di tab Harga Alat
  $('#rr-to-eq').addEventListener('click', function () { document.getElementById('tabbtn-harga-alat').click(); });
  search.addEventListener('input', function () { state.q = search.value.trim(); renderTable(); });

  function showErr(box, msg) { box.innerHTML = MH.errorHtml(msg); box.hidden = false; }
  function busy(btn, on) { btn.disabled = on; btn.classList.toggle('is-loading', on); }

  /* ---------- Rekanan ---------- */
  var rekModal = $('#rr-rek-modal'), rekForm = $('#rr-rek-form'), rekErr = $('#rr-rek-err'), rekDel = $('#rr-rek-del');
  function openRek(r) {
    rekForm.reset(); rekErr.hidden = true;
    rekForm.elements.id.value = r ? r.id : '';
    rekForm.elements.nama.value = r ? r.nama : '';
    rekForm.elements.diskon.value = r && r.diskon ? r.diskon : '';
    $('#rr-rek-title').textContent = r ? 'Ubah Rekanan' : 'Tambah Rekanan';
    rekDel.hidden = !r;
    MH.openModal(rekModal);
    setTimeout(function () { rekForm.elements.nama.focus(); }, 40);
  }
  $('#rr-add-rek').addEventListener('click', function () { openRek(null); });
  $('#rr-edit-rek').addEventListener('click', function () { openRek(rekanan(state.aktif)); });

  rekForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var nama = rekForm.elements.nama.value.trim(), id = Number(rekForm.elements.id.value) || 0;
    if (!nama) { showErr(rekErr, 'Nama rekanan wajib diisi.'); rekForm.elements.nama.focus(); return; }
    var btn = $('#rr-rek-save');
    busy(btn, true);
    MH.api('api/rental.php?rekanan=1', { method: id ? 'PUT' : 'POST', body: { id: id || undefined, nama: nama, diskon: rekForm.elements.diskon.value.trim() } })
      .then(function (d) { apply(d, id || d.baru); MH.closeModal(rekModal); MH.toast(id ? 'Rekanan diubah' : 'Rekanan ditambahkan'); })
      .catch(function (err) { showErr(rekErr, err.message); })
      .finally(function () { busy(btn, false); });
  });

  rekDel.addEventListener('click', function () {
    var r = rekanan(Number(rekForm.elements.id.value));
    if (!r) return;
    MH.closeModal(rekModal);
    MH.confirmDelete({
      window: 'Hapus Rekanan',
      name: r.nama,
      meta: [r.jumlah + ' alat'],
      desc: 'Rekanan ini beserta semua daftar alat & harganya akan dihapus permanen.',
      toast: 'Rekanan dihapus',
      action: function (pin) { return MH.api('api/rental.php?rekanan=' + r.id, { method: 'DELETE', body: { pin: pin } }); },
      done: function (d) { if (d && d.rekanan) apply(d); }
    });
  });

  /* ---------- Alat ---------- */
  var modal = $('#rr-modal'), form = $('#rr-form'), err = $('#rr-err'), del = $('#rr-del');
  ['#rr-h8', '#rr-h12', '#rr-h24'].forEach(function (s) { MH.moneyInput($(s)); });

  function openAlat(a) {
    form.reset(); err.hidden = true;
    $('#rr-rekanan').innerHTML = state.rekanan.map(function (r) { return '<option value="' + r.id + '">' + esc(r.nama) + '</option>'; }).join('');
    $('#rr-kategori-list').innerHTML = state.kategori.map(function (k) { return '<option value="' + esc(k) + '">'; }).join('');
    form.elements.id.value = a ? a.id : '';
    form.elements.nama.value = a ? a.nama : '';
    form.elements.rekanan_id.value = a ? a.rekanan_id : state.aktif;
    form.elements.kategori.value = a ? a.kategori : '';
    MH.setMoney(form.elements.harga_8, a ? a.harga_8 || 0 : 0);
    MH.setMoney(form.elements.harga_12, a ? a.harga_12 || 0 : 0);
    MH.setMoney(form.elements.harga_24, a ? a.harga_24 || 0 : 0);
    form.elements.catatan.value = a ? a.catatan || '' : '';
    $('#rr-modal-title').textContent = a ? 'Ubah Alat' : 'Tambah Alat · ' + (rekanan(state.aktif) || {}).nama;
    del.hidden = !a;
    MH.openModal(modal);
    setTimeout(function () { form.elements.nama.focus(); }, 40);
  }
  $('#rr-add').addEventListener('click', function () { openAlat(null); });
  body.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-id]');
    if (tr) openAlat(state.alat.find(function (a) { return a.id === Number(tr.dataset.id); }));
  });
  body.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-id]')) { e.preventDefault(); e.target.click(); }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var id = Number(form.elements.id.value) || 0;
    var p = {
      id: id || undefined,
      rekanan_id: Number(form.elements.rekanan_id.value),
      nama: form.elements.nama.value.trim(),
      kategori: form.elements.kategori.value.trim(),
      harga_8: MH.parseRupiah(form.elements.harga_8.value) || null,
      harga_12: MH.parseRupiah(form.elements.harga_12.value) || null,
      harga_24: MH.parseRupiah(form.elements.harga_24.value) || null,
      catatan: form.elements.catatan.value.trim()
    };
    if (!p.nama) { showErr(err, 'Nama alat wajib diisi.'); form.elements.nama.focus(); return; }
    if (!p.harga_8 && !p.harga_12 && !p.harga_24) { showErr(err, 'Isi minimal satu harga sewa.'); form.elements.harga_24.focus(); return; }
    var btn = $('#rr-save');
    busy(btn, true);
    MH.api('api/rental.php', { method: id ? 'PUT' : 'POST', body: p })
      .then(function (d) { apply(d, p.rekanan_id); MH.closeModal(modal); MH.toast(id ? 'Alat diubah' : 'Alat ditambahkan'); })
      .catch(function (e2) { showErr(err, e2.message); })
      .finally(function () { busy(btn, false); });
  });

  del.addEventListener('click', function () {
    var a = state.alat.find(function (x) { return x.id === Number(form.elements.id.value); });
    if (!a) return;
    MH.closeModal(modal);
    MH.confirmDelete({
      window: 'Hapus Alat Rental',
      name: a.nama,
      meta: [(rekanan(a.rekanan_id) || {}).nama, a.kategori],
      desc: 'Alat ini akan dihapus dari daftar rekanan rental.',
      toast: 'Alat dihapus',
      action: function (pin) { return MH.api('api/rental.php?id=' + a.id, { method: 'DELETE', body: { pin: pin } }); },
      done: function (d) { if (d && d.alat) apply(d); }
    });
  });

  // Muat saat tab pertama kali dibuka (atau langsung bila halaman dibuka di tab ini)
  if (!panel.hidden) load();
  document.getElementById('tabbtn-rekanan-rental').addEventListener('click', function () { load(); });   // selalu muat ulang: harga Omah Visual bisa baru diubah di Harga Alat
  document.getElementById('ptabs').addEventListener('keydown', function () { setTimeout(function () { if (!panel.hidden && !state.loaded) load(); }, 0); });
})();
