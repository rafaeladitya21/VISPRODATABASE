/* Halaman hasil untuk klien (hasil.php): buka hasil → Setujui / Minta revisi. Berdiri sendiri, tanpa app.js. */
(function () {
  'use strict';
  var list = document.getElementById('hs-list'), k = list.dataset.k;
  var items = JSON.parse(document.getElementById('hs-data').textContent);
  var buka = null;   // {id, aksi} form yang sedang terbuka
  var TAHAP = { menunggu: 'Menunggu jawaban Anda', proses: 'Sedang dikerjakan tim', selesai: '✓ Selesai' };
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML.replace(/"/g, '&quot;'); }
  function nama() { try { return localStorage.getItem('hs-nama') || ''; } catch (e) { return ''; } }

  function formHtml(t) {
    var rev = buka.aksi === 'revisi';
    return '<form class="hs-form" data-id="' + t.id + '" novalidate>' +
      (rev ? '<div class="field"><label class="field__label" for="hs-pesan">Apa yang perlu direvisi?</label>' +
             '<textarea class="input" id="hs-pesan" rows="4" maxlength="1000" placeholder="Mis. menit 1:20 musiknya terlalu keras"></textarea></div>'
           : '<p>Setelah disetujui, hasil ini dianggap selesai.</p>') +
      '<div class="field"><label class="field__label" for="hs-nama">Nama Anda</label><input class="input" id="hs-nama" maxlength="80" autocomplete="name" value="' + esc(nama()) + '"></div>' +
      '<p class="hs-err" role="alert" hidden></p>' +
      '<div class="hs-act"><button class="btn btn--secondary" type="button" data-batal>Batal</button>' +
      '<button class="btn btn--primary" type="submit">' + (rev ? 'Kirim revisi' : 'Ya, setujui') + '</button></div></form>';
  }
  function render() {
    list.innerHTML = items.map(function (t) {
      return '<li class="hs-item"><div class="hs-top"><strong>' + esc(t.judul) + '</strong><span class="hs-st is-' + t.tahap + '">' + TAHAP[t.tahap] + '</span></div>' +
        (t.pesan ? '<p class="hs-pesan">Catatan revisi Anda: “' + esc(t.pesan) + '”</p>' : '') +
        (t.link ? '<a class="btn btn--secondary btn--block" href="' + esc(t.link) + '" target="_blank" rel="noopener noreferrer">Buka hasil</a>' : '') +
        (t.tahap !== 'menunggu' ? '' : buka && buka.id === t.id ? formHtml(t) :
          '<div class="hs-act"><button class="btn btn--secondary" type="button" data-aksi="revisi" data-id="' + t.id + '">Minta revisi</button>' +
          '<button class="btn btn--primary" type="button" data-aksi="setuju" data-id="' + t.id + '">Setujui</button></div>') + '</li>';
    }).join('') || '<li class="hs-item">Belum ada hasil yang dikirim.</li>';
  }
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-aksi]');
    if (b) {
      buka = { id: Number(b.dataset.id), aksi: b.dataset.aksi };
      render();
      (document.getElementById('hs-pesan') || document.getElementById('hs-nama')).focus();
    } else if (e.target.closest('[data-batal]')) { buka = null; render(); }
  });
  list.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, err = f.querySelector('.hs-err'), btn = f.querySelector('[type=submit]');
    var t = items.find(function (x) { return x.id === Number(f.dataset.id); });
    var nm = f.querySelector('#hs-nama').value.trim(), ps = f.querySelector('#hs-pesan');
    function gagal(m) { err.textContent = m; err.hidden = false; btn.disabled = false; }
    if (ps && !ps.value.trim()) { gagal('Tulis bagian yang perlu direvisi.'); ps.focus(); return; }
    if (!nm) { gagal('Isi nama Anda.'); f.querySelector('#hs-nama').focus(); return; }
    btn.disabled = true;
    try { localStorage.setItem('hs-nama', nm); } catch (x) {}
    fetch('api/hasil.php', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: k, id: t.id, versi: t.versi, aksi: buka.aksi, nama: nm, pesan: ps ? ps.value : '' }) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (!d.ok) { gagal(d.message || 'Gagal mengirim. Coba lagi.'); return; } buka = null; items = d.items; render(); })
      .catch(function () { gagal('Tidak bisa terhubung. Periksa internet lalu coba lagi.'); });
  });
  render();
})();
