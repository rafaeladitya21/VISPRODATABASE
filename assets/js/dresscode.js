/* =========================================================
   Dress Code Crew — pilihan bergambar menggantikan input teks (transaksi.php → #f-dress).
   Pasang otomatis ke <input type="hidden" data-dresscode> + <div class="dc" data-dc-for="id">.
   Nilai disimpan sebagai teks yang mudah dibaca (kolom transactions.dress_code, tampil di SPK & Jadwal crew):
     mode custom → "Kemeja Putih + Celana Hitam"   ·   mode bebas → "Bebas Mbois Berkelas"
   MH.dressCode.parse(teks) → { mode: 'custom'|'bebas', kemeja, celana } (null bila teks lama tidak dikenali)
   MH.dressCode.format(obj) → teks.
   Teks lama yang tidak dikenali tetap tersimpan apa adanya sampai pengguna memilih ulang.
   ========================================================= */
(function () {
  'use strict';

  var IMG = 'assets/img/dresscode/';
  var KEMEJA = [['hitam', 'Hitam', '#1B1B1B'], ['putih', 'Putih', '#FFFFFF'], ['biru', 'Biru', '#2F5D9A'], ['coklat', 'Coklat', '#7A5134'], ['hijau', 'Hijau', '#3F6B47']];
  var CELANA = [['hitam', 'Hitam', '#1B1B1B'], ['abu', 'Abu-abu', '#8A8C8F'], ['putih', 'Putih', '#FFFFFF'], ['krem', 'Krem', '#E3D5B8']];
  var LIGHT = { putih: 1, krem: 1 };
  var BEBAS = 'Bebas Mbois Berkelas';
  var DEF = { mode: 'custom', kemeja: 'putih', celana: 'hitam' };
  var dValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

  function lab(list, k) { for (var i = 0; i < list.length; i++) if (list[i][0] === k) return list[i][1]; return ''; }
  function key(list, s) {
    s = String(s || '').trim().toLowerCase();
    for (var i = 0; i < list.length; i++) if (list[i][0] === s || list[i][1].toLowerCase() === s) return list[i][0];
    return null;
  }
  function parse(t) {
    t = String(t || '').trim();
    if (!t) return null;
    if (t.toLowerCase() === BEBAS.toLowerCase()) return { mode: 'bebas', kemeja: DEF.kemeja, celana: DEF.celana };
    var x = /^kemeja\s+(.+?)\s*\+\s*celana\s+(.+)$/i.exec(t);
    if (!x) return null;
    var k = key(KEMEJA, x[1]), c = key(CELANA, x[2]);
    return k && c ? { mode: 'custom', kemeja: k, celana: c } : null;
  }
  function format(v) { return v.mode === 'bebas' ? BEBAS : 'Kemeja ' + lab(KEMEJA, v.kemeja) + ' + Celana ' + lab(CELANA, v.celana); }

  window.MH = window.MH || {};
  MH.dressCode = { parse: parse, format: format };

  // Preload semua gambar supaya tidak berkedip saat berganti
  KEMEJA.forEach(function (k) { new Image().src = IMG + 'kemeja-' + k[0] + '.webp'; });
  CELANA.forEach(function (c) { new Image().src = IMG + 'celana-' + c[0] + '.webp'; });

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function swatches(group, list, name) {
    return '<div class="dc__group">' +
      '<p class="dc__gtitle">' + name + ' · <strong data-dc-cur="' + group + '"></strong></p>' +
      '<div class="dc__sw" role="radiogroup" aria-label="Warna ' + name.toLowerCase() + '" data-dc-group="' + group + '">' +
      list.map(function (c) {
        return '<button type="button" role="radio" class="dc__swatch' + (LIGHT[c[0]] ? ' is-light' : '') + '" data-v="' + c[0] + '" aria-label="' + name + ' ' + c[1] + '">' +
          '<i style="background:' + c[2] + '"></i><span>' + c[1] + '</span></button>';
      }).join('') + '</div></div>';
  }

  function mount(inp, box) {
    var st = { mode: DEF.mode, kemeja: DEF.kemeja, celana: DEF.celana }, legacy = '';
    box.innerHTML =
      '<div class="dc__modes" role="radiogroup" aria-label="Mode dress code" data-dc-group="mode">' +
        '<button type="button" role="radio" class="dc__chip" data-v="custom">Tentukan warna</button>' +
        '<button type="button" role="radio" class="dc__chip" data-v="bebas">' + BEBAS + '</button>' +
      '</div>' +
      '<div class="dc__body">' +
        '<div class="dc__preview">' +
          '<div class="dc__photos">' +
            '<img class="dc__img" data-dc-img="kemeja" width="180" height="180" alt="">' +
            '<img class="dc__img" data-dc-img="celana" width="180" height="180" alt="">' +
          '</div>' +
          '<div class="dc__free">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>' +
            '<strong>' + BEBAS + '</strong><small>Warna bebas, yang penting rapi dan keren</small>' +
          '</div>' +
        '</div>' +
        '<div class="dc__picks">' + swatches('kemeja', KEMEJA, 'Kemeja') + swatches('celana', CELANA, 'Celana panjang') + '</div>' +
      '</div>' +
      '<p class="dc__sum" aria-live="polite"></p>';

    var imgs = { kemeja: box.querySelector('[data-dc-img="kemeja"]'), celana: box.querySelector('[data-dc-img="celana"]') };

    function setImg(part, k) {
      var el = imgs[part], src = IMG + part + '-' + k + '.webp', alt = (part === 'kemeja' ? 'Kemeja ' : 'Celana ') + lab(part === 'kemeja' ? KEMEJA : CELANA, k);
      if (el.getAttribute('src') === src) return;
      if (!el.getAttribute('src')) { el.src = src; el.alt = alt; return; }
      el.classList.add('is-fade');
      setTimeout(function () { el.src = src; el.alt = alt; el.classList.remove('is-fade'); }, 150);
    }

    function render() {
      var has = !!dValue.get.call(inp).trim(), active = has && !legacy;   // active = nilai tersimpan dikenali
      box.classList.toggle('is-bebas', st.mode === 'bebas');
      box.querySelectorAll('[data-dc-group]').forEach(function (g) {
        var grp = g.dataset.dcGroup, cur = st[grp];
        var btns = g.querySelectorAll('[role="radio"]');
        btns.forEach(function (b) {
          var on = grp === 'mode' ? (active ? b.dataset.v === st.mode : b.dataset.v === 'custom')
                                  : active && b.dataset.v === cur;
          b.setAttribute('aria-checked', String(on));
          b.classList.toggle('is-on', on);
        });
        // roving tabindex: satu tombol per grup bisa di-Tab
        btns.forEach(function (b) { b.tabIndex = -1; });
        var focusB = g.querySelector('.is-on') || g.querySelector('[data-v="' + cur + '"]') || btns[0];
        focusB.tabIndex = 0;
      });
      box.querySelector('[data-dc-cur="kemeja"]').textContent = has && !legacy ? lab(KEMEJA, st.kemeja) : '—';
      box.querySelector('[data-dc-cur="celana"]').textContent = has && !legacy ? lab(CELANA, st.celana) : '—';
      setImg('kemeja', st.kemeja);
      setImg('celana', st.celana);
      box.querySelector('.dc__photos').classList.toggle('is-idle', !has || !!legacy);
      var sum = box.querySelector('.dc__sum');
      if (legacy) sum.innerHTML = 'Tersimpan (teks lama): <strong>' + esc(legacy) + '</strong> — pilih ulang untuk mengganti';
      else if (!has) sum.innerHTML = 'Belum dipilih — klik warna atau mode di atas';
      else sum.innerHTML = 'Terpilih: <strong>' + esc(format(st)) + '</strong>';
    }

    function fromValue() {
      var v = dValue.get.call(inp), p = parse(v);
      legacy = v.trim() && !p ? v.trim() : '';
      if (p) { st.mode = p.mode; if (p.mode === 'custom') { st.kemeja = p.kemeja; st.celana = p.celana; } }
      else { st.mode = DEF.mode; st.kemeja = DEF.kemeja; st.celana = DEF.celana; }
      render();
    }

    function commit() {
      legacy = '';
      dValue.set.call(inp, format(st));
      render();
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    }

    box.addEventListener('click', function (e) {
      var b = e.target.closest('[role="radio"]');
      if (!b || !box.contains(b)) return;
      st[b.closest('[data-dc-group]').dataset.dcGroup] = b.dataset.v;
      commit();
      b.focus();
    });
    box.addEventListener('keydown', function (e) {
      var b = e.target.closest('[role="radio"]');
      if (!b) return;
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      var g = b.closest('[data-dc-group]'), btns = Array.prototype.slice.call(g.querySelectorAll('[role="radio"]'));
      var n = btns[(btns.indexOf(b) + d + btns.length) % btns.length];
      n.click();
    });

    // fill() transaksi mengisi lewat .value → tampilan ikut berubah (tanpa memicu simpan)
    try {
      Object.defineProperty(inp, 'value', { configurable: true, get: function () { return dValue.get.call(this); },
        set: function (v) { dValue.set.call(this, v); fromValue(); } });
    } catch (e) {}
    fromValue();
  }

  function init() {
    document.querySelectorAll('input[data-dresscode]').forEach(function (inp) {
      var box = document.querySelector('[data-dc-for="' + inp.id + '"]');
      if (box && !inp._dc) { inp._dc = true; mount(inp, box); }
    });
  }
  init();
})();
