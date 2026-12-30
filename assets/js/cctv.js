/* =========================================================
   CCTV — petak kamera + pemutar sesuai jenis tautan. Data: api/cctv.php
   Video hanya diputar saat petaknya terlihat di layar (hemat kuota & CPU).
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc;
  var grid = $('#cc-grid'), errBox = $('#cc-error');
  var kamera = [], stops = new Map();   // elemen .cc-view → fungsi penghenti pemutarnya

  function cari(id) { return kamera.find(function (k) { return k.id === Number(id); }) || null; }

  /* ---------- Pemutar ---------- */
  /** Tentukan cara memutar: {jenis, src} */
  function sumber(k) {
    var u = new URL(k.url), host = u.hostname.replace(/^(www|m)\./, ''), path = u.pathname, m;
    if (k.jenis === 'auto' || k.jenis === 'halaman') {
      var yt = host === 'youtu.be' ? path.slice(1).split('/')[0]
        : /^youtube(-nocookie)?\.com$/.test(host) ? (u.searchParams.get('v') || ((m = path.match(/^\/(?:live|embed|shorts)\/([\w-]{11})$/)) && m[1])) : null;
      if (yt) return { jenis: 'halaman', src: 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(yt) + '?autoplay=1&mute=1&playsinline=1' };
      if (host === 'drive.google.com' && (m = path.match(/^\/file\/d\/([\w-]+)/))) return { jenis: 'halaman', src: 'https://drive.google.com/file/d/' + m[1] + '/preview' };
    }
    if (k.jenis !== 'auto') return { jenis: k.jenis, src: k.url };
    if (/\.m3u8$/i.test(path)) return { jenis: 'hls', src: k.url };
    if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(path)) return { jenis: 'video', src: k.url };
    if (/\.(jpe?g|png|webp|gif|mjpe?g)$/i.test(path)) return { jenis: 'gambar', src: k.url };
    return { jenis: 'halaman', src: k.url };
  }

  function putar(view, k, besar) {
    henti(view);
    var s = sumber(k), el, hls = null, timer = null, mati = false;
    function status(teks, gagal) {
      if (mati) return;
      var o = view.querySelector('.cc-msg');
      if (!teks) { if (o) o.remove(); return; }
      if (!o) { o = document.createElement('p'); o.className = 'cc-msg'; view.appendChild(o); }
      o.textContent = teks;
      o.classList.toggle('is-error', !!gagal);
    }
    var GAGAL = 'Video tidak bisa dimuat. Periksa tautan atau kameranya.';
    view.innerHTML = '';
    stops.set(view, function () {
      mati = true;
      clearInterval(timer);
      if (hls) hls.destroy();
      if (el) { if (el.pause) el.pause(); el.removeAttribute('src'); if (el.load) el.load(); }
      view.innerHTML = '';
    });

    if (location.protocol === 'https:' && s.src.indexOf('http://') === 0) {
      status('Tautan http:// diblokir browser di halaman aman. Pakai tautan https://.', true);
      return;
    }
    if (s.jenis === 'halaman') {
      el = document.createElement('iframe');
      el.title = k.nama;
      el.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
      el.allowFullscreen = true;
      el.referrerPolicy = 'strict-origin-when-cross-origin';
      el.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-presentation');
      el.src = s.src;
      view.appendChild(el);
      return;
    }
    status('Menyambungkan…');
    if (s.jenis === 'gambar') {
      el = document.createElement('img');
      el.alt = 'Gambar ' + k.nama;
      el.addEventListener('load', function () { status(''); });
      el.addEventListener('error', function () { status(GAGAL, true); });
      el.src = s.src;
      view.appendChild(el);
      // Foto diam (.jpg/.png) diambil ulang tiap 5 detik; siaran MJPEG bergerak sendiri
      if (/\.(jpe?g|png|webp)$/i.test(new URL(s.src).pathname)) {
        timer = setInterval(function () {
          if (document.hidden) return;
          var u = new URL(s.src);
          u.searchParams.set('_t', Date.now());
          el.src = u.href;
        }, 5000);
      }
      return;
    }
    el = document.createElement('video');
    el.muted = true; el.autoplay = true; el.playsInline = true; el.controls = !!besar;
    el.loop = s.jenis === 'video';
    el.addEventListener('playing', function () { status(''); });
    view.appendChild(el);
    if (s.jenis === 'hls' && window.Hls && Hls.isSupported()) {
      hls = new Hls({ capLevelToPlayerSize: true });
      hls.on(Hls.Events.ERROR, function (_, d) {
        if (!d.fatal) return;
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !hls.pulih) { hls.pulih = true; hls.recoverMediaError(); return; }
        status(GAGAL, true);
      });
      hls.loadSource(s.src);
      hls.attachMedia(el);
    } else {
      el.addEventListener('error', function () { status(GAGAL, true); });
      el.src = s.src;
    }
  }
  function henti(view) {
    var f = stops.get(view);
    if (f) { stops.delete(view); f(); }
  }

  var io = new IntersectionObserver(function (list) {
    list.forEach(function (x) {
      var k = cari(x.target.dataset.view);
      if (x.isIntersecting && k && k.url) { if (!stops.has(x.target)) putar(x.target, k, false); }
      else henti(x.target);
    });
  }, { rootMargin: '150px' });

  /* ---------- Daftar ---------- */
  function apply(d) {
    kamera = d.kamera;
    var ada = kamera.filter(function (k) { return k.url; }).length;
    $('#cc-sub').textContent = 'Pantau kegiatan di kantor · ' + ada + ' dari ' + kamera.length + ' kamera sudah ditautkan';
    io.disconnect();
    MH.$$('.cc-view', grid).forEach(henti);
    grid.innerHTML = kamera.map(function (k) {
      return '<article class="card cc-item">' +
        (k.url ? '<div class="cc-view" data-view="' + k.id + '"></div>'
               : '<button type="button" class="cc-kosong" data-edit="' + k.id + '"><i class="ri-vidicon-line" aria-hidden="true"></i><span>Belum ditautkan</span><strong>Tautkan video</strong></button>') +
        '<div class="cc-item__foot"><div><h2 title="' + esc(k.nama) + '">' + esc(k.nama) + '</h2><p>' + esc(k.lokasi || 'Lokasi belum diisi') + '</p></div>' +
        (k.url ? '<button type="button" class="btn-icon" data-big="' + k.id + '" aria-label="Perbesar ' + esc(k.nama) + '" title="Perbesar"><i class="ri-fullscreen-line" aria-hidden="true"></i></button>' : '') +
        '<button type="button" class="btn-icon" data-edit="' + k.id + '" aria-label="Atur ' + esc(k.nama) + '" title="Atur"><i class="ri-settings-3-line" aria-hidden="true"></i></button></div></article>';
    }).join('') || '<p class="empty">Belum ada kamera. Klik Tambah CCTV.</p>';
    MH.$$('.cc-view', grid).forEach(function (v) { io.observe(v); });
  }
  function load() {
    return MH.api('api/cctv.php').then(function (d) { errBox.hidden = true; apply(d); }).catch(function (e) {
      errBox.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>';
      errBox.hidden = false;
      if (!kamera.length) grid.innerHTML = '';
    });
  }
  $('#cc-reload').addEventListener('click', load);
  $('#cc-add').addEventListener('click', function () { atur(null); });
  grid.addEventListener('click', function (e) {
    var b = e.target.closest('[data-edit], [data-big]');
    if (!b) return;
    if (b.dataset.big) perbesar(cari(b.dataset.big)); else atur(cari(b.dataset.edit));
  });

  /* ---------- Tampilan besar ---------- */
  var big = $('#cc-big'), bigView = $('#cc-big-view');
  function perbesar(k) {
    $('#cc-big-title').textContent = k.nama;
    $('#cc-big-lokasi').textContent = k.lokasi || '';
    $('#cc-big-link').href = k.url;
    MH.openModal(big);
    putar(bigView, k, true);
  }
  big.addEventListener('close', function () { henti(bigView); });

  /* ---------- Tambah / ubah / hapus ---------- */
  var modal = $('#cc-modal'), form = $('#cc-form'), f = form.elements, fErr = $('#cc-form-err');
  function atur(k) {
    form.reset(); fErr.hidden = true;
    f.id.value = k ? k.id : '';
    f.nama.value = k ? k.nama : 'CCTV ' + (kamera.length + 1);
    f.lokasi.value = k ? k.lokasi || '' : '';
    f.url.value = k ? k.url || '' : '';
    f.jenis.value = k ? k.jenis : 'auto';
    f.jenis.dispatchEvent(new Event('change', { bubbles: true }));
    $('#cc-modal-title').textContent = k ? 'Atur ' + k.nama : 'Tambah CCTV';
    $('#cc-del').hidden = !k;
    MH.openModal(modal);
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var id = Number(f.id.value) || 0, btn = $('#cc-save');
    // Kode embed <iframe src="…"> yang ditempel utuh → ambil alamatnya saja
    var url = f.url.value.trim(), m = url.match(/<iframe[^>]*\ssrc=["']([^"']+)/i);
    if (m) url = m[1].replace(/&amp;/g, '&');
    btn.disabled = true; btn.classList.add('is-loading');
    MH.api('api/cctv.php', { method: id ? 'PUT' : 'POST', body: { id: id, nama: f.nama.value, lokasi: f.lokasi.value, url: url, jenis: f.jenis.value } })
      .then(function (d) { MH.closeModal(modal); apply(d); MH.toast(id ? 'CCTV disimpan' : 'CCTV ditambahkan'); })
      .catch(function (x) { fErr.innerHTML = MH.errorHtml(x.message); fErr.hidden = false; })
      .finally(function () { btn.disabled = false; btn.classList.remove('is-loading'); });
  });
  $('#cc-del').addEventListener('click', function () {
    var k = cari(f.id.value);
    if (!k) return;
    MH.closeModal(modal);
    MH.confirmDelete({
      window: 'Hapus CCTV', name: k.nama, meta: [k.lokasi], toast: 'CCTV dihapus',
      desc: 'Kamera ini dan tautannya dihapus dari daftar.',
      action: function () { return MH.api('api/cctv.php?id=' + k.id, { method: 'DELETE' }); },
      done: function (d) { if (d && d.kamera) apply(d); }
    });
  });

  load();
})();
