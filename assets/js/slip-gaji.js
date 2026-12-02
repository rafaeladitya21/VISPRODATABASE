/* Slip Gaji — admin (api/payroll.php) */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc, rp = MH.rupiah;
  var D = window.MH_DATA || {};
  var params = new URLSearchParams(location.search);
  var TIPES = ['semua', 'inhouse', 'freelance'];
  var state = { status: params.get('status') || 'diajukan', periode: params.get('periode') || '',
                tipe: TIPES.indexOf(params.get('tipe')) !== -1 ? params.get('tipe') : 'semua', items: [], slip: null };

  var body = $('#pr-body'), modal = $('#pr-modal'), detail = $('#pr-detail'), err = $('#pr-error'), per = $('#pr-periode');
  per.value = state.periode;

  /* ---------- Rekening tujuan transfer (dari data akun karyawan) ---------- */
  var BANK_LOGO = {};
  try { BANK_LOGO = JSON.parse(($('#bank-logo') || {}).textContent || '{}') || {}; } catch (e) { BANK_LOGO = {}; }
  function bankLogo(b) {
    var k = String(b || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!k) return null;
    return BANK_LOGO[k] || BANK_LOGO[k.replace(/^bank/, '')] || BANK_LOGO['bank' + k] || null;
  }
  function bankHtml(b) {
    var src = bankLogo(b);
    return src ? '<img class="bk-mini" src="' + esc(src) + '" alt="' + esc(b) + '" title="' + esc(b) + '">' : '<b>' + esc(b || 'Bank') + '</b>';
  }
  /** Teks yang disalin: nomor rekening + atas nama sekaligus, mis. "1234567890 a.n. Nama Pemilik" */
  function teksRekening(r) { return r.no + (r.atas_nama ? ' a.n. ' + r.atas_nama : ''); }
  /** Baris kecil di daftar slip */
  function rekeningMini(s) {
    var r = s.rekening;
    if (!r) return '<small class="sg-rek is-none">' + MH.icon('alert') + 'Rekening belum diisi</small>';
    return '<small class="sg-rek">' + bankHtml(r.bank) + '<span class="num">' + esc(r.no) + '</span>' +
      (r.atas_nama ? '<span class="muted">a.n. ' + esc(r.atas_nama) + '</span>' : '') +
      '<button type="button" class="sg-copy" data-copy="' + esc(teksRekening(r)) + '" title="Salin no. rekening &amp; atas nama" aria-label="Salin rekening ' + esc(teksRekening(r)) + '">' + MH.icon('doc') + '</button></small>';
  }
  /** Kotak "Transfer ke" di detail slip */
  function rekeningBox(s) {
    var r = s.rekening;
    if (!r) {
      return '<div class="sg-transfer is-none">' + MH.icon('alert') + '<div><strong>Rekening ' + esc(s.karyawan.name) + ' belum diisi</strong>' +
        '<small>Lengkapi bank &amp; nomor rekening di Akun Karyawan sebelum transfer.</small></div><a class="btn btn--secondary" href="akun-karyawan.php">Akun Karyawan</a></div>';
    }
    return '<div class="sg-transfer"><p class="sg-transfer__label">Transfer ke</p>' +
      '<div class="sg-transfer__main"><span class="sg-transfer__bank">' + bankHtml(r.bank) + (bankLogo(r.bank) ? '<span>' + esc(r.bank) + '</span>' : '') + '</span>' +
        '<strong class="sg-transfer__no num">' + esc(r.no) + '</strong>' +
        // Satu tombol: menyalin nomor rekening + atas nama sekaligus
        '<button type="button" class="btn btn--secondary sg-copy-btn" data-copy="' + esc(teksRekening(r)) + '">' + MH.icon('doc') + 'Salin rekening</button></div>' +
      '<p class="sg-transfer__meta">' + (r.atas_nama ? 'a.n. <b>' + esc(r.atas_nama) + '</b> · ' : '') + 'Nominal <b class="num">' + rp(s.sub_total) + '</b></p></div>';
  }
  function salin(btn) {
    var v = btn.dataset.copy;
    var ok = function () { MH.toast('Disalin: ' + v); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(v).then(ok, function () { MH.toast('Gagal menyalin — salin manual: ' + v); });
    else {
      var t = document.createElement('textarea');
      t.value = v; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); ok(); } catch (e) { MH.toast('Salin manual: ' + v); }
      t.remove();
    }
  }
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-copy]');
    if (!c) return;
    e.preventDefault();
    e.stopPropagation();   // jangan ikut membuka detail baris
    salin(c);
  }, true);

  function badge(s) {
    if (s.returned || (s.status === 'draft')) return '<span class="badge badge--danger">Dikembalikan</span>';
    return '<span class="badge' + (s.status === 'dibayar' ? ' badge--solid' : s.status === 'diajukan' ? '' : ' badge--muted') + '">' + esc(s.status_label) + '</span>';
  }
  function satuanText(per) {
    return ['hari', 'jam', 'project'].filter(function (k) { return per && per[k]; }).map(function (k) { return ' · ' + per[k] + ' ' + k; }).join('');
  }
  /* ---------- Hapus slip (dialog bersama MH.confirmDelete; kode sandi dicek di server) ---------- */
  function askDelete(s) {
    if (!s) return;
    var name = s.name || (s.karyawan && s.karyawan.name) || '';
    MH.confirmDelete({
      window: 'Hapus Slip',
      title: 'Hapus ' + s.kode + '?',
      meta: [name, s.periode_label, 'Slip #' + s.nomor, s.status_label, rp(s.sub_total)],
      desc: (s.status === 'dibayar'
        ? 'Slip ini sudah DIBAYAR. Menghapusnya tidak membatalkan transfer — hanya menghapus catatannya. '
        : '') + 'Slip beserta seluruh rinciannya dihapus permanen dan tidak bisa dikembalikan.',
      toast: 'Slip ' + s.kode + ' dihapus',
      action: function (pin) { return MH.api('api/payroll.php?id=' + s.id, { method: 'DELETE', body: { pin: pin } }); },
      done: function () {
        if (state.slip && state.slip.id === s.id) MH.closeModal(modal);
        state.slip = null;
        load();
      }
    });
  }

  /** Laporan bulan: total SEMUA slip per karyawan (dibayar + berjalan) */
  var rkBody = $('#rk-body'), rkFoot = $('#rk-foot');
  function renderReport(r) {
    if (!r) return;
    $('#rk-title').textContent = 'Laporan ' + r.periode_label;
    if (!r.items.length) {
      rkBody.innerHTML = '<tr><td colspan="6" class="empty">Belum ada slip di ' + esc(r.periode_label) + '.</td></tr>';
      rkFoot.innerHTML = '';
      return;
    }
    rkBody.innerHTML = r.items.map(function (k) {
      var list = k.slip_list || [];
      var btns = list.map(function (x) {
        return '<button type="button" class="rk-slip" data-open="' + x.id + '" title="Lihat isi Slip #' + x.nomor + '">' +
          '<strong>#' + x.nomor + '</strong> ' + esc(x.status_label) + ' · ' + rp(x.sub_total) + MH.icon('chev') + '</button>';
      }).join('');
      return '<tr' + (list.length ? ' class="is-link" data-open="' + list[list.length - 1].id + '" tabindex="0"' : '') + '>' +
        '<td><strong>' + esc(k.name) + '</strong>' + (k.jabatan ? '<br><small class="muted">' + esc(k.jabatan) + '</small>' : '') + '</td>' +
        '<td>' + MH.tipeBadge(k.tipe) + '</td>' +
        '<td><div class="rk-slips">' + (btns || '<span class="num">' + k.slips + ' slip</span>') + '</div></td>' +
        '<td class="r">' + rp(k.dibayar) + '</td><td class="r">' + (k.berjalan ? rp(k.berjalan) : '<span class="muted">—</span>') + '</td>' +
        '<td class="r strong">' + rp(k.total) + '</td></tr>';
    }).join('');
    rkFoot.innerHTML = '<tr><td colspan="3">Total ' + esc(r.periode_label) + '</td><td class="r">' + rp(r.dibayar) + '</td><td class="r">' + rp(r.berjalan) + '</td><td class="r">' + rp(r.total) + '</td></tr>';
  }

  function showErr(box, e) { box.innerHTML = MH.errorHtml(e.message); box.hidden = false; }

  function load() {
    err.hidden = true;
    var q = '?status=' + state.status + (state.periode ? '&periode=' + state.periode : '');
    history.replaceState(null, '', 'slip-gaji.php' + q + (state.tipe !== 'semua' ? '&tipe=' + state.tipe : ''));
    return MH.api('api/payroll.php' + q).then(function (d) {
      state.items = d.items;
      renderReport(d.ringkasan);
      counts(d.counts);
      render();
    }).catch(function (e) { err.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; err.hidden = false; });
  }
  function counts(c) {
    Object.keys(c).forEach(function (k) { var el = $('[data-c="' + k + '"]'); if (el) el.textContent = c[k]; });
    $$('[data-st]').forEach(function (b) { b.classList.toggle('is-active', b.dataset.st === state.status); });
  }
  /** Filter tipe (snapshot slip) di sisi halaman; jumlah mengikuti filter status & periode */
  function renderTipe() {
    var n = { semua: state.items.length, inhouse: 0, freelance: 0 };
    state.items.forEach(function (s) { n[s.tipe]++; });
    $$('[data-tipe]').forEach(function (b) {
      var on = b.dataset.tipe === state.tipe;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      $('[data-tc]', b).textContent = n[b.dataset.tipe];
    });
  }

  function render() {
    renderTipe();
    var list = state.items.filter(function (s) { return state.tipe === 'semua' || s.tipe === state.tipe; });
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="9" class="empty">Tidak ada slip' + (state.tipe !== 'semua' ? (state.tipe === 'inhouse' ? ' in-house' : ' freelance') : '') + (state.status === 'diajukan' ? ' yang menunggu persetujuan' : '') + '.</td></tr>';
      return;
    }
    body.innerHTML = list.map(function (s) {
      return '<tr class="is-link" data-id="' + s.id + '" tabindex="0">' +
        '<td><strong>' + esc(s.name) + '</strong>' + (s.jabatan ? '<br><small class="muted">' + esc(s.jabatan) + '</small>' : '') +
          // Diajukan / disetujui / freelance: rekening tujuan transfer langsung di bawah nama
          (s.tipe === 'freelance' || s.status === 'diajukan' || s.status === 'disetujui' ? rekeningMini(s) : '') + '</td>' +
        '<td>' + MH.tipeBadge(s.tipe) + '</td>' +
        '<td class="nw">' + esc(MH.BULAN_PENDEK[Number(s.periode.slice(5)) - 1] + ' ' + s.periode.slice(0, 4)) + ' · <strong>#' + s.nomor + '</strong><br><small class="muted num">' + esc(s.kode) + '</small></td>' +
        '<td class="r">' + s.jumlah_pekerjaan + (s.jumlah_hari ? ' · ' + s.jumlah_hari + ' hari' : '') + '</td>' +
        '<td class="r">' + rp(s.total_fee) + '</td>' +
        '<td class="r">' + (s.tipe === 'freelance' ? '<span class="muted">—</span>' : rp(s.gaji_pokok)) + '</td>' +
        '<td class="r strong">' + rp(s.sub_total) + '</td>' +
        '<td>' + badge(s) + '</td>' +
        // Hapus hanya tersedia di filter "Semua"
        '<td><div class="adm-actions">' + (state.status === 'semua' ? '<button type="button" class="btn-icon" data-del="' + s.id + '" aria-label="Hapus ' + esc(s.kode) + '" title="Hapus slip">' + MH.icon('trash') + '</button>' : '') +
          '<span class="chev-icon" aria-hidden="true">' + MH.icon('chev') + '</span></div></td></tr>';
    }).join('');
  }

  $('#pr-chips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-st]');
    if (!b) return;
    state.status = b.dataset.st;
    load();
  });
  per.addEventListener('change', function () { state.periode = per.value; load(); });
  $('#pr-tipe').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tipe]');
    if (!b) return;
    state.tipe = b.dataset.tipe;
    render();
    history.replaceState(null, '', 'slip-gaji.php?status=' + state.status + (state.periode ? '&periode=' + state.periode : '') +
      (state.tipe !== 'semua' ? '&tipe=' + state.tipe : ''));
  });

  function openRow(id) {
    detail.innerHTML = '<p class="empty">Memuat…</p>';
    MH.openModal(modal);
    MH.api('api/payroll.php?id=' + id).then(function (d) { renderDetail(d.slip); })
      .catch(function (e) { detail.innerHTML = MH.errorHtml(e.message); });
  }
  body.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (del) { e.stopPropagation(); askDelete(state.items.find(function (x) { return x.id === Number(del.dataset.del); })); return; }
    var tr = e.target.closest('[data-id]'); if (tr) openRow(tr.dataset.id);
  });
  // Laporan bulan: klik tombol slip (atau barisnya → slip terakhir) untuk melihat isinya
  rkBody.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]'); if (b) openRow(b.dataset.open);
  });
  rkBody.addEventListener('keydown', function (e) {
    var tr = e.target.closest('tr[data-open]');
    if (tr && e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openRow(tr.dataset.open); }
  });
  body.addEventListener('keydown', function (e) {
    var tr = e.target.closest('[data-id]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openRow(tr.dataset.id); }
  });

  /* ---------- Cek rincian terhadap jadwal (api/payroll.php → payroll_cek_jadwal) ---------- */
  function invLink(j) {
    return j.invoice_no ? '<a href="transaksi.php?inv=' + encodeURIComponent(j.invoice_no) + '" target="_blank" rel="noopener">' + esc(j.invoice_no) + '</a>' : '';
  }
  function sumberJob(j) {
    if (!j) return '<span class="badge badge--muted">Manual</span>';
    if (j.hilang) return '<span class="badge badge--danger">Job sudah dihapus</span>';
    if (!j.crew) return invLink(j) + '<br><span class="badge badge--danger">Bukan crew job ini</span>';
    return invLink(j) + (j.tugas ? '<br><small class="muted">' + esc(j.tugas) + '</small>' : '') +
      (j.status && j.status !== 'Selesai' ? '<br><small class="muted">Status: ' + esc(j.status) + '</small>' : '');
  }
  function jadwalBulan(s) {
    var jobs = s.jadwal_bulan || [];
    var head = '<h3 class="slip-detail__h">Jadwal job ' + esc(s.karyawan.name) + ' · ' + esc(s.periode_label) + '</h3>' +
      '<p class="card__sub slip-detail__others">Job di jadwal (Confirmed / Selesai) yang mencantumkan karyawan ini sebagai crew — untuk dicocokkan dengan rincian di atas.</p>';
    if (!jobs.length) return head + '<p class="empty">Tidak ada job di jadwal bulan ini.</p>';
    var belum = jobs.filter(function (j) { return !j.slip; }).length;
    var rows = jobs.map(function (j) {
      var di = !j.slip ? '<span class="badge badge--muted">Belum diklaim</span>'
        : (j.slip.slip_id === s.id ? '<span class="badge badge--solid">Slip ini</span>'
          : '<span class="badge">Slip #' + j.slip.nomor + (j.slip.periode !== s.periode ? ' ' + esc(j.slip.periode) : '') + '</span>');
      return '<tr><td class="nw">' + esc(MH.date(j.tanggal)) + '</td><td>' + esc(j.event) + (j.client ? '<br><small class="muted">' + esc(j.client) + '</small>' : '') + '</td>' +
        '<td class="nw">' + invLink(j) + '</td><td>' + esc(j.tugas || '—') + '</td><td class="nw">' + esc(j.status) + '</td><td class="nw">' + di + '</td></tr>';
    }).join('');
    return head +
      '<div class="slip-detail__items"><table class="table"><thead><tr><th>Tanggal</th><th>Event</th><th>Invoice</th><th>Tugas</th><th>Status</th><th>Di slip</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="card__sub slip-detail__others" style="margin-top:8px">' + jobs.length + ' job' + (belum ? ' · ' + belum + ' belum masuk slip mana pun' : ' · semua sudah masuk slip') + '</p>';
  }

  function renderDetail(s) {
    state.slip = s;
    $('#pr-modal-title').textContent = s.karyawan.name + ' · ' + s.periode_label + ' · Slip #' + s.nomor;
    var rows = s.items.map(function (it, i) {
      return '<tr><td class="c muted">' + (i + 1) + '</td><td class="nw">' + esc(MH.date(it.tanggal)) + '</td><td>' + esc(it.event) + '</td>' +
        '<td>' + sumberJob(it.jadwal) + '</td>' +
        '<td class="nw">' + esc(it.output_nama) + '</td><td class="r">' + rp(it.fee_snapshot) + '</td><td class="r nw">' + it.hari + ' ' + esc(it.satuan_snapshot) + '</td><td class="r strong">' + rp(it.total) + '</td></tr>';
    }).join('') || '<tr><td colspan="8" class="empty">Tidak ada rincian.</td></tr>';
    var nManual = s.items.filter(function (it) { return !it.jadwal; }).length;
    var nBukan = s.items.filter(function (it) { return it.jadwal && !it.jadwal.crew; }).length;
    var cekNote = [];
    if (nManual) cekNote.push(nManual + ' baris diketik manual (tidak dari jadwal) — cek kebenarannya');
    if (nBukan) cekNote.push(nBukan + ' baris dari job yang tidak mencantumkan ' + esc(s.karyawan.name) + ' sebagai crew');

    var acts = '';
    if (s.status === 'diajukan') {
      acts += '<div class="slip-detail__row"><button type="button" class="btn btn--primary" data-act="approve"><span class="spinner btn__spinner" aria-hidden="true"></span>' + MH.icon('check') + 'Setujui</button></div>';
    }
    if (s.status === 'disetujui') {
      acts += '<div class="slip-detail__row"><div class="field"><label class="field__label" for="pr-tgl">Tanggal transfer</label>' +
        '<input class="input" type="date" id="pr-tgl" value="' + esc(D.today) + '"></div>' +
        '<button type="button" class="btn btn--primary" data-act="pay"><span class="spinner btn__spinner" aria-hidden="true"></span>Tandai Dibayar</button></div>' +
        buktiPicker(s, 'Bukti transfer (opsional — langsung dikirim ke ' + esc(s.karyawan.name) + ')');
    }
    if (s.status === 'diajukan' || s.status === 'disetujui') {
      acts += '<div class="slip-detail__row"><div class="field"><label class="field__label" for="pr-note">Kembalikan ke karyawan (dengan catatan)</label>' +
        '<input class="input" id="pr-note" maxlength="1000" placeholder="mis. Hari TRIP BALI seharusnya 2, mohon diperbaiki"></div>' +
        '<button type="button" class="btn btn--secondary" data-act="return"><span class="spinner btn__spinner" aria-hidden="true"></span>' + MH.icon('retry') + 'Kembalikan</button></div>';
    }
    if (s.status === 'dibayar') acts += buktiBox(s);
    var info = [];
    if (s.diajukan_at) info.push('Diajukan ' + MH.when(s.diajukan_at));
    if (s.disetujui_at) info.push('disetujui ' + MH.when(s.disetujui_at));
    if (s.tanggal_transfer) info.push('ditransfer ' + MH.date(s.tanggal_transfer));

    detail.innerHTML =
      '<div class="card__head" style="margin-bottom:12px"><div><p class="card__sub">' + esc(s.karyawan.jabatan || 'Karyawan') + ' · ' + esc(info.join(', ')) + '</p></div>' +
        (s.returned ? '<span class="badge badge--danger">Dikembalikan</span>' : '<span class="badge' + (s.status === 'dibayar' ? ' badge--solid' : '') + '">' + esc(s.status_label) + '</span>') + '</div>' +
      (s.status === 'draft' && !s.diajukan_at ? '<div class="notice">' + MH.icon('alert') + '<span>Slip ini masih <strong>draft</strong> — belum diajukan ' +
        esc(s.karyawan.name) + ', jadi isinya masih bisa berubah dan belum bisa disetujui.</span></div>' : '') +
      (s.catatan_admin ? '<div class="notice">' + MH.icon('alert') + '<span>Catatan: ' + esc(s.catatan_admin) + '</span></div>' : '') +
      // Slip lain di bulan yang sama (Slip #1, #2, …) + total bulan
      (s.slips.length > 1 ? '<p class="card__sub slip-detail__others">Slip bulan ini: ' + s.slips.map(function (c) {
          return (c.nomor === s.nomor ? '<strong>' : '') + '#' + c.nomor + ' ' + esc(c.status_label) + ' ' + rp(c.sub_total) + (c.nomor === s.nomor ? '</strong>' : '');
        }).join(' · ') + ' — total ' + rp(s.bulan_total) + '</p>' : '') +
      (cekNote.length ? '<div class="notice">' + MH.icon('alert') + '<span>' + cekNote.join(' · ') + '.</span></div>' : '') +
      '<div class="slip-detail__items"><table class="table"><thead><tr><th class="c">No</th><th>Tanggal</th><th>Event</th><th>Jadwal</th><th>Output</th><th class="r">Fee</th><th class="r">Jumlah</th><th class="r">Total</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="slip-detail__sum">' +
        '<div><span>Total Fee (' + s.jumlah_pekerjaan + ' pekerjaan' + satuanText(s.per_satuan) + ')</span><strong class="num">' + rp(s.total_fee) + '</strong></div>' +
        (s.tipe === 'freelance' ? '<div><span>Gaji Pokok</span><strong class="num">— (freelance)</strong></div>'
          : '<div><span>Gaji Pokok</span><strong class="num">' + (s.gp_note ? esc(s.gp_note) : rp(s.gaji_pokok)) + '</strong></div>') +
        '<div><span>Sub Total</span><strong class="num">' + rp(s.sub_total) + '</strong></div>' +
      '</div>' +
      rekeningBox(s) +
      jadwalBulan(s) +
      '<div class="slip-detail__acts">' + acts + '<div id="pr-act-error" hidden></div>' +
        '<div class="modal__actions">' + (state.status === 'semua' ? '<button type="button" class="btn btn--danger-ghost" data-del-detail>' + MH.icon('trash') + 'Hapus slip</button>' : '') +
          '<a class="btn btn--secondary" href="slip-cetak.php?id=' + s.id + '" target="_blank" rel="noopener">' + MH.icon('print') + 'Cetak / PDF</a></div>' +
      '</div>';
  }

  detail.addEventListener('click', function (e) {
    if (e.target.closest('[data-del-detail]') && state.slip) { askDelete(state.slip); return; }
    var b = e.target.closest('[data-act]');
    if (!b || !state.slip) return;
    var body = { action: b.dataset.act, id: state.slip.id };
    var errBox = $('#pr-act-error');
    if (body.action === 'return') {
      body.catatan = $('#pr-note').value.trim();
      if (!body.catatan) { showErr(errBox, new Error('Tulis catatan untuk karyawan.')); $('#pr-note').focus(); return; }
    }
    if (body.action === 'pay') body.tanggal_transfer = $('#pr-tgl').value;
    var file = body.action === 'pay' ? ($('#pr-bukti') || {}).files : null, waOn = ($('#pr-bukti-wa') || {}).checked;
    b.disabled = true; b.classList.add('is-loading'); errBox.hidden = true;
    MH.api('api/payroll.php', { method: 'POST', body: body })
      .then(function (d) {
        counts(d.counts); load();
        // Tandai Dibayar + file bukti dipilih → langsung unggah & kabari karyawan
        if (file && file[0]) return kirimBukti(d.slip, file[0], waOn).then(function () {}, function (e3) { renderDetail(d.slip); showErr($('#pr-act-error'), e3); });
        renderDetail(d.slip);
      })
      .catch(function (e2) { showErr(errBox, e2); b.disabled = false; b.classList.remove('is-loading'); });
  });

  /* ---------- Bukti transfer (api/bukti.php) ---------- */
  var BUKTI_MAX = 2 * 1024 * 1024;
  function buktiPicker(s, label) {
    return '<div class="slip-detail__row sg-bukti-pick"><div class="field"><span class="field__label">' + label + '</span>' +
      // Input file asli disembunyikan; label = area unggah (klik / seret file ke sini)
      '<label class="sg-drop" for="pr-bukti">' +
        '<input class="sr-only" type="file" id="pr-bukti" accept="image/jpeg,image/png,image/webp,application/pdf">' +
        '<span class="sg-drop__icon" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></span>' +
        '<span class="sg-drop__txt"><strong>Pilih foto / PDF bukti transfer</strong><small>atau seret file ke sini · JPG, PNG, WebP, PDF · maks. 2 MB</small></span>' +
        '<span class="sg-drop__btn">Pilih file</span>' +
      '</label>' +
      '<label class="check"><input type="checkbox" id="pr-bukti-wa"' + (s.karyawan ? ' checked' : '') + '><span>Kabari ' + esc(s.karyawan.name) + ' lewat WhatsApp</span></label></div></div>';
  }
  function buktiBox(s) {
    var b = s.bukti;
    if (!b) {
      return '<div class="sg-bukti"><p class="sg-bukti__label">Bukti transfer</p>' + buktiPicker(s, 'Unggah foto / PDF bukti transfer') +
        '<button type="button" class="btn btn--primary" data-bukti="kirim"><span class="spinner btn__spinner" aria-hidden="true"></span>' + MH.icon('check') + 'Kirim bukti ke ' + esc(s.karyawan.name) + '</button></div>';
    }
    return '<div class="sg-bukti has-file"><p class="sg-bukti__label">Bukti transfer · terkirim ' + esc(MH.when(b.at)) + '</p>' +
      '<div class="sg-bukti__file">' +
        (b.gambar ? '<a href="' + esc(b.url) + '" target="_blank" rel="noopener"><img class="sg-bukti__thumb" src="' + esc(b.url) + '" alt="Bukti transfer"></a>'
          : '<span class="sg-bukti__pdf">PDF</span>') +
        '<div><strong>' + esc(b.nama) + '</strong><small>' + Math.max(1, Math.round(b.ukuran / 1024)) + ' KB · terlihat oleh ' + esc(s.karyawan.name) + ' di Slip Gaji-nya</small>' +
        '<div class="sg-bukti__acts"><a class="btn btn--secondary" href="' + esc(b.url) + '" target="_blank" rel="noopener">' + MH.icon('ext') + 'Lihat</a>' +
          '<button type="button" class="btn btn--secondary" data-bukti="wa"><span class="spinner btn__spinner" aria-hidden="true"></span>Kirim ulang WA</button>' +
          '<button type="button" class="btn btn--secondary" data-bukti="ganti">Ganti</button>' +
          '<button type="button" class="btn btn--danger-ghost" data-bukti="hapus">' + MH.icon('trash') + 'Hapus</button></div></div></div>' +
      '<div class="sg-bukti__ganti" hidden>' + buktiPicker(s, 'File pengganti') +
        '<button type="button" class="btn btn--primary" data-bukti="kirim"><span class="spinner btn__spinner" aria-hidden="true"></span>Simpan pengganti</button></div></div>';
  }
  /* Area unggah: tampilkan file terpilih (pratinjau gambar / ikon PDF), dukung seret & lepas */
  function ukuranLabel(n) { return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function tampilFile(input) {
    var drop = input.closest('.sg-drop'), f = input.files && input.files[0];
    if (!drop) return;
    var old = drop.dataset.preview;
    if (old) URL.revokeObjectURL(old);
    delete drop.dataset.preview;
    drop.classList.toggle('has-file', !!f);
    if (!f) return;
    var pdf = f.type === 'application/pdf', url = pdf ? '' : URL.createObjectURL(f);
    if (url) drop.dataset.preview = url;
    $('.sg-drop__icon', drop).innerHTML = pdf ? '<span class="sg-drop__pdf">PDF</span>' : '<img src="' + url + '" alt="">';
    $('.sg-drop__txt', drop).innerHTML = '<strong>' + esc(f.name) + '</strong><small>' + ukuranLabel(f.size) +
      (f.size > BUKTI_MAX && pdf ? ' · <b class="sg-drop__err">terlalu besar (maks. 2 MB)</b>' : ' · siap dikirim') + '</small>';
    $('.sg-drop__btn', drop).textContent = 'Ganti file';
  }
  detail.addEventListener('change', function (e) { if (e.target.id === 'pr-bukti') tampilFile(e.target); });
  ['dragenter', 'dragover'].forEach(function (ev) {
    detail.addEventListener(ev, function (e) {
      var d = e.target.closest('.sg-drop');
      if (!d) return;
      e.preventDefault();
      d.classList.add('is-over');
    });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    detail.addEventListener(ev, function (e) {
      var d = e.target.closest('.sg-drop');
      if (!d) return;
      e.preventDefault();
      d.classList.remove('is-over');
      if (ev === 'drop' && e.dataTransfer && e.dataTransfer.files.length) {
        var inp = $('input[type=file]', d);
        inp.files = e.dataTransfer.files;
        tampilFile(inp);
      }
    });
  });

  /** Gambar besar diperkecil (maks. 1600 px, JPEG) supaya ringan; PDF dikirim apa adanya */
  function bacaFile(f) {
    return new Promise(function (ok, no) {
      var okType = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type);
      if (!okType) return no(new Error('Format harus JPG, PNG, WebP, atau PDF.'));
      var rd = new FileReader();
      rd.onerror = function () { no(new Error('File tidak terbaca.')); };
      rd.onload = function () {
        if (f.type === 'application/pdf' || f.size <= 700 * 1024) {
          if (f.size > BUKTI_MAX) return no(new Error('File terlalu besar (maks. 2 MB).'));
          return ok(rd.result);
        }
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          ok(c.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = function () { no(new Error('Gambar tidak terbaca.')); };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    });
  }
  function waPesan(wa) {
    if (!wa) return '';
    return wa.ok ? ' · WhatsApp terkirim' : ' · WhatsApp tidak terkirim: ' + wa.reason;
  }
  function kirimBukti(slip, f, wa) {
    return bacaFile(f).then(function (data) {
      return MH.api('api/bukti.php', { method: 'POST', body: { slip_id: slip.id, file: data, nama: f.name, wa: !!wa }, timeout: 60000 });
    }).then(function (d) {
      slip.bukti = d.bukti;
      renderDetail(slip);
      MH.toast('Bukti transfer terkirim' + waPesan(d.wa));
    });
  }
  detail.addEventListener('click', function (e) {
    var b = e.target.closest('[data-bukti]');
    if (!b || !state.slip) return;
    var s = state.slip, act = b.dataset.bukti, errBox = $('#pr-act-error');
    errBox.hidden = true;
    if (act === 'ganti') { var g = $('.sg-bukti__ganti', detail); g.hidden = !g.hidden; return; }
    var done = function () { b.disabled = false; b.classList.remove('is-loading'); };
    b.disabled = true; b.classList.add('is-loading');
    if (act === 'kirim') {
      var f = ($('#pr-bukti') || {}).files;
      if (!f || !f[0]) { done(); showErr(errBox, new Error('Pilih file bukti transfer dulu.')); return; }
      kirimBukti(s, f[0], ($('#pr-bukti-wa') || {}).checked).catch(function (e2) { done(); showErr($('#pr-act-error'), e2); });
    } else if (act === 'wa') {
      MH.api('api/bukti.php', { method: 'POST', body: { slip_id: s.id, wa: true, kirim_ulang: true } })
        .then(function (d) { done(); MH.toast(d.wa && d.wa.ok ? 'WhatsApp terkirim ke ' + s.karyawan.name : 'WhatsApp tidak terkirim: ' + (d.wa ? d.wa.reason : '')); })
        .catch(function (e2) { done(); showErr(errBox, e2); });
    } else if (act === 'hapus') {
      MH.api('api/bukti.php?slip=' + s.id, { method: 'DELETE' })
        .then(function () { s.bukti = null; renderDetail(s); MH.toast('Bukti transfer dihapus'); })
        .catch(function (e2) { done(); showErr(errBox, e2); });
    }
  });

  load();
  /* ---------- Rekap tahunan (karyawan × bulan) + ekspor CSV ---------- */
  (function () {
    var sel = $('#ry-year'), thisYear = Number(String(D.today || '').slice(0, 4)) || new Date().getFullYear();
    for (var y = thisYear + 1; y >= thisYear - 4; y--) sel.insertAdjacentHTML('beforeend', '<option value="' + y + '"' + (y === thisYear ? ' selected' : '') + '>' + y + '</option>');
    var TIPE = { inhouse: 'In-house', freelance: 'Freelance', intern: 'Intern' };
    function cell(v) { return v ? '<span class="num">' + MH.num(v) + '</span>' : '<span class="muted">—</span>'; }
    function loadRekap() {
      var y = sel.value;
      $('#ry-csv-rekap').href = 'api/payroll.php?rekap=' + y + '&csv=rekap';
      $('#ry-csv-detail').href = 'api/payroll.php?rekap=' + y + '&csv=detail';
      $('#ry-body').innerHTML = '<tr><td class="empty" colspan="16">Memuat…</td></tr>';
      MH.api('api/payroll.php?rekap=' + y).then(function (d) {
        var r = d.rekap;
        $('#ry-head').innerHTML = '<tr><th class="ry-name">Karyawan</th>' + MH.BULAN_PENDEK.map(function (b) { return '<th class="r">' + b + '</th>'; }).join('') +
          '<th class="r">Total</th><th class="r">Dibayar</th><th class="r">Belum</th></tr>';
        $('#ry-sum').innerHTML = [['Total ' + r.tahun, r.total], ['Sudah dibayar', r.dibayar], ['Belum dibayar', r.belum]].map(function (x) {
          return '<div><span>' + x[0] + '</span><strong class="num">' + rp(x[1]) + '</strong></div>';
        }).join('') + '<div><span>Jumlah slip</span><strong class="num">' + r.slips + '</strong></div>';
        if (!r.items.length) {
          $('#ry-body').innerHTML = '<tr><td class="empty" colspan="16">Belum ada slip di tahun ' + r.tahun + '.</td></tr>';
          $('#ry-foot').innerHTML = '';
          return;
        }
        $('#ry-body').innerHTML = r.items.map(function (k) {
          return '<tr><th class="ry-name" scope="row"><strong>' + esc(k.name) + '</strong><small>' + esc([TIPE[k.tipe] || k.tipe, k.peran].filter(Boolean).join(' · ')) + '</small></th>' +
            k.bulan_list.map(function (v) { return '<td class="r">' + cell(v) + '</td>'; }).join('') +
            '<td class="r"><strong class="num">' + MH.num(k.total) + '</strong></td><td class="r">' + cell(k.dibayar) + '</td>' +
            '<td class="r">' + (k.belum ? '<strong class="num">' + MH.num(k.belum) + '</strong>' : cell(0)) + '</td></tr>';
        }).join('');
        $('#ry-foot').innerHTML = '<tr><th class="ry-name" scope="row">Total</th>' + r.per_bulan.map(function (v) { return '<td class="r">' + cell(v) + '</td>'; }).join('') +
          '<td class="r"><strong class="num">' + MH.num(r.total) + '</strong></td><td class="r"><strong class="num">' + MH.num(r.dibayar) + '</strong></td>' +
          '<td class="r"><strong class="num">' + MH.num(r.belum) + '</strong></td></tr>';
      }).catch(function (e) { $('#ry-body').innerHTML = '<tr><td class="empty" colspan="16">' + esc(e.message) + '</td></tr>'; });
    }
    sel.addEventListener('change', loadRekap);
    loadRekap();
  })();
})();
