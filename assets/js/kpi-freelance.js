/* KPI crew freelance di Akun Karyawan — skor di kartu + dialog penilaian per job (api/kpifreelance.php) */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var API = 'api/kpifreelance.php';
  var st = { hari: 90, ringkasan: null, user: null, detail: null, meta: null };
  var modal = $('#kf-modal'), box = $('#kf-body'), hariBox = $('#kf-hari');
  var GR = { A: 'badge--solid', B: 'badge--outline', C: '', D: 'badge--danger' };
  var NILAI = ['kualitas', 'sikap', 'tepat_waktu'];   // bintang Admin (opsional); tepat_waktu = koreksi nilai datang
  var NILAI_PENDEK = { kualitas: 'Kualitas', sikap: 'Sikap', tepat_waktu: 'Koreksi datang' };
  /** Hasil check-in satu job (nilai datang otomatis) */
  function datangHtml(j) {
    var c = j.checkin, s = j.datang_sumber;
    if (s === 'admin') return '<span class="kf-ci">' + MH.icon('check') + 'Nilai datang dikoreksi Admin · <b>' + j.datang_pct + '</b></span>';
    if (c) {
      var t = c.telat === null ? 'jam standby belum diisi' : c.telat === 0 ? '<b>tepat waktu</b>' : '<b class="kc-late">telat ' + c.telat + ' mnt</b>';
      return '<span class="kf-ci">' + MH.icon('pin') + 'Check-in ' + esc(MH.jam(c.jam)) + (c.acuan_jam ? ' (' + (c.acuan === 'load_in' ? 'load-in ' : 'standby ') + esc(MH.jam(c.acuan_jam)) + ')' : '') +
        ' · ' + t + (c.jarak !== null ? ' · ' + c.jarak + ' m dari venue' : ' · lokasi event tanpa titik') + (j.datang_pct !== null ? ' · nilai <b>' + j.datang_pct + '</b>' : '') + '</span>';
    }
    if (s === 'tidak_checkin') return '<span class="kf-ci is-bad">' + MH.icon('alert') + 'Tidak check-in · nilai datang <b>0</b></span>';
    if (s === 'belum') return '<span class="kf-ci">' + MH.icon('pin') + 'Hari ini — menunggu check-in</span>';
    return '<span class="kf-ci is-muted">Sebelum fitur check-in · tidak dihitung</span>';
  }

  function skorHtml(skor, grade) {
    if (skor === null || skor === undefined) return '<span class="muted">Belum dinilai</span>';
    return '<span class="num">' + String(skor).replace('.', ',') + '</span> <span class="badge ' + (GR[grade] || '') + '">' + grade + '</span>';
  }
  function tgl(s) { return MH.date(s); }

  /* ---------- Slot skor di kartu ---------- */
  function isiKartu() {
    if (!st.ringkasan) return;
    $$('[data-kpi-slot]').forEach(function (el) {
      var r = st.ringkasan[el.dataset.kpiSlot];
      // Baris 1: skor + grade · baris 2 (kecil): check-in — tidak membungkus acak di kartu
      el.innerHTML = r ? '<span class="ak-kpi__main">' + skorHtml(r.skor, r.grade) + '</span>' +
        (r.job ? '<small class="ak-sub num">' + r.checkin + '/' + r.job + ' check-in</small>' : '') : '—';
      el.title = 'KPI ' + st.hari + ' hari terakhir';
    });
  }
  function loadRingkasan() {
    return MH.api(API + '?hari=' + st.hari).then(function (d) { st.ringkasan = d.ringkasan; st.meta = d; isiKartu(); renderRank(); })
      .catch(function (e) {
        $$('[data-kpi-slot]').forEach(function (el) { el.textContent = 'Gagal memuat'; });
        rankBody.innerHTML = MH.errorHtml(e.message);
      });
  }

  /* ---------- Peringkat semua freelance (tombol "KPI Freelance" di sebelah kolom cari) ---------- */
  var rank = $('#kf-rank'), rankBody = $('#kf-rank-body'), rankHari = $('#kf-rank-hari');
  function hariTabs(el) {
    var list = (st.meta && st.meta.pilihan_hari) || [30, 90, 180, 365];
    el.innerHTML = list.map(function (h) {
      return '<button type="button" class="seg__btn' + (h === st.hari ? ' is-active' : '') + '" data-hari="' + h + '">' + (h === 365 ? '1 tahun' : h + ' hari') + '</button>';
    }).join('');
  }
  function renderRank() {
    if (!rank.open || !st.ringkasan) return;
    hariTabs(rankHari);
    var rows = Object.keys(st.ringkasan).map(function (id) { var r = st.ringkasan[id]; r.id = Number(id); return r; });
    if (!rows.length) { rankBody.innerHTML = '<p class="kf-none">Belum ada akun freelance.</p>'; return; }
    rows.sort(function (a, b) {
      if ((a.skor === null) !== (b.skor === null)) return a.skor === null ? 1 : -1;
      return (b.skor || 0) - (a.skor || 0) || String(a.name).localeCompare(String(b.name));
    });
    var belum = rows.reduce(function (s, r) { return s + (r.tidak_checkin || 0); }, 0), no = 0;
    rankBody.innerHTML =
      '<p class="kf-rank__todo">' + MH.icon('check') + '<span>Dinilai otomatis dari <b>check-in di venue</b>, <b>ketepatan deadline</b> &amp; <b>revisi</b> tugas. Bintang Admin opsional.' +
        (belum ? ' <b class="num">' + belum + '</b> job tanpa check-in dalam ' + st.hari + ' hari terakhir.' : '') + '</span></p>' +
      '<ol class="kf-rank">' + rows.map(function (r) {
        var ada = r.skor !== null;
        if (ada) no++;
        return '<li><button type="button" class="kf-rank__row' + (r.aktif ? '' : ' is-off') + '" data-kpi="' + r.id + '">' +
          '<span class="kf-rank__no num">' + (ada ? no : '–') + '</span>' +
          '<span class="kf-rank__who"><strong>' + esc(r.name) + (r.aktif ? '' : ' <small>nonaktif</small>') + '</strong>' +
            '<small>' + (r.job ? r.job + ' job · ' + r.checkin + ' check-in' + (r.tidak_checkin ? ' · <span class="kc-late">' + r.tidak_checkin + ' tidak check-in</span>' : '') : 'tidak ada job dalam periode ini') + '</small></span>' +
          '<span class="kf-rank__bar"><i style="width:' + (r.skor || 0) + '%"></i></span>' +
          '<span class="kf-rank__skor">' + skorHtml(r.skor, r.grade) + '</span>' +
          MH.icon('chev') + '</button></li>';
      }).join('') + '</ol>';
  }
  $('#kf-rank-open').addEventListener('click', function () {
    rankBody.innerHTML = '<p class="field__hint">Memuat…</p>';
    MH.openModal(rank);
    loadRingkasan();
  });
  rankHari.addEventListener('click', function (e) {
    var b = e.target.closest('[data-hari]');
    if (!b) return;
    st.hari = Number(b.dataset.hari);
    rankBody.innerHTML = '<p class="field__hint">Memuat…</p>';
    loadRingkasan();
  });
  document.addEventListener('ak:render', isiKartu);

  /* ---------- Dialog detail ---------- */
  function open(id) {
    st.user = { id: id };
    box.innerHTML = '<p class="field__hint">Memuat…</p>';
    MH.openModal(modal);
    loadDetail();
  }
  function loadDetail() {
    return MH.api(API + '?user_id=' + st.user.id + '&hari=' + st.hari).then(apply)
      .catch(function (e) { box.innerHTML = MH.errorHtml(e.message); });
  }
  function apply(d) {
    st.user = d.user; st.detail = d.detail; st.meta = d;
    $('#kf-title').textContent = 'KPI · ' + d.user.name;
    hariTabs(hariBox);
    render();
  }

  function stars(j, k) {
    var v = j[k] || 0, out = '';
    for (var i = 1; i <= 5; i++) {
      out += '<button type="button" class="kf-star' + (i <= v ? ' is-on' : '') + '" data-star="' + i + '" data-k="' + k + '" aria-label="' + NILAI_PENDEK[k] + ' ' + i + ' dari 5"' +
        (i === v ? ' aria-pressed="true"' : '') + '>★</button>';
    }
    return '<div class="kf-rate"><span>' + NILAI_PENDEK[k] + '</span><div class="kf-stars" role="group" aria-label="' + esc(st.meta.nilai_label[k]) + '">' + out + '</div></div>';
  }

  function render() {
    var D = st.detail, M = st.meta;
    var komp = Object.keys(M.bobot).map(function (k) {
      var c = D.komponen[k], pct = c.pct;
      var auto = M.otomatis.indexOf(k) >= 0;
      var val = '<span class="muted">' + esc(c.ket) + '</span>' + (pct === null ? '' : ' · <b class="num">' + String(pct).replace('.', ',') + '%</b>');
      return '<li class="kf-komp' + (pct === null ? ' is-empty' : '') + '"><div class="kf-komp__top"><span>' + esc(M.label[k]) + ' <small>bobot ' + M.bobot[k] + '%</small>' +
        (auto ? ' <span class="kf-auto">otomatis</span>' : '') + '</span><span>' + val + '</span></div>' +
        '<div class="kf-bar"><i style="width:' + (pct || 0) + '%"></i></div></li>';
    }).join('');

    var telat = D.tugas_telat.length ? '<div class="kf-telat">' + MH.icon('alert') + '<div><b>' + D.tugas_telat.length + ' tugas lewat deadline belum selesai</b><small>' +
      D.tugas_telat.map(function (t) { return esc(t.judul) + ' (' + tgl(t.deadline) + ')'; }).join(' · ') + '</small></div></div>' : '';

    var jobs = D.jobs.length ? D.jobs.map(function (j) {
      return '<li class="kf-job" data-tx="' + j.transaction_id + '">' +
        '<div class="kf-job__head"><div><strong>' + esc(j.event) + '</strong><small>' + esc([tgl(j.tanggal), j.client, j.peran].filter(Boolean).join(' · ')) + '</small></div>' +
          '<span class="kf-job__st" data-st>' + (j.kualitas || j.sikap ? 'Dinilai Admin' : '<span class="muted">Bintang opsional</span>') + '</span></div>' +
        '<p class="kf-job__ci">' + datangHtml(j) + '</p>' +
        '<div class="kf-job__rates">' + NILAI.map(function (k) { return stars(j, k); }).join('') + '</div>' +
        '<label class="sr-only" for="kf-cat-' + j.transaction_id + '">Catatan untuk job ini</label>' +
        '<input class="input kf-cat" id="kf-cat-' + j.transaction_id + '" maxlength="1000" placeholder="Catatan (opsional) — mis. hasil rapi, GPS HP rusak" value="' + esc(j.catatan || '') + '">' +
      '</li>';
    }).join('') : '<li class="kf-none">Tidak ada job yang sudah lewat dalam periode ini.</li>';

    box.innerHTML =
      '<div class="kf-score"><div class="kf-score__big">' + (D.skor === null ? '<span class="muted">—</span>' : '<span class="num">' + String(D.skor).replace('.', ',') + '</span>') +
        (D.grade ? '<span class="badge ' + (GR[D.grade] || '') + '">' + D.grade + '</span>' : '') + '</div>' +
        '<p>' + (D.skor === null ? 'Belum ada data dalam ' + st.hari + ' hari terakhir. Skor muncul otomatis setelah crew check-in di venue atau menyelesaikan tugas.'
          : 'Skor KPI ' + st.hari + ' hari terakhir · dihitung otomatis' + (D.dinilai ? ' + nilai Admin di ' + D.dinilai + ' job' : '')) +
        '</p><small>A ≥ 90 · B ≥ 80 · C ≥ 70 · D &lt; 70</small></div>' +
      '<ul class="kf-komps">' + komp + '</ul>' + telat +
      '<h3 class="kf-h">Per job · check-in &amp; nilai Admin (opsional)</h3><ul class="kf-jobs">' + jobs + '</ul>';
  }

  /* ---------- Simpan nilai (langsung saat bintang diklik / catatan diubah) ---------- */
  function nilaiJob(tx) { return st.detail.jobs.filter(function (j) { return j.transaction_id === tx; })[0]; }
  function simpan(li, j) {
    var badge = $('[data-st]', li);
    badge.innerHTML = '<span class="spinner"></span>';
    var body = { user_id: st.user.id, transaction_id: j.transaction_id, catatan: j.catatan || '', hari: st.hari };
    NILAI.forEach(function (k) { body[k] = j[k]; });
    MH.api(API, { method: 'PUT', body: body }).then(function (d) {
      st.detail = d.detail; render();
      MH.toast('Nilai ' + j.event + ' tersimpan');
      loadRingkasan();
    }).catch(function (e) { badge.innerHTML = '<span class="ak-warn">' + esc(e.message) + '</span>'; });
  }
  box.addEventListener('click', function (e) {
    var s = e.target.closest('[data-star]');
    if (!s) return;
    var li = s.closest('[data-tx]'), j = nilaiJob(Number(li.dataset.tx)), n = Number(s.dataset.star), k = s.dataset.k;
    j[k] = j[k] === n ? null : n;   // klik bintang yang sama lagi = hapus nilai itu
    j.catatan = $('.kf-cat', li).value;
    simpan(li, j);
  });
  box.addEventListener('change', function (e) {
    if (!e.target.classList.contains('kf-cat')) return;
    var li = e.target.closest('[data-tx]'), j = nilaiJob(Number(li.dataset.tx));
    j.catatan = e.target.value;
    simpan(li, j);
  });
  hariBox.addEventListener('click', function (e) {
    var b = e.target.closest('[data-hari]');
    if (!b) return;
    st.hari = Number(b.dataset.hari);
    box.innerHTML = '<p class="field__hint">Memuat…</p>';
    loadDetail(); loadRingkasan();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-kpi]');
    if (b) { e.preventDefault(); open(Number(b.dataset.kpi)); }
  });

  loadRingkasan();
})();
