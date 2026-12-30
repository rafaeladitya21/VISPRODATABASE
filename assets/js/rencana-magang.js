/* Tab Planning di halaman Intern (api/rencanamagang.php): baris = hari, lalu status tiap anak. Klik tugas → ubah. */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc, d = null, buka = null;
  var tabel = $('#rc-table'), batch = $('#in-batch'), err = $('#rc-error'), tujuan = $('#rc-tujuan');
  var modal = $('#rc-modal'), form = $('#rc-form'), fErr = $('#rc-form-error');
  if (!tabel) return;
  var STATUS = { selesai: '✓ Selesai', telat: '✓ Telat', bolong: 'Belum selesai', belum: 'Belum', izin: 'Izin', sakit: 'Sakit' };
  tabel.classList.add('rc-tabel');

  function tgl(s) { return new Date(s + 'T00:00:00'); }
  function pendek(s) { var x = tgl(s); return x.getDate() + ' ' + MH.BULAN_PENDEK[x.getMonth()]; }
  function kolom(o) {
    return '<th scope="col">' + esc(o.name) + '<select class="input rc-orang" data-fokus="' + o.id + '" aria-label="Fokus ' + esc(o.name) + '"><option value="">Fokus belum ada</option>' +
      Object.keys(d.fokus).map(function (k) { return '<option value="' + k + '"' + (k === o.fokus ? ' selected' : '') + '>' + esc(d.fokus[k]) + '</option>'; }).join('') + '</select></th>';
  }
  function render() {
    var h = d.hari, kosong = [1, 2, 3, 4];
    $('#rc-title').textContent = pendek(h[0]) + ' – ' + pendek(h[h.length - 1]) + ' ' + tgl(h[h.length - 1]).getFullYear();
    $('#rc-prev').disabled = !d.prev;
    tujuan.hidden = !d.ada;
    if (!d.ada) { tabel.innerHTML = '<tbody><tr><td class="empty">Batch ini belum punya planning.</td></tr></tbody>'; return; }
    tujuan.innerHTML = d.tujuan ? '<strong>' + esc(d.tujuan.judul) + '</strong><small>' + esc(d.tujuan.penjelasan) + '</small>' : '+ Tulis tujuan minggu ini';
    tabel.innerHTML = '<thead><tr><th scope="col">Hari</th><th scope="col">Tugas</th>' + (d.orang.length ? d.orang.map(kolom).join('')
      : kosong.map(function (n) { return '<th scope="col">Anak ' + n + '<br><small>Nama belum diisi</small></th>'; }).join('')) + '</tr></thead><tbody>' + h.map(function (x) {
      var t = d.tugas[x];
      return '<tr' + (x === d.today ? ' class="is-today"' : '') + '><th scope="row"><strong>' + MH.HARI[tgl(x).getDay()] + '</strong><small>' + pendek(x) + '</small></th>' +
        '<td><button type="button" class="jh-isi" data-tgl="' + x + '">' + (t ? '<strong>' + esc(t.judul) + '</strong><small>' + esc(t.penjelasan) + '</small>' : '<small>+ Isi tugas</small>') + '</button></td>' +
        (d.orang.length ? d.orang.map(function (o) {
          var s = d.status[x + '|' + o.id];
          return '<td>' + (s ? '<span class="jh-st is-' + s + '">' + STATUS[s] + '</span>' : '') + '</td>';
        }) : kosong.map(function () { return '<td></td>'; })).join('') + '</tr>';
    }).join('') + '</tbody>';
  }
  function load(minggu) {
    var b = batch.value;
    return MH.api('api/rencanamagang.php?batch=' + (b || 0) + (minggu ? '&minggu=' + minggu : '')).then(function (x) {
      if (b !== batch.value) return;
      d = x; err.hidden = true; render();
    }).catch(function (e) { err.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; err.hidden = false; });
  }
  function simpan(isi) { return MH.api('api/rencanamagang.php', { method: 'PUT', body: Object.assign({ batch: Number(batch.value) }, isi) }); }
  function edit(jenis, tanggal) {
    var i = (jenis === 'minggu' ? d.tujuan : d.tugas[tanggal]) || { judul: '', penjelasan: '' };
    buka = { jenis: jenis, tanggal: tanggal };
    $('#rc-modal-title').textContent = jenis === 'minggu' ? 'Tujuan minggu ini' : MH.HARI[tgl(tanggal).getDay()] + ', ' + pendek(tanggal);
    form.elements.judul.value = i.judul; form.elements.penjelasan.value = i.penjelasan;
    fErr.hidden = true;
    MH.openModal(modal);
  }
  tabel.addEventListener('click', function (e) { var b = e.target.closest('[data-tgl]'); if (b) edit('hari', b.dataset.tgl); });
  tujuan.addEventListener('click', function () { edit('minggu', d.senin); });
  tabel.addEventListener('change', function (e) {
    var s = e.target.closest('[data-fokus]');
    if (!s) return;
    simpan({ user_id: Number(s.dataset.fokus), fokus: s.value }).then(function () { MH.toast('Fokus tersimpan'); })
      .catch(function (x) { MH.toast(x.message); return load(d.senin); });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements, btn = $('#rc-save');
    btn.disabled = true;
    simpan({ jenis: buka.jenis, tanggal: buka.tanggal, judul: f.judul.value, penjelasan: f.penjelasan.value })
      .then(function () { MH.closeModal(modal); return load(d.senin); })
      .catch(function (x) { fErr.innerHTML = MH.errorHtml(x.message); fErr.hidden = false; })
      .then(function () { btn.disabled = false; });
  });
  $('#rc-prev').addEventListener('click', function () { load(d.prev); });
  $('#rc-next').addEventListener('click', function () { load(d.next); });
  batch.addEventListener('change', function () { load(); });
  load();
})();
