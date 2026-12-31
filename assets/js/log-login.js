/* Pengaturan › Log Login — baris dirender server (pengaturan.php); di sini hanya saring, cari & tampil bertahap */
(function () {
  'use strict';
  var kat = document.getElementById('ll-kat'), body = document.getElementById('ll-body');
  if (!kat || !body) return;
  var PER = 25, saring = 'semua', q = '', batas = PER;
  var rows = Array.prototype.slice.call(body.querySelectorAll('tr[data-ok]'));
  var teks = rows.map(function (r) { return r.textContent.toLowerCase(); });
  var search = document.getElementById('ll-search'), lagi = document.getElementById('ll-lagi'), kosong = document.getElementById('ll-kosong');

  function render() {
    var n = 0;
    rows.forEach(function (r, i) {
      var cocok = (saring === 'semua' || (saring === 'ok' && r.dataset.ok === '1') || (saring === 'gagal' && r.dataset.ok === '0') ||
                   (saring === 'luar' && r.dataset.luar === '1')) && (!q || teks[i].indexOf(q) !== -1);
      if (cocok) n++;
      r.hidden = !cocok || n > batas;
    });
    kosong.hidden = n > 0;
    kosong.firstElementChild.textContent = q ? 'Tidak ada yang cocok.' : 'Belum ada catatan.';
    lagi.hidden = n <= batas;
  }
  kat.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ll]');
    if (!b) return;
    saring = b.dataset.ll; batas = PER;
    Array.prototype.forEach.call(kat.children, function (x) { x.setAttribute('aria-pressed', x === b); });
    render();
  });
  search.addEventListener('input', function () { q = search.value.trim().toLowerCase(); batas = PER; render(); });
  lagi.firstElementChild.addEventListener('click', function () { batas += PER; render(); });
  render();
})();
