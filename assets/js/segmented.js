/* =========================================================
   Segmented control "Liquid Glass" (gaya iOS 26) — pasangan assets/css/segmented.css.
   Dimuat di setiap halaman (includes/layout.php); otomatis terpasang ke semua .seg, termasuk yang
   dibuat belakangan oleh JavaScript. Skrip halaman tidak perlu tahu komponen ini.

   - Tab aktif dibaca dari markup yang SUDAH ADA (tidak mengubah logika filter):
     .is-active / radio :checked lebih dulu, lalu aria-selected · aria-pressed · aria-checked · aria-current.
     Item aktif diberi atribut data-seg-on (untuk warna teks & badge).
   - Indikator kaca meluncur (translateX + width) 400ms spring; selama bergerak sedikit memanjang ke arah
     gerak (scaleX 1.1) + motion blur 1.5px, lalu kembali normal. Ditekan → mengecil 0.96 lalu memantul.
   - Load awal & resize: langsung pas tanpa animasi. Tab yang bisa di-scroll (HP): auto-scroll ke tab aktif.
   - Mengikuti kursor: tunjuk tab lain → lensa meluncur ke sana (.seg.is-peek), keluar → kembali ke tab aktif.
   - Konten di bawah tab (data-tabs-content="#a, #b", atau aria-controls) fade + geser 6px saat ganti tab.
   - prefers-reduced-motion: tanpa animasi.
   ========================================================= */
