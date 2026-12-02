/* =========================================================
   Laporan Keuangan → Tabungan: sheet hitung-hitungan ala spreadsheet.
   Satu sheet = satu pos tabungan (target opsional). Sel langsung bisa diketik, tersimpan saat pindah sel.
   Enter / ↓ = baris berikutnya (baris terakhir → baris baru), ↑ = baris sebelumnya.
   Data: api/tabungan.php. Saldo berjalan & ringkasan dihitung di sini.
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc;
  var root = $('#tb');
  if (!root) return;
  var tabsEl = $('#tb-tabs'), body = $('#tb-body');
  var KEY = 'mh.tabungan.aktif';
  var FIELDS = ['tanggal', 'keterangan', 'setor', 'tarik', 'catatan'];
  var T = { sheets: [], aktif: +(localStorage.getItem(KEY) || 0), queue: {} };

  var rp = function (n) { return (n < 0 ? '− ' : '') + 'Rp ' + MH.num(Math.abs(n)); };
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function sheet() { return T.sheets.filter(function (s) { return s.id === T.aktif; })[0] || null; }
  function rowById(id) { var s = sheet(); return s ? s.rows.filter(function (r) { return r.id === id; })[0] : null; }
  function setAktif(id) { T.aktif = id; try { localStorage.setItem(KEY, String(id)); } catch (e) {} }

  /* ---------------- Data ---------------- */
  function load() {
    MH.api('api/tabungan.php', { timeout: 20000 }).then(function (d) {
      T.sheets = d.sheets;
      T.sheets.forEach(function (s) { s.rincian.forEach(function (b) { if (!b.id) b.id = newId(); }); });
      if (!sheet() && T.sheets.length) setAktif(T.sheets[0].id);
      render();
    }, function (err) {
      body.setAttribute('aria-busy', 'false');
      body.innerHTML = '<div class="tb-empty" role="alert"><p>Tabungan gagal dimuat</p><small>' + esc(err.message) +
        '</small><button class="btn btn--secondary" type="button" data-tb-retry>' + MH.icon('retry') + 'Coba lagi</button></div>';
    });
  }

  /* ---------------- Hitungan ---------------- */
  function hitung(s) {
    var saldo = 0, setor = 0, tarik = 0, saldos = [];
    s.rows.forEach(function (r) { setor += r.setor; tarik += r.tarik; saldo += r.setor - r.tarik; saldos.push(saldo); });
    return { saldo: saldo, setor: setor, tarik: tarik, saldos: saldos };
  }
  /** Sisa bulan dari hari ini sampai tanggal target (dibulatkan ke atas, minimal 1) */
  function sisaBulan(tgl) {
    var n = new Date(), t = new Date(tgl + 'T00:00:00');
    if (t <= n) return 0;
    var m = (t.getFullYear() - n.getFullYear()) * 12 + (t.getMonth() - n.getMonth());
    if (t.getDate() > n.getDate()) m++;
    return Math.max(1, m);
  }

  /* ---------------- Render ---------------- */
  function render() {
    body.setAttribute('aria-busy', 'false');
    Tabs();
    var s = sheet();
    if (!s) {
      body.innerHTML = '<div class="tb-empty">' + MH.icon('doc') + '<p>Belum ada sheet tabungan</p>' +
        '<small>Contoh: Dana Darurat, Beli Kamera Baru, THR Crew, Upgrade Drone. Tiap sheet punya target dan saldonya sendiri.</small>' +
        '<button class="btn btn--primary" type="button" data-tb-new>' + MH.icon('plus') + 'Buat sheet pertama</button></div>';
      return;
    }
    body.innerHTML =
      '<div class="tb-set">' +
        '<label class="field"><span class="field__label">Nama sheet</span>' +
          '<input class="input" data-s="nama" maxlength="80" value="' + esc(s.nama) + '" data-lpignore="true"></label>' +
        '<button class="btn btn--secondary tb-set__del" type="button" data-tb-delsheet>' + MH.icon('trash') + 'Hapus sheet</button>' +
      '</div>' +
      '<div class="tb-sec"><h3 class="tb-sec__title">Rincian Kebutuhan</h3>' +
        '<button class="btn btn--secondary" type="button" data-rc-addblok>' + MH.icon('plus') + 'Tambah tabel rincian</button></div>' +
      '<div class="rc-grid" id="rc-grid"></div>';
    // Catatan Setor & Tarik (+ ringkasan saldo) disembunyikan dulu — kode & data tetap ada (barisHtml, Hitung, api baris)
    $$('#tb-rows .tb-money').forEach(MH.moneyInput);
    Rincian();
    Hitung();
  }

  /* ---------------- Rincian kebutuhan (judul hitam · kebutuhan | nominal · TOTAL) ---------------- */
  function itemBaru() { return { nama: '', qty: 1, harga: 0, nominal: 0, daftar: [], link: null }; }
  function newId() { return (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 20); }

  /* ---- Link antar sheet: harga satuan = total sheet lain (atau satu tabelnya), ikut berubah otomatis ---- */
  var I_LINK = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>';
  var PICK = null;   // baris yang panel "ambil dari sheet lain"-nya terbuka: "sheet-blok-baris"
  var CYC = false;   // ditandai saat hitungan menemukan link berputar (A → B → A)
  function sheetById(id) { return T.sheets.filter(function (s) { return s.id === id; })[0] || null; }
  function blokById(s, id) { return s.rincian.filter(function (b) { return b.id === id; })[0] || null; }
  /** Total satu tabel; item ber-link dihitung dari sumbernya. tulis=true → harga/nominal item ikut diperbarui */
  function nilaiTabel(s, b, stack, tulis) {
    var key = s.id + ':' + b.id;
    if (stack[key]) { CYC = true; return 0; }
    stack[key] = 1;
    var tot = 0;
    b.items.forEach(function (it) {
      var h = it.harga;
      if (it.link) {
        var v = nilaiLink(it.link, stack, tulis);
        if (v !== null) h = v;
        if (tulis) { it.harga = h; it.nominal = it.qty * h; }
      }
      tot += it.qty * h;
    });
    delete stack[key];
    return tot;
  }
  /** Nilai sumber link; null = sheet/tabel sumber sudah dihapus */
  function nilaiLink(l, stack, tulis) {
    var s = sheetById(l.s);
    if (!s) return null;
    if (l.t) { var b = blokById(s, l.t); return b ? nilaiTabel(s, b, stack, tulis) : null; }
    return s.rincian.reduce(function (a, b) { return a + nilaiTabel(s, b, stack, tulis); }, 0);
  }
  function hitungLink() {
    CYC = false;
    T.sheets.forEach(function (s) { s.rincian.forEach(function (b) { nilaiTabel(s, b, {}, true); }); });
  }
  function namaLink(l) {
    var s = sheetById(l.s);
    if (!s) return null;
    if (!l.t) return s.nama;
    var b = blokById(s, l.t);
    return b ? s.nama + ' › ' + (b.judul || 'Tabel') : null;
  }
  /** Apakah memasang link ini pada item (di tabel b sheet s) membuat hitungan berputar? */
  function berputar(s, b, it, l) {
    var lama = it.link;
    it.link = l; CYC = false;
    nilaiTabel(s, b, {}, false);
    var hasil = CYC;
    it.link = lama; CYC = false;
    return hasil;
  }
  function pickHtml(s, b, it, ii) {
    var aktif = function (sid, tid) { return it.link && it.link.s === sid && (it.link.t || '') === tid; };
    var opsi = function (sid, tid, label, nilai, utama) {
      var l = { s: sid, t: tid }, putar = berputar(s, b, it, l), on = aktif(sid, tid);
      return '<button class="rc__opt' + (utama ? ' is-main' : '') + (on ? ' is-on' : '') + '" type="button" data-rc-setlink data-ls="' + sid + '" data-lt="' + tid + '"' +
        (putar ? ' disabled title="Tidak bisa: sheet ini sudah mengambil angka dari baris ini (berputar)"' : '') + ' aria-pressed="' + on + '">' +
        '<span>' + esc(label) + '</span><b class="num">' + (putar ? 'berputar' : rp(nilai)) + '</b></button>';
    };
    var grup = T.sheets.map(function (x) {
      var semua = x.rincian.reduce(function (a, bb) { return a + nilaiTabel(x, bb, {}, false); }, 0);
      CYC = false;
      var tabel = x.rincian.filter(function (bb) { return !(x === s && bb === b); }).map(function (bb) {
        var v = nilaiTabel(x, bb, {}, false); CYC = false;
        return opsi(x.id, bb.id, bb.judul || 'Tabel tanpa judul', v, false);
      }).join('');
      var isiSheet = (x === s ? '' : opsi(x.id, '', 'Total seluruh sheet', semua, true)) + tabel;
      if (!isiSheet) return '';
      return '<div class="rc__grp"><p class="rc__grp-name">' + esc(x.nama) + (x === s ? ' <em>(sheet ini)</em>' : '') + '</p>' + isiSheet + '</div>';
    }).join('');
    var nm = it.link ? namaLink(it.link) : null;
    return '<div class="rc__list rc__pick" data-pick="' + ii + '">' +
      '<p class="rc__list-head">' + I_LINK + 'Ambil harga satuan dari sheet lain <span>angkanya ikut berubah otomatis</span></p>' +
      (grup ? '<div class="rc__opts">' + grup + '</div>' : '<p class="rc__none">Belum ada sheet atau tabel lain. Buat dulu lewat “Sheet baru”.</p>') +
      (it.link ? '<div class="rc__pick-foot">' +
        (nm ? '<button class="rc__pbtn" type="button" data-rc-goto="' + it.link.s + '">Buka sheet ' + esc(sheetById(it.link.s).nama) + ' →</button>' : '') +
        '<button class="rc__pbtn" type="button" data-rc-unlink>' + MH.icon('x') + 'Putuskan link (isi manual)</button></div>' : '') +
    '</div>';
  }
  /* Daftar nama per baris (mis. Hampers Karyawan qty 3 → untuk siapa saja). Slot = max(qty, jumlah nama). */
  var OPEN = {};   // baris yang daftarnya sedang dibuka: "sheet-blok-baris"
  var I_USERS = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/></svg>';
  function openKey(bi, ii) { return T.aktif + '-' + bi + '-' + ii; }
  function slotDaftar(it) { return Math.max(it.qty || 0, (it.daftar || []).length); }
  function terisi(it) { return (it.daftar || []).filter(function (n) { return String(n).trim(); }).length; }
  function whoLabel(it) { return terisi(it) + '/' + slotDaftar(it); }
  function daftarHtml(it, ii) {
    var n = slotDaftar(it), d = it.daftar || [], html = '';
    for (var k = 0; k < n; k++) {
      html += '<div class="rc__orang"><span class="num">' + (k + 1) + '</span>' +
        '<input data-rc="orang" data-k="' + k + '" maxlength="80" value="' + esc(d[k] || '') + '" placeholder="Nama penerima ' + (k + 1) + '" aria-label="Nama penerima ' + (k + 1) + '" data-lpignore="true">' +
        '<button class="rc__del" type="button" data-rc-delorang="' + k + '" title="Hapus nama" aria-label="Hapus nama ' + (k + 1) + '">' + MH.icon('x') + '</button></div>';
    }
    return '<div class="rc__list" data-list="' + ii + '">' +
      '<p class="rc__list-head">' + I_USERS + 'Untuk siapa saja? <span>' + terisi(it) + ' dari ' + n + ' nama terisi</span></p>' +
      '<div class="rc__chips">' + html +
        '<button class="rc__chip-add" type="button" data-rc-addorang>' + MH.icon('plus') + 'Tambah nama</button></div></div>';
  }
  /** Sel harga satuan: biasa (bisa diketik + tombol link) atau ber-link (angka dari sheet lain, klik = atur link) */
  function hargaHtml(it, ii, pilih) {
    if (it.link) {
      var nm = namaLink(it.link);
      return '<button class="rc__money is-link' + (nm ? '' : ' is-broken') + '" type="button" data-rc-link aria-expanded="' + pilih + '" title="' +
        (nm ? 'Diambil dari ' + esc(nm) + ' — klik untuk ganti' : 'Sumber link sudah dihapus — klik untuk ganti') + '">' +
        '<small>' + I_LINK + '<span data-rc-src>' + esc(nm || 'Sumber dihapus') + '</span></small>' +
        '<b class="num" data-rc-harga>' + rp(it.harga) + '</b></button>';
    }
    return '<label class="rc__money"><button class="rc__lnk" type="button" data-rc-link aria-expanded="' + pilih + '" title="Ambil dari sheet lain (link)" aria-label="Ambil harga baris ' + (ii + 1) + ' dari sheet lain">' + I_LINK + '</button>' +
      '<span aria-hidden="true">Rp</span><input class="rc__nom num" data-rc="harga" maxlength="19" placeholder="0" value="' +
      (it.harga ? MH.num(it.harga) : '') + '" aria-label="Harga satuan baris ' + (ii + 1) + '" data-lpignore="true"></label>';
  }
  function totalBlok(b) { return b.items.reduce(function (a, it) { return a + (it.nominal || 0); }, 0); }
  function labelTotal(judul) {
    var j = String(judul || '').replace(/^\s*\d+\s*[.)]\s*/, '').trim();   // "4. BIAYA X" → "BIAYA X"
    return 'TOTAL' + (j ? ' ' + j : '');
  }
  function Rincian() {
    var s = sheet(), grid = $('#rc-grid');
    if (!s || !grid) return;
    hitungLink();
    if (!s.rincian.length) {
      grid.innerHTML = '<p class="rc-empty">Belum ada tabel rincian. Contoh: “1. Biaya Transportasi &amp; Akomodasi” berisi BBM, E-Toll, Penginapan, … lengkap dengan totalnya.</p>';
      return;
    }
    grid.innerHTML = s.rincian.map(function (b, bi) {
      return '<div class="rc" data-b="' + bi + '">' +
        '<div class="rc__head"><input class="rc__judul" data-rc="judul" maxlength="120" value="' + esc(b.judul) + '" placeholder="JUDUL TABEL" aria-label="Judul tabel rincian" data-lpignore="true">' +
          '<button class="rc__x" type="button" data-rc-delblok title="Hapus tabel" aria-label="Hapus tabel ' + esc(b.judul) + '">' + MH.icon('trash') + '</button></div>' +
        '<div class="rc__cols" aria-hidden="true"><span>Kebutuhan</span><span>Qty</span><span>Harga satuan</span><span>Total</span></div>' +
        b.items.map(function (it, ii) {
          var buka = !!OPEN[openKey(bi, ii)], pilih = PICK === openKey(bi, ii);
          return '<div class="rc__row' + (buka ? ' is-open' : '') + (pilih ? ' is-picking' : '') + '" data-i="' + ii + '">' +
            '<div class="rc__cell"><input class="rc__nama" data-rc="nama" maxlength="120" value="' + esc(it.nama) + '"' +
              (ii === 0 ? ' placeholder="Tulis kebutuhan…"' : '') + ' aria-label="Kebutuhan baris ' + (ii + 1) + '" data-lpignore="true">' +
              '<button class="rc__who' + (terisi(it) ? ' has' : '') + '" type="button" data-rc-toggle aria-expanded="' + buka + '" title="Untuk siapa saja? (daftar nama)">' +
                I_USERS + '<span data-rc-who>' + whoLabel(it) + '</span></button>' +
              '<button class="rc__del" type="button" data-rc-delrow title="Hapus baris" aria-label="Hapus baris ' + (ii + 1) + '">' + MH.icon('x') + '</button></div>' +
            '<input class="rc__qty num" data-rc="qty" maxlength="7" inputmode="numeric" value="' + it.qty + '" aria-label="Qty baris ' + (ii + 1) + '" data-lpignore="true">' +
            hargaHtml(it, ii, pilih) +
            '<span class="rc__sub num" data-rc-sub>' + rp(it.nominal) + '</span>' +
          '</div>' + (buka ? daftarHtml(it, ii) : '') + (pilih ? pickHtml(s, b, it, ii) : '');
        }).join('') +
        '<button class="rc__add" type="button" data-rc-addrow>' + MH.icon('plus') + 'Tambah baris</button>' +
        '<div class="rc__total"><span data-rc-label title="' + esc(labelTotal(b.judul)) + '">' + esc(labelTotal(b.judul)) + '</span><strong class="num" data-rc-total>' + rp(totalBlok(b)) + '</strong></div>' +
      '</div>';
    }).join('') + (s.rincian.length > 1
      ? '<div class="rc-grand"><span>Total semua rincian</span><strong class="num" id="rc-grand">' + rp(s.rincian.reduce(function (a, b) { return a + totalBlok(b); }, 0)) + '</strong></div>'
      : '');
    $$('.rc__nom', grid).forEach(MH.moneyInput);
    rcTotals();
  }
  function rcTotals() {
    var s = sheet();
    hitungLink();
    $$('#rc-grid .rc').forEach(function (el) {
      var b = s.rincian[+el.getAttribute('data-b')];
      $$('.rc__row', el).forEach(function (row) {
        var it = b.items[+row.getAttribute('data-i')], sub = $('[data-rc-sub]', row), hl = $('[data-rc-harga]', row);
        if (hl) hl.textContent = rp(it.harga);
        $('[data-rc-who]', row).textContent = whoLabel(it);
        $('.rc__who', row).classList.toggle('has', terisi(it) > 0);
        sub.textContent = rp(it.nominal);
        sub.classList.toggle('is-zero', !it.nominal);
      });
      $$('.rc__list[data-list]', el).forEach(function (list) {
        var it = b.items[+list.getAttribute('data-list')];
        $('.rc__list-head span', list).textContent = terisi(it) + ' dari ' + slotDaftar(it) + ' nama terisi';
      });
      $('[data-rc-total]', el).textContent = rp(totalBlok(b));
      $('[data-rc-label]', el).textContent = labelTotal(b.judul);
    });
    var g = $('#rc-grand');
    if (g) g.textContent = rp(s.rincian.reduce(function (a, b) { return a + totalBlok(b); }, 0));
  }
  var rcTimer = null;
  function rcSimpan(segera) {
    var s = sheet();
    if (!s) return;
    clearTimeout(rcTimer);
    // Berurutan per halaman: tiap simpan memakai versi hasil simpan sebelumnya (cek bentrok di server)
    var kirim = function () {
      T.rcChain = (T.rcChain || Promise.resolve()).then(function () {
        if (s.konflik) return;
        return MH.api('api/tabungan.php', { method: 'PUT', body: { aksi: 'rincian', id: s.id, ver: s.ver, rincian: s.rincian }, timeout: 20000 })
          .then(function (d) { s.ver = d.ver; }, function (err) {
            if (err.status === 409) {
              s.konflik = true;
              body.insertAdjacentHTML('afterbegin', '<div class="lk-warn" role="alert">' + MH.icon('warn') +
                '<p>' + esc(err.message) + '</p><button class="btn btn--secondary" type="button" data-tb-reload>Muat ulang</button></div>');
            } else MH.toast('Rincian belum tersimpan: ' + err.message);
          });
      });
    };
    if (segera) kirim(); else rcTimer = setTimeout(kirim, 600);
  }
  function rcFokus(bi, ii, f) {
    var row = '#rc-grid .rc[data-b="' + bi + '"] .rc__row[data-i="' + ii + '"] ';
    var el = $(row + '[data-rc="' + (f || 'nama') + '"]') || $(row + '[data-rc="qty"]');   // harga ber-link tidak bisa diketik
    if (el) { el.focus(); el.select(); }
  }

  function Tabs() {
    tabsEl.innerHTML = T.sheets.map(function (s) {
      var on = s.id === T.aktif;
      return '<button class="tb-tab' + (on ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + on + '" data-tb-tab="' + s.id + '">' +
        esc(s.nama) + '</button>';
    }).join('') + '<button class="tb-tab tb-tab--new" type="button" data-tb-new>' + MH.icon('plus') + 'Sheet baru</button>';
  }

  function barisHtml(r, i) {
    var money = function (f) {
      return '<td><input class="tb-in tb-money num" data-f="' + f + '" placeholder="0" maxlength="19" value="' +
        (r[f] ? MH.num(r[f]) : '') + '" aria-label="' + (f === 'setor' ? 'Setor' : 'Tarik') + ' baris ' + (i + 1) + '" data-lpignore="true"></td>';
    };
    return '<tr data-id="' + r.id + '">' +
      '<td class="tb-no num">' + (i + 1) + '</td>' +
      '<td><input class="input tb-date" type="date" data-f="tanggal" min="2000-01-01" max="2100-12-31" value="' + esc(r.tanggal) + '" aria-label="Tanggal baris ' + (i + 1) + '"></td>' +
      '<td><input class="tb-in" data-f="keterangan" maxlength="255" placeholder="Mis. Sisihkan 10% profit" value="' + esc(r.keterangan) + '" aria-label="Keterangan baris ' + (i + 1) + '" data-lpignore="true"></td>' +
      money('setor') + money('tarik') +
      '<td class="r num tb-saldo">' + rp(0) + '</td>' +
      '<td><input class="tb-in" data-f="catatan" maxlength="255" value="' + esc(r.catatan) + '" aria-label="Catatan baris ' + (i + 1) + '" data-lpignore="true"></td>' +
      '<td class="lk-aksi"><button class="btn-icon" type="button" data-tb-delrow aria-label="Hapus baris ' + (i + 1) + '" title="Hapus baris">' + MH.icon('trash') + '</button></td>' +
    '</tr>';
  }

  /** Hitung ulang saldo berjalan + ringkasan tanpa menggambar ulang sel (fokus ketikan tetap) */
  function Hitung() {
    var s = sheet();
    if (!s || !$('#tb-sum')) return;
    var H = hitung(s);
    $$('#tb-rows tr').forEach(function (tr, i) {
      var c = $('.tb-saldo', tr);
      c.textContent = rp(H.saldos[i] || 0);
      c.classList.toggle('is-neg', (H.saldos[i] || 0) < 0);
    });
    $('#tb-foot').innerHTML = s.rows.length
      ? '<tr><td></td><td colspan="2">Total · ' + s.rows.length + ' baris</td><td class="r num">' + rp(H.setor) + '</td>' +
        '<td class="r num">' + rp(H.tarik) + '</td><td class="r num">' + rp(H.saldo) + '</td><td colspan="2"></td></tr>'
      : '<tr><td colspan="8" class="tb-none">Belum ada baris. Klik “Tambah baris” lalu isi setoran pertama.</td></tr>';

    var kartu = function (label, val, sub, cls) {
      return '<div class="tb-kpi' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span><strong class="num">' + val + '</strong>' +
        (sub ? '<small>' + sub + '</small>' : '') + '</div>';
    };
    var html = kartu('Saldo tabungan', rp(H.saldo), '', 'kpi--dark') +
      kartu('Total setor', rp(H.setor)) + kartu('Total tarik', rp(H.tarik));
    if (s.target > 0) {
      var pct = Math.max(0, Math.min(100, H.saldo / s.target * 100));
      var kurang = s.target - H.saldo, sub;
      if (kurang <= 0) sub = 'Target tercapai 🎉';
      else if (s.target_tanggal) {
        var bln = sisaBulan(s.target_tanggal);
        sub = bln ? 'Kurang ' + rp(kurang) + ' · perlu <b>' + rp(Math.ceil(kurang / bln)) + '/bulan</b> selama ' + bln + ' bulan'
                  : 'Kurang ' + rp(kurang) + ' · tanggal target sudah lewat';
      } else sub = 'Kurang ' + rp(kurang);
      html += '<div class="tb-kpi tb-kpi--target"><span>Target ' + rp(s.target) +
        (s.target_tanggal ? ' · ' + esc(MH.date(s.target_tanggal)) : '') + '</span>' +
        '<strong class="num">' + MH.num(pct) + '%</strong>' +
        '<div class="lk-hbar"><i style="width:' + pct.toFixed(1) + '%"></i></div><small>' + sub + '</small></div>';
    }
    $('#tb-sum').innerHTML = html;
  }

  /* ---------------- Simpan sel ---------------- */
  function bacaBaris(tr) {
    var d = { aksi: 'baris', id: +tr.getAttribute('data-id') };
    FIELDS.forEach(function (f) {
      var el = $('[data-f="' + f + '"]', tr);
      d[f] = f === 'setor' || f === 'tarik' ? MH.parseRupiah(el.value) : el.value.trim();
    });
    return d;
  }

  function simpanBaris(tr) {
    var d = bacaBaris(tr), r = rowById(d.id);
    if (!r) return;
    if (!d.tanggal) { d.tanggal = r.tanggal; $('[data-f="tanggal"]', tr).value = r.tanggal; }
    var beda = FIELDS.some(function (f) { return r[f] !== d[f]; });
    if (!beda) return;
    FIELDS.forEach(function (f) { r[f] = d[f]; });
    Hitung();
    tr.classList.add('is-saving');
    tr.classList.remove('is-error');
    // Antre per baris: simpan berurutan supaya ketikan terakhir yang menang
    var q = T.queue[d.id] || Promise.resolve();
    T.queue[d.id] = q.then(function () {
      return MH.api('api/tabungan.php', { method: 'PUT', body: d, timeout: 20000 });
    }).then(function () {
      tr.classList.remove('is-saving');
    }, function (err) {
      tr.classList.remove('is-saving');
      tr.classList.add('is-error');
      tr.title = 'Belum tersimpan: ' + err.message;
      MH.toast('Baris ' + (tr.rowIndex) + ' belum tersimpan: ' + err.message);
    });
  }

  function tambahBaris(focusField) {
    var s = sheet();
    if (!s || T.adding) return;
    T.adding = true;
    MH.api('api/tabungan.php', { method: 'POST', body: { aksi: 'baris', tabungan_id: s.id, tanggal: today() }, timeout: 20000 }).then(function (d) {
      s.rows.push(d.row);
      var tb = $('#tb-rows');
      tb.insertAdjacentHTML('beforeend', barisHtml(d.row, s.rows.length - 1));
      var tr = tb.lastElementChild;
      $$('.tb-money', tr).forEach(MH.moneyInput);
      Hitung();
      var f = $('[data-f="' + (focusField || 'keterangan') + '"]', tr);
      if (f) f.focus();
    }, function (err) { MH.toast('Gagal menambah baris: ' + err.message); })
      .then(function () { T.adding = false; });
  }

  function hapusBaris(tr) {
    var id = +tr.getAttribute('data-id'), r = rowById(id), s = sheet();
    if (!r) return;
    var buang = function () {
      s.rows = s.rows.filter(function (x) { return x.id !== id; });
      render();
    };
    if (!r.setor && !r.tarik) {   // baris kosong → langsung hapus
      MH.api('api/tabungan.php?baris=' + id, { method: 'DELETE', body: {}, timeout: 20000 })
        .then(buang, function (err) { MH.toast('Gagal menghapus: ' + err.message); });
      return;
    }
    MH.confirmDelete({
      window: 'Hapus Baris Tabungan',
      name: r.keterangan || 'baris ' + tr.rowIndex,
      meta: [MH.date(r.tanggal), r.setor ? 'Setor ' + rp(r.setor) : '', r.tarik ? 'Tarik ' + rp(r.tarik) : ''],
      desc: 'Baris ini dihapus dari sheet ' + s.nama + ' dan saldo dihitung ulang.',
      toast: 'Baris dihapus',
      action: function (pin) { return MH.api('api/tabungan.php?baris=' + id, { method: 'DELETE', body: { pin: pin }, timeout: 20000 }); },
      done: buang
    });
  }

  /* ---------------- Sheet ---------------- */
  function sheetBaru() {
    var n = T.sheets.length + 1, nama = 'Tabungan ' + n;
    MH.api('api/tabungan.php', { method: 'POST', body: { aksi: 'sheet', nama: nama }, timeout: 20000 }).then(function (d) {
      T.sheets = d.sheets;
      setAktif(d.id);
      render();
      var el = $('[data-s="nama"]', body);
      if (el) { el.focus(); el.select(); }
    }, function (err) { MH.toast('Gagal membuat sheet: ' + err.message); });
  }

  function simpanSheet() {
    var s = sheet();
    if (!s) return;
    var namaEl = $('[data-s="nama"]', body);
    var d = {
      aksi: 'sheet', id: s.id, nama: namaEl.value.trim(), target: 0, target_tanggal: ''
    };
    if (!d.nama) { namaEl.value = s.nama; return; }
    if (d.nama === s.nama) return;
    var rows = s.rows, rincian = s.rincian;
    MH.api('api/tabungan.php', { method: 'PUT', body: d, timeout: 20000 }).then(function (res) {
      T.sheets = res.sheets;
      var baru = sheet();
      if (baru) { baru.rows = rows; baru.rincian = rincian; baru.ver = s.ver; baru.konflik = s.konflik; }   // data lokal bisa lebih baru dari server (simpan sedang berjalan)
      Tabs();
      Hitung();
    }, function (err) { MH.toast('Sheet belum tersimpan: ' + err.message); });
  }

  function hapusSheet() {
    var s = sheet();
    if (!s) return;
    var H = hitung(s);
    MH.confirmDelete({
      window: 'Hapus Sheet Tabungan',
      name: s.nama,
      meta: [s.rows.length + ' baris', 'Saldo ' + rp(H.saldo)],
      desc: 'Sheet beserta semua barisnya dihapus permanen.',
      toast: 'Sheet ' + s.nama + ' dihapus',
      action: function (pin) { return MH.api('api/tabungan.php?sheet=' + s.id, { method: 'DELETE', body: { pin: pin }, timeout: 20000 }); },
      done: function (d) {
        T.sheets = d.sheets;
        setAktif(T.sheets.length ? T.sheets[0].id : 0);
        render();
      }
    });
  }

  /* ---------------- Event ---------------- */
  // Rincian: klik tombol
  root.addEventListener('click', function (e) {
    var t = e.target.closest('[data-rc-addblok],[data-rc-delblok],[data-rc-addrow],[data-rc-delrow],[data-rc-toggle],[data-rc-addorang],[data-rc-delorang],' +
      '[data-rc-link],[data-rc-setlink],[data-rc-unlink],[data-rc-goto]');
    var s = sheet();
    if (!t || !s) return;
    // Link antar sheet
    if (t.hasAttribute('data-rc-goto')) {
      PICK = null;
      setAktif(+t.getAttribute('data-rc-goto'));
      render();
      root.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    if (t.matches('[data-rc-link],[data-rc-setlink],[data-rc-unlink]')) {
      e.preventDefault();   // tombol link ada di dalam <label> harga
      var lb = +t.closest('.rc').getAttribute('data-b'), lh = t.closest('.rc__row, .rc__pick');
      var li = +(lh.getAttribute('data-i') || lh.getAttribute('data-pick')), lit = s.rincian[lb].items[li], lk = openKey(lb, li);
      if (t.hasAttribute('data-rc-link')) {
        PICK = PICK === lk ? null : lk;
        Rincian();
        var first = $('#rc-grid .rc[data-b="' + lb + '"] [data-pick] .rc__opt.is-on, #rc-grid .rc[data-b="' + lb + '"] [data-pick] .rc__opt:not([disabled])');
        if (PICK && first) first.focus();
        return;
      }
      if (t.hasAttribute('data-rc-setlink')) {
        lit.link = { s: +t.getAttribute('data-ls'), t: t.getAttribute('data-lt') || '' };
        if (!lit.nama.trim()) {   // baris masih kosong → beri nama sesuai sumber
          lit.nama = namaLink(lit.link) || '';
        }
      } else {
        lit.link = null;   // harga terakhir tetap, sekarang bisa diketik manual
      }
      PICK = null;
      Rincian(); rcSimpan(true);
      return;
    }
    // Daftar nama per baris
    if (t.matches('[data-rc-toggle],[data-rc-addorang],[data-rc-delorang]')) {
      var bI = +t.closest('.rc').getAttribute('data-b'), host = t.closest('.rc__row, .rc__list');
      var iI = +(host.getAttribute('data-i') || host.getAttribute('data-list')), item = s.rincian[bI].items[iI], key = openKey(bI, iI);
      item.daftar = item.daftar || [];
      var fokus = function (k) {
        var el = $('#rc-grid .rc[data-b="' + bI + '"] [data-list="' + iI + '"] [data-k="' + k + '"]');
        if (el) el.focus();
      };
      if (t.hasAttribute('data-rc-toggle')) {
        if (OPEN[key]) delete OPEN[key]; else OPEN[key] = true;
        Rincian();
        if (OPEN[key]) {   // fokus ke slot kosong pertama
          var n = slotDaftar(item), k0 = 0;
          while (k0 < n && String(item.daftar[k0] || '').trim()) k0++;
          fokus(Math.min(k0, Math.max(0, n - 1)));
        }
        return;
      }
      if (t.hasAttribute('data-rc-addorang')) {
        while (item.daftar.length < slotDaftar(item)) item.daftar.push('');
        item.daftar.push('');
        item.qty = Math.max(item.qty, item.daftar.length);
        item.nominal = item.qty * item.harga;
        Rincian(); rcSimpan(true); fokus(item.daftar.length - 1);
        return;
      }
      var k = +t.getAttribute('data-rc-delorang');
      while (item.daftar.length < slotDaftar(item)) item.daftar.push('');
      item.daftar.splice(k, 1);
      item.qty = Math.max(0, item.qty - 1);
      item.nominal = item.qty * item.harga;
      Rincian(); rcSimpan(true);
      return;
    }
    if (t.hasAttribute('data-rc-addblok')) {
      var n = s.rincian.length + 1;
      s.rincian.push({ id: newId(), judul: n + '. Rincian Baru', items: [1, 2, 3, 4, 5].map(itemBaru) });
      Rincian(); rcSimpan(true);
      var j = $('#rc-grid .rc[data-b="' + (n - 1) + '"] .rc__judul');
      if (j) { j.focus(); j.select(); }
      return;
    }
    var blokEl = t.closest('.rc'), bi = +blokEl.getAttribute('data-b'), b = s.rincian[bi];
    if (t.hasAttribute('data-rc-addrow')) {
      b.items.push(itemBaru());
      Rincian(); rcSimpan(true); rcFokus(bi, b.items.length - 1);
    } else if (t.hasAttribute('data-rc-delrow')) {
      b.items.splice(+t.closest('.rc__row').getAttribute('data-i'), 1);
      OPEN = {}; PICK = null;   // indeks baris bergeser
      Rincian(); rcSimpan(true);
    } else if (t.hasAttribute('data-rc-delblok')) {
      var isi = b.items.some(function (it) { return it.nama || it.nominal || terisi(it); });
      var buang = function () { s.rincian.splice(bi, 1); OPEN = {}; PICK = null; Rincian(); };
      if (!isi) {   // tabel kosong → cukup konfirmasi, tanpa kode sandi
        MH.confirmDelete({
          window: 'Hapus Tabel Rincian',
          title: 'Yakin mau hapus ' + (b.judul || 'tabel ini') + '?',
          desc: 'Tabel ini masih kosong dan akan dihapus dari sheet ' + s.nama + '.',
          noPin: true,
          toast: 'Tabel rincian dihapus',
          action: function () { buang(); rcSimpan(true); }
        });
        return;
      }
      MH.confirmDelete({
        title: 'Yakin mau hapus ' + (b.judul || 'tabel ini') + '?',
        window: 'Hapus Tabel Rincian',
        name: b.judul || 'tabel ini',
        meta: [b.items.length + ' baris', 'Total ' + rp(totalBlok(b))],
        desc: 'Tabel rincian beserta isinya dihapus dari sheet ' + s.nama + '.',
        toast: 'Tabel rincian dihapus',
        action: function (pin) {
          clearTimeout(rcTimer);
          return MH.api('api/tabungan.php?sheet=' + s.id + '&rincian=' + bi, { method: 'DELETE', body: { pin: pin }, timeout: 20000 });
        },
        done: function (d) { if (d && d.ver) s.ver = d.ver; buang(); rcSimpan(true); }   // sinkronkan ketikan lain yang belum terkirim
      });
    }
  });
  // Rincian: ketik → model + total langsung, simpan tertunda
  root.addEventListener('input', function (e) {
    var f = e.target.getAttribute('data-rc');
    if (!f) return;
    var s = sheet(), blokEl = e.target.closest('.rc'), b = s.rincian[+blokEl.getAttribute('data-b')];
    if (f === 'judul') b.judul = e.target.value;
    else if (f === 'orang') {
      var o = b.items[+e.target.closest('.rc__list').getAttribute('data-list')], k = +e.target.getAttribute('data-k');
      o.daftar = o.daftar || [];
      while (o.daftar.length <= k) o.daftar.push('');
      o.daftar[k] = e.target.value;
    } else {
      var it = b.items[+e.target.closest('.rc__row').getAttribute('data-i')];
      if (f === 'nama') it.nama = e.target.value;
      else {
        if (f === 'qty') {
          var q = e.target.value.replace(/\D/g, '').slice(0, 7);
          if (q !== e.target.value) e.target.value = q;
          it.qty = +q || 0;
        } else it.harga = MH.parseRupiah(e.target.value);
        it.nominal = it.qty * it.harga;
      }
    }
    rcTotals();
    rcSimpan(false);
  });
  // Qty berubah saat daftar nama terbuka → jumlah slot nama ikut menyesuaikan
  root.addEventListener('change', function (e) {
    if (e.target.getAttribute('data-rc') !== 'qty') return;
    var bi = +e.target.closest('.rc').getAttribute('data-b'), ii = +e.target.closest('.rc__row').getAttribute('data-i');
    if (OPEN[openKey(bi, ii)]) Rincian();
  });
  root.addEventListener('keydown', function (e) {
    var f = e.target.getAttribute('data-rc');
    if (!f || e.key !== 'Enter') return;
    e.preventDefault();
    var s = sheet(), bi = +e.target.closest('.rc').getAttribute('data-b'), b = s.rincian[bi];
    if (f === 'orang') {   // Enter di nama → slot berikutnya; slot terakhir → tambah nama
      var list = e.target.closest('.rc__list'), nx = $('[data-k="' + (+e.target.getAttribute('data-k') + 1) + '"]', list);
      if (nx) nx.focus(); else $('[data-rc-addorang]', list).click();
      return;
    }
    var row = e.target.closest('.rc__row'), ii = row ? +row.getAttribute('data-i') + 1 : 0;
    if (ii >= b.items.length) { b.items.push(itemBaru()); Rincian(); rcSimpan(true); }
    rcFokus(bi, ii, f === 'judul' ? 'nama' : f);
  });

  root.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tb-tab],[data-tb-new],[data-tb-addrow],[data-tb-delrow],[data-tb-delsheet],[data-tb-retry],[data-tb-reload]');
    if (!t) return;
    if (t.hasAttribute('data-tb-reload')) { location.reload(); return; }
    if (t.hasAttribute('data-tb-tab')) { setAktif(+t.getAttribute('data-tb-tab')); render(); }
    else if (t.hasAttribute('data-tb-new')) sheetBaru();
    else if (t.hasAttribute('data-tb-addrow')) tambahBaris();
    else if (t.hasAttribute('data-tb-delrow')) hapusBaris(t.closest('tr'));
    else if (t.hasAttribute('data-tb-delsheet')) hapusSheet();
    else if (t.hasAttribute('data-tb-retry')) load();
  });

  root.addEventListener('change', function (e) {
    if (e.target.closest('[data-s]')) { simpanSheet(); return; }
    var tr = e.target.closest('#tb-rows tr');
    if (tr && e.target.hasAttribute('data-f')) simpanBaris(tr);
  });
  // Saldo ikut berubah saat mengetik nominal (belum disimpan sampai pindah sel)
  root.addEventListener('input', function (e) {
    if (!e.target.classList.contains('tb-money')) return;
    var tr = e.target.closest('tr'), r = rowById(+tr.getAttribute('data-id'));
    if (!r) return;
    var f = e.target.getAttribute('data-f'), lama = r[f];
    r[f] = MH.parseRupiah(e.target.value);
    Hitung();
    r[f] = lama;   // nilai tersimpan tetap yang lama → 'change' tahu ada perubahan
  });

  root.addEventListener('keydown', function (e) {
    var el = e.target;
    if (el.hasAttribute('data-s') && e.key === 'Enter') { e.preventDefault(); el.blur(); return; }
    if (!el.classList.contains('tb-in')) return;
    var naik = e.key === 'ArrowUp', turun = e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey);
    if (!naik && !turun) return;
    e.preventDefault();
    var tr = el.closest('tr'), f = el.getAttribute('data-f');
    var next = naik ? tr.previousElementSibling : tr.nextElementSibling;
    if (next) { var n = $('[data-f="' + f + '"]', next); n.focus(); n.select(); }
    else if (turun) { el.blur(); tambahBaris(f); }   // baris terakhir → baris baru, kolom sama
  });

  /* ---------------- Pilihan tampilan Laporan: Buku Kas / Tabungan ---------------- */
  var LP_KEY = 'mh.laporan.tampilan';
  function tampil(v) {
    $('#lp-kas').hidden = v !== 'kas';
    root.hidden = v !== 'tabungan';
    $$('#lp-switch [data-lp]').forEach(function (b) {
      var on = b.getAttribute('data-lp') === v;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    try { localStorage.setItem(LP_KEY, v); } catch (e) {}
    // Grafik kas digambar sesuai lebar → gambar ulang setelah tampil kembali (laporan.js mendengar 'resize')
    if (v === 'kas') window.dispatchEvent(new Event('resize'));
  }
  $('#lp-switch').addEventListener('click', function (e) {
    var b = e.target.closest('[data-lp]');
    if (b) tampil(b.getAttribute('data-lp'));
  });
  var awal = new URLSearchParams(location.search).get('tampil') || localStorage.getItem(LP_KEY);
  tampil(awal === 'tabungan' ? 'tabungan' : 'kas');

  load();
})();
