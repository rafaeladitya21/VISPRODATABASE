/* Jurnal Magang — admin (api/jurnalmagang.php): linimasa per tanggal, komentar & "Tandai dilihat" langsung di kartu */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var st = { page: 1, pages: 1, belum: '0', items: [], byId: {} };
  var el = {
    batch: $('#in-batch'), user: $('#jm-user'), from: $('#jm-from'), to: $('#jm-to'), unseen: $('#jm-unseen'), err: $('#jm-error'),
    belum: $('#jm-belum'), feed: $('#jm-feed'), more: $('#jm-more'), moreBtn: $('#jm-more-btn'),
    cal: $('#jm-cal'), range: $('#jm-range')
  };
  var KET = { selesai: 'Selesai', proses: 'Masih proses', kendala: 'Ada kendala' };
  var ICON_SEND = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function inisial(n) {
    return String(n || '').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
  }
  function dateOf(s) { return new Date(s + 'T00:00:00'); }

  function query() {
    var q = 'page=' + st.page;
    if (st.belum === '1') q += '&belum=1';
    if (el.batch.value) q += '&batch=' + el.batch.value;
    if (el.user.value) q += '&user_id=' + el.user.value;
    if (el.from.value) q += '&from=' + el.from.value;
    if (el.to.value) q += '&to=' + el.to.value;
    return q;
  }
  /** append=false → mulai dari halaman 1 */
  function load(append) {
    el.err.hidden = true;
    if (!append) st.page = 1;
    var batch = el.batch.value;
    return MH.api('api/jurnalmagang.php?' + query()).then(function (d) { if (batch === el.batch.value) render(d, append); })
      .catch(function (e) { el.err.innerHTML = '<div class="card">' + MH.errorHtml(e.message) + '</div>'; el.err.hidden = false; });
  }

  /* ---------- Render ---------- */
  function render(d, append) {
    if (el.user.options.length <= 1) {
      el.user.insertAdjacentHTML('beforeend', d.interns.map(function (i) { return '<option value="' + i.id + '">' + esc(i.name) + '</option>'; }).join(''));
    }
    el.unseen.textContent = d.unseen;

    var b = d.belum;
    el.belum.innerHTML = !b.workday ? 'Hari ini bukan hari kerja.'
      : !b.n ? 'Tidak ada anak magang yang sedang aktif hari ini.'
      : b.items.length ? 'Belum mengisi hari ini: ' + b.items.map(function (i) { return '<strong>' + esc(i.name) + '</strong>'; }).join(', ')
      : 'Semua anak magang sudah mengisi jurnal hari ini.';

    var L = d.list;
    st.page = L.page; st.pages = L.pages;
    st.items = append ? st.items.concat(L.items) : L.items;
    st.byId = {};
    st.items.forEach(function (j) { st.byId[j.id] = j; });
    renderFeed();
    el.more.hidden = L.page >= L.pages;
  }

  function renderFeed() {
    if (!st.items.length) {
      el.feed.innerHTML = '<p class="tl-empty">' + (st.belum === '1' ? 'Semua jurnal sudah dilihat.' : 'Belum ada jurnal untuk filter ini.') + '</p>';
      return;
    }
    var groups = [], idx = {};
    st.items.forEach(function (j) {
      if (!(j.tanggal in idx)) { idx[j.tanggal] = groups.length; groups.push({ tanggal: j.tanggal, items: [] }); }
      groups[idx[j.tanggal]].items.push(j);
    });
    el.feed.innerHTML = groups.map(function (g) {
      var d = dateOf(g.tanggal);
      return '<section class="tl-day">' +
        '<div class="tl-day__date"><span class="tl-day__num num">' + d.getDate() + '</span>' +
          '<span class="tl-day__mon">' + esc(MH.BULAN_PENDEK[d.getMonth()]) + '</span>' +
          '<span class="tl-day__dow">' + esc(MH.HARI[d.getDay()]) + '</span></div>' +
        '<div class="tl-day__cards">' + g.items.map(card).join('') + '</div></section>';
    }).join('');
  }

  function card(j) {
    var links = (j.links || []).map(function (l) {
      return '<a class="tl-file" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(l.url) + '">' +
        MH.icon('ext') + '<span>' + esc(l.label || MH.linkLabel(l.url)) + '</span></a>';
    }).join('');
    var kom = (j.komentar || []).map(function (k) {
      return '<li class="tl-msg' + (k.peran === 'guru' ? ' is-guru' : '') + '">' +
        '<span class="tl-ava tl-ava--sm" aria-hidden="true">' + esc(inisial(k.nama)) + '</span>' +
        '<div class="tl-msg__body"><p class="tl-msg__who"><strong>' + esc(k.nama) + '</strong>' + (k.peran === 'guru' ? ' · Guru' : '') +
          '<span>' + esc(MH.when(k.created_at)) + '</span></p><p class="tl-msg__text">' + esc(k.isi) + '</p></div></li>';
    }).join('');
    var baru = !j.dilihat_at;
    return '<article class="tl-card' + (baru ? ' is-new' : '') + '" data-id="' + j.id + '">' +
      '<header class="tl-card__head">' +
        '<span class="tl-ava" aria-hidden="true">' + esc(inisial(j.name)) + '</span>' +
        '<div class="tl-card__who"><h3>' + esc(j.name) + '</h3>' +
          '<p>' + [j.divisi, j.guru ? 'Guru ' + j.guru : ''].filter(Boolean).map(esc).join(' · ') +
          (j.guru_wa_url ? ' · <a href="' + esc(j.guru_wa_url) + '" target="_blank" rel="noopener">Chat guru</a>' : '') + '</p></div>' +
        '<span class="tl-ket tl-ket--' + esc(j.keterangan) + '">' + esc(KET[j.keterangan] || j.keterangan_label) + '</span>' +
      '</header>' +
      '<ol class="tl-list">' + j.kegiatan.map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ol>' +
      (j.cerita ? '<blockquote class="tl-story">' + esc(j.cerita) + '</blockquote>' : '') +
      (links ? '<div class="tl-files">' + links + '</div>' : '') +
      (kom ? '<ul class="tl-thread">' + kom + '</ul>' : '') +
      '<footer class="tl-card__foot">' +
        '<form class="tl-reply" data-reply="' + j.id + '" novalidate>' +
          '<label class="sr-only" for="tl-kom-' + j.id + '">Komentar untuk ' + esc(j.name) + '</label>' +
          '<textarea id="tl-kom-' + j.id + '" rows="1" maxlength="2000" placeholder="Tulis komentar…"></textarea>' +
          '<button class="tl-send" type="submit" aria-label="Kirim komentar"><span class="spinner btn__spinner" aria-hidden="true"></span>' + ICON_SEND + '</button>' +
        '</form>' +
        (baru ? '<button type="button" class="tl-seen" data-seen="' + j.id + '">' + MH.icon('check') + 'Tandai dilihat</button>'
              : '<span class="tl-seen is-done">' + MH.icon('check') + 'Dilihat</span>') +
      '</footer>' +
      '<div class="tl-card__err" hidden></div>' +
    '</article>';
  }

  /** Ganti satu kartu dengan data terbaru (setelah dilihat / komentar) */
  function replaceCard(j) {
    var old = st.byId[j.id];
    var wasNew = old && !old.dilihat_at;
    var merged = Object.assign({}, old || {}, j);
    st.byId[j.id] = merged;
    st.items = st.items.map(function (x) { return x.id === j.id ? merged : x; });
    var node = el.feed.querySelector('.tl-card[data-id="' + j.id + '"]');
    if (node) node.outerHTML = card(merged);
    if (wasNew && j.dilihat_at) el.unseen.textContent = Math.max(0, Number(el.unseen.textContent) - 1);
  }
  function cardErr(id, msg) {
    var box = el.feed.querySelector('.tl-card[data-id="' + id + '"] .tl-card__err');
    if (box) { box.innerHTML = msg ? MH.errorHtml(msg) : ''; box.hidden = !msg; }
  }

  /* ---------- Aksi di kartu ---------- */
  el.feed.addEventListener('click', function (e) {
    var b = e.target.closest('[data-seen]');
    if (!b) return;
    var id = Number(b.dataset.seen);
    b.disabled = true;
    MH.api('api/jurnalmagang.php?id=' + id).then(function (d) { replaceCard(d.jurnal); })
      .catch(function (err) { b.disabled = false; cardErr(id, err.message); });
  });
  el.feed.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-reply]');
    if (!f) return;
    e.preventDefault();
    var id = Number(f.dataset.reply), ta = $('textarea', f), btn = $('button', f);
    if (!ta.value.trim()) { ta.focus(); return; }
    btn.disabled = true; btn.classList.add('is-loading'); cardErr(id, '');
    MH.api('api/jurnalmagang.php', { method: 'POST', body: { id: id, isi: ta.value } })
      .then(function (d) { replaceCard(d.jurnal); })
      .catch(function (err) { btn.disabled = false; btn.classList.remove('is-loading'); cardErr(id, err.message); });
  });
  // Kotak komentar tumbuh mengikuti isi; Ctrl/Cmd+Enter = kirim
  el.feed.addEventListener('input', function (e) {
    var ta = e.target.closest('.tl-reply textarea');
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
    ta.closest('.tl-reply').classList.toggle('has-text', !!ta.value.trim());
  });
  el.feed.addEventListener('keydown', function (e) {
    var ta = e.target.closest('.tl-reply textarea');
    if (ta && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ta.closest('form').requestSubmit(); }
  });

  /* ---------- Filter ---------- */
  $$('[data-belum]').forEach(function (b) {
    b.addEventListener('click', function () {
      st.belum = b.dataset.belum;
      $$('[data-belum]').forEach(function (x) { var on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); });
      load(false);
    });
  });
  el.user.addEventListener('change', function () { load(false); });
  el.batch.addEventListener('change', function () { el.user.length = 1; load(false); });
  [el.from, el.to].forEach(function (x) {
    x.addEventListener('change', function () { el.cal.classList.toggle('is-on', !!(el.from.value || el.to.value)); load(false); });
  });
  el.cal.addEventListener('click', function () {
    el.range.hidden = !el.range.hidden;
    el.cal.setAttribute('aria-expanded', el.range.hidden ? 'false' : 'true');
    if (!el.range.hidden) el.from.focus();
  });
  $('#jm-range-clear').addEventListener('click', function () {
    el.from.value = ''; el.to.value = ''; el.cal.classList.remove('is-on'); load(false);
  });
  el.moreBtn.addEventListener('click', function () {
    st.page++;
    el.moreBtn.disabled = true; el.moreBtn.classList.add('is-loading');
    load(true).finally(function () { el.moreBtn.disabled = false; el.moreBtn.classList.remove('is-loading'); });
  });

  load(false);
})();
