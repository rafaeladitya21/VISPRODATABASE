/* Timeline Crew — admin (api/timeline.php): baris = crew, kolom = tanggal */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  var TIPE = { admin: 'Admin', inhouse: 'In-house', freelance: 'Freelance', intern: 'Intern' };
  var params = new URLSearchParams(location.search);
  var state = { from: params.get('from') || '', days: [7, 14, 31].indexOf(Number(params.get('days'))) >= 0 ? Number(params.get('days')) : 14,
                tipe: '', busy: false, data: null };
  var scroll = $('#ct-scroll');

  function parse(ymd) { var m = String(ymd).match(/^(\d{4})-(\d{2})-(\d{2})/); return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); }
  function ymd(d) { return d.toISOString().slice(0, 10); }
  function add(s, n) { var d = parse(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d); }
  function monday(s) { var d = parse(s), w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return ymd(d); }

  function load() {
    var q = 'api/timeline.php?days=' + state.days + (state.from ? '&from=' + state.from : '');
    MH.api(q).then(function (d) {
      if (!state.from) { state.from = monday(d.today); return load(); }   // awal: mulai Senin minggu ini
      state.data = d;
      $('#ct-error').hidden = true;
      var u = new URLSearchParams(location.search);   // tab Timeline di halaman Jadwal: ?tab= tetap
      u.set('from', state.from); u.set('days', state.days);
      history.replaceState(null, '', 'jadwal.php?' + u.toString());
      render();
    }).catch(function (e) { $('#ct-error').innerHTML = MH.errorHtml(e.message); $('#ct-error').hidden = false; });
  }

  function render() {
    var d = state.data, days = [];
    for (var i = 0; i < d.days; i++) days.push(add(d.from, i));
    var a = parse(d.from), b = parse(d.to);
    $('#ct-title').textContent = a.getUTCDate() + ' ' + MH.BULAN_PENDEK[a.getUTCMonth()] + (a.getUTCFullYear() !== b.getUTCFullYear() ? ' ' + a.getUTCFullYear() : '') +
      ' – ' + b.getUTCDate() + ' ' + MH.BULAN_PENDEK[b.getUTCMonth()] + ' ' + b.getUTCFullYear();
    $$('[data-days]', $('#ct-range')).forEach(function (x) { x.classList.toggle('is-active', Number(x.dataset.days) === state.days); });

    // Kelompokkan per crew per tanggal
    var ev = {}, tg = {}, nJob = {};
    d.events.forEach(function (e) { (ev[e.user_id + '|' + e.date] = ev[e.user_id + '|' + e.date] || []).push(e); nJob[e.user_id] = (nJob[e.user_id] || 0) + 1; });
    d.tugas.forEach(function (t) { (tg[t.pic_id + '|' + t.deadline] = tg[t.pic_id + '|' + t.deadline] || []).push(t); });
    var crew = d.crew.filter(function (c) {
      if (state.tipe && c.tipe !== state.tipe) return false;
      if (state.busy) return days.some(function (x) { return ev[c.id + '|' + x] || tg[c.id + '|' + x]; });
      return true;
    });

    var cols = 'grid-template-columns: var(--ct-name) repeat(' + days.length + ', minmax(var(--ct-col), 1fr))';
    var head = '<div class="ct-row ct-row--head" style="' + cols + '"><div class="ct-name ct-corner">Crew <small>' + crew.length + '</small></div>' + days.map(function (x) {
      var dt = parse(x), wd = dt.getUTCDay();
      return '<div class="ct-day' + (wd === 0 || wd === 6 ? ' is-weekend' : '') + (x === d.today ? ' is-today' : '') + '">' +
        '<span>' + HARI[wd] + '</span><strong>' + dt.getUTCDate() + '</strong>' + (dt.getUTCDate() === 1 || x === d.from ? '<small>' + MH.BULAN_PENDEK[dt.getUTCMonth()] + '</small>' : '') + '</div>';
    }).join('') + '</div>';

    var body = crew.length ? crew.map(function (c) {
      return '<div class="ct-row" style="' + cols + '"><div class="ct-name"><strong>' + esc(c.name) + '</strong><small>' +
        esc([TIPE[c.tipe] || c.tipe, c.peran].filter(Boolean).join(' · ')) + (nJob[c.id] ? ' · <b>' + nJob[c.id] + ' job</b>' : '') + '</small></div>' +
        days.map(function (x) {
          var es = ev[c.id + '|' + x] || [], ts = tg[c.id + '|' + x] || [], wd = parse(x).getUTCDay();
          var cls = 'ct-cell' + (wd === 0 || wd === 6 ? ' is-weekend' : '') + (x === d.today ? ' is-today' : '') + (es.length > 1 ? ' is-clash' : '');
          return '<div class="' + cls + '">' + es.map(function (e) {
            var jam = e.mulai ? MH.jam(e.mulai) + (e.selesai ? '–' + MH.jam(e.selesai) : '') : '';
            var tip = [e.event || e.invoice_no, e.client, e.role, jam, e.location, e.status].filter(Boolean).join(' · ');
            return '<a class="ct-job' + (e.status === 'Draft' ? ' is-draft' : '') + '" href="transaksi.php?inv=' + encodeURIComponent(e.invoice_no) + '" title="' + esc(tip) + '">' +
              '<strong>' + esc(e.event || e.invoice_no) + '</strong>' + (jam || e.role ? '<small>' + esc([jam, e.role].filter(Boolean).join(' · ')) + '</small>' : '') + '</a>';
          }).join('') + ts.map(function (t) {
            return '<a class="ct-task ct-task--' + t.kategori + '" href="jadwal.php?tab=tugas" title="' + esc(t.judul + (t.event ? ' — ' + t.event : '') + ' · ' + t.status_label) + '">' +
              '<i aria-hidden="true"></i>' + esc(t.judul) + '</a>';
          }).join('') + '</div>';
        }).join('') + '</div>';
    }).join('') : '<p class="ak-empty">Tidak ada crew ' + (state.busy ? 'yang punya jadwal di rentang ini' : 'untuk filter ini') + '.</p>';

    scroll.innerHTML = '<div class="ct-grid ct-grid--' + d.days + '">' + head + body + '</div>';
    $('#ct-note').textContent = d.tanpa_akun
      ? d.tanpa_akun + ' crew di rentang ini diketik tanpa akun sehingga tidak tampil. Pilih nama dari daftar akun di Production Plan (bagian 5) supaya masuk timeline.'
      : 'Job diambil dari crew Production Plan yang ditautkan ke akun; status Batal tidak ditampilkan.';
    // Gulir ke hari ini — hanya bila kolomnya berada di luar layar
    var t = scroll.querySelector('.ct-day.is-today');
    scroll.scrollLeft = 0;
    if (t && t.offsetLeft + t.offsetWidth > scroll.clientWidth) {
      scroll.scrollLeft = Math.max(0, t.offsetLeft - scroll.querySelector('.ct-corner').offsetWidth - 8);
    }
  }

  $('#ct-prev').addEventListener('click', function () { state.from = add(state.from, -(state.days === 31 ? 28 : state.days)); load(); });
  $('#ct-next').addEventListener('click', function () { state.from = add(state.from, state.days === 31 ? 28 : state.days); load(); });
  $('#ct-today').addEventListener('click', function () { state.from = ''; load(); });
  $('#ct-range').addEventListener('click', function (e) { var b = e.target.closest('[data-days]'); if (b) { state.days = Number(b.dataset.days); load(); } });
  $('#ct-tipe').addEventListener('change', function (e) { state.tipe = e.target.value; if (state.data) render(); });
  $('#ct-busy').addEventListener('change', function (e) { state.busy = e.target.checked; if (state.data) render(); });
  load();
})();
