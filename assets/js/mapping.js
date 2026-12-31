/* =========================================================
   Mapping Sekolah — daftar & peta SMA/SMK + tahap pendekatan. Data: api/mapping.php
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc;
  var TAHAP = { belum: 'Belum dihubungi', dihubungi: 'Sudah dihubungi', tertarik: 'Tertarik', deal: 'Deal', tidak: 'Tidak jadi' };
  var semua = [], target = [5, 10], tab = 'dulu', peta = null, lapis = null, petaOn = false, urut = 0;
  var box = $('#mp-daftar'), errBox = $('#mp-error'), selTahun = $('#mp-tahun');

  function cari(id) { return semua.find(function (s) { return s.id === Number(id); }) || null; }
  function jalan(s) { return s.tahap !== 'belum' && s.tahap !== 'tidak'; }
  function waUrl(n) { return 'https://wa.me/62' + n.slice(1); }
  function telpTeks(n) { return n.indexOf('0341') === 0 ? '(0341) ' + n.slice(4) : n; }
  function luar(url, isi, kelas) { return '<a' + (kelas ? ' class="' + kelas + '"' : '') + ' href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + isi + '</a>'; }
  function badge(s) { return '<span class="badge mp-st mp-st--' + s.tahap + '">' + TAHAP[s.tahap] + '</span>'; }

  function kontak(s) {
    var a = [];
    if (s.wa) a.push(luar(waUrl(s.wa), '<i class="ri-whatsapp-line" aria-hidden="true"></i>' + esc(s.wa)));
    if (s.telp && s.telp !== s.wa) a.push('<a href="tel:' + esc(s.telp) + '"><i class="ri-phone-line" aria-hidden="true"></i>' + esc(telpTeks(s.telp)) + '</a>');
    if (s.ig) a.push(luar('https://www.instagram.com/' + s.ig + '/', '<i class="ri-instagram-line" aria-hidden="true"></i>' + esc(s.ig)));
    return a.join('') || '<span class="muted">Belum ada</span>';
  }
  function bukti(s) {
    if (!s.bukti) return '<span class="muted">Belum ketemu</span>';
    return luar(s.bukti_url, esc(MH.date(s.bukti_tgl))) + '<small>' + (s.bukti === 'video' ? 'Video angkatan' : 'Acara kelulusan') + '</small>';
  }

  function saring() {
    var q = $('#mp-cari').value.trim().toLowerCase(), w = $('#mp-wilayah').value, j = $('#mp-jenis').value;
    return semua.filter(function (s) {
      return (tab === 'semua' || (tab === 'dulu' ? s.dulu : jalan(s))) && (!w || s.wilayah === w) && (!j || s.jenis === j) &&
        (!q || (s.nama + ' ' + s.kecamatan + ' ' + (s.ig || '')).toLowerCase().indexOf(q) >= 0);
    });
  }

  function ringkas() {
    var n = { belum: 0, dihubungi: 0, tertarik: 0, deal: 0, tidak: 0 };
    semua.forEach(function (s) { n[s.tahap]++; });
    $('#mp-deal').textContent = n.deal + ' deal dari target ' + target[0] + '–' + target[1] + ' sekolah';
    $('#mp-tahap').textContent = n.dihubungi + ' sudah dihubungi · ' + n.tertarik + ' tertarik · ' + n.tidak + ' tidak jadi';
    $('#mp-bar').style.width = Math.min(100, n.deal / target[1] * 100) + '%';
    var v = semua.filter(function (s) { return s.bukti === 'video'; });
    var mj = v.filter(function (s) { return /-(05|06)-/.test(s.bukti_tgl); }).length;
    $('#mp-kapan').innerHTML = '<strong>Kapan bikinnya?</strong> ' + mj + ' dari ' + v.length + ' video angkatan sekolah sini yang ketemu di YouTube diunggah Mei–Juni. ' +
      'Jadi kira-kira hubungi sekolahnya paling lambat Januari–Februari, syuting Februari–April.';
    MH.$$('#mp-tab [data-n]').forEach(function (el) {
      var k = el.dataset.n;
      el.textContent = k === 'semua' ? semua.length : semua.filter(k === 'dulu' ? function (s) { return s.dulu; } : jalan).length;
    });
  }

  function gambar() {
    var rows = saring();
    $('#mp-ket').textContent = (tab === 'dulu' ? 'Sekolah yang pernah bikin video angkatan, atau SMA dengan murid kelas 12 minimal 250. ' : '') + rows.length + ' sekolah.';
    box.hidden = petaOn; $('#mp-peta').hidden = !petaOn;
    if (petaOn) { gambarPeta(rows); return; }
    box.innerHTML = rows.length ? '<div class="table-wrap"><table class="table mp-tabel"><thead><tr><th scope="col">Sekolah</th><th scope="col">Murid kelas 12</th><th scope="col">Kontak</th><th scope="col">Terakhir diunggah</th><th scope="col">Tahap</th></tr></thead><tbody>' +
      rows.map(function (s) {
        return '<tr data-id="' + s.id + '"><td><button type="button" class="mp-buka">' + esc(s.nama) + '</button><small>' + esc(s.kecamatan + ', ' + s.wilayah) + '</small></td>' +
          '<td class="num" data-l="Murid kelas 12">' + (s.siswa12 === null ? '—' : MH.num(s.siswa12)) + '</td>' +
          '<td class="mp-kontak">' + kontak(s) + '</td><td class="mp-bukti" data-l="Terakhir diunggah">' + bukti(s) + '</td><td>' + badge(s) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      : '<p class="empty">' + (tab === 'jalan' ? 'Belum ada yang jalan. Klik nama sekolahnya, lalu ubah tahapnya.' : 'Tidak ada sekolah yang cocok.') + '</p>';
  }

  function gambarPeta(rows) {
    var el = $('#mp-peta');
    MH.leaflet().then(function (L) {
      if (!petaOn) return;
      if (!peta) { el.innerHTML = ''; peta = MH.map(L, el, [-7.98, 112.63], 11); lapis = L.layerGroup().addTo(peta); }
      peta.invalidateSize();
      lapis.clearLayers();
      var titik = [];
      rows.forEach(function (s) {
        if (s.lat === null) return;
        titik.push([s.lat, s.lng]);
        L.circleMarker([s.lat, s.lng], { radius: s.dulu ? 8 : 5, weight: 2, color: s.tahap === 'deal' ? '#2563EB' : '#0A0A0A', fillOpacity: 1,
          fillColor: s.tahap === 'deal' ? '#2563EB' : jalan(s) ? '#0A0A0A' : '#FFFFFF' })
          .bindTooltip(esc(s.nama) + '<br>' + TAHAP[s.tahap]).on('click', function () { buka(s); }).addTo(lapis);
      });
      if (titik.length) peta.fitBounds(titik, { padding: [30, 30], maxZoom: 14 });
      $('#mp-ket').textContent += ' Titik besar = dituju dulu, hitam = sedang jalan, biru = deal.';
    }).catch(function (e) { el.innerHTML = MH.errorHtml(e.message); });
  }

  /* ---------- Detail ---------- */
  var modal = $('#mp-modal'), form = $('#mp-form'), f = form.elements, fErr = $('#mp-form-err');
  function buka(s) {
    form.reset(); fErr.hidden = true;
    $('.mp-betul', form).open = false;
    $('#mp-nama').textContent = s.nama;
    var peta = s.lat === null ? 'https://www.google.com/maps/search/' + encodeURIComponent(s.nama + ' ' + s.wilayah) : MH.mapsUrl(s.lat, s.lng);
    var b = function (l, v) { return '<div><dt>' + l + '</dt><dd>' + v + '</dd></div>'; };
    $('#mp-info').innerHTML = '<dl class="mp-info">' +
      b('Alamat', esc(s.alamat) + ', ' + esc(s.kecamatan) + ', ' + esc(s.wilayah) + ' · ' + luar(peta, 'Buka peta')) +
      b('Sekolah', (s.negeri ? 'Negeri' : 'Swasta') + (s.siswa12 === null ? '' : ' · ' + MH.num(s.siswa12) + ' murid kelas 12')) +
      b('Kontak', '<span class="mp-kontak">' + kontak(s) + (s.email ? '<a href="mailto:' + esc(s.email) + '"><i class="ri-mail-line" aria-hidden="true"></i>' + esc(s.email) + '</a>' : '') +
        (s.web ? luar(s.web, '<i class="ri-global-line" aria-hidden="true"></i>Website') : '') + '</span>' +
        (s.ig && !s.ig_pasti ? '<small>Akun Instagram ini namanya cocok, tapi belum pasti resmi. Cek dulu sebelum DM.</small>' : '')) +
      (s.ig_osis ? b('Instagram OSIS', luar('https://www.instagram.com/' + s.ig_osis + '/', esc(s.ig_osis))) : '') +
      b(s.bukti === 'acara' ? 'Kelulusan terakhir' : 'Video angkatan terakhir', s.bukti ? luar(s.bukti_url, esc(s.bukti_judul)) + '<small>Diunggah ' + esc(MH.date(s.bukti_tgl)) + ' oleh ' + esc(s.bukti_oleh) + '</small>'
        : 'Belum ketemu di YouTube. Umumnya Mei–Juni, tanyakan ke sekolahnya.') + '</dl>';
    f.id.value = s.id;
    f.tahap.value = s.tahap;
    ['kontak_nama', 'kontak_wa', 'catatan', 'telp', 'wa', 'ig'].forEach(function (k) { f[k].value = s[k] || ''; });
    MH.openModal(modal);
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#mp-simpan'), body = { id: Number(f.id.value), tahun: Number(selTahun.value), tahap: f.tahap.value };
    ['kontak_nama', 'kontak_wa', 'catatan', 'telp', 'wa', 'ig'].forEach(function (k) { body[k] = f[k].value; });
    btn.disabled = true; btn.classList.add('is-loading');
    MH.api('api/mapping.php', { method: 'PUT', body: body }).then(function (d) {
      semua = semua.map(function (s) { return s.id === d.sekolah.id ? d.sekolah : s; });
      MH.closeModal(modal); ringkas(); gambar(); MH.toast(d.sekolah.nama + ' disimpan');
    }).catch(function (x) { fErr.innerHTML = MH.errorHtml(x.message); fErr.hidden = false; })
      .finally(function () { btn.disabled = false; btn.classList.remove('is-loading'); });
  });

  box.addEventListener('click', function (e) {
    if (e.target.closest('a')) return;
    var tr = e.target.closest('tr[data-id]');
    if (tr) buka(cari(tr.dataset.id));
  });
  $('#mp-tab').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    MH.$$('#mp-tab [data-tab]').forEach(function (x) { x.classList.toggle('is-active', x === b); x.setAttribute('aria-selected', x === b); });
    gambar();
  });
  $('#mp-cari').addEventListener('input', MH.debounce(gambar, 150));
  $('#mp-wilayah').addEventListener('change', gambar);
  $('#mp-jenis').addEventListener('change', gambar);
  $('#mp-peta-btn').addEventListener('click', function () {
    petaOn = !petaOn;
    this.setAttribute('aria-pressed', petaOn);
    this.querySelector('span').textContent = petaOn ? 'Lihat daftar' : 'Lihat peta';
    gambar();
  });

  function load() {
    var ke = ++urut;
    MH.api('api/mapping.php?tahun=' + selTahun.value).then(function (d) {
      if (ke !== urut) return;
      errBox.hidden = true; semua = d.sekolah; target = d.target; ringkas(); gambar();
    }).catch(function (e) {
      if (ke !== urut) return;
      errBox.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; errBox.hidden = false;
      if (!semua.length) box.innerHTML = '';
    });
  }
  selTahun.addEventListener('change', load);
  // Bagian dari Pengaturan: data baru diambil saat menunya dibuka pertama kali
  var panel = document.getElementById('tab-mapping'), dimuat = false;
  function siap() { if (!panel.hidden && !dimuat) { dimuat = true; load(); } }
  new MutationObserver(siap).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  siap();
})();