(function () {
  'use strict';
  if (!window.MutationObserver) return;
  var SEL = '.seg';
  var ITEM = '.seg__btn, .seg__opt';
  var DUR = 400;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var states = new WeakMap();

  function items(c) {
    return Array.prototype.filter.call(c.children, function (el) { return el.matches && el.matches(ITEM); });
  }
  function strongActive(el) {
    if (el.classList.contains('is-active')) return true;
    var r = el.querySelector && el.querySelector('input[type="radio"], input[type="checkbox"]');
    return !!(r && r.checked);
  }
  function ariaActive(el) {
    return el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' ||
      el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-current') === 'page';
  }
  function activeIndex(list) {
    var i;
    for (i = 0; i < list.length; i++) if (strongActive(list[i])) return i;
    for (i = 0; i < list.length; i++) if (ariaActive(list[i])) return i;
    return -1;
  }

  /* ---------- Posisi indikator ---------- */
  function place(c, animate) {
    var st = states.get(c);
    if (!st) return;
    var list = items(c), i = activeIndex(list);
    // Mengikuti kursor: lensa pindah ke tab yang ditunjuk (pratinjau), tab aktif tidak berubah
    var hv = st.hover !== null && list[st.hover] ? st.hover : -1;
    var el = list[hv >= 0 ? hv : i];
    c.classList.toggle('is-peek', hv >= 0 && hv !== i);
    list.forEach(function (it, k) {
      if (k === i) { if (!it.hasAttribute('data-seg-on')) it.setAttribute('data-seg-on', ''); }
      else if (it.hasAttribute('data-seg-on')) it.removeAttribute('data-seg-on');
    });
    var ind = st.ind;
    if (!el || !c.offsetWidth) {
      ind.style.opacity = '0';
      st.index = i; st.x = null;
      return;
    }
    // .seg__opt: kotak yang terlihat adalah <span> di dalam label
    var box = el.classList.contains('seg__opt') && el.querySelector('span') ? el.querySelector('span') : el;
    var x = el.offsetLeft + (box === el ? 0 : box.offsetLeft), y = el.offsetTop + (box === el ? 0 : box.offsetTop);
    var w = box.offsetWidth, h = box.offsetHeight;
    // Muncul pertama kali (sebelumnya tidak ada yang aktif) → langsung di tempat, hanya fade
    var anim = animate && !reduce.matches && st.ready && st.x !== null;
    c.classList.toggle('seg--anim', anim);
    var changed = st.index !== -1 && i !== st.index;
    if (anim && changed) st.changedAt = Date.now();
    if (anim && Math.abs(x - st.x) > 1) liquid(st, x > st.x ? 1 : -1);
    ind.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    ind.style.width = w + 'px';
    ind.style.height = h + 'px';
    ind.style.opacity = '1';
    st.index = i; st.x = x;
    if (!st.ready) {
      // Load awal: tanpa animasi; transisi aktif setelah frame berikutnya
      scrollIntoView(c, el, false);
      requestAnimationFrame(function () { requestAnimationFrame(function () { st.ready = true; }); });
    }
    if (changed && animate) { scrollIntoView(c, el, true); fadeContent(c, el); }
  }

  /* Efek cairan: memanjang ke arah gerak + motion blur, lalu kembali normal */
  function liquid(st, dir) {
    var g = st.glass;
    if (!g.animate) return;
    if (st.anim) st.anim.cancel();
    g.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
    st.anim = g.animate([
      { transform: 'scaleX(1)', filter: 'blur(0px)' },
      { transform: 'scaleX(1.1)', filter: 'blur(1.5px)', offset: 0.4 },
      { transform: 'scaleX(1)', filter: 'blur(0px)' }
    ], { duration: DUR, easing: 'cubic-bezier(.3, .7, .4, 1)' });
  }

  /* Tab yang bisa di-scroll horizontal (HP): geser halus supaya tab aktif terlihat di tengah */
  function scrollIntoView(c, el, smooth) {
    if (c.scrollWidth <= c.clientWidth + 1) return;
    var left = el.offsetLeft - (c.clientWidth - el.offsetWidth) / 2;
    left = Math.max(0, Math.min(left, c.scrollWidth - c.clientWidth));
    if (!smooth || reduce.matches) { c.style.scrollBehavior = 'auto'; c.scrollLeft = left; c.style.scrollBehavior = ''; return; }
    try { c.scrollTo({ left: left, behavior: 'smooth' }); } catch (e) { c.scrollLeft = left; }
  }

  /* ---------- Konten di bawah tab: fade + geser 6px ---------- */
  function targets(c, el) {
    var out = [];
    var sel = c.getAttribute('data-tabs-content');
    if (sel) { try { out = Array.prototype.slice.call(document.querySelectorAll(sel)); } catch (e) { out = []; } }
    var ctl = el.getAttribute('aria-controls');
    if (ctl) ctl.split(/\s+/).forEach(function (id) { var t = document.getElementById(id); if (t && out.indexOf(t) < 0) out.push(t); });
    return out;
  }
  function replay(t) {
    if (t.hidden || reduce.matches) return;
    t.classList.remove('seg-fade');
    void t.offsetWidth;          // reflow → animasi bisa diulang
    t.classList.add('seg-fade');
  }
  function fadeContent(c, el) {
    if (reduce.matches) return;
    targets(c, el).forEach(function (t) {
      replay(t);
      // Konten yang dimuat async (API) → ulangi sekali saat isinya benar-benar berganti (maks. 1,5 detik)
      if (t._segFadeObs) t._segFadeObs.disconnect();
      var done = false, obs = new MutationObserver(function () {
        if (done) return;
        done = true; obs.disconnect();
        requestAnimationFrame(function () { replay(t); });
      });
      obs.observe(t, { childList: true });
      t._segFadeObs = obs;
      setTimeout(function () { obs.disconnect(); }, 1500);
    });
  }

  /* ---------- Pasang ke satu kontainer ---------- */
  function init(c) {
    if (states.has(c) || !items(c).length) return;
    var ind = document.createElement('span');
    ind.className = 'seg__ind';
    ind.setAttribute('aria-hidden', 'true');
    var glass = document.createElement('i');
    ind.appendChild(glass);
    c.insertBefore(ind, c.firstChild);
    var st = { ind: ind, glass: glass, index: -1, x: null, ready: false, raf: 0, anim: null, changedAt: 0, hover: null };
    states.set(c, st);
    var schedule = function (animate) {
      cancelAnimationFrame(st.raf);
      st.raf = requestAnimationFrame(function () { place(c, animate); });
    };
    // Perubahan tab aktif (class/aria) atau isi ulang (angka badge, render ulang) → geser
    new MutationObserver(function (muts) {
      for (var k = 0; k < muts.length; k++) {
        var m = muts[k];
        if (m.type === 'attributes' && (m.target === c || ind.contains(m.target))) continue;   // class milik komponen ini sendiri
        if (m.type === 'childList' && m.target === c && Array.prototype.every.call(m.addedNodes, function (n) { return n === ind; }) && !m.removedNodes.length) continue;
        if (m.type === 'childList' && m.target === c && !c.contains(ind)) c.insertBefore(ind, c.firstChild);   // innerHTML menghapus indikator
        schedule(true);
        return;
      }
    }).observe(c, { attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-pressed', 'aria-checked', 'aria-current'], subtree: true, childList: true, characterData: true });
    c.addEventListener('change', function () { schedule(true); });

    // Ditekan: indikator mengecil (scale 0.96) lalu memantul kembali saat dilepas
    var release = function () { c.classList.remove('is-pressing'); };
    c.addEventListener('pointerdown', function (e) {
      if (e.button || reduce.matches || !e.target.closest(ITEM)) return;
      c.classList.add('is-pressing');
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { c.addEventListener(t, release); });

    // Lensa mengikuti kursor (mouse/pena): tunjuk tab → lensa meluncur ke sana; keluar → kembali ke tab aktif
    var leaveT = 0;
    c.addEventListener('pointerover', function (e) {
      if (e.pointerType === 'touch') return;
      var it = e.target.closest(ITEM);
      if (!it || it.parentNode !== c) return;
      var k = items(c).indexOf(it);
      clearTimeout(leaveT);
      if (k === st.hover) return;
      st.hover = k; schedule(true);
    });
    c.addEventListener('pointerleave', function () {
      clearTimeout(leaveT);
      leaveT = setTimeout(function () { if (st.hover === null) return; st.hover = null; schedule(true); }, 60);
    });

    // Resize (jendela, font selesai dimuat, panel yang tadinya tersembunyi tampil) → pas lagi tanpa animasi
    // (Lebar berubah karena teks aktif jadi semibold di tengah animasi → tetap animasi, jangan dipotong.)
    if (window.ResizeObserver) new ResizeObserver(function () {
      schedule(Date.now() - st.changedAt < DUR);
    }).observe(c);
    place(c, false);
    c.classList.add('seg--ready');
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches(SEL)) init(root);
    Array.prototype.forEach.call(root.querySelectorAll(SEL), init);
  }
  function refreshAll() {
    Array.prototype.forEach.call(document.querySelectorAll('.seg--ready'), function (c) { place(c, false); });
  }

  function start() {
    scan(document.body);
    // Tab yang dibuat belakangan oleh JavaScript (mis. dialog, panel detail, render ulang)
    new MutationObserver(function (muts) {
      muts.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, scan); });
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', refreshAll);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refreshAll);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
