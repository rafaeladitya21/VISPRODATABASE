/* =========================================================
   Login — teks bergelombang, fallback logo, tombol Google
   ========================================================= */
(function () {
  'use strict';

  /* 1. Teks per huruf: <el data-split data-start="ms" data-stagger="ms">
        Anak [data-line] dianimasikan berurutan (baris 1 → baris 2). */
  function splitText(el) {
    var start = Number(el.dataset.start) || 0;
    var stagger = Number(el.dataset.stagger) || 40;
    var lines = el.querySelectorAll('[data-line]');
    var targets = lines.length ? Array.prototype.slice.call(lines) : [el];
    var index = 0;

    targets.forEach(function (target) {
      var words = target.textContent.trim().split(/\s+/);
      target.textContent = '';
      words.forEach(function (word, w) {
        var wordEl = document.createElement('span');
        wordEl.className = 'split__word';
        wordEl.setAttribute('aria-hidden', 'true');
        Array.from(word).forEach(function (ch) {
          var chEl = document.createElement('span');
          chEl.className = 'split__char';
          chEl.textContent = ch;
          chEl.style.setProperty('--d', start + index * stagger + 'ms');
          wordEl.appendChild(chEl);
          index++;
        });
        target.appendChild(wordEl);
        if (w < words.length - 1) target.appendChild(document.createTextNode(' '));
      });
    });
    el.classList.add('is-split');
  }

  /* 2. Logo: tampilkan wordmark teks bila PNG gagal dimuat */
  function initLogo() {
    var img = document.querySelector('.login__logo');
    var fallback = document.querySelector('.login__wordmark');
    if (!img || !fallback) return;
    function useFallback() { img.hidden = true; fallback.hidden = false; }
    if (img.complete && img.naturalWidth === 0) useFallback();
    else img.addEventListener('error', useFallback, { once: true });
  }

  /* 3. Tombol "Masuk dengan Google" (satu-satunya cara masuk) → api/google.php */
  function initGoogle() {
    var btn = document.getElementById('btn-google');
    if (!btn) return;
    btn.addEventListener('click', function () {
      btn.classList.add('is-loading');
      btn.setAttribute('aria-busy', 'true');
      btn.querySelector('.btn__label').textContent = 'Membuka Google…';
    });
    // Kembali via tombol Back (bfcache) → pulihkan tombol
    window.addEventListener('pageshow', function () {
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-busy');
      btn.querySelector('.btn__label').textContent = 'Masuk dengan Google';
    });
  }

  document.querySelectorAll('[data-split]').forEach(splitText);
  initLogo();
  initGoogle();
})();
