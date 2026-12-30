/* Tugas & Deadline — admin mengawal post-pro freelance (api/tugas.php)
   Daftar 4 tab: Berjalan (per event, terlambat paling atas) · Perlu dicek (Kirim ke klien / Setujui / Revisi) ·
   Di klien (menunggu jawaban di hasil.php) · Selesai.
   "Jadwalkan post-pro" = pop-up 3 langkah: event → crew → centang tugas (deadline otomatis H+n dari tanggal event). */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var TIPE = { inhouse: 'In-house', freelance: 'Freelance', intern: 'Intern' };
  var STATUS = { belum: 'Belum mulai', proses: 'Dikerjakan', review: 'Perlu dicek', selesai: 'Selesai' };
  var state = { items: [], pics: [], template: [], layanan: [], today: '', view: 'jalan', pic: '', q: '' };
  var listEl = $('#pp-list');
  var API = 'api/tugas.php?status=aktif';

  /* ---------- Tanggal ---------- */
  function addDays(ymd, n) {
    var m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10);
  }
  function diffDays(a, b) {   // b - a dalam hari
    var x = String(a).match(/^(\d{4})-(\d{2})-(\d{2})/), y = String(b).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!x || !y) return 0;
    return Math.round((Date.UTC(+y[1], +y[2] - 1, +y[3]) - Date.UTC(+x[1], +x[2] - 1, +x[3])) / 86400000);
  }
  var HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  function tglPendek(ymd) {
    var m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return HARI[d.getUTCDay()] + ', ' + (+m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1];
  }
  function due(t) {
    var s = t.sisa_hari;
    if (s < 0) return { cls: 'is-late', txt: 'Terlambat ' + (-s) + ' hari' };
    if (s === 0) return { cls: 'is-today', txt: 'Hari ini' };
    if (s === 1) return { cls: 'is-soon', txt: 'Besok' };
    return { cls: '', txt: s + ' hari lagi' };
  }
  function inisial(n) { return esc(String(n || '?').trim().charAt(0).toUpperCase() || '?'); }
  function picName(id) { var p = state.pics.find(function (x) { return x.id === id; }); return p ? p.name : ''; }

  /* ---------- Daftar ---------- */
  function grup(t) { return t.status === 'review' ? (t.klien_status === 'menunggu' ? 'klien' : 'cek') : t.status === 'selesai' ? 'selesai' : 'jalan'; }
  function cocok(t) {
    if (state.pic && String(t.pic_id || '') !== state.pic && !(state.pic === 'none' && !t.pic_id)) return false;
    var q = state.q.trim().toLowerCase();
    return !q || [t.judul, t.event, t.invoice_no, t.client, t.pic].filter(Boolean).join(' ').toLowerCase().indexOf(q) !== -1;
  }
  function crewLine(t) {
    return t.pic ? '<span class="pp-av" aria-hidden="true">' + inisial(t.pic) + '</span>' + esc(t.pic)
                 : '<span class="pp-nopic">Belum ada yang mengerjakan</span>';
  }
  function revLabel(t) { return 'Revisi ke-' + t.revisi + (t.klien_status === 'revisi' ? ' (dari klien)' : ''); }
  function rowJalan(t) {
    var d = due(t);
    var info = [STATUS[t.status]];
    if (t.revisi) info.push(revLabel(t));
    return '<li class="pp-t ' + d.cls + '" data-edit="' + t.id + '" tabindex="0" role="button" aria-label="Ubah ' + esc(t.judul) + '">' +
      '<div class="pp-t__main"><strong>' + esc(t.judul) + '</strong>' +
        '<small class="pp-t__who">' + crewLine(t) + '<span class="pp-sep">·</span>' + info.join(' · ') + '</small>' +
        (t.catatan && t.revisi ? '<small class="pp-t__note">“' + esc(t.catatan) + '”</small>' : '') + '</div>' +
      '<div class="pp-due ' + d.cls + '"><b>' + d.txt + '</b><small>' + tglPendek(t.deadline) + '</small></div>' +
    '</li>';
  }
  function rowSelesai(t) {
    return '<li class="pp-t is-done" data-edit="' + t.id + '" tabindex="0" role="button">' +
      '<div class="pp-t__main"><strong>' + esc(t.judul) + '</strong><small class="pp-t__who">' + crewLine(t) + '</small></div>' +
      '<div class="pp-due is-done"><b>✓ ' + (t.klien_status === 'setuju' ? 'Disetujui klien' : 'Selesai') + '</b><small>' + (t.selesai_at ? tglPendek(t.selesai_at) : '') + '</small></div>' +
      (t.link_hasil ? '<a class="pp-link" href="' + esc(t.link_hasil) + '" target="_blank" rel="noopener">Hasil</a>' : '') +
    '</li>';
  }
  function rowCek(t) {
    var telat = t.sisa_hari < 0, klien = grup(t) === 'klien';
    return '<li class="pp-c">' +
      '<button type="button" class="pp-c__main" data-edit="' + t.id + '">' +
        '<strong>' + esc(t.judul) + '</strong>' +
        '<small>' + esc(t.event || t.invoice_no || 'Tanpa event') + '</small>' +
        '<small class="pp-t__who">' + crewLine(t) + (t.revisi ? '<span class="pp-sep">·</span>' + revLabel(t) : '') +
          (klien ? '<span class="pp-sep">·</span>Menunggu jawaban klien' : '') +
          '<span class="pp-sep">·</span><span class="' + (telat && !klien ? 'pp-red' : '') + '">deadline ' + tglPendek(t.deadline) + '</span></small>' +
      '</button>' +
      '<div class="pp-c__act">' +
        (t.link_hasil ? '<a class="btn btn--secondary" href="' + esc(t.link_hasil) + '" target="_blank" rel="noopener">Lihat hasil ' + MH.icon('ext') + '</a>' : '') +
        '<button type="button" class="btn btn--secondary" data-rev="' + t.id + '">Revisi</button>' +
        (klien ? '<button type="button" class="btn btn--secondary" data-klink="' + t.transaction_id + '">Link klien</button>'
          : t.transaction_id && t.link_hasil ? '<button type="button" class="btn btn--secondary" data-kirim="' + t.id + '">Kirim ke klien</button>' : '') +
        '<button type="button" class="btn btn--primary pp-ok" data-ok="' + t.id + '">' + MH.icon('check') + 'Setujui</button>' +
      '</div>' +
    '</li>';
  }
  function perEvent(rows, rowFn, urutTerdesak) {
    var map = {}, order = [];
    rows.forEach(function (t) {
      var k = t.transaction_id || 0;
      if (!map[k]) { map[k] = []; order.push(k); }
      map[k].push(t);
    });
    if (urutTerdesak) order.sort(function (a, b) {
      var ma = Math.min.apply(null, map[a].map(function (t) { return t.sisa_hari; }));
      var mb = Math.min.apply(null, map[b].map(function (t) { return t.sisa_hari; }));
      return ma - mb;
    });
    return order.map(function (k) {
      var g = map[k], t = g[0];
      var late = urutTerdesak && g.some(function (x) { return x.sisa_hari < 0; });
      var sub = [t.client, t.event_date ? 'event ' + tglPendek(t.event_date) : '', t.invoice_no].filter(Boolean).join(' · ');
      return '<article class="pp-ev' + (late ? ' is-late' : '') + '">' +
        '<header class="pp-ev__head"><div class="pp-ev__txt"><strong>' + esc(k ? (t.event || t.invoice_no) : 'Tanpa event') + '</strong>' +
          (k && sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
          (urutTerdesak ? '<button type="button" class="pp-ev__add" data-add-ev="' + k + '">' + MH.icon('plus') + 'Tugas</button>' : '') +
        '</header>' +
        '<ul class="pp-tasks">' + g.map(rowFn).join('') + '</ul></article>';
    }).join('');
  }
  function render() {
    var n = { jalan: 0, cek: 0, klien: 0, selesai: 0 }, telat = 0, dekat = 0;
    state.items.forEach(function (t) {
      var g = grup(t); n[g]++;
      if (g === 'jalan' && t.sisa_hari < 0) telat++;
      if (g === 'jalan' && (t.sisa_hari === 0 || t.sisa_hari === 1)) dekat++;
    });
    Object.keys(n).forEach(function (k) { $('[data-c="' + k + '"]').textContent = n[k]; });
    $('[data-n="telat"]').textContent = telat;
    $('[data-n="dekat"]').textContent = dekat;
    $('[data-n="cek"]').textContent = n.cek;
    $('.pp-stat.is-late').classList.toggle('is-zero', !telat);
    $('.pp-stat.is-today').classList.toggle('is-zero', !dekat);
    $('.pp-stat.is-cek').classList.toggle('is-zero', !n.cek);
    $$('[data-v]', $('#pp-tabs')).forEach(function (b) {
      var on = b.dataset.v === state.view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    var rows = state.items.filter(function (t) { return grup(t) === state.view && cocok(t); });
    if (!rows.length) {
      var kosong = state.q || state.pic ? 'Tidak ada yang cocok dengan filter.'
        : state.view === 'jalan' ? 'Tidak ada post-pro yang berjalan. Klik <strong>Jadwalkan post-pro</strong> untuk memberi tugas ke crew.'
        : state.view === 'cek' ? 'Belum ada hasil yang perlu dicek.'
        : state.view === 'klien' ? 'Tidak ada hasil yang menunggu jawaban klien. Kirim dari tab <strong>Perlu dicek</strong>.'
        : 'Belum ada tugas yang selesai dalam 14 hari terakhir.';
      listEl.innerHTML = '<p class="ak-empty pp-empty">' + kosong + '</p>';
      return;
    }
    if (state.view === 'cek' || state.view === 'klien') {
      rows.sort(function (a, b) { return a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.id - b.id; });
      listEl.innerHTML = '<ul class="pp-cek">' + rows.map(rowCek).join('') + '</ul>';
    } else if (state.view === 'selesai') {
      rows.sort(function (a, b) { return String(b.selesai_at || '').localeCompare(String(a.selesai_at || '')); });
      listEl.innerHTML = perEvent(rows, rowSelesai, false);
    } else {
      listEl.innerHTML = perEvent(rows, rowJalan, true);
    }
  }
  function apply(d) {
    state.items = d.items || [];
    if (d.pics) state.pics = d.pics;
    if (d.template) state.template = d.template;
    if (d.layanan) state.layanan = d.layanan;
    state.today = d.today || state.today;
    render();
  }
  function load() {
    return MH.api(API).then(function (d) {
      apply(d);
      var sel = $('#pp-pic'), cur = state.pic;
      sel.innerHTML = '<option value="">Semua crew</option>' + state.pics.map(function (p) {
        return '<option value="' + p.id + '">' + esc(p.name) + '</option>';
      }).join('') + '<option value="none">Belum ada yang mengerjakan</option>';
      sel.value = cur;
      $('#tg-error').hidden = true;
    }).catch(function (e) { $('#tg-error').innerHTML = MH.errorHtml(e.message); $('#tg-error').hidden = false; });
  }
  function byId(id) { return state.items.find(function (t) { return t.id === Number(id); }); }
  function put(t, ubah) {
    var body = { id: t.id, transaction_id: t.transaction_id, judul: t.judul, pic_id: t.pic_id, deadline: t.deadline,
                 status: t.status, catatan: t.catatan || '', link_hasil: t.link_hasil || '' };
    Object.keys(ubah).forEach(function (k) { body[k] = ubah[k]; });
    return MH.api(API, { method: 'PUT', body: body }).then(apply);
  }

  $('#pp-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-v]');
    if (b) { state.view = b.dataset.v; render(); }
  });
  $('#pp-stats').addEventListener('click', function (e) {
    var b = e.target.closest('[data-go]');
    if (b) { state.view = b.dataset.go; render(); $('#pp-tabs').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
  $('#pp-pic').addEventListener('change', function (e) { state.pic = e.target.value; render(); });
  $('#pp-q').addEventListener('input', MH.debounce(function (e) { state.q = e.target.value; render(); }, 150));

  listEl.addEventListener('click', function (e) {
    if (e.target.closest('a')) return;
    var ok = e.target.closest('[data-ok]');
    if (ok) {
      var t = byId(ok.dataset.ok);
      if (!t) return;
      ok.disabled = true;
      put(t, { status: 'selesai' }).then(function () { MH.toast('Disetujui ✓ — ' + (t.pic || 'crew') + ' dapat notifikasi'); })
        .catch(function (err) { ok.disabled = false; MH.toast(err.message); });
      return;
    }
    var kr = e.target.closest('[data-kirim]'), kl = e.target.closest('[data-klink]');
    if (kr || kl) {
      var b = kr || kl; b.disabled = true;
      MH.api(API, { method: 'POST', body: kr ? { klien_kirim: Number(kr.dataset.kirim) } : { klien_link: Number(kl.dataset.klink) } })
        .then(function (d) { if (kr) { state.view = 'klien'; apply(d); } klOpen(d.klien); })
        .catch(function (err) { MH.toast(err.message); })
        .then(function () { b.disabled = false; });
      return;
    }
    var rv = e.target.closest('[data-rev]');
    if (rv) { revOpen(byId(rv.dataset.rev)); return; }
    var add = e.target.closest('[data-add-ev]');
    if (add) {
      var g = state.items.find(function (x) { return String(x.transaction_id || 0) === add.dataset.addEv; });
      wizOpen(g && g.transaction_id ? { id: g.transaction_id, event: g.event, invoice_no: g.invoice_no, client: g.client, event_date: g.event_date } : 'none',
              g ? g.pic_id : null);
      return;
    }
    var ed = e.target.closest('[data-edit]');
    if (ed) edOpen(byId(ed.dataset.edit));
  });
  listEl.addEventListener('keydown', function (e) {
    var ed = e.target.closest('li[data-edit]');
    if (ed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); edOpen(byId(ed.dataset.edit)); }
  });

  function chips(box, input, opts) {
    box.innerHTML = opts.map(function (x) {
      var d = addDays(state.today, x[0]);
      return '<button type="button" class="pp-chip' + (input.value === d ? ' is-on' : '') + '" data-d="' + d + '">' + x[1] + '</button>';
    }).join('');
  }
  var QUICK = [[1, 'Besok'], [2, '+2 hari'], [3, '+3 hari'], [7, '+1 minggu']];

  /* ---------- Jadwalkan post-pro (3 langkah) ---------- */
  var wiz = $('#pp-wiz'), wz = null, evSeq = 0;
  var evQ = $('#pp-ev-q'), evList = $('#pp-ev-list'), evPicked = $('#pp-ev-picked'), evPick = $('#pp-ev-pick');
  function wzBase() { return wz.tx && wz.tx !== 'none' && wz.tx.event_date ? wz.tx.event_date : state.today; }
  function wzAda() {   // judul tugas yang sudah ada di event ini (tidak dobel)
    if (!wz.tx || wz.tx === 'none') return {};
    var o = {};
    state.items.forEach(function (t) { if (t.transaction_id === wz.tx.id) o[t.judul.toLowerCase()] = true; });
    return o;
  }
  function wzBuildRows() {
    var lama = {};
    wz.rows.forEach(function (r) { lama[r.judul.toLowerCase()] = r; });
    var base = wzBase(), ada = wzAda(), out = [];
    state.template.forEach(function (t) {
      var o = lama[t.judul.toLowerCase()];
      out.push({ judul: t.judul, hari: t.hari, label: t.layanan === 'umum' ? '' : t.label,
                 date: o && o.manual ? o.date : addDays(base, t.hari), on: o ? o.on : t.layanan === 'umum', manual: !!(o && o.manual),
                 ada: !!ada[t.judul.toLowerCase()] });
      delete lama[t.judul.toLowerCase()];
    });
    wz.rows.forEach(function (r) { if (r.custom) out.push(r); });   // tugas lain yang diketik sendiri tetap ada
    wz.rows = out;
  }
  function wzRender() {
    // 1. Event
    var tx = wz.tx;
    evPicked.hidden = !tx; evPick.hidden = !!tx;
    if (tx) {
      evPicked.innerHTML = '<div><strong>' + (tx === 'none' ? 'Tanpa event' : esc(tx.event || tx.invoice_no)) + '</strong><small>' +
        (tx === 'none' ? 'Deadline dihitung dari hari ini' :
          esc([tx.client, tx.event_date ? 'event ' + tglPendek(tx.event_date) : 'tanpa tanggal event', tx.invoice_no].filter(Boolean).join(' · '))) +
        '</small></div><button type="button" class="pp-ganti" id="pp-ev-ganti">Ganti</button>';
    }
    // 2. Crew
    var pp = wz.pic ? state.pics.find(function (x) { return x.id === wz.pic; }) : null;
    $('#pp-crew-picked').hidden = !pp; $('#pp-crew-pick').hidden = !!pp;
    $('#pp-crew-picked').innerHTML = pp ? '<div class="pp-picked__who"><span class="pp-av">' + inisial(pp.name) + '</span><span><strong>' + esc(pp.name) + '</strong><small>' +
      (TIPE[pp.tipe] || pp.tipe) + '</small></span></div><button type="button" class="pp-ganti" id="pp-crew-ganti">Ganti</button>' : '';
    // 3. Tugas
    var base = wzBase();
    $('#pp-base').textContent = '· klik untuk memilih, deadline terisi otomatis';
    $('#pp-chips').innerHTML = wz.rows.map(function (r, i) {
      var on = r.on && !r.ada;
      return '<button type="button" class="pp-tchip' + (on ? ' is-on' : '') + (r.ada ? ' is-ada' : '') + '" data-tog="' + i + '" aria-pressed="' + on + '"' +
        (r.ada ? ' disabled title="Sudah ada di event ini"' : '') + '>' + (on ? MH.icon('check') : '') + esc(r.judul) + (r.ada ? ' <small>sudah ada</small>' : '') + '</button>';
    }).join('');
    var sel = wz.rows.map(function (r, i) { return [r, i]; }).filter(function (x) { return x[0].on && !x[0].ada; });
    var box = $('#pp-rows');
    box.hidden = !sel.length;
    box.innerHTML = sel.map(function (x) {
      var r = x[0], i = x[1], sisa = r.date ? diffDays(state.today, r.date) : null;
      var kapan = sisa === null ? 'pilih tanggal' : sisa < 0 ? 'sudah lewat ' + (-sisa) + ' hari' : sisa === 0 ? 'hari ini' : sisa === 1 ? 'besok' : sisa + ' hari lagi';
      return '<li class="pp-row' + (sisa !== null && sisa < 0 ? ' is-past' : '') + '">' +
        '<span class="pp-row__txt"><strong>' + esc(r.judul) + '</strong><small class="pp-row__kapan">Deadline ' + kapan + '</small></span>' +
        '<input class="input pp-row__date" type="date" data-date="' + i + '" value="' + esc(r.date) + '" aria-label="Deadline ' + esc(r.judul) + '">' +
        '<button type="button" class="pp-row__x" data-off="' + i + '" aria-label="Batal pilih ' + esc(r.judul) + '">' + MH.icon('x') + '</button>' +
      '</li>';
    }).join('');
    wzSum();
  }
  function wzPilih() { return wz.rows.filter(function (r) { return r.on && !r.ada && r.date; }); }
  function wzSum() {
    var p = wzPilih(), nm = wz.pic ? picName(wz.pic) : '';
    var first = p.map(function (r) { return r.date; }).sort()[0];
    $('#pp-wiz-sum').innerHTML = p.length ? '<strong>' + p.length + ' tugas</strong>' + (nm ? ' untuk ' + esc(nm) : '') +
      (first ? ' · deadline pertama ' + tglPendek(first) : '') +
      (first && first < state.today ? ' <span class="pp-red">· ada deadline yang sudah lewat</span>' : '') : 'Belum ada tugas yang dicentang';
    $('#pp-wiz-save').textContent = p.length ? 'Jadwalkan ' + p.length + ' tugas' : 'Jadwalkan';
  }
  function evSearch() {
    var seq = ++evSeq, q = evQ.value.trim();
    MH.api('api/tugas.php?tx=' + encodeURIComponent(q) + (q ? '&semua=1' : '')).then(function (d) {
      if (seq !== evSeq) return;
      evList._items = d.items;
      evList.innerHTML = d.items.map(function (x, i) {
        var lalu = x.event_date ? diffDays(x.event_date, state.today) : null;
        return '<li role="option" data-i="' + i + '"><div><strong>' + esc(x.event || x.invoice_no) + '</strong><small>' +
          esc([x.client, x.event_date ? tglPendek(x.event_date) + (lalu === 0 ? ' (hari ini)' : lalu > 0 ? ' (' + lalu + ' hari lalu)' : '') : 'tanpa tanggal'].filter(Boolean).join(' · ')) +
          '</small></div>' + (x.tugas ? '<span class="pp-tag">sudah ' + x.tugas + ' tugas</span>' : '') + '</li>';
      }).join('') +
      (!d.items.length ? '<li class="pp-evlist__none">' + (q ? 'Tidak ada event yang cocok.' : 'Semua event yang sudah lewat sudah punya tugas. Cari nama event untuk menambah.') + '</li>' : '') +
      '<li role="option" data-none class="pp-evlist__free"><div><strong>Tanpa event</strong><small>Tugas lain yang tidak terkait event</small></div></li>';
    }).catch(function () {});
  }
  function wizOpen(tx, pic) {
    wz = { tx: tx || null, pic: pic || null, rows: [] };
    $('#pp-wiz-error').hidden = true;
    $('#pp-cat').value = ''; $('#pp-add-judul').value = ''; evQ.value = '';
    wzBuildRows();
    wzRender();
    if (!tx) evSearch();
    MH.openModal(wiz);
    crewQ.value = ''; crewHide();
    setTimeout(function () { (tx ? (wz.pic ? $('#pp-add-judul') : crewQ) : evQ).focus(); }, 60);
  }
  $('#pp-new').addEventListener('click', function () { wizOpen(null, state.pic && state.pic !== 'none' ? Number(state.pic) : null); });
  evQ.addEventListener('input', MH.debounce(evSearch, 200));
  evQ.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); var f = evList.querySelector('[data-i]'); if (f) f.click(); }
  });
  evList.addEventListener('click', function (e) {
    var li = e.target.closest('[data-i],[data-none]');
    if (!li) return;
    wz.tx = li.hasAttribute('data-none') ? 'none' : evList._items[Number(li.dataset.i)];
    wzBuildRows(); wzRender();
    if (!wz.pic) crewQ.focus();
  });
  evPicked.addEventListener('click', function (e) {
    if (!e.target.closest('#pp-ev-ganti')) return;
    wz.tx = null; wzBuildRows(); wzRender(); evSearch(); evQ.focus();
  });
  /* Langkah 2: cari crew — ketik nama, klik / Enter (↑ ↓ untuk pindah) */
  var crewQ = $('#pp-crew-q'), crewList = $('#pp-crew'), crewIdx = 0;
  function crewHide() { crewList.hidden = true; crewQ.setAttribute('aria-expanded', 'false'); }
  function crewShow() {
    var q = crewQ.value.trim().toLowerCase();
    var hit = state.pics.filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) !== -1; });
    crewList._items = hit;
    crewIdx = 0;
    crewList.innerHTML = hit.length ? hit.map(function (p, i) {
      return '<li role="option" data-pic="' + p.id + '"' + (i === 0 ? ' class="is-active"' : '') + '><div class="pp-crewlist__row"><span class="pp-av">' + inisial(p.name) + '</span>' +
        '<span><strong>' + esc(p.name) + '</strong><small>' + (TIPE[p.tipe] || p.tipe) + '</small></span></div></li>';
    }).join('') : '<li class="pp-evlist__none">Tidak ada crew bernama “' + esc(crewQ.value.trim()) + '”.</li>';
    crewList.hidden = false;
    crewQ.setAttribute('aria-expanded', 'true');
  }
  function crewMark(n) {
    var li = crewList.querySelectorAll('[data-pic]');
    if (!li.length) return;
    crewIdx = (n + li.length) % li.length;
    Array.prototype.forEach.call(li, function (x, i) { x.classList.toggle('is-active', i === crewIdx); });
    li[crewIdx].scrollIntoView({ block: 'nearest' });
  }
  function crewPick(id) {
    wz.pic = Number(id); crewQ.value = ''; crewHide(); wzRender();
    $('#pp-add-judul').focus();
  }
  crewQ.addEventListener('input', crewShow);
  crewQ.addEventListener('focus', crewShow);
  crewQ.addEventListener('blur', function () { setTimeout(crewHide, 150); });
  crewQ.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (crewList.hidden) crewShow(); else crewMark(crewIdx + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); crewMark(crewIdx - 1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      var li = crewList.querySelectorAll('[data-pic]')[crewIdx];
      if (!crewList.hidden && li) crewPick(li.dataset.pic);
    } else if (e.key === 'Escape' && !crewList.hidden) { e.preventDefault(); e.stopPropagation(); crewHide(); }
  });
  crewList.addEventListener('mousedown', function (e) { e.preventDefault(); });
  crewList.addEventListener('click', function (e) {
    var li = e.target.closest('[data-pic]');
    if (li) crewPick(li.dataset.pic);
  });
  $('#pp-crew-picked').addEventListener('click', function (e) {
    if (!e.target.closest('#pp-crew-ganti')) return;
    wz.pic = null; wzRender(); crewQ.focus();
  });
  function tog(i, on) {
    var r = wz.rows[i];
    if (!r || r.ada) return;
    if (!on && r.custom) wz.rows.splice(i, 1); else r.on = on;
    wzRender();
  }
  $('#pp-chips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tog]');
    if (b) { var r = wz.rows[+b.dataset.tog]; tog(+b.dataset.tog, !(r.on && !r.ada)); }
  });
  $('#pp-rows').addEventListener('change', function (e) {
    var d = e.target.closest('[data-date]');
    if (d) { var r = wz.rows[+d.dataset.date]; r.date = d.value; r.manual = true; wzRender(); }
  });
  $('#pp-rows').addEventListener('click', function (e) {
    var x = e.target.closest('[data-off]');
    if (x) tog(+x.dataset.off, false);
  });
  function addCustom() {
    var inp = $('#pp-add-judul'), j = inp.value.trim().replace(/\s+/g, ' ');
    if (!j) { inp.focus(); return; }
    var sama = wz.rows.find(function (r) { return r.judul.toLowerCase() === j.toLowerCase(); });
    if (sama) { if (!sama.ada) sama.on = true; inp.value = ''; wzRender(); return; }
    wz.rows.push({ judul: j, hari: null, label: '', date: addDays(wzBase(), 3), on: true, manual: true, custom: true, ada: false });
    inp.value = '';
    wzRender();
    if (document.activeElement !== inp) return;
  }
  $('#pp-add-judul').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } });
  $('#pp-add-judul').addEventListener('blur', function () { if (this.value.trim()) addCustom(); });

  var wzBusy = false;
  $('#pp-wiz-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (wzBusy) return;
    var err = $('#pp-wiz-error'), p = wzPilih();
    function fail(m, el) { err.innerHTML = MH.errorHtml(m); err.hidden = false; if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    if (!wz.tx) return fail('Pilih event dulu (atau "Tanpa event").', $('#pp-s1'));
    if (!wz.pic) return fail('Pilih siapa yang mengerjakan.', $('#pp-s2'));
    if (!p.length) return fail('Centang minimal satu tugas.', $('#pp-s3'));
    err.hidden = true;
    wzBusy = true; $('#pp-wiz-save').disabled = true;
    MH.api(API, { method: 'POST', body: { batch: true, transaction_id: wz.tx === 'none' ? null : wz.tx.id, pic_id: wz.pic,
      catatan: $('#pp-cat').value, tugas: p.map(function (r) { return { judul: r.judul, deadline: r.date }; }) } })
      .then(function (d) {
        apply(d); MH.closeModal(wiz);
        state.view = 'jalan'; render();
        MH.toast(p.length + ' tugas dijadwalkan — ' + picName(wz.pic) + ' dapat notifikasi');
      })
      .catch(function (er) { fail(er.message); })
      .then(function () { wzBusy = false; $('#pp-wiz-save').disabled = false; });
  });

  /* ---------- Ubah satu tugas ---------- */
  var modal = $('#tg-modal'), form = $('#tg-form'), f = form.elements, editing = null, busy = false;
  function edOpen(t) {
    if (!t) return;
    editing = t;
    form.reset();
    $('#tg-form-error').hidden = true;
    $('#tg-modal-sub').textContent = [t.event || t.invoice_no || 'Tanpa event', t.event_date ? 'event ' + tglPendek(t.event_date) : ''].filter(Boolean).join(' · ');
    f.judul.value = t.judul;
    f.pic_id.innerHTML = '<option value="">— Belum ditentukan —</option>' + state.pics.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === t.pic_id ? ' selected' : '') + '>' + esc(p.name) + ' · ' + (TIPE[p.tipe] || p.tipe) + '</option>';
    }).join('');
    f.deadline.value = t.deadline;
    $$('input[name="status"]', form).forEach(function (r) { r.checked = r.value === t.status; });
    f.link_hasil.value = t.link_hasil || '';
    f.catatan.value = t.catatan || '';
    chips($('#tg-quick'), f.deadline, QUICK);
    var rw = $('#tg-riwayat');
    rw.hidden = true;
    if (t.klien_status) MH.api('api/tugas.php?riwayat=' + t.id).then(function (d) {
      if (editing !== t || !d.riwayat.length) return;
      rw.innerHTML = '<span class="field__label">Jawaban klien</span><ul>' + d.riwayat.map(function (r) {
        return '<li><strong>' + (r.aksi === 'setuju' ? '✓ Disetujui' : 'Minta revisi') + '</strong> · ' + esc(r.nama) + ' · ' + tglPendek(r.created_at) + ' ' + MH.jam(r.created_at.slice(11)) +
          (r.pesan ? '<p>' + esc(r.pesan) + '</p>' : '') + '</li>';
      }).join('') + '</ul>';
      rw.hidden = false;
    }).catch(function () {});
    resetDel();
    MH.openModal(modal);
  }
  $('#tg-quick').addEventListener('click', function (e) {
    var b = e.target.closest('[data-d]');
    if (b) { f.deadline.value = b.dataset.d; chips($('#tg-quick'), f.deadline, QUICK); }
  });
  f.deadline.addEventListener('change', function () { chips($('#tg-quick'), f.deadline, QUICK); });
  function edFail(m) { $('#tg-form-error').innerHTML = MH.errorHtml(m); $('#tg-form-error').hidden = false; }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy || !editing) return;
    if (!f.judul.value.trim()) { edFail('Isi nama tugas.'); f.judul.focus(); return; }
    if (!f.deadline.value) { edFail('Isi tanggal deadline.'); f.deadline.focus(); return; }
    var link = f.link_hasil.value.trim();
    if (link && !MH.linkOk(link)) { edFail('Link hasil harus diawali http:// atau https://'); f.link_hasil.focus(); return; }
    var st = (form.querySelector('input[name="status"]:checked') || {}).value || editing.status;
    busy = true; $('#tg-save').disabled = true;
    put(editing, { judul: f.judul.value, pic_id: f.pic_id.value ? Number(f.pic_id.value) : null, deadline: f.deadline.value,
                   status: st, catatan: f.catatan.value, link_hasil: link })
      .then(function () { MH.closeModal(modal); MH.toast('Tugas diperbarui'); })
      .catch(function (err) { edFail(err.message); })
      .then(function () { busy = false; $('#tg-save').disabled = false; });
  });
  /* Hapus: klik dua kali (konfirmasi di tombol) */
  var delBtn = $('#tg-del'), delTimer = null;
  function resetDel() { clearTimeout(delTimer); delBtn.textContent = 'Hapus'; delBtn.classList.remove('is-armed'); }
  delBtn.addEventListener('click', function () {
    if (!editing || busy) return;
    if (!delBtn.classList.contains('is-armed')) {
      delBtn.classList.add('is-armed'); delBtn.textContent = 'Yakin hapus?';
      delTimer = setTimeout(resetDel, 4000);
      return;
    }
    busy = true;
    MH.api('api/tugas.php?id=' + editing.id + '&status=aktif', { method: 'DELETE' })
      .then(function (d) { apply(d); MH.closeModal(modal); MH.toast('Tugas dihapus'); })
      .catch(function (err) { edFail(err.message); })
      .then(function () { busy = false; resetDel(); });
  });

  /* ---------- Link klien (hasil.php) ---------- */
  var kl = $('#kl-modal'), klNow = null, klBaru = $('#kl-baru'), klTimer = null;
  function klIsi(d) {
    klNow = d;
    var url = new URL('hasil.php?k=' + d.kode, document.baseURI).href;
    $('#kl-sub').textContent = [d.event, d.client].filter(Boolean).join(' · ');
    $('#kl-url').value = url;
    $('#kl-wa').href = 'https://wa.me/' + d.wa + '?text=' + encodeURIComponent('Halo ' + (d.client || 'Kak') + ', hasil untuk ' + d.event +
      ' sudah bisa dilihat di sini:\n' + url + '\n\nSilakan dicek, lalu pilih Setujui atau Minta revisi di halaman itu. Terima kasih!\n— Visual Production');
    klReset();
  }
  function klReset() { clearTimeout(klTimer); klBaru.textContent = 'Ganti link'; klBaru.classList.remove('is-armed'); }
  function klOpen(d) { klIsi(d); MH.openModal(kl); }
  $('#kl-copy').addEventListener('click', function () {
    navigator.clipboard.writeText($('#kl-url').value).then(function () { MH.toast('Link disalin'); }, function () { $('#kl-url').select(); });
  });
  klBaru.addEventListener('click', function () {   // klik dua kali: link lama langsung mati
    if (!klBaru.classList.contains('is-armed')) {
      klBaru.classList.add('is-armed'); klBaru.textContent = 'Matikan link lama?';
      klTimer = setTimeout(klReset, 4000);
      return;
    }
    MH.api('api/tugas.php', { method: 'POST', body: { klien_link: klNow.transaction_id, baru: true } })
      .then(function (d) { klIsi(d.klien); MH.toast('Link baru dibuat, link lama tidak berlaku'); })
      .catch(function (err) { klReset(); MH.toast(err.message); });
  });

  /* ---------- Minta revisi ---------- */
  var rev = $('#pp-rev'), revT = null, revDate = $('#pp-rev-date'), revCat = $('#pp-rev-cat');
  var REVQ = [[1, 'Besok'], [2, '+2 hari'], [3, '+3 hari']];
  function revOpen(t) {
    if (!t) return;
    revT = t;
    $('#pp-rev-error').hidden = true;
    $('#pp-rev-sub').textContent = t.judul + (t.pic ? ' · ' + t.pic : '') + (t.revisi ? ' · sudah revisi ' + t.revisi + '×' : '');
    revCat.value = '';
    revDate.value = addDays(state.today, 2);
    chips($('#pp-rev-quick'), revDate, REVQ);
    MH.openModal(rev);
    setTimeout(function () { revCat.focus(); }, 60);
  }
  $('#pp-rev-quick').addEventListener('click', function (e) {
    var b = e.target.closest('[data-d]');
    if (b) { revDate.value = b.dataset.d; chips($('#pp-rev-quick'), revDate, REVQ); }
  });
  revDate.addEventListener('change', function () { chips($('#pp-rev-quick'), revDate, REVQ); });
  $('#pp-rev-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('#pp-rev-error');
    if (!revCat.value.trim()) { err.innerHTML = MH.errorHtml('Tulis apa yang perlu diperbaiki.'); err.hidden = false; revCat.focus(); return; }
    if (!revDate.value) { err.innerHTML = MH.errorHtml('Pilih deadline revisi.'); err.hidden = false; return; }
    var btn = $('#pp-rev-save'); btn.disabled = true;
    put(revT, { status: 'proses', catatan: revCat.value.trim(), deadline: revDate.value })
      .then(function () { MH.closeModal(rev); MH.toast('Revisi dikirim — ' + (revT.pic || 'crew') + ' dapat notifikasi'); })
      .catch(function (er) { err.innerHTML = MH.errorHtml(er.message); err.hidden = false; })
      .then(function () { btn.disabled = false; });
  });

  /* ---------- Ingatkan crew sekarang: notifikasi web (sama dengan pengingat otomatis tiap pagi 07.00) ---------- */
  var remBtn = $('#tg-remind');
  remBtn.addEventListener('click', function () {
    remBtn.disabled = true;
    MH.api('api/tugas.php', { method: 'POST', body: { reminder: true } }).then(function (d) {
      if (!d.tugas) MH.toast('Tidak ada tugas yang deadline-nya dekat atau terlambat');
      else if (!d.notif) MH.toast('Semua crew sudah diingatkan hari ini (' + d.tugas + ' tugas)');
      else MH.toast(d.notif + ' pengingat terkirim ke ' + d.crew.join(', '));
    }).catch(function (e) { MH.toast(e.message); })
      .then(function () { remBtn.disabled = false; });
  });
  // Data bisa berubah dari akun crew → muat ulang saat tab browser dibuka lagi
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !wiz.open && !modal.open && !rev.open && !kl.open) load();
  });
  load();
})();
