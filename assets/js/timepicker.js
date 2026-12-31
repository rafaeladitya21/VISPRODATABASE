/* =========================================================
   Pilih jam untuk semua <input class="input" type="time"> — pasangan assets/css/timepicker.css.
   Tombol (gaya sama dengan date picker, .cdate) → daftar jam tiap 30 menit: klik satu kali langsung terpilih.
   Jam lain (mis. 07.15) tinggal diketik di kotak atas: "715", "7.15" atau "7", lalu Enter.
   - <input> asli tetap ada (tersembunyi) sebagai sumber nilai "HH:MM" 24 jam; event 'input'/'change' tetap jalan.
   Lewati: [data-native] dan input di dalam .dd-edit.
   ========================================================= */
(function () {
  'use strict';
  if (!window.MutationObserver || !document.querySelector) return;

  var SEL = 'input.input[type="time"]';
  var CLOCK = '<svg class="cdate__ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
  var CHEV_D = '<svg class="cdate__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var dValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var open = null;   // { inp, btn }

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function parse(s) { var x = /^(\d{1,2}):(\d{2})/.exec(s || ''); return x ? { h: +x[1], m: +x[2] } : null; }
  function label(inp) { var t = parse(inp.value); return t ? p2(t.h) + '.' + p2(t.m) : ''; }
  function skip(inp) { return inp.hasAttribute('data-native') || inp.closest('.dd-edit') || inp._ctime; }

  function sync(inp) {
    var c = inp._ctime;
    if (!c) return;
    var t = label(inp);
    c.text.textContent = t || inp.getAttribute('placeholder') || 'Pilih jam';
    c.btn.className = 'cdate ctime ' + inp.className.replace(/\bcdate-native\b/g, '').trim();
    c.btn.setAttribute('data-empty', String(!t));
    c.btn.disabled = inp.disabled || inp.readOnly;
    c.btn.hidden = inp.hidden || inp.style.display === 'none';
  }

  function enhance(inp) {
    if (skip(inp)) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = CLOCK + '<span class="cdate__text"></span>' + CHEV_D;
    if (inp.id) {
      var lb = document.querySelector('label[for="' + inp.id + '"]');
      if (lb) {
        if (!lb.id) lb.id = 'ctime-lb-' + inp.id;
        btn.id = 'ctime-b-' + inp.id;
        btn.setAttribute('aria-labelledby', lb.id + ' ' + btn.id);
      }
    }
    inp._ctime = { btn: btn, text: btn.querySelector('.cdate__text') };
    inp.classList.add('cdate-native');
    inp.setAttribute('tabindex', '-1');
    inp.setAttribute('aria-hidden', 'true');
    inp.insertAdjacentElement('afterend', btn);

    try {
      Object.defineProperty(inp, 'value', { configurable: true, get: function () { return dValue.get.call(this); },
        set: function (v) { dValue.set.call(this, v); sync(this); } });
    } catch (e) {}

    new MutationObserver(function () { sync(inp); })
      .observe(inp, { attributes: true, attributeFilter: ['class', 'disabled', 'readonly', 'value', 'hidden', 'style', 'placeholder'] });
    inp.addEventListener('change', function () { sync(inp); });
    inp.addEventListener('input', function () { sync(inp); });
    inp.addEventListener('focus', function () { btn.focus(); });
    if (inp.form) inp.form.addEventListener('reset', function () { setTimeout(function () { sync(inp); }, 0); });

    btn.addEventListener('click', function (e) { e.preventDefault(); open && open.inp === inp ? selesai() : show(inp); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(inp); }
    });
    sync(inp);
  }

  /* ---------- Daftar jam ---------- */
  var pop = document.createElement('div');
  pop.className = 'cdate__pop ctime__pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Pilih jam');
  var TOP = typeof pop.showPopover === 'function';
  if (TOP) pop.setAttribute('popover', 'manual'); else pop.hidden = true;
  function layerShow() { if (TOP) { if (!pop.matches(':popover-open')) pop.showPopover(); } else pop.hidden = false; }
  function layerHide() { if (TOP) { if (pop.matches(':popover-open')) pop.hidePopover(); } else pop.hidden = true; }

  pop.innerHTML =
    '<input class="input ctime__ketik" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="Ketik, mis. 07.15" aria-label="Ketik jam" data-lpignore="true">' +
    '<div class="ctime__list" role="group" aria-label="Daftar jam"></div>' +
    '<button type="button" class="cdate__link ctime__hapus" data-clear>Kosongkan</button>';
  var ketik = pop.querySelector('.ctime__ketik'), list = pop.querySelector('.ctime__list');

  /** "7" → 07:00 · "715" / "7.15" / "07:15" → 07:15 · selain itu '' */
  function baca(s) {
    var x = /^\s*(\d{1,2})(?:\s*[.: ]\s*(\d{2}))?\s*$/.exec(s) || /^\s*(\d{1,2})(\d{2})\s*$/.exec(s);
    return x && +x[1] < 24 && +(x[2] || 0) < 60 ? p2(+x[1]) + ':' + (x[2] || '00') : '';
  }

  function show(inp) {
    if (open) close(true);
    var c = inp._ctime;
    if (!c || inp.disabled || inp.readOnly) return;
    var host = c.btn.closest('dialog[open]') || document.body;
    if (pop.parentNode !== host) host.appendChild(pop);
    open = { inp: inp, btn: c.btn };
    c.btn.setAttribute('aria-expanded', 'true');
    c.btn.classList.add('is-open');
    ketik.value = '';
    pop.querySelector('[data-clear]').hidden = inp.required || !inp.value;
    layerShow();
    render();
    place();
    pop.classList.remove('is-in'); void pop.offsetWidth; pop.classList.add('is-in');
    // HP: jangan langsung memunculkan keyboard, cukup daftar jamnya
    if (window.matchMedia && matchMedia('(pointer: coarse)').matches) (list.querySelector('.is-on') || list.firstChild).focus({ preventScroll: true });
    else ketik.focus({ preventScroll: true });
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

  function set(v, silent) {
    var inp = open.inp, changed = inp.value !== v;
    close(silent);
    if (!changed) return;
    dValue.set.call(inp, v);
    sync(inp);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Daftar tiap 30 menit; saat mengetik hanya jam yang cocok, dan jam yang diketik persis ada paling atas */
  function render() {
    var q = ketik.value.trim(), pas = baca(q), jam = /^\d{1,2}/.exec(q), nilai = open.inp.value.slice(0, 5), arr = [], i;
    for (i = 0; i < 48; i++) arr.push(p2(i >> 1) + ':' + (i % 2 ? '30' : '00'));
    if (q) {
      arr = arr.filter(function (v) { return pas && jam && v.slice(0, 2) === pas.slice(0, 2) && v !== pas; });
      if (pas) arr.unshift(pas);
    } else if (nilai && arr.indexOf(nilai) < 0) {
      arr.push(nilai); arr.sort();
    }
    var on = q ? pas : nilai;
    list.innerHTML = arr.length ? arr.map(function (v) {
      return '<button type="button" class="ctime__opt' + (v === on ? ' is-on' : '') + '" data-v="' + v + '"' + (v === nilai ? ' aria-current="true"' : '') + '>' + v.replace(':', '.') + '</button>';
    }).join('') : '<p class="ctime__kosong">Jamnya belum pas. Contoh: 07.15</p>';
    if (!q) {
      var el = list.querySelector('.is-on') || list.querySelector('[data-v="07:00"]');
      list.scrollTop = el.offsetTop - (list.clientHeight - el.offsetHeight) / 2;
    } else list.scrollTop = 0;
  }

  // Ketikan di sini tidak boleh terbaca sebagai perubahan form halaman; hanya set() yang mengabarkan
  ['input', 'change'].forEach(function (n) { pop.addEventListener(n, function (e) { e.stopPropagation(); if (open && n === 'input') render(); }); });
  pop.addEventListener('click', function (e) {
    var b = open && e.target.closest('button');
    if (!b) return;
    if (b.dataset.v) set(b.dataset.v); else if (b.hasAttribute('data-clear')) set('');
  });
  pop.addEventListener('keydown', function (e) {
    if (!open) return;
    var opts = Array.prototype.slice.call(list.querySelectorAll('.ctime__opt')), i = opts.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && e.target === ketik) { e.preventDefault(); var v = baca(ketik.value); if (v) set(v); else if (!ketik.value.trim()) close(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length) {
      e.preventDefault();
      if (i < 0) i = Math.max(0, opts.findIndex(function (o) { return o.classList.contains('is-on') || (!open.inp.value && o.dataset.v === '07:00'); }));
      else i = Math.max(0, Math.min(opts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      opts[i].focus();
    } else if (e.key === 'Tab') { e.preventDefault(); selesai(); }
  });
  /** Ditutup tanpa memilih: jam yang sudah diketik lengkap tetap dipakai */
  function selesai(silent) { var v = baca(ketik.value); if (v) set(v, silent); else close(silent); }

  document.addEventListener('mousedown', function (e) {
    if (open && !pop.contains(e.target) && !open.btn.contains(e.target)) selesai(true);
  }, true);
  window.addEventListener('resize', function () { if (open) close(true); });
  document.addEventListener('scroll', function (e) {
    if (!open || pop.contains(e.target)) return;
    var r = open.btn.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || !r.width) close(true); else place();
  }, true);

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
