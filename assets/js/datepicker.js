/* =========================================================
   Date picker kustom untuk semua <input class="input" type="date|month"> — pasangan assets/css/datepicker.css.
   Gaya "date picker" shadcn: tombol outline (tanggal terformat + ikon ▾) → popover kalender.
   Dimuat di setiap halaman (includes/layout.php); otomatis terpasang, termasuk input yang dibuat belakangan.
   - <input> asli tetap ada (tersembunyi) sebagai sumber nilai: form, FormData, .value, event 'input'/'change' tetap jalan.
   - Tombol mewarisi class input (.is-invalid dll.); min / max / required / disabled dihormati.
   - type="date": kalender (minggu mulai Senin) — klik judul bulan untuk memilih bulan/tahun.
     type="month": kisi 12 bulan + navigasi tahun.
   - Keyboard: ← → ↑ ↓ pindah hari, PageUp/PageDown bulan, Home/End awal/akhir minggu, Enter pilih, Esc tutup.
   Lewati: [data-native] dan input di dalam .dd-edit (panel gelap).
   ========================================================= */
(function () {
  'use strict';
  if (!window.MutationObserver || !document.querySelector) return;

  var SEL = 'input.input[type="date"], input.input[type="month"]';
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  var HARI_PANJANG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var CHEV_D = '<svg class="cdate__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var CAL = '<svg class="cdate__ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
  var PREV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
  var NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  var dValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var open = null;   // { inp, btn, view: 'day'|'month', y, m, focus: 'YYYY-MM-DD' | 'YYYY-MM' }

  /* ---------- Tanggal (string lokal, tanpa zona waktu) ---------- */
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(y, m, d) { return y + '-' + p2(m + 1) + '-' + p2(d); }
  function ym(y, m) { return y + '-' + p2(m + 1); }
  function parse(s) {   // 'YYYY-MM-DD' → {y, m, d}
    var x = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s || '');
    return x ? { y: +x[1], m: +x[2] - 1, d: x[3] ? +x[3] : 1 } : null;
  }
  function today() { var t = new Date(); return ymd(t.getFullYear(), t.getMonth(), t.getDate()); }
  function addDays(s, n) { var p = parse(s), t = new Date(p.y, p.m, p.d + n); return ymd(t.getFullYear(), t.getMonth(), t.getDate()); }
  function addMonths(s, n) {
    var p = parse(s), t = new Date(p.y, p.m + n, 1), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    return ymd(t.getFullYear(), t.getMonth(), Math.min(p.d, last));
  }
  function isMonth(inp) { return inp.type === 'month'; }
  function label(inp) {
    var p = parse(inp.value);
    if (!p) return '';
    return isMonth(inp) ? BULAN[p.m] + ' ' + p.y : p.d + ' ' + BULAN[p.m] + ' ' + p.y;
  }
  function inRange(inp, v) {   // v: 'YYYY-MM-DD' (date) atau 'YYYY-MM' (month)
    return !(inp.min && v < inp.min) && !(inp.max && v > inp.max);
  }

  function skip(inp) { return inp.hasAttribute('data-native') || inp.closest('.dd-edit') || inp._cdate; }

  function sync(inp) {
    var c = inp._cdate;
    if (!c) return;
    var t = label(inp);
    c.text.textContent = t || (inp.getAttribute('placeholder') || (isMonth(inp) ? 'Pilih bulan' : 'Pilih tanggal'));
    c.btn.className = 'cdate ' + inp.className.replace(/\bcdate-native\b/g, '').trim();
    c.btn.setAttribute('data-empty', String(!t));
    c.btn.disabled = inp.disabled || inp.readOnly;
    c.btn.hidden = inp.hidden || inp.style.display === 'none';
    var al = inp.getAttribute('aria-label');
    if (al) c.btn.setAttribute('aria-label', al + (t ? ': ' + t : ''));
  }

  function enhance(inp) {
    if (skip(inp)) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = CAL + '<span class="cdate__text"></span>' + CHEV_D;
    // <label for="id"> tetap menamai tombol (klik label → fokus input asli → dialihkan ke tombol)
    if (inp.id) {
      var lb = document.querySelector('label[for="' + inp.id + '"]');
      if (lb) {
        if (!lb.id) lb.id = 'cdate-lb-' + inp.id;
        btn.id = 'cdate-b-' + inp.id;
        btn.setAttribute('aria-labelledby', lb.id + ' ' + btn.id);
      }
    }
    inp._cdate = { btn: btn, text: btn.querySelector('.cdate__text') };
    inp.classList.add('cdate-native');
    inp.setAttribute('tabindex', '-1');
    inp.setAttribute('aria-hidden', 'true');
    inp.insertAdjacentElement('afterend', btn);

    try {
      Object.defineProperty(inp, 'value', { configurable: true, get: function () { return dValue.get.call(this); },
        set: function (v) { dValue.set.call(this, v); sync(this); } });
    } catch (e) { /* tetap jalan lewat event & observer */ }

    new MutationObserver(function () { sync(inp); })
      .observe(inp, { attributes: true, attributeFilter: ['class', 'disabled', 'readonly', 'value', 'min', 'max', 'hidden', 'style', 'aria-label', 'placeholder'] });
    inp.addEventListener('change', function () { sync(inp); });
    inp.addEventListener('input', function () { sync(inp); });
    inp.addEventListener('focus', function () { btn.focus(); });
    if (inp.form) inp.form.addEventListener('reset', function () { setTimeout(function () { sync(inp); }, 0); });

    // preventDefault: tombol sering berada di dalam <label> — tanpa ini label meneruskan klik kedua
    btn.addEventListener('click', function (e) { e.preventDefault(); open && open.inp === inp ? close() : show(inp); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(inp); }
    });
    sync(inp);
  }

  /* ---------- Popover ---------- */
  var pop = document.createElement('div');
  pop.className = 'cdate__pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'false');
  // Popover API (top layer): tetap tampil di atas <dialog> modal. Fallback: atribut hidden.
  var TOP = typeof pop.showPopover === 'function';
  if (TOP) pop.setAttribute('popover', 'manual'); else pop.hidden = true;
  function layerShow() { if (TOP) { if (!pop.matches(':popover-open')) pop.showPopover(); } else pop.hidden = false; }
  function layerHide() { if (TOP) { if (pop.matches(':popover-open')) pop.hidePopover(); } else pop.hidden = true; }

  function show(inp) {
    if (open) close(true);
    var c = inp._cdate;
    if (!c || inp.disabled || inp.readOnly) return;
    // Di dalam <dialog> modal, elemen di luar dialog tidak bisa diklik (inert) → tempel ke dialog itu
    var host = c.btn.closest('dialog[open]') || document.body;
    if (pop.parentNode !== host) host.appendChild(pop);
    var mode = isMonth(inp) ? 'month' : 'day';
    var cur = parse(inp.value) || parse(inp.min && today() < inp.min ? inp.min : inp.max && today() > inp.max ? inp.max : today());
    open = { inp: inp, btn: c.btn, view: mode, mode: mode, y: cur.y, m: cur.m,
             focus: mode === 'month' ? ym(cur.y, cur.m) : (inp.value || ymd(cur.y, cur.m, cur.d)) };
    if (open.mode === 'day' && !inRange(inp, open.focus)) open.focus = inp.min && open.focus < inp.min ? inp.min : inp.max;
    c.btn.setAttribute('aria-expanded', 'true');
    c.btn.classList.add('is-open');
    pop.setAttribute('aria-label', isMonth(inp) ? 'Pilih bulan' : 'Pilih tanggal');
    layerShow();
    render(true);
    place();
    pop.classList.remove('is-in'); void pop.offsetWidth; pop.classList.add('is-in');
  }

  function close(silent) {
    if (!open) return;
    var b = open.btn;
    b.setAttribute('aria-expanded', 'false');
    b.classList.remove('is-open');
    layerHide();
    pop.classList.remove('is-in');
    open = null;
    if (silent !== true) b.focus();
  }

  function place() {
    var r = open.btn.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth;
    var h = pop.offsetHeight, w = pop.offsetWidth;
    var up = r.bottom + 6 + h > vh - 8 && r.top - 6 - h > 8;
    pop.style.top = (up ? r.top - 6 - h : Math.min(r.bottom + 6, Math.max(8, vh - h - 8))) + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
    pop.classList.toggle('is-up', up);
  }

  function set(v) {
    var inp = open.inp, changed = inp.value !== v;
    close();
    if (!changed) return;
    dValue.set.call(inp, v);
    sync(inp);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function render(focusIt) {
    var o = open, inp = o.inp, html = '';
    if (o.view === 'day') {
      html += '<div class="cdate__head">' +
        '<button type="button" class="cdate__nav" data-nav="-1" aria-label="Bulan sebelumnya">' + PREV + '</button>' +
        '<button type="button" class="cdate__cap" data-view="month" aria-label="Pilih bulan & tahun">' + BULAN[o.m] + ' ' + o.y + '</button>' +
        '<button type="button" class="cdate__nav" data-nav="1" aria-label="Bulan berikutnya">' + NEXT + '</button></div>';
      html += '<div class="cdate__grid" role="grid" aria-label="' + BULAN[o.m] + ' ' + o.y + '"><div class="cdate__row" role="row">' +
        HARI.map(function (h) { return '<span class="cdate__wd" role="columnheader">' + h + '</span>'; }).join('') + '</div>';
      var first = new Date(o.y, o.m, 1), lead = (first.getDay() + 6) % 7;   // Senin = 0
      var start = new Date(o.y, o.m, 1 - lead), days = new Date(o.y, o.m + 1, 0).getDate();
      var weeks = Math.ceil((lead + days) / 7), t = today(), val = inp.value;
      for (var w = 0; w < weeks; w++) {
        html += '<div class="cdate__row" role="row">';
        for (var k = 0; k < 7; k++) {
          var dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + k);
          var v = ymd(dt.getFullYear(), dt.getMonth(), dt.getDate()), out = dt.getMonth() !== o.m, ok = inRange(inp, v);
          html += '<button type="button" role="gridcell" class="cdate__day' + (out ? ' is-out' : '') + (v === t ? ' is-today' : '') + (v === val ? ' is-on' : '') +
            '" data-d="' + v + '" tabindex="' + (v === o.focus ? 0 : -1) + '"' + (ok ? '' : ' disabled') +
            ' aria-selected="' + (v === val) + '" aria-label="' + HARI_PANJANG[dt.getDay()] + ', ' + dt.getDate() + ' ' + BULAN[dt.getMonth()] + ' ' + dt.getFullYear() + '">' + dt.getDate() + '</button>';
        }
        html += '</div>';
      }
      html += '</div>';
    } else {
      html += '<div class="cdate__head">' +
        '<button type="button" class="cdate__nav" data-yr="-1" aria-label="Tahun sebelumnya">' + PREV + '</button>' +
        '<span class="cdate__cap is-static">' + o.y + '</span>' +
        '<button type="button" class="cdate__nav" data-yr="1" aria-label="Tahun berikutnya">' + NEXT + '</button></div><div class="cdate__months">';
      var curYm = (inp.value || '').slice(0, 7), nowYm = today().slice(0, 7), minM = (inp.min || '').slice(0, 7), maxM = (inp.max || '').slice(0, 7);
      for (var m = 0; m < 12; m++) {
        var key = ym(o.y, m), okm = !(minM && key < minM) && !(maxM && key > maxM);
        html += '<button type="button" class="cdate__mon' + (key === curYm ? ' is-on' : '') + (key === nowYm ? ' is-today' : '') +
          '" data-m="' + m + '" tabindex="' + (m === o.m ? 0 : -1) + '"' + (okm ? '' : ' disabled') + ' aria-label="' + BULAN[m] + ' ' + o.y + '">' + BLN[m] + '</button>';
      }
      html += '</div>';
    }
    var foot = [];
    var tv = o.mode === 'month' ? today().slice(0, 7) : today();
    if (inRange(inp, o.mode === 'month' ? tv : tv)) foot.push('<button type="button" class="cdate__link" data-today>' + (o.mode === 'month' ? 'Bulan ini' : 'Hari ini') + '</button>');
    if (!inp.required && inp.value) foot.push('<button type="button" class="cdate__link" data-clear>Hapus</button>');
    if (o.view === 'month' && o.mode === 'day') foot.unshift('<button type="button" class="cdate__link" data-view="day">← Kembali</button>');
    if (foot.length) html += '<div class="cdate__foot">' + foot.join('') + '</div>';
    pop.innerHTML = html;
    if (focusIt) {
      var f = o.view === 'day' ? pop.querySelector('.cdate__day[tabindex="0"]') : pop.querySelector('.cdate__mon[tabindex="0"]');
      (f && !f.disabled ? f : pop.querySelector('button:not([disabled])')).focus();
    }
  }

  function goDay(v) {   // pindah fokus hari (ganti bulan bila perlu)
    if (!inRange(open.inp, v)) return;
    var p = parse(v);
    open.focus = v; open.y = p.y; open.m = p.m;
    render(true);
  }

  pop.addEventListener('click', function (e) {
    if (!open) return;
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    var o = open;
    if (b.dataset.d) return set(b.dataset.d);
    if (b.dataset.nav) { var t = new Date(o.y, o.m + Number(b.dataset.nav), 1); o.y = t.getFullYear(); o.m = t.getMonth(); o.focus = ymd(o.y, o.m, 1); render(false); place(); return; }
    if (b.dataset.yr) { o.y += Number(b.dataset.yr); render(false); return; }
    if (b.dataset.m !== undefined) {
      if (o.mode === 'month') return set(ym(o.y, Number(b.dataset.m)));
      o.m = Number(b.dataset.m); o.view = 'day';
      var last = new Date(o.y, o.m + 1, 0).getDate(), d = Math.min(parse(o.focus).d, last);
      o.focus = ymd(o.y, o.m, d);
      render(true); place(); return;
    }
    if (b.dataset.view) { o.view = b.dataset.view; render(true); place(); return; }
    if (b.hasAttribute('data-today')) return set(o.mode === 'month' ? today().slice(0, 7) : today());
    if (b.hasAttribute('data-clear')) return set('');
  });

  pop.addEventListener('keydown', function (e) {
    if (!open) return;
    var o = open, k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    if (k === 'Tab') {   // fokus tetap di dalam popover
      var f = Array.prototype.filter.call(pop.querySelectorAll('button'), function (b) { return !b.disabled && (b.tabIndex >= 0); });
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      return;
    }
    var a = document.activeElement;
    if (o.view === 'day' && a && a.classList.contains('cdate__day')) {
      var v = a.dataset.d, dow = (new Date(parse(v).y, parse(v).m, parse(v).d).getDay() + 6) % 7, n = null;
      if (k === 'ArrowLeft') n = addDays(v, -1);
      else if (k === 'ArrowRight') n = addDays(v, 1);
      else if (k === 'ArrowUp') n = addDays(v, -7);
      else if (k === 'ArrowDown') n = addDays(v, 7);
      else if (k === 'Home') n = addDays(v, -dow);
      else if (k === 'End') n = addDays(v, 6 - dow);
      else if (k === 'PageUp') n = addMonths(v, e.shiftKey ? -12 : -1);
      else if (k === 'PageDown') n = addMonths(v, e.shiftKey ? 12 : 1);
      if (n) { e.preventDefault(); goDay(n); }
    } else if (o.view === 'month' && a && a.classList.contains('cdate__mon')) {
      var m = Number(a.dataset.m), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[k];
      if (step) {
        e.preventDefault();
        var nm = m + step;
        if (nm < 0 || nm > 11) { o.y += nm < 0 ? -1 : 1; nm = (nm + 12) % 12; }
        o.m = nm; render(true);
      }
    }
  });

  document.addEventListener('mousedown', function (e) {
    if (open && !pop.contains(e.target) && !open.btn.contains(e.target)) close(true);
  }, true);
  window.addEventListener('resize', function () { if (open) close(true); });
  // Halaman/elemen lain bergulir → popover ikut tombolnya; tutup hanya bila tombol keluar dari layar
  document.addEventListener('scroll', function (e) {
    if (!open || pop.contains(e.target)) return;
    var r = open.btn.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || !r.width) close(true); else place();
  }, true);

  /* ---------- Pasang ke input yang ada & yang ditambahkan belakangan ---------- */
  function scan(root) {
    if (root.matches && root.matches(SEL)) enhance(root);
    if (root.querySelectorAll) Array.prototype.forEach.call(root.querySelectorAll(SEL), enhance);
  }
  scan(document);
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) scan(n); });
    });
  }).observe(document.body, { childList: true, subtree: true });
})();
