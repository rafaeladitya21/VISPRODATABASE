/* =========================================================
   Peek preview gaya iOS (Haptic Touch) untuk kartu ringkasan — reusable.

   MH.peek(root, {
     selector: '.mstat',                 // kartu di dalam root (boleh dirender ulang — event didelegasikan)
     content:  function (card) { return html | null },   // isi pop-up (null = tidak ada pop-up)
     label:    function (card) { return 'Judul untuk pembaca layar' }
   })

   - Desktop: hover → kartu zoom (CSS .peek-card), pop-up muncul setelah 400 ms; keluar dari kartu & pop-up → tutup.
   - HP: tekan lama 350 ms → latar blur + gelap, salinan kartu tetap tajam di depan, pop-up di atas/bawahnya;
     tap di luar → tutup. Klik setelah tekan lama tidak diteruskan.
   - Keyboard: fokus kartu → pop-up; Enter / ↓ → masuk ke pop-up; Esc → tutup & fokus kembali ke kartu.
   - Elemen interaktif di dalam kartu (tombol, link, select) tetap berfungsi dan tidak memicu tekan-lama.
   - Hanya transform/opacity yang dianimasikan; prefers-reduced-motion → cukup fade (CSS).
   ========================================================= */
(function () {
  'use strict';
  var MH = window.MH || (window.MH = {});
  var HOVER_MS = 400, PRESS_MS = 350, FOCUS_MS = 150, GRACE_MS = 140, OUT_MS = 180;
  var INTERACTIVE = 'button, a, select, input, textarea, [role="button"], [role="dialog"]';
  var cur = null;   // { card, pop, backdrop, clone, mode, opt }

  function vp() { return { w: document.documentElement.clientWidth, h: window.innerHeight }; }

  function place(card, pop) {
    var r = card.getBoundingClientRect(), v = vp(), gap = 10;
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    var below = v.h - r.bottom - gap >= ph + 8 || r.top < ph + gap + 8;
    var top = below ? r.bottom + gap : r.top - gap - ph;
    top = Math.max(8, Math.min(top, v.h - ph - 8));
    var left = Math.max(8, Math.min(r.left + r.width / 2 - pw / 2, v.w - pw - 8));
    pop.style.top = top + 'px';
    pop.style.left = left + 'px';
    // Titik asal animasi = tengah kartu → pop-up "tumbuh" dari kartu
    pop.style.transformOrigin = (r.left + r.width / 2 - left) + 'px ' + (below ? '0' : '100%');
    pop.classList.toggle('is-above', !below);
  }

  function open(card, mode, opt) {
    if (cur && cur.card === card) return;
    close(true);
    var html = opt.content(card);
    if (!html) return;
    var pop = document.createElement('div');
    pop.className = 'peek-pop' + (mode === 'press' ? ' is-press' : '');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', (opt.label && opt.label(card)) || 'Detail');
    pop.id = 'peek-pop';
    pop.innerHTML = html;
    var st = { card: card, pop: pop, mode: mode, opt: opt, backdrop: null, clone: null };
    if (mode === 'press') {
      // Latar blur + gelap; salinan kartu di depan latar (kartu asli tetap di tempat)
      var bd = document.createElement('div');
      bd.className = 'peek-backdrop';
      var r = card.getBoundingClientRect(), cl = card.cloneNode(true);
      cl.removeAttribute('id');
      cl.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
      cl.classList.add('peek-clone');
      cl.setAttribute('aria-hidden', 'true');
      cl.style.cssText += ';position:fixed;margin:0;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
      document.body.appendChild(bd);
      document.body.appendChild(cl);
      st.backdrop = bd; st.clone = cl;
      bd.addEventListener('click', function () { close(); });
    }
    document.body.appendChild(pop);
    place(card, pop);
    card.classList.add('is-peeking');
    card.setAttribute('aria-expanded', 'true');
    card.setAttribute('aria-controls', 'peek-pop');
    cur = st;
    requestAnimationFrame(function () {
      pop.classList.add('is-open');
      if (st.backdrop) st.backdrop.classList.add('is-open');
      if (st.clone) st.clone.classList.add('is-open');
    });
    pop.addEventListener('mouseenter', cancelClose);
    pop.addEventListener('mouseleave', function () { if (cur && cur.mode === 'hover') scheduleClose(); });
    pop.addEventListener('focusout', function (e) {
      if (cur && cur.mode === 'focus' && !pop.contains(e.relatedTarget) && e.relatedTarget !== cur.card) scheduleClose();
    });
    // Link / tombol di dalam pop-up menutup pop-up setelah dipakai
    pop.addEventListener('click', function (e) { if (e.target.closest('a, button')) setTimeout(function () { close(true); }, 0); });
  }

  function close(instant) {
    cancelClose();
    if (!cur) return;
    var st = cur;
    cur = null;
    st.card.classList.remove('is-peeking');
    st.card.setAttribute('aria-expanded', 'false');
    st.card.removeAttribute('aria-controls');
    var nodes = [st.pop, st.backdrop, st.clone].filter(Boolean);
    if (instant) { nodes.forEach(function (n) { n.remove(); }); return; }
    nodes.forEach(function (n) { n.classList.remove('is-open'); n.classList.add('is-closing'); });
    setTimeout(function () { nodes.forEach(function (n) { n.remove(); }); }, OUT_MS);
  }

  var closeTimer = 0, openTimer = 0;
  function scheduleClose() { cancelClose(); closeTimer = setTimeout(function () { close(); }, GRACE_MS); }
  function cancelClose() { clearTimeout(closeTimer); }
  function cancelOpen() { clearTimeout(openTimer); }

  MH.peek = function (root, opt) {
    if (!root || !opt || !opt.content) return;
    var sel = opt.selector;
    function cardOf(t) { var c = t && t.closest ? t.closest(sel) : null; return c && root.contains(c) ? c : null; }

    /* --- Desktop: hover --- */
    root.addEventListener('mouseover', function (e) {
      var card = cardOf(e.target);
      if (!card || (e.relatedTarget && card.contains(e.relatedTarget))) return;
      if (cur && cur.card === card) { cancelClose(); return; }
      cancelOpen();
      openTimer = setTimeout(function () { if (card.matches(':hover')) open(card, 'hover', opt); }, HOVER_MS);
    });
    root.addEventListener('mouseout', function (e) {
      var card = cardOf(e.target);
      if (!card || (e.relatedTarget && (card.contains(e.relatedTarget) || (cur && cur.pop.contains(e.relatedTarget))))) return;
      cancelOpen();
      if (cur && cur.card === card && cur.mode === 'hover') scheduleClose();
    });

    /* --- HP: tekan lama --- */
    var press = null, swallowClick = false;
    root.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      var card = cardOf(e.target);
      if (!card || e.target.closest(INTERACTIVE) && e.target.closest(INTERACTIVE) !== card) return;
      press = { card: card, x: e.clientX, y: e.clientY, t: setTimeout(function () {
        press = null;
        swallowClick = true;
        if (navigator.vibrate) try { navigator.vibrate(8); } catch (err) { /* abaikan */ }
        open(card, 'press', opt);
      }, PRESS_MS) };
    });
    function cancelPress() { if (press) { clearTimeout(press.t); press = null; } }
    root.addEventListener('pointermove', function (e) {
      if (press && (Math.abs(e.clientX - press.x) > 8 || Math.abs(e.clientY - press.y) > 8)) cancelPress();
    });
    root.addEventListener('pointerup', cancelPress);
    root.addEventListener('pointercancel', cancelPress);
    root.addEventListener('contextmenu', function (e) { if (cardOf(e.target) && (press || (cur && cur.mode === 'press'))) e.preventDefault(); });
    // Klik yang menyusul tekan lama tidak diteruskan (mis. tidak memilih bulan)
    root.addEventListener('click', function (e) {
      if (swallowClick) { swallowClick = false; if (cardOf(e.target)) { e.preventDefault(); e.stopPropagation(); } }
    }, true);

    /* --- Keyboard --- */
    root.addEventListener('focusin', function (e) {
      var card = cardOf(e.target);
      if (!card || e.target !== card) return;
      var kb = true;
      try { kb = card.matches(':focus-visible'); } catch (err) { kb = true; }
      if (!kb) return;
      cancelOpen();
      openTimer = setTimeout(function () { if (document.activeElement === card) open(card, 'focus', opt); }, FOCUS_MS);
    });
    root.addEventListener('focusout', function (e) {
      var card = cardOf(e.target);
      if (!card || !cur || cur.card !== card) return;
      if (e.relatedTarget && (card.contains(e.relatedTarget) || cur.pop.contains(e.relatedTarget))) return;
      cancelOpen();
      scheduleClose();
    });
    root.addEventListener('keydown', function (e) {
      var card = cardOf(e.target);
      if (!card || e.target !== card) return;
      if ((e.key === 'Enter' || e.key === 'ArrowDown') && cur && cur.card === card) {
        var f = cur.pop.querySelector('a, button');
        if (f) { e.preventDefault(); f.focus(); }
      } else if ((e.key === 'Enter' || e.key === ' ') && !card.matches('a, button')) {
        e.preventDefault();
        open(card, 'focus', opt);
      }
    });

    // Kartu: bisa difokus & diumumkan punya pop-up
    function mark() {
      root.querySelectorAll(sel).forEach(function (c) {
        c.classList.add('peek-card');
        if (!c.hasAttribute('tabindex') && !c.matches('a, button')) c.setAttribute('tabindex', '0');
        c.setAttribute('aria-haspopup', 'dialog');
        if (!c.hasAttribute('aria-expanded')) c.setAttribute('aria-expanded', 'false');
      });
    }
    mark();
    if (window.MutationObserver) new MutationObserver(function () {
      mark();
      if (cur && !document.body.contains(cur.card)) close(true);   // kartu dirender ulang (ganti bulan)
    }).observe(root, { childList: true, subtree: true });
  };

  /** Tutup pop-up yang sedang terbuka (mis. saat halaman membuka dropdown sendiri) */
  MH.peek.close = function () { cancelOpen(); close(); };

  /* Global: Esc, klik di luar, gulir/resize */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !cur) return;
    var card = cur.card;
    close();
    if (card && document.body.contains(card)) card.focus({ preventScroll: true });
  });
  document.addEventListener('pointerdown', function (e) {
    if (!cur || cur.mode === 'press') return;
    if (cur.pop.contains(e.target) || cur.card.contains(e.target)) return;
    close();
  });
  window.addEventListener('scroll', function () { if (cur && cur.mode !== 'focus') close(); }, { passive: true });
  window.addEventListener('resize', function () { if (cur) place(cur.card, cur.pop); });
})();
