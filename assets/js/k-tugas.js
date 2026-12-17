/* Kartu "Tugas saya" — beranda karyawan & intern (api/tugas.php: hanya tugas dengan PIC = akun ini) */
(function () {
  'use strict';
  var card = document.getElementById('kt-card');
  if (!card || !window.MH) return;
  var $ = MH.$, esc = MH.esc, list = $('#kt-list'), items = [];
  // Selesai = disetujui Admin (tidak bisa dipilih sendiri); Review = hasil sudah dikumpulkan, menunggu dicek
  var STATUS = { belum: 'Belum mulai', proses: 'Sedang dikerjakan', review: 'Sudah dikumpulkan' };

  function sisa(t) {
    if (t.status === 'selesai') return '<span class="kt-due is-done">✓ Disetujui</span>';
    if (t.status === 'review') return '<span class="kt-due is-wait">Menunggu dicek Admin</span>';
    var s = t.sisa_hari, txt = s < 0 ? 'Terlambat ' + (-s) + ' hari' : s === 0 ? 'Deadline hari ini' : s === 1 ? 'Deadline besok' : s + ' hari lagi';
    return '<span class="kt-due' + (s < 0 ? ' is-late' : s <= 1 ? ' is-soon' : '') + '">' + txt + '</span>';
  }
  function render(d) {
    items = d.items || [];
    var aktif = items.filter(function (t) { return t.status !== 'selesai'; }).length,
        telat = items.filter(function (t) { return t.status !== 'selesai' && t.status !== 'review' && t.sisa_hari < 0; }).length;
    card.classList.toggle('is-urgent', items.some(function (t) { return t.status !== 'selesai' && t.status !== 'review' && t.sisa_hari <= 0; }));
    card.hidden = !items.length;
    $('#kt-sub').textContent = aktif ? aktif + ' belum selesai' + (telat ? ' · ' + telat + ' terlambat' : '') : 'Semua selesai 🎉';
    list.innerHTML = items.map(function (t) {
      var ev = [t.event || t.invoice_no, t.client].filter(Boolean).join(' · ');
      var late = t.status !== 'selesai' && t.status !== 'review' && t.sisa_hari < 0, kunci = t.status === 'selesai';
      return '<li class="kt-item' + (kunci ? ' is-done' : '') + (late ? ' is-late' : '') + (t.status === 'review' ? ' is-review' : '') + '" data-id="' + t.id + '">' +
        '<div class="kt-top"><div class="kt-txt"><strong>' + esc(t.judul) + '</strong>' + (ev ? '<small>' + esc(ev) + '</small>' : '') + '</div>' +
          '<div class="kt-when">' + sisa(t) + '<small>' + MH.date(t.deadline) + '</small></div></div>' +
        (t.catatan ? '<p class="kt-note">' + (t.revisi ? '<b>Revisi ke-' + t.revisi + ':</b> ' : '') + esc(t.catatan) + '</p>' : '') +
        (kunci ? (t.link_hasil ? '<p class="kt-hint is-sent"><a href="' + esc(t.link_hasil) + '" target="_blank" rel="noopener">Lihat hasil</a></p>' : '') : '<div class="kt-act">' +
          '<select class="input kt-st" data-st aria-label="Status ' + esc(t.judul) + '">' + Object.keys(STATUS).map(function (k) {
            return '<option value="' + k + '"' + (k === t.status ? ' selected' : '') + '>' + STATUS[k] + '</option>'; }).join('') + '</select>' +
          '<input class="input kt-link" data-link type="url" maxlength="500" placeholder="Link hasil (Google Drive…)" value="' + esc(t.link_hasil || '') + '" aria-label="Link hasil ' + esc(t.judul) + '">' +
          '<button type="button" class="btn ' + (t.link_hasil ? 'btn--secondary' : 'btn--primary') + ' kt-save" data-save>' + (t.link_hasil ? 'Ganti link' : 'Kumpulkan') + '</button>' +
        '</div>' +
        (t.status === 'review'
          ? '<p class="kt-hint is-sent">✓ Hasil sudah dikumpulkan — Admin akan mengecek &amp; menyetujui</p>'
          : '<p class="kt-hint">Tempel link hasil (Google Drive) lalu tekan Kumpulkan sebelum deadline.</p>')) +
      '</li>';
    }).join('');
  }
  function load() { MH.api('api/tugas.php').then(render).catch(function () { card.hidden = true; }); }

  function save(li, submit) {
    var st = $('[data-st]', li).value, link = $('[data-link]', li).value.trim(), btn = $('[data-save]', li);
    if (link && !MH.linkOk(link)) { MH.toast('Link harus diawali http:// atau https://'); $('[data-link]', li).focus(); return; }
    var t = items.find(function (x) { return x.id === Number(li.dataset.id); }) || {}, kumpul = !!(submit && link && link !== (t.link_hasil || ''));
    if (kumpul && (st === 'belum' || st === 'proses')) st = 'review';   // link baru dikumpulkan → minta review
    btn.disabled = true;
    MH.api('api/tugas.php', { method: 'PUT', body: { id: Number(li.dataset.id), status: st, link_hasil: link } })
      .then(function (d) { render(d); MH.toast(kumpul || st === 'review' ? 'Hasil dikumpulkan — menunggu dicek Admin' : 'Tugas diperbarui'); })
      .catch(function (e) { MH.toast(e.message); btn.disabled = false; });
  }
  list.addEventListener('change', function (e) { if (e.target.matches('[data-st]')) save(e.target.closest('[data-id]')); });
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-save]');
    if (!b) return;
    var li = b.closest('[data-id]');
    if (!$('[data-link]', li).value.trim()) { MH.toast('Tempel link hasil dulu'); $('[data-link]', li).focus(); return; }
    save(li, true);
  });
  list.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches('[data-link]')) { e.preventDefault(); save(e.target.closest('[data-id]'), true); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
  load();
})();
