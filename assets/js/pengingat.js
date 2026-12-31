/* =========================================================
   Pengingat — suara (Web Speech API browser) atau ketikan → dibaca ucapan.js → dicek dulu → api/pengingat.php
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc;
  var mic = $('#pg-mic'), dengar = $('#pg-dengar'), modal = $('#pg-modal'), form = $('#pg-form'), fErr = $('#pg-form-err');
  var box = $('#pg-daftar'), errBox = $('#pg-error'), items = [], idUbah = 0;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null;

  function isi(el, v) { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }

  /* ---------- Cek dulu sebelum disimpan ---------- */
  function buka(h, id, ket) {
    idUbah = id || 0;
    $('#pg-judul').textContent = id ? 'Ubah pengingat' : 'Sudah benar?';
    $('#pg-ket').textContent = ket || ''; $('#pg-ket').hidden = !ket;
    $('#pg-isi').value = h.isi; isi($('#pg-tgl'), h.tanggal); isi($('#pg-jam'), h.jam);
    fErr.hidden = true;
    MH.openModal(modal);
    setTimeout(function () { (h.isi ? $('#pg-simpan') : $('#pg-isi')).focus(); }, 60);
  }
  function proses(teks) {
    var h = MHUcapan.baca(teks), ket = [];
    if (h.berulang) ket.push('Pengingatnya baru bisa sekali, belum bisa berulang tiap hari.');
    if (!h.jam) ket.push('Jamnya belum kedengaran. Pilih jamnya dulu ya.');
    if (!h.isi) ket.push('Belum ada isinya. Tulis mau diingatkan apa.');
    if (!h.tanggal) h.tanggal = MHUcapan.wib().toISOString().slice(0, 10);
    buka(h, 0, ket.join(' '));
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#pg-simpan'), data = { isi: $('#pg-isi').value, tanggal: $('#pg-tgl').value, jam: $('#pg-jam').value };
    if (idUbah) data.id = idUbah;
    btn.disabled = true; btn.classList.add('is-loading'); fErr.hidden = true;
    MH.api('api/pengingat.php', { method: idUbah ? 'PUT' : 'POST', body: data }).then(function (d) {
      items = d.items; gambar(); MH.closeModal(modal);
      $('#pg-teks').value = ''; dengar.textContent = 'Tekan lalu ngomong';
      MH.toast('Siap, nanti diingatkan ' + kapan(data) + '.');
    }).catch(function (x) { fErr.innerHTML = MH.errorHtml(x.message); fErr.hidden = false; })
      .finally(function () { btn.disabled = false; btn.classList.remove('is-loading'); });
  });

  /* ---------- Mic ---------- */
  function micOn(on) {
    mic.classList.toggle('is-on', on); mic.setAttribute('aria-pressed', on);
    mic.setAttribute('aria-label', on ? 'Selesai ngomong' : 'Mulai ngomong');
  }
  var GAGAL = {
    'not-allowed': 'Mic belum diizinkan. Izinkan mic untuk web ini di pengaturan browser, atau ketik saja di bawah.',
    'service-not-allowed': 'Browser ini tidak bisa mendengar suara. Ketik saja di bawah, atau pakai mic di keyboard HP.',
    'audio-capture': 'Mic tidak ketemu. Ketik saja di bawah.',
    'network': 'Butuh internet untuk mendengar suara. Coba lagi, atau ketik saja di bawah.',
    'no-speech': 'Belum kedengaran. Tekan lalu ngomong lagi.'
  };
  mic.addEventListener('click', function () {
    if (rec) { rec.stop(); return; }
    if (!SR) { dengar.textContent = GAGAL['service-not-allowed']; $('#pg-teks').focus(); return; }
    var teks = '', galat = '', r = rec = new SR();
    r.lang = 'id-ID'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    r.onresult = function (e) {
      teks = Array.prototype.map.call(e.results, function (x) { return x[0].transcript; }).join(' ').trim();
      dengar.textContent = teks || 'Mendengarkan…';
    };
    r.onerror = function (e) { galat = e.error; };
    r.onend = function () {
      rec = null; micOn(false);
      if (teks) { $('#pg-teks').value = teks; proses(teks); }
      else dengar.textContent = galat && galat !== 'aborted' ? GAGAL[galat] || GAGAL['no-speech'] : GAGAL['no-speech'];
    };
    dengar.textContent = 'Mendengarkan…'; micOn(true);
    try { r.start(); } catch (x) { rec = null; micOn(false); dengar.textContent = GAGAL['no-speech']; }
  });
  $('#pg-ketik').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = $('#pg-teks').value.trim();
    if (t) proses(t); else $('#pg-teks').focus();
  });

  /* ---------- Daftar ---------- */
  function kapan(p) {
    var hari = MHUcapan.wib().toISOString().slice(0, 10), besok = new Date(Date.parse(hari) + 86400000).toISOString().slice(0, 10);
    var d = new Date(p.tanggal + 'T00:00:00Z');
    return (p.tanggal === hari ? 'hari ini' : p.tanggal === besok ? 'besok' : MH.HARI[d.getUTCDay()] + ', ' + MH.date(p.tanggal)) + ' jam ' + MH.jam(p.jam);
  }
  function baris(p) {
    var k = kapan(p);
    return '<li class="pg-item' + (p.sudah ? ' is-sudah' : '') + '" data-id="' + p.id + '">' +
      '<button type="button" class="pg-buka"><strong>' + esc(p.isi) + '</strong><small>' + esc(k.charAt(0).toUpperCase() + k.slice(1)) + '</small></button>' +
      '<button type="button" class="btn-icon pg-hapus" aria-label="Hapus ' + esc(p.isi) + '"><i class="ri-delete-bin-line" aria-hidden="true"></i></button></li>';
  }
  function gambar() {
    var nanti = items.filter(function (p) { return !p.sudah; }), sudah = items.filter(function (p) { return p.sudah; });
    var lalu = box.querySelector('.pg-lalu'), buka = lalu && lalu.open ? ' open' : '';
    box.innerHTML = (nanti.length ? '<ul class="pg-list">' + nanti.map(baris).join('') + '</ul>' : '<p class="empty">Belum ada pengingat.</p>') +
      (sudah.length ? '<details class="pg-lalu"' + buka + '><summary>Sudah diingatkan (' + sudah.length + ')</summary><ul class="pg-list">' + sudah.map(baris).join('') + '</ul></details>' : '');
  }
  box.addEventListener('click', function (e) {
    var li = e.target.closest('.pg-item'), p = li && items.find(function (x) { return x.id === +li.dataset.id; });
    if (!p) return;
    if (e.target.closest('.pg-hapus')) {
      MH.confirmDelete({ 
        window: 'Hapus pengingat', name: p.isi, meta: [kapan(p)], toast: 'Pengingat dihapus',
        action: function () { return MH.api('api/pengingat.php?id=' + p.id, { method: 'DELETE' }); },
        done: function (d) { if (d && d.items) { items = d.items; gambar(); } }
      });
    } else if (e.target.closest('.pg-buka')) buka(p, p.id, p.sudah ? 'Yang ini sudah diingatkan. Pilih jam baru kalau mau diingatkan lagi.' : '');
  });

  function load() {
    MH.api('api/pengingat.php').then(function (d) { errBox.hidden = true; items = d.items; gambar(); })
      .catch(function (e) { errBox.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; errBox.hidden = false; if (!items.length) box.innerHTML = ''; });
  }
  function izin() { $('#pg-izin').hidden = 'Notification' in window && Notification.permission === 'granted'; }
  izin(); load();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { izin(); load(); } });
  setInterval(function () { if (!document.hidden && !document.querySelector('dialog[open]') && items.some(function (p) { return !p.sudah; })) load(); }, 30000);
})();
