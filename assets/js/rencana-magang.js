/* Tab Content Plan di halaman Intern (api/rencanamagang.php): baris = 3 posisi, kolom = hari kerja. Klik kotak → lihat / ubah. */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc, d = null, buka = null;
  var tabel = $('#rc-table'), batch = $('#in-batch'), err = $('#rc-error'), tujuan = $('#rc-tujuan');
  var modal = $('#rc-modal'), form = $('#rc-form'), fErr = $('#rc-form-error');
  if (!tabel) return;

  function tgl(s) { return new Date(s + 'T00:00:00'); }
  function pendek(s) { var x = tgl(s); return x.getDate() + ' ' + MH.BULAN_PENDEK[x.getMonth()]; }
  function orang(k) {
    if (!d.orang.length) return '<small>Nama belum diisi</small>';
    return '<select class="input rc-orang" data-slot="' + k.slot + '" aria-label="Anak magang untuk ' + esc(k.fokus) + '">' +
      (k.user_id ? '' : '<option value="">Nama belum diisi</option>') +
      d.orang.map(function (o) { return '<option value="' + o.id + '"' + (o.id === k.user_id ? ' selected' : '') + '>' + esc(o.name) + '</option>'; }).join('') + '</select>';
  }
  function render() {
    var h = d.hari, t = d.isi['0|' + d.senin];
    $('#rc-title').textContent = pendek(h[0]) + ' – ' + pendek(h[h.length - 1]) + ' ' + tgl(h[h.length - 1]).getFullYear();
    $('#rc-prev').disabled = !d.prev;
    tujuan.hidden = !d.kursi.length;
    tujuan.innerHTML = t ? '<strong>Tujuan minggu ini: ' + esc(t.judul) + '</strong><small>' + esc(t.langkah.split('\n').join(' · ')) + '</small>' : '+ Tulis tujuan minggu ini';
    if (!d.kursi.length) { tabel.innerHTML = '<tbody><tr><td class="empty">Batch ini belum punya Content Plan.</td></tr></tbody>'; return; }
    tabel.innerHTML = '<thead><tr><th scope="col">Posisi</th>' + h.map(function (x) {
      return '<th scope="col"' + (x === d.today ? ' class="is-today"' : '') + '>' + MH.HARI[tgl(x).getDay()] + ' <small>' + pendek(x) + '</small></th>';
    }).join('') + '</tr></thead><tbody>' + d.kursi.map(function (k) {
      return '<tr><th scope="row"><strong>' + esc(k.fokus) + '</strong>' + orang(k) + '</th>' + h.map(function (x) {
        var i = d.isi[k.slot + '|' + x];
        return '<td' + (x === d.today ? ' class="is-today"' : '') + '><button type="button" class="jh-isi" data-k="' + k.slot + '|' + x + '">' +
          (i ? '<strong>' + esc(i.judul) + '</strong>' + (i.target ? '<small>' + esc(i.target) + '</small>' : '') + (i.selesai_at ? '<small class="is-selesai">✓ Selesai</small>' : '')
             : '<small>+ Isi</small>') + '</button></td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody>';
  }
  function load(minggu) {
    var b = batch.value;
    return MH.api('api/rencanamagang.php?batch=' + (b || 0) + (minggu ? '&minggu=' + minggu : '')).then(function (x) {
      if (b !== batch.value) return;
      d = x; err.hidden = true; render();
    }).catch(function (e) { err.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; err.hidden = false; });
  }
  function edit(slot, tanggal) {
    var i = d.isi[slot + '|' + tanggal] || { judul: '', langkah: '', target: '' };
    buka = { slot: slot, tanggal: tanggal };
    var k = d.kursi.find(function (x) { return x.slot === slot; });
    $('#rc-modal-title').textContent = slot ? k.fokus + ' · ' + MH.HARI[tgl(tanggal).getDay()] + ', ' + pendek(tanggal) : 'Tujuan minggu ini';
    $('#rc-l-judul').textContent = slot ? 'Pekerjaan' : 'Tema minggu ini';
    $('#rc-l-langkah').textContent = slot ? 'Langkah (satu baris satu langkah)' : 'Tujuan (satu baris satu tujuan)';
    $('#rc-f-target').hidden = !slot;
    form.elements.judul.value = i.judul; form.elements.langkah.value = i.langkah; form.elements.target.value = i.target;
    fErr.hidden = true;
    MH.openModal(modal);
  }
  tabel.addEventListener('click', function (e) {
    var b = e.target.closest('[data-k]');
    if (b) edit(Number(b.dataset.k.split('|')[0]), b.dataset.k.split('|')[1]);
  });
  tujuan.addEventListener('click', function () { edit(0, d.senin); });
  tabel.addEventListener('change', function (e) {
    var s = e.target.closest('[data-slot]');
    if (!s || !s.value) return;
    MH.api('api/rencanamagang.php', { method: 'PUT', body: { batch: Number(batch.value), slot: Number(s.dataset.slot), user_id: Number(s.value) } })
      .catch(function (x) { MH.toast(x.message); }).then(function () { load(d.senin); });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = form.elements, btn = $('#rc-save');
    btn.disabled = true;
    MH.api('api/rencanamagang.php', { method: 'PUT', body: { batch: Number(batch.value), slot: buka.slot, tanggal: buka.tanggal, judul: f.judul.value, langkah: f.langkah.value, target: f.target.value } })
      .then(function () { MH.closeModal(modal); return load(d.senin); })
      .catch(function (x) { fErr.innerHTML = MH.errorHtml(x.message); fErr.hidden = false; })
      .then(function () { btn.disabled = false; });
  });
  $('#rc-prev').addEventListener('click', function () { load(d.prev); });
  $('#rc-next').addEventListener('click', function () { load(d.next); });
  batch.addEventListener('change', function () { load(); });
  load();
})();
