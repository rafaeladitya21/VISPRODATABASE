/* Tugas & Deadline — admin (api/tugas.php) */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var KAT = [
    ['telat', 'Terlambat'], ['hari_ini', 'Hari ini'], ['besok', 'Besok'],
    ['minggu', '7 hari ke depan'], ['nanti', 'Nanti'], ['selesai', 'Selesai']
  ];
  var STATUS = { belum: 'Belum mulai', proses: 'Dikerjakan', review: 'Review', selesai: 'Selesai' };
  var TIPE = { inhouse: 'In-house', freelance: 'Freelance', intern: 'Intern' };
  var state = { items: [], pics: [], template: [], layanan: [], today: '', kat: '', q: '', pic: '', status: 'aktif' };
  var list = $('#tg-list'), modal = $('#tg-modal'), form = $('#tg-form'), f = form.elements;

  /* ---------- Teks waktu deadline ---------- */
  function sisaText(t) {
    if (t.status === 'selesai') return 'Selesai';
    var s = t.sisa_hari;
    return s < 0 ? 'Terlambat ' + (-s) + ' hari' : s === 0 ? 'Hari ini' : s === 1 ? 'Besok' : s + ' hari lagi';
  }
  function addDays(ymd, n) {
    var m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n));
    return d.toISOString().slice(0, 10);
  }

  /* ---------- Daftar ---------- */
  function match(t) {
    if (state.kat && t.kategori !== state.kat) return false;
    if (state.pic && String(t.pic_id || '') !== state.pic && !(state.pic === 'none' && !t.pic_id)) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return [t.judul, t.event, t.invoice_no, t.client, t.pic].filter(Boolean).join(' ').toLowerCase().indexOf(q) !== -1;
  }
  function row(t) {
    var ev = t.transaction_id
      ? '<a class="tg-ev" href="transaksi.php?inv=' + encodeURIComponent(t.invoice_no) + '">' + esc(t.event || t.invoice_no) + '</a>' +
        '<small>' + esc([t.invoice_no, t.client, t.event_date ? 'event ' + MH.date(t.event_date) : ''].filter(Boolean).join(' · ')) + '</small>'
      : '<span class="tg-ev muted">Tanpa event</span>';
    var pic = t.pic
      ? esc(t.pic) + (t.pic_wa ? '' : ' <span class="tg-nowa" title="No. WhatsApp kosong — tidak ada pengingat WA">tanpa WA</span>')
      : '<span class="ak-warn">Belum ada yang mengerjakan</span>';
    return '<article class="tg-row tg-row--' + t.kategori + '" data-id="' + t.id + '">' +
      '<label class="tg-check" title="Tandai selesai"><input type="checkbox" data-done="' + t.id + '"' + (t.status === 'selesai' ? ' checked' : '') +
        ' aria-label="Tandai ' + esc(t.judul) + ' selesai"></label>' +
      '<div class="tg-main">' +
        '<button type="button" class="tg-title" data-edit="' + t.id + '">' + esc(t.judul) + '</button>' +
        '<div class="tg-meta">' + ev + (t.revisi ? '<span class="tg-rev" title="Berapa kali dikembalikan dari Review">Revisi ' + t.revisi + '×</span>' : '') + '</div>' +
        (t.catatan ? '<p class="tg-note">' + esc(t.catatan) + '</p>' : '') +
      '</div>' +
      '<div class="tg-pic">' + pic + '</div>' +
      '<div class="tg-when"><span class="tg-due tg-due--' + t.kategori + '">' + sisaText(t) + '</span><small>' + MH.date(t.deadline) + '</small></div>' +
      '<div class="tg-side">' +
        '<select class="input tg-st" data-st="' + t.id + '" aria-label="Status ' + esc(t.judul) + '">' +
          Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (k === t.status ? ' selected' : '') + '>' + STATUS[k] + '</option>'; }).join('') +
        '</select>' +
        (t.link_hasil
          ? '<a class="tg-sb tg-sb--done" href="' + esc(t.link_hasil) + '" target="_blank" rel="noopener" title="Buka hasil yang sudah dikumpulkan">' +
              '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>Lihat hasil</a>' +
            '<button type="button" class="btn-icon" data-submit="' + t.id + '" title="Ganti link hasil" aria-label="Ganti link hasil ' + esc(t.judul) + '">' +
              '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg></button>'
          : '<button type="button" class="tg-sb" data-submit="' + t.id + '" title="Kumpulkan link hasil">' +
              '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14"/></svg>Kumpulkan</button>') +
      '</div>' +
    '</article>';
  }
  function render() {
    var n = { telat: 0, hari_ini: 0, besok: 0, minggu: 0, nanti: 0, selesai: 0 };
    state.items.forEach(function (t) { n[t.kategori]++; });
    Object.keys(n).forEach(function (k) { var el = $('[data-n="' + k + '"]'); if (el) el.textContent = n[k]; });
    $$('[data-kat]', $('#tg-sum')).forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.kat === state.kat);
      b.setAttribute('aria-pressed', b.dataset.kat === state.kat ? 'true' : 'false');
    });
    $('#tg-clear').hidden = !(state.kat || state.q || state.pic);
    var rows = state.items.filter(match);
    if (!rows.length) {
      list.innerHTML = '<p class="ak-empty">' + (state.items.length ? 'Tidak ada tugas yang cocok dengan filter.'
        : 'Belum ada tugas. Isi baris di atas: pilih event, ketik nama tugas, siapa yang mengerjakan, dan deadline — atau pilih event lalu <strong>Buat tugas standar</strong> untuk editing &amp; kirim file.') + '</p>';
      return;
    }
    list.innerHTML = KAT.map(function (k) {
      var g = rows.filter(function (t) { return t.kategori === k[0]; });
      return g.length ? '<section class="tg-group tg-group--' + k[0] + '"><h2 class="tg-group__title">' + k[1] + ' <small class="num">' + g.length + '</small></h2>' +
        g.map(row).join('') + '</section>' : '';
    }).join('');
  }
  function apply(d) {
    state.items = d.items || [];
    if (d.pics) state.pics = d.pics;
    if (d.template) state.template = d.template;
    if (d.layanan) state.layanan = d.layanan;
    state.today = d.today || state.today;
    render();
  }
  function load() {
    MH.api('api/tugas.php?status=' + encodeURIComponent(state.status)).then(function (d) {
      apply(d);
      renderPicFilter();
      renderQa();
      $('#tg-error').hidden = true;
    }).catch(function (e) { $('#tg-error').innerHTML = MH.errorHtml(e.message); $('#tg-error').hidden = false; });
  }
  function renderPicFilter() {
    var sel = $('#tg-pic'), cur = state.pic;
    sel.innerHTML = '<option value="">Semua karyawan</option><option value="none">Belum ada yang mengerjakan</option>' + state.pics.map(function (p) {
      return '<option value="' + p.id + '">' + esc(p.name) + ' · ' + (TIPE[p.tipe] || p.tipe) + '</option>';
    }).join('');
    sel.value = cur;
  }

  $('#tg-sum').addEventListener('click', function (e) {
    var b = e.target.closest('[data-kat]');
    if (!b) return;
    state.kat = state.kat === b.dataset.kat ? '' : b.dataset.kat;
    if (state.kat === 'selesai' && state.status === 'aktif') { /* selesai 14 hari sudah termasuk */ }
    render();
  });
  $('#tg-q').addEventListener('input', MH.debounce(function (e) { state.q = e.target.value; render(); }, 150));
  $('#tg-pic').addEventListener('change', function (e) { state.pic = e.target.value; render(); });
  $('#tg-status').addEventListener('change', function (e) { state.status = e.target.value; load(); });
  $('#tg-clear').addEventListener('click', function () {
    state.kat = ''; state.q = ''; state.pic = '';
    $('#tg-q').value = ''; $('#tg-pic').value = '';
    render();
  });

  /* Ubah status langsung dari daftar */
  function quickSave(t, status) {
    var body = { id: t.id, transaction_id: t.transaction_id, judul: t.judul, pic_id: t.pic_id, deadline: t.deadline,
                 status: status, catatan: t.catatan || '', link_hasil: t.link_hasil || '' };
    return MH.api('api/tugas.php?status=' + encodeURIComponent(state.status), { method: 'PUT', body: body })
      .then(function (d) { apply(d); MH.toast(status === 'selesai' ? 'Tugas selesai ✓' : 'Status: ' + STATUS[status]); })
      .catch(function (e) { MH.toast(e.message); render(); });
  }
  function byId(id) { return state.items.find(function (t) { return t.id === Number(id); }); }
  list.addEventListener('change', function (e) {
    var c = e.target.closest('[data-done]');
    if (c) { var t = byId(c.dataset.done); if (t) quickSave(t, c.checked ? 'selesai' : 'proses'); return; }
    var s = e.target.closest('[data-st]');
    if (s) { var t2 = byId(s.dataset.st); if (t2) quickSave(t2, s.value); }
  });
  list.addEventListener('click', function (e) {
    var s = e.target.closest('[data-submit]');
    if (s) { sbOpen(byId(s.dataset.submit)); return; }
    var b = e.target.closest('[data-edit]');
    if (b) open(byId(b.dataset.edit));
  });

  /* ---------- Kumpulkan hasil: satu link per tugas → status otomatis Review ---------- */
  var sb = $('#tg-sb'), sbForm = $('#tg-sb-form'), sbLink = $('#tg-sb-link'), sbErr = $('#tg-sb-error'), sbTask = null, sbBusy = false;
  function sbOpen(t) {
    if (!t) return;
    sbTask = t;
    sbErr.hidden = true;
    sbLink.value = t.link_hasil || '';
    $('#tg-sb-title').textContent = t.link_hasil ? 'Ganti Link Hasil' : 'Kumpulkan Hasil';
    $('#tg-sb-sub').textContent = t.judul + (t.event || t.invoice_no ? ' — ' + (t.event || t.invoice_no) : '') + (t.pic ? ' · ' + t.pic : '');
    $('#tg-sb-save').textContent = t.link_hasil ? 'Simpan Link' : 'Kumpulkan';
    MH.openModal(sb);
    setTimeout(function () { sbLink.focus(); }, 50);
  }
  sbForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sbBusy || !sbTask) return;
    var link = sbLink.value.trim();
    if (!link || !MH.linkOk(link)) { sbErr.innerHTML = MH.errorHtml('Tempel link hasil yang diawali http:// atau https://'); sbErr.hidden = false; sbLink.focus(); return; }
    var t = sbTask, status = t.status === 'selesai' ? 'selesai' : 'review';
    sbBusy = true; $('#tg-sb-save').disabled = true;
    MH.api('api/tugas.php?status=' + encodeURIComponent(state.status), { method: 'PUT', body: {
      id: t.id, transaction_id: t.transaction_id, judul: t.judul, pic_id: t.pic_id, deadline: t.deadline,
      status: status, catatan: t.catatan || '', link_hasil: link } })
      .then(function (d) { apply(d); MH.closeModal(sb); MH.toast(t.link_hasil ? 'Link hasil diganti' : 'Hasil dikumpulkan — status Review'); })
      .catch(function (err) { sbErr.innerHTML = MH.errorHtml(err.message); sbErr.hidden = false; })
      .then(function () { sbBusy = false; $('#tg-sb-save').disabled = false; });
  });


  /* Event yang sudah punya tugas tidak ditampilkan di pilihan event (supaya tidak dijadwalkan / dikumpulkan dobel). */
  function moreHtml() { return ''; }

  /* ---------- Tambah tugas: satu alur di atas daftar (event · nama · PIC · deadline · catatan) ---------- */
  var qa = $('#tg-qa'), qaJudul = $('#tg-qa-judul'), qaPic = $('#tg-qa-pic'), qaDate = $('#tg-qa-date'), qaCat = $('#tg-qa-cat');
  var qaTxQ = $('#tg-qa-tx'), qaTxList = $('#tg-qa-txlist'), qaPicked = $('#tg-qa-picked'), qaTx = null;
  function renderQa() {
    var cur = qaPic.value;
    qaPic.innerHTML = '<option value="">— Pilih yang mengerjakan —</option>' + state.pics.map(function (p) {
      return '<option value="' + p.id + '">' + esc(p.name) + ' · ' + (TIPE[p.tipe] || p.tipe) + '</option>';
    }).join('');
    qaPic.value = cur;
    $('#tg-judul-list').innerHTML = state.template.map(function (x) { return '<option value="' + esc(x.judul) + '">'; }).join('');
    // Deadline cepat: H+n dari tanggal event terpilih, atau dari hari ini bila tanpa event
    var ev = qaTx && qaTx.event_date, base = ev ? qaTx.event_date : state.today;
    if (!base) return;
    var opts = ev ? [[1, 'H+1'], [2, 'H+2'], [3, 'H+3'], [7, 'H+7'], [14, 'H+14']]
                  : [[0, 'Hari ini'], [1, 'Besok'], [3, '+3 hari'], [7, '+7 hari'], [14, '+14 hari']];
    $('#tg-qa-dlhint').textContent = ev ? ' · dari tanggal event' : '';
    $('#tg-qa-quick').innerHTML = opts.map(function (x) {
      var d = addDays(base, x[0]);
      return '<button type="button" class="tg-quick__btn' + (qaDate.value === d ? ' is-on' : '') + '" data-d="' + d + '">' + x[1] + '</button>';
    }).join('');
    var tpl = $('#tg-qa-tpl'), list = qaTemplate();
    tpl.hidden = !ev || !list.length;
    tpl.textContent = 'Buat ' + list.length + ' tugas standar' + (qaLay.length ? ' (' + qaLayLabel() + ')' : ' event ini');
    tpl.title = list.map(function (t) { return t.judul + ' (H+' + t.hari + ')'; }).join(', ');
    renderLay();
  }
  /* Layanan event (Live Cam, Dokumentasi Foto, …): menyaring saran nama tugas & tugas standar.
     Tidak ada yang dipilih = semua tugas standar tampil (dikelompokkan per layanan). */
  var qaLay = [];
  var I_CHECK = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function qaTemplate() {
    if (!qaLay.length) return state.template;
    return state.template.filter(function (t) { return t.layanan === 'umum' || qaLay.indexOf(t.layanan) !== -1; });
  }
  function qaLayLabel() {
    return state.layanan.filter(function (l) { return qaLay.indexOf(l.key) !== -1; }).map(function (l) { return l.label; }).join(' + ');
  }
  function renderLay() {
    var box = $('#tg-qa-lay');
    if (!box) return;
    box.innerHTML = state.layanan.map(function (l) {
      var n = state.template.filter(function (t) { return t.layanan === l.key; }).length;
      var on = qaLay.indexOf(l.key) !== -1;
      return '<button type="button" class="tg-lay__btn" data-lay="' + esc(l.key) + '" aria-pressed="' + on + '" title="' +
        esc(state.template.filter(function (t) { return t.layanan === l.key; }).map(function (t) { return t.judul + ' (H+' + t.hari + ')'; }).join(', ')) + '">' +
        I_CHECK + esc(l.label) + '<span class="tg-lay__n">' + n + '</span></button>';
    }).join('');
  }
  $('#tg-qa-lay').addEventListener('click', function (e) {
    var b = e.target.closest('[data-lay]');
    if (!b) return;
    var k = b.dataset.lay, i = qaLay.indexOf(k);
    if (i === -1) qaLay.push(k); else qaLay.splice(i, 1);
    renderQa();
  });

  function qaSetTx(tx) {
    qaTx = tx || null;
    qaSemua = false;
    qaPicked.hidden = !tx;
    qaTxQ.hidden = !!tx;
    qaTxList.hidden = true;
    qaTxQ.setAttribute('aria-expanded', 'false');
    qaPicked.innerHTML = tx ? '<span><strong>' + esc(tx.event || tx.invoice_no) + '</strong><small>' +
      esc([tx.invoice_no, tx.client, tx.event_date ? MH.date(tx.event_date) : 'tanpa tanggal'].filter(Boolean).join(' · ')) + '</small></span>' +
      '<button type="button" class="tg-qa__x" aria-label="Lepas event"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>' : '';
    // Nama tugas dari template + event bertanggal → deadline otomatis
    qaAutoDeadline();
    renderQa();
  }
  function qaAutoDeadline() {
    var t = state.template.find(function (x) { return x.judul.toLowerCase() === qaJudul.value.trim().toLowerCase(); });
    if (t && qaTx && qaTx.event_date) qaDate.value = addDays(qaTx.event_date, t.hari);
  }
  qaPicked.addEventListener('click', function (e) { if (e.target.closest('.tg-qa__x')) { qaSetTx(null); qaTxQ.value = ''; qaTxQ.focus(); } });
  var qaSeq = 0, qaSemua = false;
  function qaSearch() {
    var seq = ++qaSeq;
    MH.api('api/tugas.php?tx=' + encodeURIComponent(qaTxQ.value.trim()) + (qaSemua ? '&semua=1' : '')).then(function (d) {
      if (seq !== qaSeq || qaTx || document.activeElement !== qaTxQ) return;
      qaTxList.innerHTML = (d.items.length ? d.items.map(function (x, i) {
        return '<li role="option" data-i="' + i + '"><strong>' + esc(x.event || x.invoice_no) + '</strong><small>' +
          esc([x.invoice_no, x.client, x.event_date ? MH.date(x.event_date) : 'tanpa tanggal', x.tugas ? x.tugas + ' tugas' : ''].filter(Boolean).join(' · ')) + '</small></li>';
      }).join('') : '<li class="tg-tx__none">' + (d.hidden ? 'Semua event yang cocok sudah punya tugas.' : 'Tidak ada transaksi yang cocok.') + '</li>') + moreHtml(d);
      qaTxList._items = d.items;
      qaTxList.hidden = false;
      qaTxQ.setAttribute('aria-expanded', 'true');
    }).catch(function () {});
  }
  qaTxQ.addEventListener('input', MH.debounce(qaSearch, 200));
  qaTxQ.addEventListener('focus', function () { if (qaTxList.hidden) qaSearch(); });
  qaTxQ.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !qaTxList.hidden) { e.preventDefault(); qaTxList.hidden = true; }
    if (e.key === 'Enter') {   // Enter di kolom event = pilih hasil teratas, bukan simpan
      e.preventDefault();
      if (!qaTxList.hidden && qaTxList._items && qaTxList._items.length) { qaSetTx(qaTxList._items[0]); qaJudul.focus(); }
    }
  });
  qaTxList.addEventListener('mousedown', function (e) { e.preventDefault(); });
  qaTxList.addEventListener('click', function (e) {
    if (e.target.closest('[data-more]')) { qaSemua = true; qaSearch(); return; }
    var li = e.target.closest('[data-i]');
    if (li) { qaSetTx(qaTxList._items[Number(li.dataset.i)]); qaJudul.focus(); }
  });
  qaTxQ.addEventListener('blur', function () { setTimeout(function () { qaTxList.hidden = true; qaTxQ.setAttribute('aria-expanded', 'false'); }, 150); });
  qaJudul.addEventListener('change', function () { qaAutoDeadline(); renderQa(); });

  $('#tg-qa-quick').addEventListener('click', function (e) {
    var b = e.target.closest('[data-d]');
    if (!b) return;
    qaDate.value = b.dataset.d;
    renderQa();
  });
  qaDate.addEventListener('change', renderQa);

  var qaBusy = false;
  function qaPost(body, btn, ok) {
    qaBusy = true; btn.disabled = true;
    return MH.api('api/tugas.php?status=' + encodeURIComponent(state.status), { method: 'POST', body: body })
      .then(function (d) { apply(d); MH.toast(ok); return true; })
      .catch(function (err) { MH.toast(err.message); return false; })
      .then(function (r) { qaBusy = false; btn.disabled = false; return r; });
  }
  qa.addEventListener('submit', function (e) {
    e.preventDefault();
    if (qaBusy) return;
    if (!qaJudul.value.trim()) { MH.toast('Isi nama tugas dulu'); qaJudul.focus(); return; }
    if (!qaDate.value) { MH.toast('Pilih deadline dulu'); qaDate.focus(); return; }
    qaPost({ transaction_id: qaTx ? qaTx.id : null, judul: qaJudul.value, pic_id: qaPic.value ? Number(qaPic.value) : null,
             deadline: qaDate.value, status: 'belum', catatan: qaCat.value, link_hasil: '' }, $('#tg-qa-save'), 'Tugas ditambahkan')
      .then(function (ok) {
        if (!ok) return;
        // Event, PIC & deadline dibiarkan → cepat menambah beberapa tugas untuk event yang sama
        qaJudul.value = ''; qaCat.value = '';
        qaJudul.focus();
      });
  });
  $('#tg-qa-tpl').addEventListener('click', function () {
    if (qaBusy || !qaTx) return;
    qaPost({ template: true, transaction_id: qaTx.id, pic_id: qaPic.value ? Number(qaPic.value) : null, layanan: qaLay }, this, 'Tugas standar dibuat');
  });

  /* ---------- Form tambah / ubah ---------- */
  var editing = null, txPicked = null;
  var txQ = $('#tg-tx-q'), txList = $('#tg-tx-list'), txBox = $('#tg-tx-picked');
  function renderPicSelect(cur) {
    f.pic_id.innerHTML = '<option value="">— Pilih yang mengerjakan —</option>' + state.pics.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === cur ? ' selected' : '') + '>' + esc(p.name) + ' · ' + (TIPE[p.tipe] || p.tipe) + '</option>';
    }).join('');
  }
  function setTx(tx) {
    txPicked = tx || null;
    txSemua = false;
    f.transaction_id.value = tx ? tx.id : '';
    txBox.hidden = !tx;
    txQ.hidden = !!tx;
    txList.hidden = true;
    txQ.setAttribute('aria-expanded', 'false');
    txBox.innerHTML = tx ? '<span><strong>' + esc(tx.event || tx.invoice_no) + '</strong><small>' +
      esc([tx.invoice_no, tx.client, tx.event_date ? MH.date(tx.event_date) : 'tanpa tanggal'].filter(Boolean).join(' · ')) + '</small></span>' +
      '<button type="button" class="mform__link" id="tg-tx-ganti">Ganti</button>' : '';
    renderQuick();
    var tpl = $('#tg-tpl');
    tpl.hidden = !tx || !!editing || !tx.event_date;
    if (!tpl.hidden) {
      $('#tg-tpl-text').innerHTML = 'Tugas standar dari tanggal event: ' + state.template.map(function (t) {
        return esc(t.judul) + ' (H+' + t.hari + ')';
      }).join(', ') + '. Karyawan yang dipilih di bawah mengerjakan semuanya (boleh kosong).';
    }
  }
  txBox.addEventListener('click', function (e) { if (e.target.closest('#tg-tx-ganti')) { setTx(null); txQ.value = ''; txQ.focus(); searchTx(); } });
  var txSeq = 0, txSemua = false;
  function searchTx() {
    var seq = ++txSeq;
    MH.api('api/tugas.php?tx=' + encodeURIComponent(txQ.value.trim()) + (txSemua ? '&semua=1' : '')).then(function (d) {
      if (seq !== txSeq || txQ.hidden) return;
      txList.innerHTML = (d.items.length ? d.items.map(function (x, i) {
        return '<li role="option" data-i="' + i + '"><strong>' + esc(x.event || x.invoice_no) + '</strong><small>' +
          esc([x.invoice_no, x.client, x.event_date ? MH.date(x.event_date) : 'tanpa tanggal', x.tugas ? x.tugas + ' tugas' : ''].filter(Boolean).join(' · ')) + '</small></li>';
      }).join('') : '<li class="tg-tx__none">' + (d.hidden ? 'Semua event yang cocok sudah punya tugas.' : 'Tidak ada transaksi yang cocok.') + '</li>') + moreHtml(d);
      txList._items = d.items;
      txList.hidden = false;
      txQ.setAttribute('aria-expanded', 'true');
    }).catch(function () {});
  }
  txQ.addEventListener('input', MH.debounce(searchTx, 200));
  txQ.addEventListener('focus', function () { if (txList.hidden) searchTx(); });
  txQ.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !txList.hidden) { e.preventDefault(); txList.hidden = true; } });
  txList.addEventListener('mousedown', function (e) { e.preventDefault(); });   // jangan blur sebelum klik
  txList.addEventListener('click', function (e) {
    if (e.target.closest('[data-more]')) { txSemua = true; searchTx(); return; }
    var li = e.target.closest('[data-i]');
    if (li) setTx(txList._items[Number(li.dataset.i)]);
  });
  txQ.addEventListener('blur', function () { setTimeout(function () { txList.hidden = true; txQ.setAttribute('aria-expanded', 'false'); }, 150); });

  /* Deadline cepat: H+n dari tanggal event (atau dari hari ini bila tanpa event) */
  function renderQuick() {
    var base = txPicked && txPicked.event_date ? txPicked.event_date : state.today, lbl = txPicked && txPicked.event_date ? 'H+' : '+';
    $('#tg-quick').innerHTML = [1, 2, 3, 7, 14].map(function (n) {
      return '<button type="button" class="tg-quick__btn" data-d="' + addDays(base, n) + '">' + lbl + n + '</button>';
    }).join('');
  }
  $('#tg-quick').addEventListener('click', function (e) { var b = e.target.closest('[data-d]'); if (b) f.deadline.value = b.dataset.d; });
  // Nama tugas dari template → deadline otomatis (bila belum diisi)
  f.judul.addEventListener('change', function () {
    var t = state.template.find(function (x) { return x.judul.toLowerCase() === f.judul.value.trim().toLowerCase(); });
    if (t && !f.deadline.value && txPicked && txPicked.event_date) f.deadline.value = addDays(txPicked.event_date, t.hari);
  });

  function open(t) {
    editing = t || null;
    form.reset();
    $('#tg-form-error').hidden = true;
    f.id.value = t ? t.id : '';
    $('#tg-judul-list').innerHTML = state.template.map(function (x) { return '<option value="' + esc(x.judul) + '">'; }).join('');
    renderPicSelect(t ? t.pic_id : null);
    setTx(t && t.transaction_id ? { id: t.transaction_id, event: t.event, invoice_no: t.invoice_no, client: t.client, event_date: t.event_date } : null);
    f.judul.value = t ? t.judul : '';
    f.deadline.value = t ? t.deadline : '';
    f.status.value = t ? t.status : 'belum';
    f.link_hasil.value = t && t.link_hasil ? t.link_hasil : '';
    f.catatan.value = t && t.catatan ? t.catatan : '';
    $('#tg-modal-title').textContent = t ? 'Ubah Tugas' : 'Tambah Tugas';
    $('#tg-modal-sub').textContent = t ? 'Ubah yang mengerjakan, deadline, atau status.' : 'Pilih event, siapa yang mengerjakan, dan deadline.';
    $('#tg-save').textContent = t ? 'Simpan Perubahan' : 'Simpan Tugas';
    resetDel();
    $('#tg-del').hidden = !t;
    MH.openModal(modal);
    setTimeout(function () { (t ? f.judul : txQ).focus(); }, 50);
  }

  function fail(msg) { $('#tg-form-error').innerHTML = MH.errorHtml(msg); $('#tg-form-error').hidden = false; }
  var busy = false;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    $('#tg-form-error').hidden = true;
    if (!f.judul.value.trim()) { fail('Isi nama tugas.'); f.judul.focus(); return; }
    if (!f.deadline.value) { fail('Isi tanggal deadline.'); f.deadline.focus(); return; }
    if (f.link_hasil.value.trim() && !MH.linkOk(f.link_hasil.value.trim())) { fail('Link hasil harus diawali http:// atau https://'); f.link_hasil.focus(); return; }
    var body = { id: editing ? editing.id : undefined, transaction_id: f.transaction_id.value ? Number(f.transaction_id.value) : null,
                 judul: f.judul.value, pic_id: f.pic_id.value ? Number(f.pic_id.value) : null, deadline: f.deadline.value,
                 status: f.status.value, catatan: f.catatan.value, link_hasil: f.link_hasil.value.trim() };
    busy = true; $('#tg-save').disabled = true;
    MH.api('api/tugas.php?status=' + encodeURIComponent(state.status), { method: editing ? 'PUT' : 'POST', body: body })
      .then(function (d) { if (!editing) qaJudul.value = ''; apply(d); MH.closeModal(modal); MH.toast(editing ? 'Tugas diperbarui' : 'Tugas ditambahkan'); })
      .catch(function (err) { fail(err.message); })
      .then(function () { busy = false; $('#tg-save').disabled = false; });
  });
  $('#tg-tpl-btn').addEventListener('click', function () {
    if (busy || !txPicked) return;
    busy = true; this.disabled = true;
    var btn = this;
    MH.api('api/tugas.php?status=' + encodeURIComponent(state.status), { method: 'POST',
      body: { template: true, transaction_id: txPicked.id, pic_id: f.pic_id.value ? Number(f.pic_id.value) : null } })
      .then(function (d) { apply(d); MH.closeModal(modal); MH.toast('Tugas standar dibuat'); })
      .catch(function (err) { fail(err.message); })
      .then(function () { busy = false; btn.disabled = false; });
  });

  /* Hapus: klik dua kali (konfirmasi di tombol, tanpa dialog browser) */
  var delBtn = $('#tg-del'), delTimer = null;
  function resetDel() { clearTimeout(delTimer); delBtn.textContent = 'Hapus'; delBtn.classList.remove('is-armed'); }
  delBtn.addEventListener('click', function () {
    if (!editing || busy) return;
    if (!delBtn.classList.contains('is-armed')) {
      delBtn.classList.add('is-armed'); delBtn.textContent = 'Yakin hapus?';
      delTimer = setTimeout(resetDel, 4000);
      return;
    }
    busy = true;
    MH.api('api/tugas.php?id=' + editing.id + '&status=' + encodeURIComponent(state.status), { method: 'DELETE' })
      .then(function (d) { apply(d); MH.closeModal(modal); MH.toast('Tugas dihapus'); })
      .catch(function (err) { fail(err.message); })
      .then(function () { busy = false; resetDel(); });
  });

  /* ---------- Pengingat WA: pratinjau + kirim manual ---------- */
  var rm = $('#tg-rm'), rmBody = $('#tg-rm-body'), rmSend = $('#tg-rm-send');
  function rmRender(d) {
    var pr = d.pratinjau || [];
    var html = d.fonnte === false ? '<div class="tg-rm-warn">WhatsApp (Fonnte) belum disambungkan — pesan tidak bisa dikirim. Atur di Pengaturan → WhatsApp.</div>' : '';
    html += pr.length ? '<p class="field__hint">' + pr.length + ' pesan akan dikirim hari ini:</p>' + pr.map(function (x) {
      return '<div class="tg-rm-msg"><strong>' + esc(x.nama) + '</strong><pre>' + esc(x.pesan) + '</pre></div>';
    }).join('') : '<p class="ak-empty">Tidak ada pengingat yang perlu dikirim hari ini (atau semuanya sudah terkirim).</p>';
    if ((d.dilewati || []).length) html += '<p class="field__hint">Dilewati: ' + d.dilewati.map(esc).join(', ') + '. Isi No. WhatsApp di Akun Karyawan.</p>';
    rmBody.innerHTML = html;
    rmSend.disabled = !pr.length || d.fonnte === false;
  }
  $('#tg-remind').addEventListener('click', function () {
    rmBody.innerHTML = '<p class="field__hint">Memuat…</p>'; rmSend.disabled = true;
    MH.openModal(rm);
    MH.api('api/tugas.php?reminder=1').then(rmRender).catch(function (e) { rmBody.innerHTML = MH.errorHtml(e.message); });
  });
  rmSend.addEventListener('click', function () {
    rmSend.disabled = true; rmSend.textContent = 'Mengirim…';
    MH.api('api/tugas.php', { method: 'POST', body: { reminder: true }, timeout: 60000 }).then(function (d) {
      rmBody.innerHTML = '<p><strong>' + d.pesan + ' pesan terkirim</strong> (' + d.tugas + ' tugas).</p>' +
        ((d.gagal || []).length ? '<div class="tg-rm-warn">Gagal: ' + d.gagal.map(esc).join('<br>') + '</div>' : '');
      MH.toast(d.pesan + ' pengingat terkirim');
    }).catch(function (e) { rmBody.innerHTML = MH.errorHtml(e.message); })
      .then(function () { rmSend.textContent = 'Kirim sekarang'; });
  });

  /* ---------- Saran nama tugas (pengganti <datalist> bawaan browser yang tidak bisa diatur tampilannya) ----------
     Daftar tugas standar + deadline H+n dari tanggal event; disaring sesuai ketikan; ↑ ↓ Enter Esc. */
  var I_TASK = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>';
  function judulSuggest(input, eventDate, source) {
    var wrap = input.parentNode, list = document.createElement('ul'), idx = -1, items = [];
    wrap.classList.add('tg-sug-wrap');
    list.className = 'tg-sug';
    list.id = input.id + '-sug';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    wrap.appendChild(list);
    input.setAttribute('aria-controls', list.id);

    function show() {
      var q = input.value.trim().toLowerCase();
      items = (source ? source() : state.template).filter(function (t) { return !q || t.judul.toLowerCase().indexOf(q) !== -1; });
      if (items.length === 1 && items[0].judul.toLowerCase() === q) items = [];   // sudah persis sama → tidak perlu saran
      if (!items.length) return hide();
      var ev = eventDate();
      idx = -1;
      var lastGroup = null;
      list.innerHTML = items.map(function (t, i) {
        var head = t.label && t.label !== lastGroup ? '<li class="tg-sug__group" aria-hidden="true">' + esc(t.label) + '</li>' : '';
        lastGroup = t.label;
        return head + '<li role="option" id="' + list.id + '-' + i + '" data-i="' + i + '">' + I_TASK +
          '<span class="tg-sug__name">' + esc(t.judul) + '</span>' +
          '<span class="tg-sug__h" title="' + (ev ? 'Deadline ' + MH.date(addDays(ev, t.hari)) : 'Deadline dari tanggal event') + '">H+' + t.hari + '</span></li>';
      }).join('');
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    function hide() { list.hidden = true; idx = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
    function mark(n) {
      var opts = list.querySelectorAll('[data-i]');
      if (!opts.length) return;
      idx = (n + opts.length) % opts.length;
      Array.prototype.forEach.call(opts, function (o, i) { o.classList.toggle('is-active', i === idx); });
      opts[idx].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', opts[idx].id);
    }
    function pick(i) {
      input.value = items[i].judul;
      hide();
      input.dispatchEvent(new Event('change', { bubbles: true }));   // deadline otomatis dari template
    }
    input.addEventListener('focus', show);
    input.addEventListener('input', show);
    input.addEventListener('blur', function () { setTimeout(hide, 150); });
    input.addEventListener('keydown', function (e) {
      if (list.hidden) { if (e.key === 'ArrowDown') { show(); e.preventDefault(); } return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); mark(idx + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark(idx - 1); }
      else if (e.key === 'Enter' && idx >= 0) { e.preventDefault(); pick(idx); }
      else if (e.key === 'Escape') { e.preventDefault(); hide(); }
    });
    list.addEventListener('mousedown', function (e) { e.preventDefault(); });
    list.addEventListener('click', function (e) { var li = e.target.closest('[data-i]'); if (li) pick(Number(li.dataset.i)); });
  }
  judulSuggest(qaJudul, function () { return qaTx && qaTx.event_date; }, qaTemplate);
  judulSuggest(f.judul, function () { return txPicked && txPicked.event_date; });

  // Data dari tab lain / karyawan → muat ulang saat tab dibuka lagi
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !modal.open && !rm.open && !sb.open) load(); });
  load();
})();
