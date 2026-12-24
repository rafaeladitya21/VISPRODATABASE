/* Absensi anak magang — admin (api/absensi.php) */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var D = window.MH_DATA || {};
  var LBL_MASUK = { tepat: 'Tepat waktu', terlambat: 'Terlambat' };
  var LBL_PULANG = { sesuai: 'Sesuai jam', awal: 'Pulang awal' };
  var st = { mode: 'bulan', data: null, row: null, tab: 'absen' };

  var el = {
    bulan: $('#ab-bulan'), tgl: $('#ab-tgl'), tglWrap: $('#ab-tgl-wrap'), user: $('#ab-user'), status: $('#ab-status'), kantor: $('#ab-kantor'),
    tolak: $('#ab-tolak'),
    csv: $('#ab-csv'), pdf: $('#ab-pdf'), err: $('#ab-error'),
    rekap: $('#ab-rekap'), body: $('#ab-body'),
    modal: $('#ab-modal'), form: $('#ab-form'), who: $('#ab-who'), st: $('#ab-st'), jm: $('#ab-jm'), jp: $('#ab-jp'),
    alasan: $('#ab-alasan'), preview: $('#ab-preview'), formErr: $('#ab-form-error'), save: $('#ab-save'), del: $('#ab-del')
  };
  el.batch = $('#in-batch');
  /** Batch yang sudah selesai dibuka di bulan terakhirnya, bukan bulan ini yang kosong */
  function aturTanggal() {
    var akhir = el.batch.selectedOptions[0].dataset.akhir, t = akhir && akhir < D.today ? akhir : D.today;
    el.bulan.value = t.slice(0, 7);
    el.tgl.value = t;
  }
  aturTanggal();
  el.rekapPilih = $('#ab-rekap-pilih');

  /* Kartu rekap: "Sejak awal masuk" (total) atau satu bulan tertentu — dihitung server (rekap_total[].bulanan) */
  function renderRekap() {
    var d = st.data; if (!d) return;
    var b = el.rekapPilih.value, nol = { hadir: 0, job: 0, terlambat: 0, izin: 0, sakit: 0, alpa: 0 };
    var label = b ? (el.rekapPilih.options[el.rekapPilih.selectedIndex] || {}).text : '';
    var awal = b + '-01', akhir = b + '-31';
    var list = (d.rekap_total || []).map(function (r) {
      return b ? Object.assign({}, r, nol, (r.bulanan || {})[b] || {}) : r;
    }).filter(function (r) {   // per bulan: hanya yang magang di bulan itu atau punya catatan
      if (!b) return true;
      return KEYS.some(function (k) { return r[k] > 0; }) || (r.mulai <= akhir && (!r.selesai || r.selesai >= awal));
    });
    $('#ab-rekap-title').textContent = b ? 'Rekap ' + label : 'Rekap total';
    $('#ab-rekap-sub').textContent = (b ? 'Rekap bulan ' + label + '. ' : 'Total sejak awal masuk magang s.d. hari ini. ') +
      (d.alpa_mulai && d.alpa_mulai > '0000-01-01'
        ? 'Hari kerja tanpa absen dihitung Alpa mulai ' + MH.date(d.alpa_mulai) + '.'
        : 'Hari kerja yang lewat tanpa absen dihitung Alpa.');
    el.rekap.innerHTML = list.length ? list.map(personCard).join('')
      : '<p class="empty">' + (b ? 'Tidak ada anak magang di bulan ini.' : 'Belum ada anak magang.') + '</p>';
  }
  var KEYS = ['hadir', 'job', 'terlambat', 'izin', 'sakit', 'alpa'];
  var KEY_LBL = { hadir: 'Hadir', job: 'Ngejob', terlambat: 'Terlambat', izin: 'Izin', sakit: 'Sakit', alpa: 'Alpa' };
  function inisial(n) {
    return String(n || '').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
  }
  /** Satu baris per anak magang: cincin % kehadiran + nama, lalu 6 angka besar sejajar dalam kolom */
  function personCard(r) {
    var total = KEYS.reduce(function (s, k) { return s + (r[k] || 0); }, 0);
    var masuk = (r.hadir || 0) + (r.job || 0) + (r.terlambat || 0);   // Ngejob = hadir di lokasi job
    var pct = total ? Math.round(masuk / total * 100) : 0;
    return '<article class="ab-person">' +
      '<div class="ab-person__id">' +
        '<div class="ab-ring" style="--p:' + pct + '" role="img" aria-label="Kehadiran ' + (total ? pct + '%' : 'belum ada data') + '">' +
          '<span class="num">' + (total ? pct + '<small>%</small>' : '—') + '</span></div>' +
        '<div class="ab-person__name"><strong>' + esc(r.name) + '</strong><small>' + (r.divisi ? esc(r.divisi) + ' · ' : '') + 'sejak ' + esc(MH.date(r.mulai)) + '</small></div>' +
      '</div>' +
      '<dl class="ab-stats">' + KEYS.map(function (k) {
        var v = r[k] || 0;
        return '<div class="ab-stat' + (v ? '' : ' is-zero') + '"><dd class="num">' + v + '</dd><dt>' + KEY_LBL[k] + '</dt></div>';
      }).join('') + '</dl></article>';
  }
  el.rekapPilih.addEventListener('change', renderRekap);

  function query() {
    var q = st.mode === 'tanggal' ? 'tanggal=' + el.tgl.value : 'bulan=' + el.bulan.value;
    if (el.batch.value) q += '&batch=' + el.batch.value;
    if (el.user.value) q += '&user_id=' + el.user.value;
    if (el.status.value) q += '&status=' + el.status.value;
    if (el.kantor.value) q += '&lokasi_id=' + el.kantor.value;
    return q;
  }
  function dot(hm) { return hm ? hm.replace(':', '.') : '—'; }
  function tgl(s) {
    var d = new Date(s + 'T00:00:00');
    return MH.HARI_PENDEK[d.getDay()] + ', ' + d.getDate() + ' ' + MH.BULAN_PENDEK[d.getMonth()] + ' ' + d.getFullYear();
  }
  /** Status monokrom: hadir = hitam penuh, terlambat = garis, izin/sakit = abu, alpa = garis putus tebal, belum = putus tipis */
  function badge(r) {
    return '<span class="ab-pill ab-pill--' + esc(r.status_hari) + '">' + esc(r.status_label) + '</span>';
  }
  function catatanKecil(r) {
    var n = [];
    if (r.tanpa_absen) n.push('tanpa absen');
    if (r.dikoreksi) n.push('dikoreksi' + (r.alasan_koreksi ? ': ' + r.alasan_koreksi : ''));
    return n.length ? '<small class="ab-note">' + esc(n.join(' · ')) + '</small>' : '';
  }
  var ICON_EDIT = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
  /** Kelompokkan baris per tanggal (urutan dari server dipertahankan) */
  function perTanggal(list) {
    var out = [], idx = {};
    list.forEach(function (r, i) {
      if (!(r.tanggal in idx)) { idx[r.tanggal] = out.length; out.push({ tanggal: r.tanggal, rows: [] }); }
      out[idx[r.tanggal]].rows.push({ r: r, i: i });
    });
    return out;
  }
  function tglPanjang(s) {
    var d = new Date(s + 'T00:00:00');
    return MH.HARI[d.getDay()] + ', ' + d.getDate() + ' ' + MH.BULAN[d.getMonth()] + ' ' + d.getFullYear();
  }

  function load() {
    el.err.hidden = true;
    el.csv.href = 'api/absensi.php?export=csv&' + query();
    el.pdf.href = 'absensi-cetak.php?' + query();
    var batch = el.batch.value;
    return MH.api('api/absensi.php?' + query()).then(function (d) {
      if (batch !== el.batch.value) return;   // batch sudah diganti selama memuat
      st.data = d; render(d);
    })
      .catch(function (e) { el.err.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; el.err.hidden = false; });
  }

  function render(d) {
    // Filter nama (sekali diisi)
    if (el.user.options.length <= 1) {
      el.user.insertAdjacentHTML('beforeend', d.interns.map(function (i) {
        return '<option value="' + i.id + '">' + esc(i.name) + (i.divisi ? ' · ' + esc(i.divisi) : '') + (i.aktif ? '' : ' (nonaktif)') + '</option>';
      }).join(''));
    }
    if (el.kantor.options.length <= 1) {
      el.kantor.insertAdjacentHTML('beforeend', d.lokasi.map(function (k) {
        return '<option value="' + k.id + '">' + esc(k.nama) + (k.aktif ? '' : ' (nonaktif)') + '</option>';
      }).join(''));
    }
    $('#ab-radius').textContent = 'Terbaru di atas · radius absen ' + d.radius + ' m dari kantor';
    var pilih = el.rekapPilih, keep = pilih.value;
    pilih.innerHTML = '<option value="">Sejak awal masuk</option>' + (d.rekap_bulan_opsi || []).map(function (o) {
      return '<option value="' + o.value + '">' + esc(o.label) + '</option>';
    }).join('');
    pilih.value = keep;
    if (pilih.value !== keep) pilih.value = '';
    renderRekap();

    $('[data-count="absen"]').textContent = d.rows.length;
    $('[data-count="ditolak"]').textContent = d.ditolak.length;
    el.body.innerHTML = d.rows.length ? perTanggal(d.rows).map(function (g) {
      var n = { hadir: 0, job: 0, terlambat: 0, izin: 0, sakit: 0, alpa: 0 };
      g.rows.forEach(function (x) { var k = x.r.kategori || x.r.status_hari; if (k in n) n[k]++; });
      var ring = KEYS.filter(function (k) { return n[k]; }).map(function (k) { return n[k] + ' ' + KEY_LBL[k].toLowerCase(); }).join(' · ');
      return '<div class="ab-day"><div class="ab-day__head"><h3>' + esc(tglPanjang(g.tanggal)) + '</h3><span>' + esc(ring) + '</span></div>' +
        g.rows.map(function (x) { return absenRow(x.r, x.i); }).join('') + '</div>';
    }).join('') : '<p class="empty">Tidak ada data absen untuk filter ini.</p>';

    el.tolak.innerHTML = d.ditolak.length ? perTanggal(d.ditolak).map(function (g) {
      return '<div class="ab-day"><div class="ab-day__head"><h3>' + esc(tglPanjang(g.tanggal)) + '</h3><span>' + g.rows.length + ' ditolak</span></div>' +
        g.rows.map(function (x) { return tolakRow(x.r, x.i); }).join('') + '</div>';
    }).join('') : '<p class="empty">Tidak ada percobaan absen yang ditolak untuk filter ini.</p>';
  }

  function jamCell(label, hm, sub) {
    return '<div class="ab-time"><small>' + label + '</small><strong class="num' + (hm ? '' : ' is-empty') + '">' + dot(hm) + '</strong>' +
      (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>';
  }
  function absenRow(r, i) {
    var lok = [];
    if (r.masuk_lokasi) lok.push('Masuk · ' + r.masuk_lokasi.nama + ' (' + r.masuk_lokasi.jarak_label + ')');
    if (r.pulang_lokasi) lok.push('Pulang · ' + r.pulang_lokasi.nama + ' (' + r.pulang_lokasi.jarak_label + ')');
    var punyaLok = r.masuk_lokasi || r.pulang_lokasi;
    return '<div class="ab-row' + (r.status_hari === 'belum' ? ' is-quiet' : '') + '">' +
      '<div class="ab-row__who"><span class="ab-ava ab-ava--sm" aria-hidden="true">' + esc(inisial(r.name)) + '</span>' +
        '<div><strong>' + esc(r.name) + '</strong><small class="num">' + esc(r.jam_kerja.replace(/:/g, '.')) + '</small></div></div>' +
      '<div class="ab-row__times">' + jamCell('Masuk', r.jam_masuk, r.status_masuk ? LBL_MASUK[r.status_masuk] : '') +
        jamCell('Pulang', r.jam_pulang, r.status_pulang ? LBL_PULANG[r.status_pulang] : '') + '</div>' +
      '<div class="ab-row__loc">' + (lok.length ? lok.map(function (t) { return '<small>' + esc(t) + '</small>'; }).join('') : '') +
        (r.job || []).map(function (j) {
          return '<small class="ab-job">' + MH.icon('cal', 'icon--sm') + '<span>Job · ' + esc(j.event) + (j.draft ? ' (draft)' : '') +
            (j.invoice_no ? ' <a href="transaksi.php?inv=' + encodeURIComponent(j.invoice_no) + '" target="_blank" rel="noopener">' + esc(j.invoice_no) + '</a>' : '') + '</span></small>';
        }).join('') + '</div>' +
      '<div class="ab-row__st">' + badge(r) + (r.job && r.status_hari !== 'job' && r.kategori === 'job' ? '<span class="ab-pill ab-pill--job">Ngejob</span>' : '') +
        curiga(r.curiga) + catatanKecil(r) + '</div>' +
      '<div class="ab-row__act">' +
        (punyaLok ? '<button type="button" class="btn-icon" data-map="r' + i + '" aria-label="Peta absen ' + esc(r.name) + '" title="Lihat peta">' + MH.icon('pin') + '</button>' : '') +
        '<button type="button" class="btn-icon" data-row="' + i + '" aria-label="' + (r.id ? 'Koreksi' : 'Tandai') + ' absen ' + esc(r.name) + '" title="' + (r.id ? 'Koreksi' : 'Tandai') + '">' + ICON_EDIT + '</button>' +
      '</div></div>';
  }
  function tolakRow(t, i) {
    return '<div class="ab-row">' +
      '<div class="ab-row__who"><span class="ab-ava ab-ava--sm" aria-hidden="true">' + esc(inisial(t.name)) + '</span>' +
        '<div><strong>' + esc(t.name) + '</strong><small>' + (t.jenis === 'masuk' ? 'Absen masuk' : 'Absen pulang') + '</small></div></div>' +
      '<div class="ab-row__times">' + jamCell('Waktu', MH.jam(t.waktu.slice(11, 16)), 'WIB') +
        '<div class="ab-time"><small>Jarak</small><strong class="num">' + esc(t.jarak_label) + '</strong>' +
        (t.akurasi === null ? '' : '<small>±' + Math.round(t.akurasi) + ' m</small>') + '</div></div>' +
      '<div class="ab-row__loc"><small>' + esc(t.kantor ? 'dari ' + t.kantor : '—') + '</small></div>' +
      '<div class="ab-row__st"><span class="ab-pill ab-pill--alpa">Ditolak</span>' + curiga(t.curiga) + '</div>' +
      '<div class="ab-row__act"><button type="button" class="btn-icon" data-map="t' + i + '" aria-label="Peta" title="Lihat peta">' + MH.icon('pin') + '</button>' +
        '<a class="btn-icon" href="' + esc(t.maps) + '" target="_blank" rel="noopener" aria-label="Buka di Google Maps" title="Google Maps">' + MH.icon('ext') + '</a></div></div>';
  }
  function curiga(list) {
    return list && list.length ? '<span class="ab-flag" title="' + esc(list.join(' · ')) + '">' + MH.icon('warn', 'icon--sm') + 'Mencurigakan</span>' +
      '<small class="ab-note">' + esc(list.join(' · ')) + '</small>' : '';
  }

  /* ---------- Tab Daftar absen / Percobaan ditolak ---------- */
  $('#ab-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (!b) return;
    st.tab = b.dataset.tab;
    $$('[data-tab]').forEach(function (x) { var on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $$('[data-pane]').forEach(function (p) { p.hidden = p.dataset.pane !== st.tab; });
  });

  /* ---------- Peta detail: semua kantor (lingkaran radius) + titik absen + akurasi ---------- */
  var mp = { modal: $('#ab-map-modal'), map: null, layer: null };
  function openMap(points, who) {
    $('#ab-map-who').textContent = who;
    $('#ab-map-list').innerHTML = points.map(function (p) {
      return '<li><span class="ab-dot' + (p.bad ? ' is-bad' : '') + '">' + esc(p.short) + '</span><span>' + esc(p.label) +
        (p.akurasi !== null && p.akurasi !== undefined ? ' · akurasi ±' + Math.round(p.akurasi) + ' m' : '') + '</span>' +
        '<a href="' + esc(MH.mapsUrl(p.lat, p.lng)) + '" target="_blank" rel="noopener">' + MH.icon('ext', 'icon--sm') + 'Buka di Google Maps</a></li>';
    }).join('');
    MH.openModal(mp.modal);
    MH.leaflet().then(function (L) {
      if (!mp.map) mp.map = MH.map(L, $('#ab-map'));
      if (mp.layer) mp.layer.remove();
      mp.layer = L.featureGroup().addTo(mp.map);
      var r = st.data.radius;
      st.data.lokasi.forEach(function (k) {
        if (k.lat === null || !k.aktif) return;
        L.circle([k.lat, k.lng], { radius: r, color: '#0A0A0A', weight: 1.5, fillOpacity: 0.06 }).addTo(mp.layer);
        L.marker([k.lat, k.lng], { icon: MH.pinIcon(L, 'K', 'light'), title: k.nama }).bindTooltip(k.nama + ' · radius ' + r + ' m').addTo(mp.layer);
      });
      points.forEach(function (p) {
        if (p.akurasi) L.circle([p.lat, p.lng], { radius: p.akurasi, color: p.bad ? '#0A0A0A' : '#525252', weight: p.bad ? 2 : 1, dashArray: '4 4', fillOpacity: 0.04 }).addTo(mp.layer);
        L.marker([p.lat, p.lng], { icon: MH.pinIcon(L, p.short, p.bad ? 'bad' : ''), title: p.label }).bindTooltip(p.label).addTo(mp.layer);
      });
      setTimeout(function () {
        mp.map.invalidateSize();
        var b = mp.layer.getBounds();
        if (b.isValid()) mp.map.fitBounds(b.pad(0.2), { maxZoom: 18 });
      }, 60);
    }).catch(function (e) { $('#ab-map').innerHTML = MH.errorHtml(e.message); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-map]');
    if (!b || !st.data) return;
    var key = b.dataset.map, i = Number(key.slice(1)), pts = [];
    if (key[0] === 'r') {
      var r = st.data.rows[i];
      if (r.masuk_lokasi) pts.push({ short: 'M', lat: r.masuk_lokasi.lat, lng: r.masuk_lokasi.lng, akurasi: r.masuk_lokasi.akurasi,
        label: 'Masuk ' + dot(r.jam_masuk) + ' — ' + r.masuk_lokasi.nama + ' · ' + r.masuk_lokasi.jarak_label });
      if (r.pulang_lokasi) pts.push({ short: 'P', lat: r.pulang_lokasi.lat, lng: r.pulang_lokasi.lng, akurasi: r.pulang_lokasi.akurasi,
        label: 'Pulang ' + dot(r.jam_pulang) + ' — ' + r.pulang_lokasi.nama + ' · ' + r.pulang_lokasi.jarak_label });
      openMap(pts, r.name + ' · ' + tgl(r.tanggal));
    } else {
      var t = st.data.ditolak[i];
      openMap([{ short: '!', bad: true, lat: t.lat, lng: t.lng, akurasi: t.akurasi,
        label: 'Ditolak (' + t.jenis + ') ' + MH.jam(t.waktu.slice(11, 16)) + ' — ' + t.jarak_label + ' dari ' + (t.kantor || 'kantor') }],
        t.name + ' · ' + tgl(t.tanggal));
    }
  });

  /* ---------- Filter ---------- */
  $$('[data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      st.mode = b.dataset.mode;
      $$('[data-mode]').forEach(function (x) { var on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      el.bulan.parentNode.hidden = st.mode !== 'bulan';
      el.tglWrap.hidden = st.mode !== 'tanggal';
      load();
    });
  });
  el.batch.addEventListener('change', function () {
    el.user.length = 1;   // daftar nama diisi ulang sesuai batch
    el.rekapPilih.value = '';
    aturTanggal();
    load();
  });
  [el.bulan, el.tgl, el.user, el.status, el.kantor].forEach(function (x) { x.addEventListener('change', load); });

  /* ---------- Koreksi / tandai ---------- */
  function preview() {
    var r = st.row;
    if (!r) return;
    if (el.st.value !== 'auto') { el.preview.textContent = 'Hari ini dicatat sebagai ' + el.st.selectedOptions[0].textContent + '.'; return; }
    var jk = r.jam_kerja.split('–');
    if (!el.jm.value) { el.preview.textContent = 'Isi jam masuk.'; return; }
    var t = el.jm.value > jk[0] ? 'Terlambat' : 'Tepat waktu';
    var p = el.jp.value ? (el.jp.value < jk[1] ? ' · Pulang awal' : ' · Sesuai jam') : '';
    el.preview.textContent = 'Hasil: ' + t + p + ' (jam kerja ' + r.jam_kerja.replace(/:/g, '.') + ')';
  }
  [el.st, el.jm, el.jp].forEach(function (x) { x.addEventListener('input', preview); x.addEventListener('change', preview); });

  el.body.addEventListener('click', function (e) {
    var b = e.target.closest('[data-row]');
    if (!b) return;
    var r = st.data.rows[Number(b.dataset.row)];
    st.row = r;
    el.form.reset();
    el.formErr.hidden = true;
    $('#ab-modal-title').textContent = r.id ? 'Koreksi absen' : 'Tandai absen';
    el.who.textContent = r.name + ' · ' + tgl(r.tanggal) + (r.id ? ' · sekarang: ' + r.status_label : ' · belum ada catatan');
    el.st.value = ['izin', 'sakit', 'alpa'].indexOf(r.status_hari) !== -1 && r.id ? r.status_hari : (r.id ? 'auto' : 'izin');
    el.jm.value = r.jam_masuk || '';
    el.jp.value = r.jam_pulang || '';
    el.del.hidden = !r.id;
    preview();
    MH.openModal(el.modal);
    setTimeout(function () { el.alasan.focus(); }, 40);
  });

  function send(aksi, btn) {
    var r = st.row;
    if (!el.alasan.value.trim()) { el.formErr.innerHTML = MH.errorHtml('Alasan koreksi wajib diisi.'); el.formErr.hidden = false; el.alasan.focus(); return; }
    btn.disabled = true; btn.classList.add('is-loading'); el.formErr.hidden = true;
    var body = { aksi: aksi, user_id: r.user_id, tanggal: r.tanggal, alasan: el.alasan.value };
    if (aksi === 'koreksi') { body.status = el.st.value; body.jam_masuk = el.jm.value || null; body.jam_pulang = el.jp.value || null; }
    MH.api('api/absensi.php', { method: 'POST', body: body })
      .then(function () { MH.closeModal(el.modal); load(); })
      .catch(function (e) { el.formErr.innerHTML = MH.errorHtml(e.message); el.formErr.hidden = false; })
      .finally(function () { btn.disabled = false; btn.classList.remove('is-loading'); });
  }

  el.form.addEventListener('submit', function (e) { e.preventDefault(); send('koreksi', el.save); });
  el.del.addEventListener('click', function () { send('hapus', el.del); });

  load();
})();
