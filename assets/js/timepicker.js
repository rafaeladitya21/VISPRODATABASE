/* =========================================================
   Time picker kustom untuk semua <input class="input" type="time"> — pasangan assets/css/timepicker.css.
   Tombol (gaya sama dengan date picker, .cdate) → popover "Pilih Jam":
     [Jam ▾] : [Menit ▾]  AM | PM   + jam dinding (klik / geser jarum) + Batal / Terapkan.
   - Klik angka jam di dial → otomatis pindah ke menit. Menit dibulatkan 5 saat diklik; ↑/↓ mengubah per 1.
   - <input> asli tetap ada (tersembunyi) sebagai sumber nilai "HH:MM" 24 jam; event 'input'/'change' tetap jalan.
   - Tombol menampilkan jam 24 jam ("14.00"), sesuai penulisan jam di SPK / jadwal.
   Lewati: [data-native] dan input di dalam .dd-edit.
   ========================================================= */
(function () {
  'use strict';
  if (!window.MutationObserver || !document.querySelector) return;

  var SEL = 'input.input[type="time"]';
  var CLOCK = '<svg class="cdate__ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
  var CHEV_D = '<svg class="cdate__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var CHEV_S = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var dValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var open = null;   // { inp, btn, h12, m, pm, mode: 'h'|'m' }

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

    btn.addEventListener('click', function (e) { e.preventDefault(); open && open.inp === inp ? close() : show(inp); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(inp); }
    });
    sync(inp);
  }

  /* ---------- Popover ---------- */
  var pop = document.createElement('div');
  pop.className = 'cdate__pop ctime__pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Pilih jam');
  var TOP = typeof pop.showPopover === 'function';
  if (TOP) pop.setAttribute('popover', 'manual'); else pop.hidden = true;
  function layerShow() { if (TOP) { if (!pop.matches(':popover-open')) pop.showPopover(); } else pop.hidden = false; }
  function layerHide() { if (TOP) { if (pop.matches(':popover-open')) pop.hidePopover(); } else pop.hidden = true; }

  pop.innerHTML =
    '<p class="ctime__title">Pilih Jam</p>' +
    '<div class="ctime__head">' +
      '<button type="button" class="ctime__seg" data-mode="h" aria-label="Jam"><span data-out="h">12</span>' + CHEV_S + '</button>' +
      '<span class="ctime__colon" aria-hidden="true">:</span>' +
      '<button type="button" class="ctime__seg" data-mode="m" aria-label="Menit"><span data-out="m">00</span>' + CHEV_S + '</button>' +
      '<span class="ctime__ampm" role="group" aria-label="AM / PM">' +
        '<button type="button" data-pm="0">AM</button><button type="button" data-pm="1">PM</button></span>' +
    '</div>' +
    '<div class="ctime__dial" role="slider" tabindex="0" aria-label="Putar jam">' +
      '<i class="ctime__hand" aria-hidden="true"></i><i class="ctime__pin" aria-hidden="true"></i>' +
      '<div class="ctime__nums" aria-hidden="true"></div>' +
    '</div>' +
    '<div class="ctime__foot">' +
      '<button type="button" class="cdate__link" data-clear>Hapus</button>' +
      '<span class="ctime__acts"><button type="button" class="ctime__btn" data-cancel>Batal</button>' +
      '<button type="button" class="ctime__btn ctime__btn--pri" data-apply>Terapkan</button></span>' +
    '</div>';
  var dial = pop.querySelector('.ctime__dial'), nums = pop.querySelector('.ctime__nums'), hand = pop.querySelector('.ctime__hand');

  function show(inp) {
    if (open) close(true);
    var c = inp._ctime;
    if (!c || inp.disabled || inp.readOnly) return;
    var host = c.btn.closest('dialog[open]') || document.body;
    if (pop.parentNode !== host) host.appendChild(pop);
    var t = parse(inp.value);
    if (!t) { var d = new Date(); t = { h: d.getHours(), m: Math.round(d.getMinutes() / 5) * 5 % 60 }; }
    open = { inp: inp, btn: c.btn, h12: t.h % 12 || 12, m: t.m, pm: t.h >= 12, mode: 'h' };
    c.btn.setAttribute('aria-expanded', 'true');
    c.btn.classList.add('is-open');
    layerShow();
    render();
    place();
    pop.classList.remove('is-in'); void pop.offsetWidth; pop.classList.add('is-in');
    dial.focus();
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
  function value24() { var o = open; return p2(o.h12 % 12 + (o.pm ? 12 : 0)) + ':' + p2(o.m); }

  function render() {
    var o = open, isH = o.mode === 'h', html = '';
    pop.querySelector('[data-out="h"]').textContent = p2(o.h12);
    pop.querySelector('[data-out="m"]').textContent = p2(o.m);
    pop.querySelectorAll('.ctime__seg').forEach(function (b) { b.classList.toggle('is-on', b.dataset.mode === o.mode); });
    pop.querySelectorAll('[data-pm]').forEach(function (b) {
      var on = (b.dataset.pm === '1') === o.pm;
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on));
    });
    var cur = isH ? o.h12 % 12 : o.m;   // posisi 0..11 (jam) / 0..59 (menit)
    for (var i = 0; i < 12; i++) {
      var a = i * 30 * Math.PI / 180, x = 50 + 40 * Math.sin(a), y = 50 - 40 * Math.cos(a);
      var txt = isH ? p2(i || 12) : p2(i * 5), on = isH ? i === cur : i * 5 === cur;
      html += '<span class="ctime__n' + (on ? ' is-on' : '') + '" style="left:' + x + '%;top:' + y + '%">' + txt + '</span>';
    }
    // menit bukan kelipatan 5 → titik kecil penanda di ujung jarum
    if (!isH && cur % 5) {
      var am = cur * 6 * Math.PI / 180;
      html += '<span class="ctime__n ctime__n--dot is-on" style="left:' + (50 + 40 * Math.sin(am)) + '%;top:' + (50 - 40 * Math.cos(am)) + '%"></span>';
    }
    nums.innerHTML = html;
    hand.style.transform = 'rotate(' + (isH ? cur * 30 : cur * 6) + 'deg)';
    dial.setAttribute('aria-label', isH ? 'Pilih jam' : 'Pilih menit');
    dial.setAttribute('aria-valuetext', p2(o.h12) + '.' + p2(o.m) + ' ' + (o.pm ? 'PM' : 'AM'));
    pop.querySelector('[data-clear]').hidden = o.inp.required || !o.inp.value;
  }

  // Sudut pointer terhadap pusat dial → jam (1..12) / menit (dibulatkan 5)
  function pick(e) {
    var r = dial.getBoundingClientRect();
    var ang = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI;
    if (ang < 0) ang += 360;
    if (open.mode === 'h') open.h12 = Math.round(ang / 30) % 12 || 12;
    else open.m = Math.round(ang / 30) * 5 % 60;
    render();
  }
  var dragging = false;
  dial.addEventListener('pointerdown', function (e) {
    if (!open) return;
    dragging = true;
    try { dial.setPointerCapture(e.pointerId); } catch (x) {}
    pick(e);
    e.preventDefault();
  });
  dial.addEventListener('pointermove', function (e) { if (dragging && open) pick(e); });
  dial.addEventListener('pointerup', function () {
    if (!dragging || !open) return;
    dragging = false;
    if (open.mode === 'h') { open.mode = 'm'; setTimeout(render, 120); }   // jam dipilih → lanjut menit
  });
  dial.addEventListener('keydown', function (e) {
    if (!open) return;
    var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      if (open.mode === 'h') open.h12 = ((open.h12 - 1 + d + 12) % 12) + 1;
      else open.m = (open.m + d + 60) % 60;
      render();
    } else if (e.key === 'Enter') { e.preventDefault(); set(value24()); }
  });

  pop.addEventListener('click', function (e) {
    if (!open) return;
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mode) { open.mode = b.dataset.mode; render(); dial.focus(); return; }
    if (b.dataset.pm !== undefined) { open.pm = b.dataset.pm === '1'; render(); return; }
    if (b.hasAttribute('data-apply')) return set(value24());
    if (b.hasAttribute('data-cancel')) return close();
    if (b.hasAttribute('data-clear')) return set('');
  });
  pop.addEventListener('keydown', function (e) {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') {
      var f = Array.prototype.filter.call(pop.querySelectorAll('button, [tabindex="0"]'), function (b) { return !b.hidden && !b.disabled; });
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });

  document.addEventListener('mousedown', function (e) {
    if (open && !pop.contains(e.target) && !open.btn.contains(e.target)) close(true);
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
