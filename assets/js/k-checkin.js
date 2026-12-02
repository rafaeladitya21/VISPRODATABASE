/* Check-in di lokasi event — beranda karyawan (api/checkin.php). Hanya mengirim job + posisi GPS, jam dari server. */
(function () {
  'use strict';
  var $ = MH.$, esc = MH.esc;
  var box = $('#kc');
  if (!box) return;
  var API = 'api/checkin.php', items = [], msg = {};

  function load() {
    MH.api(API).then(function (d) { items = d.items; render(); }).catch(function () { box.hidden = true; });
  }

  function status(j) {
    var c = j.checkin;
    if (!c) return '';
    var telat = c.telat === null ? '' : c.telat === 0 ? ' · <b>tepat waktu</b>' : ' · <b class="kc-late">telat ' + c.telat + ' menit</b>';
    return '<p class="kc-done">' + MH.icon('check') + '<span>Check-in <b class="num">' + esc(MH.jam(c.jam)) + '</b>' + telat +
      (c.jarak !== null ? ' · ' + c.jarak + ' m dari venue' : '') + '</span></p>';
  }

  function render() {
    box.hidden = !items.length;
    if (!items.length) return;
    box.innerHTML = '<div class="kc__head"><p class="kc__label" id="kc-title">Job hari ini · check-in di lokasi</p>' +
      '<p class="kc__sub">Tekan <b>Check-in</b> begitu sampai di venue. Jam diambil dari server &amp; dibandingkan dengan jam standby — dipakai untuk KPI ketepatan datang.</p></div>' +
      items.map(function (j) {
        var m = msg[j.transaction_id];
        return '<article class="kc-job" data-tx="' + j.transaction_id + '">' +
          '<div class="kc-job__main"><h3>' + esc(j.event) + (j.draft ? ' <small>Draft</small>' : '') + '</h3>' +
            '<p>' + esc([j.location, j.acuan_jam ? (j.acuan === 'standby' ? 'Standby ' : 'Load-in ') + MH.jam(j.acuan_jam) : 'jam standby belum diisi'].filter(Boolean).join(' · ')) + '</p>' +
            status(j) + (m ? '<p class="kc-msg">' + MH.icon('alert') + '<span>' + esc(m) + '</span></p>' : '') + '</div>' +
          (j.checkin ? '' : '<button type="button" class="btn btn--primary kc-btn" data-checkin="' + j.transaction_id + '">' +
            '<span class="spinner btn__spinner" aria-hidden="true"></span>' + MH.icon('pin') + 'Check-in</button>') +
        '</article>';
      }).join('') +
      '<p class="kc__note">Lokasi GPS hanya dikirim saat Anda menekan Check-in, untuk mencocokkan dengan lokasi event.</p>';
  }

  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-checkin]');
    if (!b) return;
    var tx = Number(b.dataset.checkin);
    delete msg[tx];
    if (!window.isSecureContext || !navigator.geolocation) { msg[tx] = 'Browser ini tidak bisa membaca lokasi. Buka aplikasi lewat https di HP.'; render(); return; }
    b.disabled = true; b.classList.add('is-loading');
    navigator.geolocation.getCurrentPosition(function (p) {
      MH.api(API, { method: 'POST', body: { transaction_id: tx, lat: p.coords.latitude, lng: p.coords.longitude, akurasi: p.coords.accuracy } })
        .then(function (d) {
          items = d.items; render();
          var c = d.job && d.job.checkin;
          MH.toast(c && c.telat ? 'Check-in tercatat · telat ' + c.telat + ' menit' : 'Check-in tercatat · tepat waktu');
        })
        .catch(function (err) { msg[tx] = err.message; render(); });
    }, function (err) {
      msg[tx] = err && err.code === 1 ? 'Izin lokasi ditolak. Izinkan akses lokasi untuk situs ini di pengaturan browser, lalu coba lagi.'
        : 'Lokasi GPS tidak terbaca. Pastikan GPS aktif, lalu coba lagi.';
      render();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });

  load();
})();
