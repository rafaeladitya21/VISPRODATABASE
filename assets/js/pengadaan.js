/* Pengadaan barang — Admin (pengadaan.php) & karyawan (karyawan/pengadaan.php) · api/pengadaan.php */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var API = 'api/pengadaan.php';   // halaman karyawan memakai <base href="../">
  var st = { items: [], opsi: null, admin: false, me: 0, f: 'aktif', q: '' };
  var LANGKAH = ['diajukan', 'disetujui', 'dibeli', 'diterima'];
  var FILTER = {
    aktif: function (p) { return p.status === 'diajukan' || p.status === 'disetujui' || p.status === 'dibeli'; },
    diajukan: function (p) { return p.status === 'diajukan'; },
    disetujui: function (p) { return p.status === 'disetujui'; },
    dibeli: function (p) { return p.status === 'dibeli'; },
    selesai: function (p) { return p.status === 'diterima'; },
    semua: function () { return true; }
  };
  /* Dialog pindah status: judul, label tombol, label catatan, catatan wajib? */
  var AKSI = {
    disetujui:  { t: 'Setujui pengajuan', ok: 'Setujui', cat: 'Catatan untuk pemohon' },
    ditolak:    { t: 'Tolak pengajuan', ok: 'Tolak', cat: 'Alasan penolakan', wajib: true },
    dibeli:     { t: 'Tandai sudah dibeli', ok: 'Simpan pembelian', cat: 'Catatan' },
    diterima:   { t: 'Barang sudah diterima', ok: 'Konfirmasi diterima', cat: 'Catatan (kondisi barang, dll.)' },
    dibatalkan: { t: 'Batalkan pengajuan', ok: 'Batalkan pengajuan', cat: 'Alasan dibatalkan' },
    diajukan:   { t: 'Buka lagi pengajuan', ok: 'Buka lagi', cat: 'Catatan' }
  };

  var el = { list: $('#pd-list'), err: $('#pd-error'), q: $('#pd-q'),
             modal: $('#pd-modal'), form: $('#pd-form'), formErr: $('#pd-form-error'),
             act: $('#pd-act'), actForm: $('#pd-act-form'), actErr: $('#pd-act-error') };

  function rp(n) { return MH.rupiah(n); }
  /** Nama toko dari link pembelian → label tombol "Buka di Shopee" */
  var TOKO = [['shopee', 'Shopee'], ['shp.ee', 'Shopee'], ['tokopedia', 'Tokopedia'], ['tokopedia.link', 'Tokopedia'], ['lazada', 'Lazada'],
              ['tiktok', 'TikTok Shop'], ['blibli', 'Blibli'], ['bukalapak', 'Bukalapak'], ['amazon', 'Amazon'], ['aliexpress', 'AliExpress']];
  function tokoDari(url) {
    var h = '';
    try { h = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return 'link pembelian'; }
    for (var i = 0; i < TOKO.length; i++) if (h.indexOf(TOKO[i][0]) >= 0) return TOKO[i][1];
    return h;
  }
  /** Sama dengan pgd_link() di server: ambil link dari teks tempelan Bagikan, lengkapi https:// */
  function rapikanLink(s) {
    s = String(s || '').trim();
    if (!s) return '';
    var m = s.match(/https?:\/\/[^\s<>"]+/i), u;
    if (m) u = m[0];
    else {
      m = s.match(/(?:^|[^@\w.-])((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"]*)?)/i);
      if (!m) return s;   // biarkan; server yang menolak dengan pesan jelas
      u = 'https://' + m[1];
    }
    return u.replace(/[.,;:!?)\]}']+$/, '');
  }
  function bukaLink(url, ikon) {
    return '<a class="pd-open" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(url) + '">' + MH.icon(ikon || 'ext') +
      'Buka di ' + esc(tokoDari(url)) + '</a>';
  }
  function showErr(box, msg) { box.innerHTML = msg ? MH.errorHtml(msg) : ''; box.hidden = !msg; }
  function busy(btn, on) { btn.disabled = on; btn.classList.toggle('is-loading', on); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function load() {
    return MH.api(API).then(apply).catch(function (e) { el.list.innerHTML = ''; showErr(el.err, e.message); });
  }
  function apply(d) {
    showErr(el.err, '');
    st.items = d.items; st.admin = !!d.me.admin; st.me = d.me.id;
    if (d.opsi) { st.opsi = d.opsi; fillOptions(); }
    if (d.ringkasan) renderSum(d.ringkasan);
    render();
  }

  /* ---------- Ringkasan (Admin) ---------- */
  function renderSum(r) {
    $$('[data-s]').forEach(function (x) {
      var k = x.dataset.s, v = r[k];
      if (k === 'mendesak') x.textContent = v ? v + ' mendesak' : 'tidak ada yang mendesak';
      else if (k === 'anggaran_disetujui') x.textContent = v ? 'perkiraan ' + rp(v) : 'tanpa perkiraan harga';
      else if (k === 'belanja_bulan_ini') x.textContent = rp(v);
      else x.textContent = MH.num(v);
      if (k === 'mendesak') x.classList.toggle('is-danger', !!v);
    });
  }

  /* ---------- Daftar ---------- */
  function cocok(p) {
    if (!st.q) return true;
    return [p.nama_barang, p.kategori, p.pemohon, p.keperluan, p.invoice_no, p.event_name, p.toko]
      .join(' ').toLowerCase().indexOf(st.q) >= 0;
  }
  function render() {
    Object.keys(FILTER).forEach(function (k) {
      var c = $('[data-c="' + k + '"]');
      if (c) c.textContent = st.items.filter(FILTER[k]).length;
    });
    var rows = st.items.filter(FILTER[st.f]).filter(cocok);
    if (!rows.length) {
      el.list.innerHTML = '<p class="ak-empty">' + (st.q ? 'Tidak ada yang cocok dengan pencarian.'
        : st.f === 'aktif' ? 'Tidak ada pengajuan yang sedang berjalan. Klik <b>Ajukan Barang</b> untuk membuat pengajuan.'
        : 'Belum ada pengajuan di sini.') + '</p>';
      return;
    }
    el.list.innerHTML = rows.map(card).join('');
  }

  function steps(p) {
    if (p.status === 'ditolak' || p.status === 'dibatalkan') {
      return '<div class="pd-steps is-stop"><span class="pd-step is-done">Diajukan</span><span class="pd-step is-stop">' + esc(p.status_label) + '</span></div>';
    }
    var at = LANGKAH.indexOf(p.status);
    return '<ol class="pd-steps">' + LANGKAH.map(function (s, i) {
      return '<li class="pd-step' + (i < at ? ' is-done' : i === at ? ' is-now' : '') + '">' + esc(st.opsi.status[s]) + '</li>';
    }).join('') + '</ol>';
  }

  function actions(p) {
    var b = [];
    function btn(label, attr, primary) { b.push('<button type="button" class="btn ' + (primary ? 'btn--primary' : 'btn--secondary') + ' pd-btn" ' + attr + '>' + label + '</button>'); }
    if (st.admin) {
      if (p.status === 'diajukan') { btn('Setujui', 'data-go="disetujui"', true); btn('Tolak', 'data-go="ditolak"'); }
      if (p.status === 'disetujui') { btn('Tandai sudah dibeli', 'data-go="dibeli"', true); btn('Batalkan', 'data-go="dibatalkan"'); }
      if (p.status === 'dibeli') btn('Barang diterima', 'data-go="diterima"', true);
      if (p.status === 'ditolak' || p.status === 'dibatalkan') btn('Buka lagi', 'data-go="diajukan"');
      if (p.status !== 'diterima') btn('Ubah', 'data-edit');
      b.push('<button type="button" class="pd-del" data-del aria-label="Hapus pengajuan">' + MH.icon('trash') + '</button>');
    } else if (p.status === 'diajukan') {
      btn('Ubah', 'data-edit'); btn('Batalkan', 'data-go="dibatalkan"');
    }
    return b.length ? '<div class="pd-card__act">' + b.join('') + '</div>' : '';
  }

  function card(p) {
    var lewat = p.butuh_tanggal && p.butuh_tanggal < today() && FILTER.aktif(p);
    var meta = [esc(p.kategori)];
    if (st.admin && p.pemohon) meta.push('oleh <b>' + esc(p.pemohon) + '</b>');
    meta.push('diajukan ' + esc(MH.date(p.created_at)));
    if (p.butuh_tanggal) meta.push('<span class="' + (lewat ? 'pd-late' : '') + '">butuh sebelum ' + esc(MH.date(p.butuh_tanggal)) + '</span>');
    if (p.invoice_no) meta.push('event ' + esc(p.event_name || p.invoice_no));

    var uang = [];
    if (p.total_perkiraan !== null) uang.push('<div><small>Perkiraan</small><strong class="num">' + rp(p.total_perkiraan) + '</strong>' +
      (p.jumlah > 1 ? '<em>' + MH.num(p.jumlah) + ' × ' + rp(p.harga_perkiraan) + '</em>' : '') + '</div>');
    if (p.harga_realisasi !== null) uang.push('<div><small>Dibeli</small><strong class="num">' + rp(p.harga_realisasi) + '</strong><em>' +
      [p.toko, p.tanggal_beli ? MH.date(p.tanggal_beli) : ''].filter(Boolean).map(esc).join(' · ') + '</em></div>');
    var links = [];
    if (p.link_referensi) links.push(bukaLink(p.link_referensi));
    if (p.nota_url) links.push('<a href="' + esc(p.nota_url) + '" target="_blank" rel="noopener noreferrer">' + MH.icon('doc') + 'Lihat nota</a>');
    if (p.inventaris_nama) links.push((st.admin ? '<a href="inventaris.php">' : '<span>') + MH.icon('check') + 'Masuk inventaris: ' + esc(p.inventaris_nama) + (st.admin ? '</a>' : '</span>'));

    return '<article class="pd-card is-' + p.status + '" data-id="' + p.id + '">' +
      '<header class="pd-card__head"><div class="pd-card__title"><h3>' + esc(p.nama_barang) +
        ' <span class="pd-qtytag num">× ' + MH.num(p.jumlah) + ' ' + esc(p.satuan) + '</span></h3>' +
        '<p class="pd-meta">' + meta.join(' · ') + '</p></div>' +
        '<div class="badge-row">' + (p.prioritas === 'mendesak' ? '<span class="badge badge--danger">Mendesak</span>' : p.prioritas === 'rendah' ? '<span class="badge badge--muted">Prioritas rendah</span>' : '') +
        '<span class="badge pd-badge--' + p.status + '">' + esc(p.status_label) + '</span></div></header>' +
      '<p class="pd-perlu">' + esc(p.keperluan) + '</p>' +
      (uang.length ? '<div class="pd-money">' + uang.join('') + '</div>' : '') +
      (links.length ? '<div class="pd-links">' + links.join('') + '</div>' : '') +
      (p.catatan_admin ? '<p class="pd-note"><b>' + esc(p.pemutus || 'Admin') + ':</b> ' + esc(p.catatan_admin) + '</p>' : '') +
      '<footer class="pd-card__foot">' + steps(p) + actions(p) + '</footer>' +
    '</article>';
  }

  /* ---------- Form ajukan / ubah ---------- */
  function opt(v, label, sel) { return '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function fillOptions() {
    var o = st.opsi;
    $('#pd-kat').innerHTML = o.kategori.map(function (k) { return opt(k, k, k === 'Lainnya'); }).join('');
    $('#pd-sat').innerHTML = o.satuan.map(function (k) { return opt(k, k); }).join('');
    $('#pd-prio').innerHTML = Object.keys(o.prioritas).map(function (k) { return opt(k, o.prioritas[k], k === 'normal'); }).join('');
    $('#pd-ev').innerHTML = opt('', '— Tidak terkait event —') + o.events.map(function (e) { return opt(e.id, e.label); }).join('');
  }
  var harga = $('#pd-harga'), jml = $('#pd-jml');
  MH.moneyInput(harga); MH.moneyInput($('#pd-real'));
  function syncTotal() {
    var h = MH.parseRupiah(harga.value), n = Number(jml.value) || 0;
    $('#pd-total').textContent = h && n > 1 ? 'Total ' + rp(h * n) : '';
  }
  harga.addEventListener('input', syncTotal);
  // Tempel teks Bagikan ("Cek produk ini … https://…") → kolom langsung berisi link-nya saja
  ['#pd-link', '#pd-nota'].forEach(function (s) { $(s).addEventListener('change', function () { this.value = rapikanLink(this.value); }); }); jml.addEventListener('input', syncTotal);

  function openForm(p) {
    el.form.reset();
    var f = el.form.elements;
    f.id.value = p ? p.id : '';
    $('#pd-modal-title').textContent = p ? 'Ubah Pengajuan' : 'Ajukan Barang';
    $('#pd-save-lbl').textContent = p ? 'Simpan Perubahan' : 'Kirim Pengajuan';
    if (p) {
      f.nama_barang.value = p.nama_barang; f.jumlah.value = p.jumlah; f.keperluan.value = p.keperluan;
      f.butuh_tanggal.value = p.butuh_tanggal || ''; f.link_referensi.value = p.link_referensi || '';
      f.prioritas.value = p.prioritas;
      ensure(f.kategori, p.kategori); ensure(f.satuan, p.satuan);
      ensure(f.transaction_id, p.transaction_id ? String(p.transaction_id) : '', p.invoice_no ? p.invoice_no + ' · ' + (p.event_name || '') : '');
      MH.setMoney(harga, p.harga_perkiraan);
    }
    syncTotal();
    showErr(el.formErr, '');
    MH.openModal(el.modal);
  }
  /** Pilih nilai; tambahkan opsinya bila belum ada (mis. kategori/event lama) */
  function ensure(sel, v, label) {
    if (v !== '' && !$$('option', sel).some(function (o) { return o.value === v; })) sel.insertAdjacentHTML('beforeend', opt(v, label || v));
    sel.value = v;
  }
  $('#pd-new').addEventListener('click', function () { if (st.opsi) openForm(null); });
  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = el.form.elements, btn = $('#pd-save');
    var body = {
      id: f.id.value ? Number(f.id.value) : undefined,
      nama_barang: f.nama_barang.value, kategori: f.kategori.value, jumlah: Number(f.jumlah.value),
      satuan: f.satuan.value, harga_perkiraan: harga.value ? MH.parseRupiah(harga.value) : null,
      keperluan: f.keperluan.value, prioritas: f.prioritas.value, butuh_tanggal: f.butuh_tanggal.value,
      transaction_id: f.transaction_id.value || null, link_referensi: rapikanLink(f.link_referensi.value)
    };
    if (!body.nama_barang.trim()) { showErr(el.formErr, 'Nama barang wajib diisi.'); f.nama_barang.focus(); return; }
    if (!body.keperluan.trim()) { showErr(el.formErr, 'Tulis untuk apa barang ini dibutuhkan.'); f.keperluan.focus(); return; }
    busy(btn, true); showErr(el.formErr, '');
    MH.api(API, { method: body.id ? 'PUT' : 'POST', body: body }).then(function (d) {
      MH.closeModal(el.modal); apply(d);
      MH.toast(body.id ? 'Pengajuan diperbarui' : 'Pengajuan terkirim ke Admin');
    }).catch(function (err) { showErr(el.formErr, err.message); }).finally(function () { busy(btn, false); });
  });

  /* ---------- Pindah status ---------- */
  var actState = null;
  function openAct(p, ke) {
    var a = AKSI[ke];
    actState = { p: p, ke: ke };
    el.actForm.reset();
    $('#pd-act-title').textContent = a.t;
    $('#pd-act-sub').textContent = p.nama_barang + ' × ' + MH.num(p.jumlah) + ' ' + p.satuan + (p.pemohon && st.admin ? ' · ' + p.pemohon : '');
    $('#pd-act-lbl').textContent = a.ok;
    $('#pd-cat-lbl').innerHTML = esc(a.cat) + (a.wajib ? '' : ' <span class="dft-opsional">(opsional)</span>');
    $$('[data-for]', el.actForm).forEach(function (x) { x.hidden = x.dataset.for !== ke; });
    $('#pd-act-ok').classList.toggle('btn--danger', ke === 'ditolak');
    if (ke === 'dibeli') {
      MH.setMoney($('#pd-real'), p.total_perkiraan);
      $('#pd-real-hint').textContent = p.total_perkiraan !== null ? 'Perkiraan awal ' + rp(p.total_perkiraan) : '';
      $('#pd-act-link').innerHTML = p.link_referensi ? bukaLink(p.link_referensi) + '<small>link dari pemohon</small>' : '';
      $('#pd-act-link').hidden = !p.link_referensi;
      $('#pd-tgl').value = today();
    }
    if (ke === 'diterima') {
      var inv = st.opsi.inventaris || [], low = p.nama_barang.toLowerCase();
      var same = inv.filter(function (i) { return i.name.toLowerCase() === low; })[0];
      $('#pd-inv').innerHTML = opt('', 'Tidak dimasukkan ke Inventaris') +
        opt('baru', same ? 'Tambah stok "' + same.name + '" (+' + p.jumlah + ')' : 'Buat item baru "' + p.nama_barang + '" (' + p.jumlah + ' unit)') +
        '<optgroup label="Tambah stok item yang sudah ada">' + inv.filter(function (i) { return i !== same; }).map(function (i) {
          return opt(String(i.id), i.name + ' · ' + i.category + ' (stok ' + i.qty + ')');
        }).join('') + '</optgroup>';
      var alat = st.opsi.kategori.indexOf(p.kategori) >= 0 && ['Perlengkapan Kantor', 'Habis Pakai', 'Perawatan & Servis', 'Komputer & Software'].indexOf(p.kategori) < 0;
      $('#pd-inv').value = alat ? 'baru' : '';
    }
    showErr(el.actErr, '');
    MH.openModal(el.act);
  }
  el.actForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var a = AKSI[actState.ke], btn = $('#pd-act-ok'), cat = $('#pd-cat').value;
    var body = { id: actState.p.id, status: actState.ke, catatan: cat };
    if (a.wajib && !cat.trim()) { showErr(el.actErr, 'Tulis alasannya supaya pemohon tahu.'); $('#pd-cat').focus(); return; }
    if (actState.ke === 'dibeli') {
      body.harga_realisasi = MH.parseRupiah($('#pd-real').value);
      body.tanggal_beli = $('#pd-tgl').value; body.toko = $('#pd-toko').value; body.nota_url = rapikanLink($('#pd-nota').value);
      if (!$('#pd-real').value) { showErr(el.actErr, 'Isi total harga pembelian.'); $('#pd-real').focus(); return; }
    }
    if (actState.ke === 'diterima') body.inventaris = $('#pd-inv').value;
    busy(btn, true); showErr(el.actErr, '');
    MH.api(API + '?action=status', { method: 'POST', body: body }).then(function (d) {
      MH.closeModal(el.act); apply(d);
      MH.toast(actState.p.nama_barang + ': ' + st.opsi.status[actState.ke].toLowerCase());
    }).catch(function (err) { showErr(el.actErr, err.message); }).finally(function () { busy(btn, false); });
  });

  /* ---------- Klik di kartu ---------- */
  el.list.addEventListener('click', function (e) {
    var c = e.target.closest('.pd-card');
    if (!c) return;
    var p = st.items.filter(function (x) { return x.id === Number(c.dataset.id); })[0];
    if (!p) return;
    var go = e.target.closest('[data-go]');
    if (go) return openAct(p, go.dataset.go);
    if (e.target.closest('[data-edit]')) return openForm(p);
    if (e.target.closest('[data-del]')) {
      MH.confirmDelete({
        window: 'Hapus Pengajuan', name: p.nama_barang, meta: [p.status_label, p.pemohon],
        desc: 'Pengajuan ini akan dihapus permanen (stok inventaris tidak berubah).', toast: 'Pengajuan dihapus',
        action: function (pin) { return MH.api(API + '?id=' + p.id, { method: 'DELETE', body: { pin: pin } }); },
        done: function (d) { if (d) apply(d); }
      });
    }
  });

  /* ---------- Filter ---------- */
  $$('[data-f]').forEach(function (b) {
    b.addEventListener('click', function () { setFilter(b.dataset.f); });
  });
  function setFilter(f) {
    st.f = f;
    $$('[data-f]').forEach(function (x) { var on = x.dataset.f === f; x.classList.toggle('is-active', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); });
    render();
  }
  $$('#pd-sum [data-go]').forEach(function (b) { b.addEventListener('click', function () { setFilter(b.dataset.go); el.list.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
  el.q.addEventListener('input', MH.debounce(function () { st.q = el.q.value.trim().toLowerCase(); render(); }, 150));

  load();
})();
