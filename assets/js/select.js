/* =========================================================
   Dropdown kustom untuk semua <select class="input"> — pasangan assets/css/select.css.
   Dimuat di setiap halaman (includes/layout.php); otomatis terpasang, termasuk select yang dibuat
   belakangan oleh JavaScript. Skrip halaman tidak perlu tahu komponen ini:
   - <select> asli tetap ada (tersembunyi) sebagai sumber nilai: form, FormData, .value, event 'change' tetap jalan.
   - Tombol pengganti mewarisi class select (ukuran .ab-select--sm dll. tetap berlaku).
   - Opsi/disabled/class yang diubah JS, .value / .selectedIndex yang di-set, dan form.reset() ikut tersinkron.
   - Keyboard: ↑ ↓ Home End Enter Spasi Esc Tab + ketik huruf untuk lompat.
   Lewati: select[multiple], [size] > 1, [data-native], dan select di dalam .dd-edit (panel gelap).
   ========================================================= */
(function () {
  'use strict';
  if (!window.MutationObserver || !document.querySelector) return;

  var SEL = 'select.input';
  var CHECK = '<svg class="csel__check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var proto = HTMLSelectElement.prototype;
  var dValue = Object.getOwnPropertyDescriptor(proto, 'value');
  var dIndex = Object.getOwnPropertyDescriptor(proto, 'selectedIndex');
  var uid = 0;
  var open = null;   // { sel, btn, list, items, idx }

  function skip(s) {
    return s.multiple || s.size > 1 || s.hasAttribute('data-native') || s.closest('.dd-edit') || s._csel;
  }

  function label(s) {
    var o = s.options[s.selectedIndex];
    return o ? o.text : '';
  }

  function sync(s) {
    var c = s._csel;
    if (!c) return;
    var o = s.options[s.selectedIndex];
    c.text.textContent = label(s) || ' ';
    c.btn.className = 'csel ' + s.className.replace(/\bcsel-native\b/g, '').trim();
    c.btn.classList.toggle('is-ph', !!(o && (o.hasAttribute('data-placeholder'))));
    c.btn.disabled = s.disabled;
    c.btn.hidden = s.hidden || s.style.display === 'none';
    if (s.title) c.btn.title = s.title;
    var al = s.getAttribute('aria-label');
    if (al) c.btn.setAttribute('aria-label', al);
  }

  function enhance(s) {
    if (skip(s)) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    var text = document.createElement('span');
    text.className = 'csel__text';
    btn.appendChild(text);
    btn.insertAdjacentHTML('beforeend', '<svg class="csel__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');
    // Label <label for="id"> tetap terhubung lewat aria-labelledby
    if (s.id) {
      var lb = document.querySelector('label[for="' + s.id + '"]');
      if (lb) { if (!lb.id) lb.id = 'csel-lb-' + (++uid); btn.setAttribute('aria-labelledby', lb.id + ' ' + (btn.id = 'csel-b-' + (++uid))); }
    }
    s._csel = { btn: btn, text: text };
    s.classList.add('csel-native');
    s.setAttribute('tabindex', '-1');
    s.setAttribute('aria-hidden', 'true');
    s.insertAdjacentElement('afterend', btn);

    // .value / .selectedIndex yang di-set skrip → perbarui teks tombol
    try {
      Object.defineProperty(s, 'value', { configurable: true, get: function () { return dValue.get.call(this); },
        set: function (v) { dValue.set.call(this, v); sync(this); } });
      Object.defineProperty(s, 'selectedIndex', { configurable: true, get: function () { return dIndex.get.call(this); },
        set: function (v) { dIndex.set.call(this, v); sync(this); } });
    } catch (e) { /* browser lama: tetap jalan lewat event & observer */ }

    new MutationObserver(function () { sync(s); if (open && open.sel === s) render(); })
      .observe(s, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled', 'selected', 'label', 'title', 'aria-label', 'hidden', 'style'] });
    s.addEventListener('change', function () { sync(s); });
    s.addEventListener('focus', function () { btn.focus(); });
    if (s.form) s.form.addEventListener('reset', function () { setTimeout(function () { sync(s); }, 0); });

    // preventDefault: tombol sering berada di dalam <label> — tanpa ini label meneruskan klik kedua (buka lalu langsung tutup)
    btn.addEventListener('click', function (e) { e.preventDefault(); open && open.sel === s ? close() : show(s); });
    btn.addEventListener('keydown', function (e) {
      if (open && open.sel === s) return listKey(e);
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].indexOf(e.key) >= 0) { e.preventDefault(); show(s); }
      else if (e.key.length === 1 && /\S/.test(e.key)) { typeAhead(s, e.key, true); }
    });
    sync(s);
  }

  /* ---------- Daftar opsi (satu panel bersama, di <body>) ---------- */
  var list = document.createElement('div');
  list.className = 'csel__list';
  list.setAttribute('role', 'listbox');
  // Popover API (top layer): tetap tampil di atas <dialog> modal. Fallback: atribut hidden.
  var TOP = typeof list.showPopover === 'function';
  if (TOP) list.setAttribute('popover', 'manual'); else list.hidden = true;
  function layerShow() { if (TOP) { if (!list.matches(':popover-open')) list.showPopover(); } else list.hidden = false; }
  function layerHide() { if (TOP) { if (list.matches(':popover-open')) list.hidePopover(); } else list.hidden = true; }

  function render() {
    var s = open.sel, html = '', items = [], i = 0;
    Array.prototype.forEach.call(s.children, function (node) {
      if (node.tagName === 'OPTGROUP') {
        html += '<div class="csel__group">' + esc(node.label) + '</div>';
        Array.prototype.forEach.call(node.children, add);
      } else if (node.tagName === 'OPTION') add(node);
    });
    function add(o) {
      if (o.hidden) return;
      var on = o.selected, dis = o.disabled || (o.parentNode.tagName === 'OPTGROUP' && o.parentNode.disabled);
      html += '<div class="csel__opt' + (on ? ' is-on' : '') + (dis ? ' is-dis' : '') + (o.hasAttribute('data-placeholder') ? ' is-ph' : '') +
        '" role="option" id="csel-o-' + i + '" data-i="' + o.index + '" aria-selected="' + on + '"' + (dis ? ' aria-disabled="true"' : '') + '>' +
        '<span>' + esc(o.text || ' ') + '</span>' + CHECK + '</div>';
      items.push({ o: o, dis: dis });
      i++;
    }
    list.innerHTML = html || '<div class="csel__empty">Tidak ada pilihan</div>';
    open.items = items;
    if (open.idx < 0 || open.idx >= items.length) open.idx = Math.max(0, items.findIndex(function (x) { return x.o.selected; }));
    hilite(open.idx, true);
  }

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function hilite(i, center) {
    var els = list.querySelectorAll('.csel__opt');
    if (!els.length) return;
    i = Math.max(0, Math.min(i, els.length - 1));
    open.idx = i;
    els.forEach(function (el, k) { el.classList.toggle('is-active', k === i); });
    open.btn.setAttribute('aria-activedescendant', 'csel-o-' + i);
    var el = els[i], top = el.offsetTop, bot = top + el.offsetHeight;
    if (center) list.scrollTop = top - list.clientHeight / 2 + el.offsetHeight / 2;
    else if (top < list.scrollTop) list.scrollTop = top - 4;
    else if (bot > list.scrollTop + list.clientHeight) list.scrollTop = bot - list.clientHeight + 4;
  }

  function place() {
    var r = open.btn.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth;
    list.style.minWidth = r.width + 'px';
    list.style.maxHeight = '';
    var h = Math.min(list.scrollHeight + 2, 320);
    var below = vh - r.bottom - 12, above = r.top - 12;
    var up = h > below && above > below;
    var maxH = Math.max(120, Math.min(320, up ? above : below));
    list.style.maxHeight = maxH + 'px';
    list.style.top = (up ? r.top - Math.min(h, maxH) - 6 : r.bottom + 6) + 'px';
    var w = list.offsetWidth;
    list.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
    list.classList.toggle('is-up', up);
  }

  function show(s) {
    if (open) close(true);
    var c = s._csel;
    if (!c || s.disabled) return;
    // Di dalam <dialog> modal, elemen di luar dialog tidak bisa diklik (inert) → tempel ke dialog itu
    var host = c.btn.closest('dialog[open]') || document.body;
    if (list.parentNode !== host) host.appendChild(list);
    open = { sel: s, btn: c.btn, items: [], idx: -1 };
    if (!list.id) list.id = 'csel-list';
    c.btn.setAttribute('aria-controls', list.id);
    c.btn.setAttribute('aria-expanded', 'true');
    c.btn.classList.add('is-open');
    layerShow();
    render();
    place();
    hilite(open.idx, true);
    list.classList.remove('is-in');
    void list.offsetWidth;
    list.classList.add('is-in');
  }

  function close(keepFocus) {
    if (!open) return;
    var b = open.btn;
    b.setAttribute('aria-expanded', 'false');
    b.removeAttribute('aria-activedescendant');
    b.classList.remove('is-open');
    layerHide();
    list.classList.remove('is-in');
    open = null;
    if (keepFocus !== true) b.focus();
  }

  function choose(i) {
    var it = open && open.items[i];
    if (!it || it.dis) return;
    var s = open.sel, changed = !it.o.selected;
    close();
    if (!changed) return;
    dIndex.set.call(s, it.o.index);
    sync(s);
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function step(from, dir) {
    var n = open.items.length, i = from;
    for (var k = 0; k < n; k++) {
      i += dir;
      if (i < 0 || i >= n) return from;
      if (!open.items[i].dis) return i;
    }
    return from;
  }

  var buf = '', bufT = 0;
  function typeAhead(s, ch, pick) {
    clearTimeout(bufT);
    buf += ch.toLowerCase();
    bufT = setTimeout(function () { buf = ''; }, 600);
    var opts = Array.prototype.filter.call(s.options, function (o) { return !o.disabled && !o.hidden; });
    var hit = opts.find(function (o) { return o.text.toLowerCase().indexOf(buf) === 0; });
    if (!hit) return;
    if (pick) {
      dIndex.set.call(s, hit.index); sync(s);
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (open) {
      hilite(open.items.findIndex(function (x) { return x.o === hit; }));
    }
  }

  function listKey(e) {
    var k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); hilite(step(open.idx, 1)); }
    else if (k === 'ArrowUp') { e.preventDefault(); hilite(step(open.idx, -1)); }
    else if (k === 'Home') { e.preventDefault(); hilite(step(-1, 1)); }
    else if (k === 'End') { e.preventDefault(); hilite(step(open.items.length, -1)); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); choose(open.idx); }
    else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (k === 'Tab') { close(true); }
    else if (k.length === 1 && /\S/.test(k)) { typeAhead(open.sel, k, false); }
  }

  list.addEventListener('mousedown', function (e) { e.preventDefault(); });   // fokus tetap di tombol
  list.addEventListener('click', function (e) {
    var el = e.target.closest('.csel__opt');
    if (el && open) choose(Array.prototype.indexOf.call(list.querySelectorAll('.csel__opt'), el));
  });
  list.addEventListener('mousemove', function (e) {
    var el = e.target.closest('.csel__opt');
    if (!el || !open || el.classList.contains('is-dis')) return;
    var i = Array.prototype.indexOf.call(list.querySelectorAll('.csel__opt'), el);
    if (i !== open.idx) hilite(i);
  });
  document.addEventListener('mousedown', function (e) {
    if (open && !list.contains(e.target) && !open.btn.contains(e.target)) close(true);
  }, true);
  window.addEventListener('resize', function () { if (open) close(true); });
  // Halaman/elemen lain bergulir → daftar ikut tombolnya; tutup hanya bila tombol keluar dari layar
  document.addEventListener('scroll', function (e) {
    if (!open || list.contains(e.target)) return;
    var r = open.btn.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || !r.width) close(true); else place();
  }, true);

  /* ---------- Pasang ke select yang ada & yang ditambahkan belakangan ---------- */
  function scan(root) {
    if (root.matches && root.matches(SEL)) enhance(root);
    if (root.querySelectorAll) Array.prototype.forEach.call(root.querySelectorAll(SEL), enhance);
  }
  scan(document);
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) scan(n); });
      if (m.type === 'attributes' && m.target.matches && m.target.matches(SEL)) enhance(m.target);
    });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
})();
