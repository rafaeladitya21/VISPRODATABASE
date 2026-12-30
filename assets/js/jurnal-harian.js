/* Jurnal Harian — sheet mingguan semua crew (api/jurnalharian.php). Klik kotak → jurnal lengkap. */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc, d = null;
  var TIPE = { inhouse: 'In-house', intern: 'Intern', freelance: 'Freelance' };
  var STATUS = { belum: 'Belum diisi', izin: 'Izin', sakit: 'Sakit' };
  var tabel = $('#jh-table'), err = $('#jh-error'), modal = $('#jh-modal'), pilih = $('#jh-tipe');

  function tgl(s) { return new Date(s + 'T00:00:00'); }
  function pendek(s) { var x = tgl(s); return x.getDate() + ' ' + MH.BULAN_PENDEK[x.getMonth()]; }

  function kotak(o, h) {
    var k = d.kotak[o.id + '|' + h], kls = h === d.today ? ' class="is-today"' : '';
    if (!k) return '<td' + kls + '></td>';
    if (!k.jurnal) return '<td' + kls + '><span class="jh-st is-' + k.status + '">' + STATUS[k.status] + '</span></td>';
    var j = k.jurnal, sisa = j.kegiatan.length - 3;
    return '<td' + kls + '><button type="button" class="jh-isi" data-k="' + o.id + '|' + h + '">' +
      j.kegiatan.slice(0, 3).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') +
      (sisa > 0 ? '<small>+' + sisa + ' lagi</small>' : '') +
      (j.keterangan !== 'selesai' ? '<small class="is-' + j.keterangan + '">' + esc(j.keterangan_label) + '</small>' : '') + '</button></td>';
  }
  function render() {
    var h = d.hari, orang = d.orang.filter(function (o) { return !pilih.value || o.tipe === pilih.value; });
    $('#jh-title').textContent = pendek(h[0]) + (h.length > 1 ? ' – ' + pendek(h[h.length - 1]) : '') + ' ' + tgl(h[h.length - 1]).getFullYear();
    $('#jh-prev').disabled = !d.prev;
    $('#jh-next').disabled = !d.next;
    tabel.innerHTML = '<thead><tr><th scope="col">Nama</th>' + h.map(function (x) {
      return '<th scope="col"' + (x === d.today ? ' class="is-today"' : '') + '>' + MH.HARI[tgl(x).getDay()] + ' <small>' + pendek(x) + '</small></th>';
    }).join('') + '</tr></thead><tbody>' + (orang.map(function (o) {
      return '<tr><th scope="row"><strong>' + esc(o.name) + '</strong><small>' + esc([TIPE[o.tipe], o.ket].filter(Boolean).join(' · ')) + '</small></th>' +
        h.map(function (x) { return kotak(o, x); }).join('') + '</tr>';
    }).join('') || '<tr><td class="empty" colspan="' + (h.length + 1) + '">Tidak ada crew di minggu ini.</td></tr>') + '</tbody>';
  }
  function load(minggu) {
    return MH.api('api/jurnalharian.php' + (minggu ? '?minggu=' + minggu : '')).then(function (x) { d = x; err.hidden = true; render(); })
      .catch(function (e) { err.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; err.hidden = false; });
  }
  $('#jh-prev').addEventListener('click', function () { load(d.prev); });
  $('#jh-next').addEventListener('click', function () { load(d.next); });
  $('#jh-today').addEventListener('click', function () { load(); });
  pilih.addEventListener('change', function () { if (d) render(); });
  tabel.addEventListener('click', function (e) {
    var b = e.target.closest('[data-k]');
    if (!b) return;
    var id = Number(b.dataset.k.split('|')[0]);
    $('#jh-modal-title').textContent = d.orang.find(function (o) { return o.id === id; }).name;
    $('#jh-isi').innerHTML = MH.jurnalCard(d.kotak[b.dataset.k].jurnal, { tanpaKaki: true });
    MH.openModal(modal);
  });
  load();
})();
