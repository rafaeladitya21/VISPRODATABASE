/* =========================================================
   Halaman Leads — versi sederhana (2026-12-19):
     ringkasan satu baris · tab Follow-up / Deal / Ditolak · cari + Filter (tersembunyi) ·
     kartu dengan tombol langsung (WA, Deal, Tolak, Buat Event) · tanda "perlu dihubungi" (> 7 hari tanpa aktivitas) ·
     panel detail = ringkasan baca + tombol "Ubah data" · tambah lead (wajib nama, WA, layanan) · import CSV (menu ⋯).
   Data: api/leads.php (perubahan membawa token CSRF via MH.api).
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc, rp = MH.rupiah;

  var STAGES = ['HOLD', 'DEAL', 'REFUSING'];
  var STAGE_LABEL = { HOLD: 'Follow-up', DEAL: 'Deal', REFUSING: 'Ditolak' };
  var TAB_URL = { WEB: 'web', HOLD: '', DEAL: 'deal', REFUSING: 'refusing' };
  var CATS = MH_DATA.lead_categories || ['HOT', 'WARM', 'COLD'];
  var CAT_HINT = { HOT: 'siap deal', WARM: 'tertarik', COLD: 'baru tanya' };
  var SOURCES = MH_DATA.lead_sources || ['Relasi', 'Instagram', 'Omvis', 'Lainnya'];
  var STALE_DAYS = 7;   // lead Follow-up tanpa aktivitas lebih dari ini → "perlu dihubungi"

  var url0 = new URLSearchParams(location.search);
  var tab0 = String(url0.get('tab') || '').toUpperCase();
  var state = {
    items: [], stats: null, pics: [], loaded: false,
    tab: TAB_URL[tab0] !== undefined ? tab0 : 'HOLD',
    web: [], webLoaded: false, webErr: '', webAll: false,
    q: '', cat: '', src: '', pic: '', sort: 'new',
    detail: null, currentId: null, editing: false
  };

  var list = $('#lx-list'), live = $('#ld-live'), errBox = $('#ld-error');

  /* ---------- Format ---------- */
  function jt(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return 'Rp ' + (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
    return rp(n);
  }
  function longDate(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? Number(m[3]) + ' ' + MH.BULAN[+m[2] - 1] + ' ' + m[1] : '';
  }
  function dateTime(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    return m ? Number(m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1] + ' ' + m[1] + ' · ' + m[4] + '.' + m[5] : '';
  }
  function eventText(l) { return l.event_date ? longDate(l.event_date) : (l.event_estimate || ''); }
  function valueOf(l) { return l.stage === 'DEAL' ? (l.deal_value != null ? l.deal_value : l.contract_value) : l.contract_value; }
  function catBadge(c) { return c ? '<span class="ld-cat ld-cat--' + c.toLowerCase() + '" title="' + (CAT_HINT[c] || '') + '">' + c + '</span>' : ''; }
  function byId(id) { return state.items.find(function (l) { return l.id === id; }) || null; }
  function say(msg) { live.textContent = ''; setTimeout(function () { live.textContent = msg; }, 30); }
  function waUrl(l) { return l.whatsapp ? 'https://wa.me/' + encodeURIComponent(l.whatsapp) : ''; }
  /** Hari sejak aktivitas terakhir (riwayat), null bila tidak diketahui */
  function idleDays(l) {
    var s = l.last_at || l.updated_at || l.created_at;
    if (!s) return null;
    var t = new Date(String(s).replace(' ', 'T'));
    return isNaN(t) ? null : Math.floor((Date.now() - t.getTime()) / 864e5);
  }
  function isStale(l) { var d = idleDays(l); return l.stage === 'HOLD' && d !== null && d > STALE_DAYS; }

  /* =========================================================
     Muat, filter, ringkasan
     ========================================================= */
  function load() {
    return MH.api('api/leads.php').then(function (d) {
      state.items = d.items; state.stats = d.stats; state.pics = d.pics; state.loaded = true;
      errBox.hidden = true;
      renderFilters();
      render();
    }).catch(function (err) {
      errBox.innerHTML = '<div class="card">' + MH.errorHtml(err.message) + '</div>';
      errBox.hidden = false;
      list.innerHTML = '<p class="upc__empty">Gagal memuat.</p>';
    });
  }

  function matches(l) {
    var q = state.q.toLowerCase();
    if (state.cat && l.category !== state.cat) return false;
    if (state.src && (l.source || 'Lainnya') !== state.src) return false;
    if (state.pic && l.pic !== state.pic) return false;
    return !q || [l.client_name, l.company, l.services, l.whatsapp].join(' ').toLowerCase().indexOf(q) !== -1;
  }

  var SORTS = {
    new: function (a, b) { return String(b.lead_date || b.created_at || '').localeCompare(String(a.lead_date || a.created_at || '')) || b.id - a.id; },
    value: function (a, b) { return (Number(valueOf(b)) || 0) - (Number(valueOf(a)) || 0); },
    event: function (a, b) {
      var x = a.event_date, y = b.event_date;
      if (!x && !y) return 0; if (!x) return 1; if (!y) return -1;
      return x.localeCompare(y);
    }
  };

  function render() {
    var all = state.items.filter(matches);
    // Angka di tab mengikuti cari/filter
    STAGES.forEach(function (s) {
      var n = all.filter(function (l) { return l.stage === s; }).length;
      $('[data-n="' + s + '"]').textContent = n;
    });
    var webN = state.web.filter(function (r) { return webActive(r) && webMatches(r); }).length;
    var webNew = state.web.some(function (r) { return r.status === 'baru'; });
    var wn = $('[data-n="WEB"]');
    wn.textContent = webN; wn.classList.toggle('is-alert', webNew);
    $$('#lx-tabs .lx-tab').forEach(function (b) {
      var on = b.dataset.tab === state.tab;
      b.setAttribute('aria-selected', on);
      b.classList.toggle('is-active', on);
    });
    renderSummary();
    $('#lx-filter-btn').hidden = state.tab === 'WEB';   // filter kategori/sumber/PIC hanya untuk lead
    if (state.tab === 'WEB') { fBox.hidden = true; renderWeb(); return; }
    var rows = all.filter(function (l) { return l.stage === state.tab; });
    // Follow-up: yang perlu dihubungi selalu di atas
    rows.sort(function (a, b) {
      if (state.tab === 'HOLD' && state.sort === 'new') { var s = isStale(b) - isStale(a); if (s) return s; }
      return SORTS[state.sort](a, b);
    });
    if (!state.loaded) return;
    if (!rows.length) {
      var filt = state.q || state.cat || state.src || state.pic;
      list.innerHTML = '<p class="upc__empty">' + (filt ? 'Tidak ada lead yang cocok. <button type="button" class="lx-link" data-reset>Hapus filter</button>'
        : state.tab === 'HOLD' ? 'Belum ada lead yang perlu di-follow-up. <button type="button" class="lx-link" data-add>+ Tambah lead</button>'
        : state.tab === 'DEAL' ? 'Belum ada lead yang deal.' : 'Belum ada lead yang ditolak.') + '</p>';
      return;
    }
    list.innerHTML = rows.map(card).join('');
  }

  function renderSummary() {
    var hold = state.items.filter(function (l) { return l.stage === 'HOLD'; });
    var stale = hold.filter(isStale).length;
    var pot = hold.reduce(function (s, l) { return s + (Number(l.contract_value) || 0); }, 0);
    var S = state.stats;
    if (!state.loaded) return;
    var webNew = state.web.filter(function (r) { return r.status === 'baru'; }).length;
    $('#lx-sum').innerHTML = (webNew ? '<span class="lx-sum__warn">' + webNew + ' pesan web baru</span> · ' : '') +
      '<strong>' + hold.length + '</strong> perlu follow-up' +
      (stale ? ' · <span class="lx-sum__warn">' + stale + ' belum dihubungi &gt; ' + STALE_DAYS + ' hari</span>' : '') +
      (pot ? ' · potensi <strong>' + jt(pot) + '</strong>' : '') +
      (S ? ' · ' + S.month_deal + ' deal dari ' + S.month_total + ' lead bulan ini' : '');
  }

  /* ---------- Kartu lead ---------- */
  function card(l) {
    var val = valueOf(l), ev = eventText(l), wa = waUrl(l), d = idleDays(l);
    var meta = [ev ? MH.icon('cal') + esc(ev) : '', val ? '<b class="num">' + jt(val) + '</b>' : '', l.pic ? esc(l.pic) : '']
      .filter(Boolean).join('<i aria-hidden="true">·</i>');
    var acts = (wa ? '<a class="lx-act lx-act--wa" href="' + wa + '" target="_blank" rel="noopener noreferrer">' + WA_ICON + 'WhatsApp</a>' : '');
    if (l.stage === 'HOLD') {
      acts += '<button type="button" class="lx-act" data-stage-to="DEAL" data-id="' + l.id + '">' + MH.icon('check') + 'Deal</button>' +
              '<button type="button" class="lx-act lx-act--muted" data-stage-to="REFUSING" data-id="' + l.id + '">' + MH.icon('x') + 'Tolak</button>';
    } else if (l.stage === 'DEAL') {
      acts += l.invoice_no
        ? '<a class="lx-act" href="transaksi.php?inv=' + encodeURIComponent(l.invoice_no) + '">' + MH.icon('doc') + 'Buka event</a>'
        : '<button type="button" class="lx-act lx-act--primary" data-convert="' + l.id + '">' + MH.icon('doc') + 'Buat event</button>';
    } else {
      acts += '<button type="button" class="lx-act" data-stage-to="HOLD" data-id="' + l.id + '">' + MH.icon('retry') + 'Follow-up lagi</button>';
    }
    return '<article class="lx-card' + (isStale(l) ? ' is-stale' : '') + '" data-id="' + l.id + '">' +
      '<button type="button" class="lx-card__open" data-open="' + l.id + '">' +
        '<span class="lx-card__top"><strong class="lx-card__name">' + esc(l.client_name) + '</strong>' + catBadge(l.category) + '</span>' +
        (l.company ? '<span class="lx-card__co">' + esc(l.company) + '</span>' : '') +
        '<span class="lx-card__svc">' + (l.services ? esc(l.services) : '<span class="muted">Layanan belum diisi</span>') + '</span>' +
        (meta ? '<span class="lx-card__meta">' + meta + '</span>' : '') +
        (isStale(l) ? '<span class="lx-card__stale">' + MH.icon('warn') + 'Belum dihubungi ' + d + ' hari</span>' : '') +
      '</button>' +
      '<div class="lx-card__acts">' + acts + '</div>' +
    '</article>';
  }
  var WA_ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.8z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1a3.5 3.5 0 0 1-2-2l1-1-1-2z"/></svg>';

  /* ---------- Tab, cari, filter ---------- */
  $('#lx-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === state.tab) return;
    state.tab = b.dataset.tab;
    var t = TAB_URL[state.tab];
    history.replaceState(null, '', 'leads.php' + (t ? '?tab=' + t : ''));
    render();
  });
  $('#ld-search').addEventListener('input', function () { state.q = this.value.trim(); render(); });

  var fBtn = $('#lx-filter-btn'), fBox = $('#lx-filter');
  fBtn.addEventListener('click', function () {
    fBox.hidden = !fBox.hidden;
    fBtn.setAttribute('aria-expanded', !fBox.hidden);
  });
  function renderFilters() {
    function chips(el, all, vals, cur, key) {
      el.innerHTML = [''].concat(vals).map(function (v) {
        var on = v === cur;
        return '<button type="button" class="seg__btn' + (on ? ' is-active' : '') + '" data-' + key + '="' + esc(v) + '" aria-pressed="' + on + '">' + esc(v || all) + '</button>';
      }).join('');
    }
    chips($('#ld-cat'), 'Semua', CATS, state.cat, 'cat');
    chips($('#ld-srcf'), 'Semua', SOURCES, state.src, 'src');
    $('#ld-pic').innerHTML = '<option value="">Semua PIC</option>' + state.pics.map(function (p) {
      return '<option value="' + esc(p) + '"' + (p === state.pic ? ' selected' : '') + '>' + esc(p) + '</option>';
    }).join('');
    var n = [state.cat, state.src, state.pic].filter(Boolean).length;
    var badge = $('#lx-filter-n');
    badge.hidden = !n; badge.textContent = n;
  }
  function resetFilters() {
    state.q = ''; state.cat = ''; state.src = ''; state.pic = '';
    $('#ld-search').value = '';
    renderFilters(); render();
  }
  $('#ld-cat').addEventListener('click', function (e) { var b = e.target.closest('[data-cat]'); if (!b) return; state.cat = b.dataset.cat; renderFilters(); render(); });
  $('#ld-srcf').addEventListener('click', function (e) { var b = e.target.closest('[data-src]'); if (!b) return; state.src = b.dataset.src; renderFilters(); render(); });
  $('#ld-pic').addEventListener('change', function () { state.pic = this.value; renderFilters(); render(); });
  $('#lx-sort').addEventListener('change', function () { state.sort = this.value; render(); });
  $('#lx-reset').addEventListener('click', resetFilters);

  // Menu ⋯ (Import CSV)
  var moreBtn = $('#lx-more'), menu = $('#lx-menu');
  function menuOpen(on) { menu.hidden = !on; moreBtn.setAttribute('aria-expanded', on); }
  moreBtn.addEventListener('click', function (e) { e.stopPropagation(); menuOpen(menu.hidden); });
  document.addEventListener('click', function (e) { if (!menu.hidden && !e.target.closest('.lx-more')) menuOpen(false); });
  menu.addEventListener('click', function () { menuOpen(false); });

  /* ---------- Klik di daftar: buka detail / tombol langsung ---------- */
  list.addEventListener('click', function (e) {
    if (e.target.closest('[data-reset]')) { resetFilters(); return; }
    if (e.target.closest('[data-add]')) { $('#ld-add').click(); return; }
    var st = e.target.closest('[data-stage-to]');
    if (st) { setStage(Number(st.dataset.id), st.dataset.stageTo, st); return; }
    var cv = e.target.closest('[data-convert]');
    if (cv) { convert(Number(cv.dataset.convert), cv); return; }
    var open = e.target.closest('[data-open]');
    if (open) openDetail(Number(open.dataset.open), open);
  });

  /** Ganti tahapan (tombol kartu / panel detail); optimistis, kembali bila gagal */
  function setStage(id, stage, btn) {
    var l = byId(id);
    if (!l || l.stage === stage) return Promise.resolve();
    var prev = l.stage;
    if (btn) btn.disabled = true;
    l.stage = stage;
    render();
    return MH.api('api/leads.php', { method: 'PUT', body: { id: id, stage: stage } }).then(function (d) {
      replaceItem(d.lead);
      render();
      if (state.currentId === id) showDetail(d);
      MH.toast(l.client_name + ' → ' + STAGE_LABEL[stage]);
      say(l.client_name + ' dipindah ke ' + STAGE_LABEL[stage] + '.');
      refreshStats();
    }).catch(function (err) {
      l.stage = prev;
      render();
      MH.toast('Gagal memindah ' + l.client_name + ': ' + err.message);
    });
  }

  /** Buat customer + transaksi dari lead Deal, lalu buka Production Plan */
  function convert(id, btn) {
    if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
    MH.api('api/leads.php?action=convert', { method: 'POST', body: { id: id } })
      .then(function (d) { window.location.href = 'transaksi.php?inv=' + encodeURIComponent(d.invoice_no); })
      .catch(function (err) {
        if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
        MH.toast(err.message || 'Gagal membuat event');
      });
  }

  function replaceItem(lead) {
    var i = state.items.findIndex(function (x) { return x.id === lead.id; });
    if (i >= 0) state.items[i] = lead; else state.items.unshift(lead);
  }
  var refreshStats = MH.debounce(function () {
    MH.api('api/leads.php').then(function (d) { state.stats = d.stats; state.pics = d.pics; renderFilters(); renderSummary(); });
  }, 800);

  /* =========================================================
     Tab "Pesan Web": isi form "Let's talk" visualproduction.id (dulu menu Database Web; data api/leadsweb.php)
     Aktif = baru / dihubungi. "Jadikan lead" → masuk tab Follow-up. Selesai / jadi lead disembunyikan (bisa ditampilkan).
     ========================================================= */
  var WEB_API = 'api/leadsweb.php';
  var WEB_LABEL = { 'baru': 'Baru', 'dihubungi': 'Sudah dihubungi', 'selesai': 'Selesai', 'jadi lead': 'Jadi lead' };
  function webActive(r) { return r.status === 'baru' || r.status === 'dihubungi'; }
  function webWa(number) {
    var d = String(number || '').replace(/\D/g, '');
    if (d.indexOf('0') === 0) d = '62' + d.slice(1); else if (d.indexOf('8') === 0) d = '62' + d;
    return d ? 'https://wa.me/' + d : '';
  }
  function webWhen(iso) {
    // '2026-12-19 21:10:05+07' (timestamptz) → '19 Des 2026 · 21.10' (jam sesuai zona yang dikirim server)
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    return m ? Number(m[3]) + ' ' + MH.BULAN_PENDEK[+m[2] - 1] + ' ' + m[1] + ' · ' + m[4] + '.' + m[5] : '';
  }
  function webMatches(r) {
    var q = state.q.toLowerCase();
    return !q || [r.full_name, r.vendor, r.whatsapp, r.message].join(' ').toLowerCase().indexOf(q) !== -1;
  }
  function loadWeb() {
    return MH.api(WEB_API).then(function (d) { state.web = d.rows; state.webLoaded = true; render(); })
      .catch(function (err) { state.webErr = err.message; state.webLoaded = true; render(); });
  }
  function webCard(r) {
    var wa = webWa(r.whatsapp), on = webActive(r);
    var acts = (wa ? '<a class="lx-act lx-act--wa" href="' + wa + '" target="_blank" rel="noopener noreferrer" data-web-wa="' + r.id + '">' + WA_ICON + 'WhatsApp</a>' : '');
    if (on) {
      acts += '<button type="button" class="lx-act lx-act--primary" data-web-convert="' + r.id + '">' + MH.icon('plus') + 'Jadikan lead</button>' +
              '<button type="button" class="lx-act lx-act--muted" data-web-status="selesai" data-id="' + r.id + '" title="Bukan calon klien / sudah beres">' + MH.icon('check') + 'Selesai</button>';
    } else if (r.status === 'selesai') {
      acts += '<button type="button" class="lx-act" data-web-status="baru" data-id="' + r.id + '">' + MH.icon('retry') + 'Aktifkan lagi</button>';
    }
    acts += '<button type="button" class="lx-act lx-act--icon" data-web-del="' + r.id + '" aria-label="Hapus pesan ' + esc(r.full_name) + '" title="Hapus">' + MH.icon('trash') + '</button>';
    return '<article class="lx-card lx-card--web' + (r.status === 'baru' ? ' is-new' : '') + (on ? '' : ' is-done') + '">' +
      '<div class="lx-card__open lx-card__static">' +
        '<span class="lx-card__top"><strong class="lx-card__name">' + esc(r.full_name) + '</strong>' +
          '<span class="lx-web-st lx-web-st--' + r.status.replace(' ', '-') + '">' + WEB_LABEL[r.status] + '</span></span>' +
        (r.vendor ? '<span class="lx-card__co">' + esc(r.vendor) + '</span>' : '') +
        (r.message ? '<span class="lx-card__msg">' + esc(r.message) + '</span>' : '') +
        '<span class="lx-card__meta">' + MH.icon('cal') + esc(webWhen(r.created_at)) + (r.whatsapp ? '<i aria-hidden="true">·</i><span class="num">' + esc(r.whatsapp) + '</span>' : '') + '</span>' +
      '</div>' +
      '<div class="lx-card__acts">' + acts + '</div>' +
    '</article>';
  }
  function renderWeb() {
    if (!state.webLoaded) { list.innerHTML = '<p class="upc__empty">Memuat…</p>'; return; }
    if (state.webErr) { list.innerHTML = '<p class="upc__empty">Gagal memuat pesan web: ' + esc(state.webErr) + '</p>'; return; }
    var rows = state.web.filter(webMatches), done = rows.filter(function (r) { return !webActive(r); }).length;
    var shown = state.webAll ? rows : rows.filter(webActive);
    var toggle = done ? '<p class="lx-web-toggle"><button type="button" class="lx-link" data-web-all>' +
      (state.webAll ? 'Sembunyikan yang sudah selesai / jadi lead' : 'Tampilkan ' + done + ' pesan yang sudah selesai / jadi lead') + '</button></p>' : '';
    list.innerHTML = (shown.length ? shown.map(webCard).join('')
      : '<p class="upc__empty">' + (state.q ? 'Tidak ada pesan yang cocok.' : 'Tidak ada pesan baru dari website.') + '</p>') + toggle;
  }
  function webSet(id, status, btn) {
    if (btn) btn.disabled = true;
    return MH.api(WEB_API, { method: 'PUT', body: { id: id, status: status } }).then(function (d) {
      var i = state.web.findIndex(function (r) { return Number(r.id) === id; });
      if (i >= 0) state.web[i] = d.row;
      render();
    }).catch(function (err) { if (btn) btn.disabled = false; MH.toast(err.message); });
  }
  list.addEventListener('click', function (e) {
    if (e.target.closest('[data-web-all]')) { state.webAll = !state.webAll; render(); return; }
    var wa = e.target.closest('[data-web-wa]');
    if (wa) {   // dibuka WhatsApp → otomatis "Sudah dihubungi"
      var r = state.web.find(function (x) { return Number(x.id) === Number(wa.dataset.webWa); });
      if (r && r.status === 'baru') webSet(Number(r.id), 'dihubungi');
      return;
    }
    var st = e.target.closest('[data-web-status]');
    if (st) { webSet(Number(st.dataset.id), st.dataset.webStatus, st); return; }
    var cv = e.target.closest('[data-web-convert]');
    if (cv) {
      cv.disabled = true;
      MH.api(WEB_API + '?action=convert', { method: 'POST', body: { id: Number(cv.dataset.webConvert) } }).then(function (d) {
        var i = state.web.findIndex(function (x) { return Number(x.id) === Number(d.row.id); });
        if (i >= 0) state.web[i] = d.row;
        MH.toast(d.row.full_name + ' masuk ke Follow-up');
        return load();
      }).catch(function (err) { cv.disabled = false; MH.toast(err.message); });
      return;
    }
    var del = e.target.closest('[data-web-del]');
    if (del) {
      var id = Number(del.dataset.webDel), row = state.web.find(function (x) { return Number(x.id) === id; }) || {};
      MH.confirmDelete({
        window: 'Hapus Pesan Website',
        name: row.full_name || 'pesan ini',
        meta: [row.vendor, row.whatsapp],
        desc: 'Pesan dari website ini akan dihapus permanen.',
        toast: 'Pesan dihapus',
        action: function (pin) { return MH.api(WEB_API + '?id=' + id, { method: 'DELETE', body: { pin: pin } }); },
        done: function () { state.web = state.web.filter(function (x) { return Number(x.id) !== id; }); render(); }
      });
    }
  });

  /* =========================================================
     Panel detail: ringkasan baca → "Ubah data" untuk mengedit
     ========================================================= */
  var drawer = $('#ld-drawer'), panel = $('.drawer__panel', drawer), dlBody = $('#dl-body');
  var lastFocus = null;

  function openDetail(id, trigger) {
    lastFocus = trigger || document.activeElement;
    state.currentId = id; state.editing = false;
    var l = byId(id);
    if (l) renderHead(l);
    dlBody.innerHTML = '<p class="empty">Memuat…</p>';
    drawer.hidden = false;
    document.body.classList.add('no-scroll');
    requestAnimationFrame(function () { drawer.classList.add('is-open'); });
    $('.drawer__close', drawer).focus();
    MH.api('api/leads.php?id=' + id).then(function (d) { if (state.currentId === id) showDetail(d); })
      .catch(function (err) { dlBody.innerHTML = MH.errorHtml(err.message); });
  }

  function closeDetail(skipFocus) {
    if (drawer.hidden) return;
    drawer.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
    var finish = function () { drawer.hidden = true; };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) finish(); else setTimeout(finish, 280);
    state.currentId = null; state.detail = null; state.editing = false;
    if (!skipFocus && lastFocus && lastFocus.isConnected) lastFocus.focus();
  }

  function renderHead(l) {
    $('#dl-meta').innerHTML = '<span class="lx-stage lx-stage--' + l.stage.toLowerCase() + '">' + STAGE_LABEL[l.stage] + '</span>' +
      (l.lead_date ? ' · masuk ' + esc(longDate(l.lead_date)) : '');
    $('#dl-name').textContent = l.client_name;
    $('#dl-company').textContent = l.company || '';
  }

  var LOG_LABEL = { create: 'Ditambahkan', import: 'Import', stage: 'Tahapan', category: 'Kategori', value: 'Nilai', update: 'Data diubah',
                    convert: 'Event dibuat', followup: 'Follow-up' };
  function logText(g) {
    var t = String(g.detail || '');
    if (g.action === 'stage') t = t.replace(/HOLD/g, 'Follow-up').replace(/DEAL/g, 'Deal').replace(/REFUSING/g, 'Ditolak');
    return t;
  }

  function showDetail(d) {
    state.detail = d;
    var l = d.lead;
    replaceItem(l);
    renderHead(l);
    dlBody.innerHTML = state.editing ? editHtml(l) : viewHtml(l) + historyHtml(d.logs) +
      '<div class="dd-foot"><button class="btn btn--danger-ghost" type="button" data-act="delete">' + MH.icon('trash') + 'Hapus lead</button></div>';
    if (state.editing) {
      $$('[data-money-field]', dlBody).forEach(function (el) { MH.moneyInput(el); MH.setMoney(el, l[el.dataset.moneyField]); });
      var first = $('#dl-services', dlBody); if (first) first.focus();
    }
  }

  function viewHtml(l) {
    var wa = waUrl(l), d = idleDays(l), val = valueOf(l);
    // Tombol utama sesuai tahapan
    var main = (wa ? '<a class="btn btn--secondary" href="' + wa + '" target="_blank" rel="noopener noreferrer">' + WA_ICON + 'Chat WhatsApp</a>' : '');
    if (l.stage === 'HOLD') {
      main += '<button class="btn btn--secondary" type="button" data-act="followup">' + MH.icon('check') + 'Sudah dihubungi</button>' +
              '<button class="btn btn--primary" type="button" data-act="stage" data-to="DEAL">' + MH.icon('check') + 'Tandai Deal</button>' +
              '<button class="btn btn--secondary" type="button" data-act="stage" data-to="REFUSING">' + MH.icon('x') + 'Tolak</button>';
    } else if (l.stage === 'DEAL') {
      main += l.invoice_no
        ? '<a class="btn btn--primary" href="transaksi.php?inv=' + encodeURIComponent(l.invoice_no) + '">' + MH.icon('doc') + 'Buka event ' + esc(l.invoice_no) + '</a>'
        : '<button class="btn btn--primary" type="button" data-act="convert"><span class="spinner btn__spinner" aria-hidden="true"></span>' + MH.icon('doc') + 'Buat event</button>';
      main += '<button class="btn btn--secondary" type="button" data-act="stage" data-to="HOLD">Kembalikan ke Follow-up</button>';
    } else {
      main += '<button class="btn btn--primary" type="button" data-act="stage" data-to="HOLD">' + MH.icon('retry') + 'Follow-up lagi</button>';
    }
    function row(label, v) { return '<div class="lx-info__row"><dt>' + label + '</dt><dd>' + (v || '<span class="muted">—</span>') + '</dd></div>'; }
    return '<section class="dd-sec">' +
        (isStale(l) ? '<p class="lx-stale-note">' + MH.icon('warn') + '<span>Sudah ' + d + ' hari tanpa kabar. Hubungi lagi, lalu tekan <b>Sudah dihubungi</b>.</span></p>' : '') +
        '<div class="lx-main-acts">' + main + '</div>' +
        (l.stage === 'DEAL' && !l.invoice_no ? '<p class="field__hint">Buat event = customer (bila belum ada) &amp; Production Plan baru dengan revenue = nilai deal.</p>' : '') +
        '<div id="dl-act-err"></div>' +
      '</section>' +
      '<section class="dd-sec">' +
        '<div class="lx-info-head"><h3 class="dd-sec__title">Data lead</h3>' +
          '<button class="btn btn--secondary lx-edit-btn" type="button" data-act="edit">Ubah data</button></div>' +
        '<dl class="lx-info">' +
          row('Layanan', esc(l.services || '')) +
          row('Perkiraan event', esc(eventText(l))) +
          row(l.stage === 'DEAL' ? 'Nilai deal' : 'Perkiraan nilai', val ? '<b class="num">' + rp(val) + '</b>' : '') +
          (l.stage === 'DEAL' && l.contract_value && l.contract_value !== val ? row('Nilai awal', '<span class="num">' + rp(l.contract_value) + '</span>') : '') +
          row('WhatsApp', l.whatsapp ? '<a href="' + wa + '" target="_blank" rel="noopener noreferrer" class="num">+' + esc(l.whatsapp) + '</a>' : '') +
          row('Keseriusan', l.category ? catBadge(l.category) + ' <span class="muted">' + CAT_HINT[l.category] + '</span>' : '') +
          row('Sumber', esc(l.source || '')) +
          row('PIC', esc(l.pic || '')) +
          row('Catatan', l.notes ? esc(l.notes).replace(/\n/g, '<br>') : '') +
        '</dl>' +
      '</section>';
  }

  function historyHtml(logs) {
    return '<section class="dd-sec"><h3 class="dd-sec__title">Riwayat</h3>' +
      (logs.length ? '<ol class="dd-log">' + logs.map(function (g) {
        return '<li class="dd-log__item"><span class="dd-log__dot" aria-hidden="true"></span><div>' +
          '<p class="dd-log__text"><strong>' + esc(LOG_LABEL[g.action] || g.action) + '</strong> · ' + esc(logText(g)) + '</p>' +
          '<p class="dd-log__meta">' + esc(dateTime(g.created_at)) + ' · ' + esc(g.user_name || 'Admin') + '</p></div></li>';
      }).join('') + '</ol>' : '<p class="dd-note">Belum ada riwayat.</p>') +
    '</section>';
  }

  function field(name, label, value, max, ph, type) {
    return '<div class="field"><label class="field__label" for="dl-' + name + '">' + label + '</label>' +
      '<input class="input" id="dl-' + name + '" name="' + name + '" maxlength="' + max + '"' + (type ? ' type="' + type + '"' : '') +
      (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' value="' + esc(value || '') + '" autocomplete="off" data-lpignore="true" data-form-type="other"></div>';
  }

  function editHtml(l) {
    return '<form id="dl-form" class="dl-form dd-sec" novalidate autocomplete="off" data-form-type="other">' +
      '<h3 class="dd-sec__title">Ubah data lead</h3>' +
      field('client_name', 'Nama client', l.client_name, 150) +
      field('company', 'Perusahaan', l.company, 150) +
      field('whatsapp', 'No. WhatsApp', l.whatsapp, 30, '08123456789', 'tel') +
      field('services', 'Layanan', l.services, 160) +
      '<div class="grid2">' +
        field('event', 'Perkiraan event', eventText(l), 60, '22 November 2026 / Akhir November') +
        '<div class="field"><label class="field__label" for="dl-lead_date">Tgl leads masuk</label><input class="input" type="date" id="dl-lead_date" name="lead_date" value="' + esc(l.lead_date || '') + '"></div>' +
        '<div class="field"><label class="field__label" for="dl-contract">Perkiraan nilai</label><input class="input input--money" id="dl-contract" data-money-field="contract_value" placeholder="Rp 0"></div>' +
        (l.stage === 'DEAL' ? '<div class="field"><label class="field__label" for="dl-deal">Nilai deal</label><input class="input input--money" id="dl-deal" data-money-field="deal_value" placeholder="Rp 0"></div>' : '') +
        '<div class="field"><label class="field__label" for="dl-source">Sumber</label><select class="input" id="dl-source" name="source"><option value="">—</option>' +
          SOURCES.map(function (s) { return '<option' + (s === l.source ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
        field('pic', 'PIC', l.pic, 60) +
      '</div>' +
      '<fieldset class="field ld-fieldset"><legend class="field__label">Keseriusan</legend><div class="seg ld-seg" role="radiogroup">' +
        [''].concat(CATS).map(function (c) {
          return '<label class="seg__opt"><input type="radio" name="category" value="' + c + '"' + ((l.category || '') === c ? ' checked' : '') + '><span>' + (c || '—') + '</span></label>';
        }).join('') + '</div><p class="field__hint">HOT = siap deal · WARM = tertarik · COLD = baru tanya</p></fieldset>' +
      '<div class="field"><label class="field__label" for="dl-notes">Catatan</label><textarea class="input" id="dl-notes" name="notes" rows="3" maxlength="255">' + esc(l.notes || '') + '</textarea></div>' +
      '<div id="dl-form-err"></div>' +
      '<div class="modal__actions">' +
        '<button class="btn btn--secondary" type="button" data-act="cancel-edit">Batal</button>' +
        '<button class="btn btn--primary" type="submit"><span class="spinner btn__spinner" aria-hidden="true"></span>Simpan</button>' +
      '</div>' +
    '</form>';
  }

  dlBody.addEventListener('click', function (e) {
    var l = state.detail && state.detail.lead;
    var a = e.target.closest('[data-act]');
    if (!l || !a) return;
    var act = a.dataset.act;
    if (act === 'delete') askDelete(l);
    else if (act === 'edit') { state.editing = true; showDetail(state.detail); }
    else if (act === 'cancel-edit') { state.editing = false; showDetail(state.detail); }
    else if (act === 'stage') setStage(l.id, a.dataset.to, a);
    else if (act === 'convert') convert(l.id, a);
    else if (act === 'followup') {
      a.disabled = true;
      MH.api('api/leads.php?action=followup', { method: 'POST', body: { id: l.id } }).then(function (d) {
        showDetail(d); render();
        MH.toast('Dicatat: ' + l.client_name + ' sudah dihubungi');
      }).catch(function (err) { a.disabled = false; $('#dl-act-err', dlBody).innerHTML = MH.errorHtml(err.message); });
    }
  });

  // Simpan form ubah: kirim hanya field yang berubah
  dlBody.addEventListener('submit', function (e) {
    if (e.target.id !== 'dl-form') return;
    e.preventDefault();
    var l = state.detail.lead, f = e.target, body = {}, n = 0, box = $('#dl-form-err', dlBody);
    box.innerHTML = '';
    if (!f.elements.client_name.value.trim()) { box.innerHTML = MH.errorHtml('Nama client wajib diisi.'); f.elements.client_name.focus(); return; }
    var cur = { client_name: l.client_name, company: l.company, whatsapp: l.whatsapp, services: l.services, event: eventText(l),
                lead_date: l.lead_date, source: l.source, pic: l.pic, notes: l.notes };
    Object.keys(cur).forEach(function (k) {
      var v = f.elements[k].value.trim();
      if (v !== (cur[k] || '')) { body[k] = v; n++; }
    });
    var cat = f.querySelector('input[name="category"]:checked');
    if (cat && cat.value !== (l.category || '')) { body.category = cat.value; n++; }
    $$('[data-money-field]', f).forEach(function (el) {
      var k = el.dataset.moneyField, v = MH.parseRupiah(el.value) || null;
      if (v !== l[k]) { body[k] = v; n++; }
    });
    if (!n) { state.editing = false; showDetail(state.detail); return; }
    var btn = $('[type="submit"]', f);
    btn.disabled = true; btn.classList.add('is-loading');
    MH.api('api/leads.php', { method: 'PUT', body: Object.assign({ id: l.id }, body) }).then(function (d) {
      state.editing = false;
      showDetail(d); render(); refreshStats();
      MH.toast('Perubahan disimpan');
    }).catch(function (err) {
      btn.disabled = false; btn.classList.remove('is-loading');
      box.innerHTML = MH.errorHtml(err.message);
    });
  });

  drawer.addEventListener('click', function (e) { if (e.target.closest('[data-drawer-close]')) closeDetail(); });
  document.addEventListener('keydown', function (e) {
    if (drawer.hidden || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') { if (state.editing) { state.editing = false; showDetail(state.detail); } else closeDetail(); return; }
    if (e.key === 'Tab') {
      var f = $$('button:not(:disabled), a[href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])', panel)
        .filter(function (el) { return el.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* =========================================================
     Hapus
     ========================================================= */
  function askDelete(l) {
    if (!l) return;
    MH.confirmDelete({
      window: 'Hapus Lead',
      name: l.client_name,
      meta: [STAGE_LABEL[l.stage], l.source, l.pic],
      desc: 'Lead ini beserta riwayatnya akan dihapus permanen. Customer & transaksi yang sudah dibuat tidak ikut terhapus.',
      toast: 'Lead ' + l.client_name + ' dihapus',
      action: function (pin) { return MH.api('api/leads.php?id=' + l.id, { method: 'DELETE', body: { pin: pin } }); },
      done: function () {
        state.items = state.items.filter(function (x) { return x.id !== l.id; });
        closeDetail(true);
        render();
        refreshStats();
        say('Lead ' + l.client_name + ' dihapus.');
        $('#ld-search').focus();
      }
    });
  }

  /* =========================================================
     Tambah lead: wajib nama, WhatsApp, layanan; sisanya di "Detail lainnya"
     ========================================================= */
  var addModal = $('#add-modal'), addForm = $('#add-form'), addSave = $('#add-save'), addErr = $('#add-error');
  var REQ = { client_name: ['#a-name-err', 'Nama client wajib diisi.'], whatsapp: ['#a-wa-err', 'Nomor WhatsApp wajib diisi.'],
              services: ['#a-services-err', 'Isi layanan yang dibutuhkan.'] };
  MH.moneyInput($('#a-value'));
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fieldErr(name, msg) {
    var el = addForm.elements[name];
    $(REQ[name][0]).innerHTML = msg ? MH.errorHtml(msg) : '';
    el.classList.toggle('is-invalid', !!msg);
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  $('#ld-add').addEventListener('click', function () {
    addForm.reset();
    addForm.elements.lead_date.value = today();
    addForm.elements.pic.value = MH_DATA.me || '';
    $('.lx-more-fields', addForm).open = false;
    Object.keys(REQ).forEach(function (k) { fieldErr(k, ''); });
    addErr.hidden = true;
    MH.openModal(addModal);
    setTimeout(function () { addForm.elements.client_name.focus(); }, 40);
  });
  Object.keys(REQ).forEach(function (k) {
    addForm.elements[k].addEventListener('input', function () { if (this.value.trim()) fieldErr(k, ''); });
  });
  addForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = addForm.elements, firstBad = null;
    Object.keys(REQ).forEach(function (k) {
      var bad = !f[k].value.trim();
      fieldErr(k, bad ? REQ[k][1] : '');
      if (bad && !firstBad) firstBad = f[k];
    });
    if (firstBad) { firstBad.focus(); return; }
    var cat = addForm.querySelector('input[name="category"]:checked');
    addSave.disabled = true; addSave.classList.add('is-loading'); addErr.hidden = true;
    MH.api('api/leads.php', { method: 'POST', body: {
      client_name: f.client_name.value, company: f.company.value, whatsapp: f.whatsapp.value,
      lead_date: f.lead_date.value, event: f.event.value, services: f.services.value,
      category: cat ? cat.value : '', source: f.source.value,
      contract_value: MH.parseRupiah(f.contract_value.value), pic: f.pic.value
    } }).then(function (d) {
      MH.closeModal(addModal);
      replaceItem(d.lead);
      if (state.tab !== 'HOLD') { state.tab = 'HOLD'; history.replaceState(null, '', 'leads.php'); }
      render();
      refreshStats();
      MH.toast('Lead ' + d.lead.client_name + ' ditambahkan');
      say('Lead ' + d.lead.client_name + ' ditambahkan ke Follow-up.');
    }).catch(function (err) { addErr.innerHTML = MH.errorHtml(err.message); addErr.hidden = false; })
      .finally(function () { addSave.disabled = false; addSave.classList.remove('is-loading'); });
  });

  /* =========================================================
     Import CSV (pratinjau → simpan)
     ========================================================= */
  var impModal = $('#imp-modal'), impFile = $('#imp-file'), impDrop = $('#imp-drop'), impPrev = $('#imp-preview');
  var impSave = $('#imp-save'), impErr = $('#imp-error'), impCsv = null;

  $('#ld-import').addEventListener('click', function () {
    impCsv = null; impFile.value = ''; impPrev.innerHTML = ''; impErr.hidden = true;
    impSave.disabled = true; $('#imp-save-label').textContent = 'Simpan';
    $('#imp-file-label').innerHTML = '<strong>Pilih file CSV</strong> atau tarik ke sini';
    MH.openModal(impModal);
  });
  impFile.addEventListener('change', function () { if (impFile.files[0]) readCsv(impFile.files[0]); });
  ['dragover', 'dragenter'].forEach(function (t) { impDrop.addEventListener(t, function (e) { e.preventDefault(); impDrop.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { impDrop.addEventListener(t, function () { impDrop.classList.remove('is-over'); }); });
  impDrop.addEventListener('drop', function (e) { e.preventDefault(); var f = e.dataTransfer.files[0]; if (f) readCsv(f); });

  function readCsv(file) {
    impErr.hidden = true; impSave.disabled = true;
    if (file.size > 2 * 1024 * 1024) { impErr.innerHTML = MH.errorHtml('File terlalu besar (maks. 2 MB).'); impErr.hidden = false; return; }
    $('#imp-file-label').innerHTML = '<strong>' + esc(file.name) + '</strong> · ' + Math.ceil(file.size / 1024) + ' KB';
    impPrev.innerHTML = '<p class="dd-note">Membaca file…</p>';
    file.text().then(function (text) {
      impCsv = text;
      return MH.api('api/leads.php?action=import', { method: 'POST', body: { csv: text, commit: false } });
    }).then(renderPreview).catch(function (err) {
      impPrev.innerHTML = '';
      impErr.innerHTML = MH.errorHtml(err.message); impErr.hidden = false;
    });
  }

  function renderPreview(d) {
    var warn = d.problems.filter(function (p) { return !p.skipped; }).length;
    impPrev.innerHTML =
      '<div class="imp-stats">' +
        '<div><strong class="num">' + d.total + '</strong><span>baris data</span></div>' +
        '<div class="is-main"><strong class="num">' + d.valid + '</strong><span>siap diimpor</span></div>' +
        '<div><strong class="num">' + d.duplicates.length + '</strong><span>duplikat dilewati</span></div>' +
        '<div><strong class="num">' + (d.skipped + warn) + '</strong><span>baris bermasalah</span></div>' +
      '</div>' +
      (d.problems.length ? '<details class="imp-issues" open><summary>Baris bermasalah (' + d.problems.length + ')</summary><ul>' +
        d.problems.map(function (p) {
          return '<li><span class="num">Baris ' + p.row + '</span> · <strong>' + esc(p.name) + '</strong>' + (p.skipped ? ' <em>(dilewati)</em>' : ' <em>(tetap diimpor)</em>') +
            '<br>' + p.messages.map(esc).join('<br>') + '</li>';
        }).join('') + '</ul></details>' : '') +
      (d.duplicates.length ? '<details class="imp-issues"><summary>Duplikat (' + d.duplicates.length + ')</summary><ul>' +
        d.duplicates.map(function (p) { return '<li><span class="num">Baris ' + p.row + '</span> · ' + esc(p.name) + (p.company ? ' · ' + esc(p.company) : '') + '</li>'; }).join('') +
        '</ul></details>' : '') +
      (d.sample.length ? '<div class="table-wrap imp-sample"><table class="table"><thead><tr><th>Client</th><th>Masuk</th><th>Perkiraan Event</th><th>Kategori</th><th>Tahapan</th><th class="r">Kontrak</th></tr></thead><tbody>' +
        d.sample.map(function (s) {
          return '<tr><td><strong>' + esc(s.client_name) + '</strong><br><small class="muted">' + esc(s.company || '—') + '</small></td>' +
            '<td class="nw">' + (s.lead_date ? esc(MH.date(s.lead_date)) : '—') + '</td>' +
            '<td>' + esc(s.event_date ? longDate(s.event_date) : (s.event_estimate || '—')) + '</td>' +
            '<td>' + (catBadge(s.category) || '—') + '</td><td>' + STAGE_LABEL[s.stage] + '</td>' +
            '<td class="r nw">' + (s.contract_value ? rp(s.contract_value) : '—') + '</td></tr>';
        }).join('') + '</tbody></table>' +
        (d.valid > d.sample.length ? '<p class="field__hint">Menampilkan ' + d.sample.length + ' dari ' + d.valid + ' baris.</p>' : '') + '</div>' : '');
    impSave.disabled = !d.valid;
    $('#imp-save-label').textContent = d.valid ? 'Simpan ' + d.valid + ' lead' : 'Tidak ada yang diimpor';
  }

  impSave.addEventListener('click', function () {
    if (!impCsv) return;
    impSave.disabled = true; impSave.classList.add('is-loading');
    MH.api('api/leads.php?action=import', { method: 'POST', body: { csv: impCsv, commit: true } }).then(function (d) {
      MH.closeModal(impModal);
      say(d.imported + ' lead diimpor, ' + d.duplicates + ' duplikat dilewati.');
      return load();
    }).catch(function (err) { impErr.innerHTML = MH.errorHtml(err.message); impErr.hidden = false; impSave.disabled = false; })
      .finally(function () { impSave.classList.remove('is-loading'); });
  });

  /* ---------- Mulai ---------- */
  var openId = Number(url0.get('lead'));
  render();
  load().then(function () { if (openId && byId(openId)) openDetail(openId); });
  loadWeb();
})();
