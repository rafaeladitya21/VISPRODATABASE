/* =========================================================
   Halaman Transaksi — cari invoice, buat baru, form lengkap,
   perhitungan live, autosave ke database.
   ========================================================= */
(function () {
  'use strict';
  var $ = MH.$, $$ = MH.$$, esc = MH.esc, rp = MH.rupiah;

  var TRANSPORT = MH_DATA.transport;
  var TIERS = [['normal', 'Normal'], ['d30', 'Diskon 30%'], ['d50', 'Diskon 50%']];
  var TIER_LEGACY = ['d70', 'Diskon 70% (lama)'];   // hanya tampil di baris transaksi lama yang memakainya
  var DEFAULT_CREW_ROWS = 3, DEFAULT_EQ_ROWS = 5;

  var state = {
    tx: null,            // transaksi yang sedang diedit (data server terakhir)
    customers: [],       // daftar customer (untuk combobox)
    equipment: [],       // daftar alat
    eqById: {},
    rekanan: [],         // Rekanan Rental (Pengaturan › Rekanan Rental): {id, nama, diskon}
    rental: [],          // alat rekanan: {id, rekanan_id, nama, kategori, harga_8, harga_12, harga_24}
    rentalById: {},
    customer: null,      // customer terpilih
    snap: {},            // snapshot harga tersimpan: "eqId|tier" → harga
    saving: false,
    pending: false,      // ada perubahan yang belum terkirim
    lastSaved: null
  };

  var form = $('#tx-form');
  var editor = $('#tx-editor');

  /* =========================================================
     A. Pencarian invoice
     ========================================================= */
  var search = $('#tx-search'), results = $('#tx-results'),
      resultsBody = $('#tx-results-body'), countEl = $('#tx-count');
  var searchCtrl = null;

  function setCount(n) { countEl.textContent = n + ' invoice'; }

  /** Kolom cari kosong → semua transaksi; ada isi → hasil pencarian (maks 20) */
  function loadList() {
    var q = search.value.trim();
    if (searchCtrl) searchCtrl.abort();
    searchCtrl = new AbortController();
    var url = q ? 'api/transactions.php?q=' + encodeURIComponent(q) : 'api/transactions.php?all=1';
    MH.api(url, { signal: searchCtrl.signal }).then(function (d) {
      setCount(d.total);
      results.hidden = false;
      if (!d.items.length) {
        resultsBody.innerHTML = '<tr><td colspan="7" class="empty">' +
          (q ?'Tidak ada invoice yang cocok.' : 'Belum ada transaksi.') + '</td></tr>';
        return;
      }
      var n = new Date(), hariIni = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
      resultsBody.innerHTML = d.items.map(function (t) {
        var solid = t.status === 'Confirmed' || t.status === 'Selesai';
        var lewat = t.v1 && t.event_date && String(t.event_date).slice(0, 10) < hariIni;   // stabilo merah = event lewat dari sistem v.01; invoice v.02 dst. tetap putih
        return '<tr class="is-link' + (lewat ? ' tx-lewat' : '') + '" tabindex="0" data-inv="' + esc(t.invoice_no) + '"' +
          (lewat ? ' title="Event sudah lewat (' + esc(MH.date(t.event_date)) + ')"' : '') + '>' +
          '<td class="nw strong num">' + esc(t.invoice_no) + '</td>' +
          '<td>' + esc(t.customer_name || '—') + (t.customer_code ? ' <span class="muted num">' + esc(t.customer_code) + '</span>' : '') + '</td>' +
          '<td>' + esc(t.event_name || '—') + '</td>' +
          '<td class="r">' + rp(t.revenue) + '</td>' +
          '<td><span class="badge-row"><span class="badge' + (solid ? ' badge--solid' : '') + '">' + esc(t.status) + '</span>' +
            (t.termin_status === 'Termin Berjalan' ? '<span class="badge badge--danger">Termin</span>' : '') + '</span></td>' +
          '<td class="nw muted">' + esc(MH.when(t.updated_at)) + '</td>' +
          '<td><button type="button" class="btn-icon" data-del-inv="' + esc(t.invoice_no) + '" ' +
            'data-desc="' + esc((t.customer_name || 'Tanpa customer') + ' · ' + (t.event_name || 'Event belum diberi nama') + ' · ' + rp(t.revenue)) + '" ' +
            'aria-label="Hapus ' + esc(t.invoice_no) + '">' + MH.icon('trash') + '</button></td>' +
        '</tr>';
      }).join('');
      markCurrent();
    }).catch(function (err) {
      if (err.name === 'AbortError') return;
      results.hidden = false;
      resultsBody.innerHTML = '<tr><td colspan="7" class="empty">' + MH.errorHtml(err.message) + '</td></tr>';
    });
  }
  var doSearch = MH.debounce(loadList, 250);
  var refreshList = MH.debounce(function () { if (!search.value.trim()) loadList(); }, 400);

  /** Tandai baris invoice yang sedang diedit */
  function markCurrent() {
    var inv = state.tx ? state.tx.invoice_no : null;
    MH.$$('tr[data-inv]', resultsBody).forEach(function (tr) {
      tr.classList.toggle('is-current', tr.dataset.inv === inv);
    });
  }

  search.addEventListener('input', doSearch);

  resultsBody.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del-inv]');
    if (del) { e.stopPropagation(); askDelete(del.dataset.delInv, del.dataset.desc); return; }
    var tr = e.target.closest('tr[data-inv]');
    if (!tr) return;
    var hadQuery = !!search.value.trim();
    search.value = '';
    openInvoice(tr.dataset.inv).then(function () { if (hadQuery) loadList(); else markCurrent(); });
  });
  resultsBody.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-inv]')) { e.preventDefault(); e.target.click(); }
  });

  /* =========================================================
     Hapus transaksi (dengan konfirmasi)
     ========================================================= */
  function askDelete(inv, desc) {
    var isCurrent = function () { return state.tx && state.tx.invoice_no === inv; };
    MH.confirmDelete({
      window: 'Hapus Event',
      name: inv,
      meta: [desc],
      desc: 'Semua rincian (transport, crew, sewa alat) ikut terhapus dan tidak bisa dikembalikan.',
      toast: 'Event ' + inv + ' dihapus',
      action: function (pin) {
        // Transaksi yang sedang diedit: hentikan autosave dulu
        var before = Promise.resolve(), wasPending = false;
        if (isCurrent()) {
          wasPending = state.pending;
          state.pending = false; autosave.cancel(); before = inflight || Promise.resolve();
        }
        return before.then(function () {
          return MH.api('api/transactions.php?inv=' + encodeURIComponent(inv), { method: 'DELETE', body: { pin: pin } });
        }).catch(function (err) {
          // Gagal (mis. kode salah) → perubahan yang belum tersimpan tetap dikirim
          if (wasPending && isCurrent()) { state.pending = true; autosave(); }
          throw err;
        });
      },
      done: function () {
        if (isCurrent()) {
          state.tx = null;
          state.pending = false;
          editor.hidden = true;
          setListOpen(true);
          listToggle.hidden = true;
          history.replaceState(null, '', 'transaksi.php?tab=customer');
        }
        loadList();
      }
    });
  }

  $('#eb-delete').addEventListener('click', function () {
    if (!state.tx) return;
    var t = state.tx;
    askDelete(t.invoice_no, (state.customer ? state.customer.name : 'Tanpa customer') + ' · ' +
      ($('#f-event').value || 'Event belum diberi nama') + ' · ' + rp(MH.parseRupiah($('#f-revenue').value)));
  });

  /* =========================================================
     Muat / buat transaksi
     ========================================================= */
  var loadErr = $('#tx-load-error');

  function showLoadError(msg) {
    loadErr.innerHTML = '<div class="card">' + MH.errorHtml(msg) + '</div>';
    loadErr.hidden = false;
  }

  function openInvoice(inv) {
    return flush().then(function () {
      return MH.api('api/transactions.php?inv=' + encodeURIComponent(inv));
    }).then(function (d) { fill(d.transaction); scrollToEditor(); })
      .catch(function (err) { showLoadError(err.message); });
  }

  /** Gulir langsung ke editor (bar "Sedang diedit" di atas layar) — form tampil penuh tanpa scroll manual */
  function scrollToEditor() {
    requestAnimationFrame(function () {
      var top = editor.getBoundingClientRect().top + window.scrollY - 12;
      var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
    });
  }

  var btnNew = $('#tx-new');
  function createNew(customerCode, eventDate) {
    btnNew.disabled = true; btnNew.classList.add('is-loading');
    return flush().then(function () {
      return MH.api('api/transactions.php', { method: 'POST', body: { customer_code: customerCode || null, event_date: eventDate || null } });
    }).then(function (d) {
      fill(d.transaction);
      stepStart();                         // transaksi baru → isi bertahap lewat stepper
      search.value = '';
      loadList();
      var f = customerCode ? $('#f-event') : $('#f-customer');
      f.focus({ preventScroll: true });
      scrollToEditor();
    }).catch(function (err) { showLoadError(err.message); })
      .finally(function () { btnNew.disabled = false; btnNew.classList.remove('is-loading'); });
  }
  btnNew.addEventListener('click', function () { createNew(null); });

  /* =========================================================
     Stepper "Transaksi Baru" — 6 langkah, satu langkah per layar.
     Section ditandai data-step (transaksi.php). Autosave tetap jalan;
     "Selesai" menyimpan lalu menampilkan form lengkap (cetak SPK, kirim WA).
     Membuka transaksi lain (fill) selalu kembali ke form lengkap.
     ========================================================= */
  var STEP_TITLES = ['Client & Proyek', 'Jadwal & Teknis', 'Crew', 'Alat Sewa & Inventaris', 'Biaya Transport', 'Finance & Status'];
  var STEPS = STEP_TITLES.length;
  var stepper = $('#tx-stepper'), stepFoot = $('#tx-stepper-foot');
  var stPrev = $('#st-prev'), stNext = $('#st-next');
  var step = 0;   // 0 = stepper tidak aktif

  function stepGo(n) {
    n = Math.max(1, Math.min(STEPS, n));
    var old = step, changed = n !== old, fwd = n > old;
    step = n;
    $$('[data-step]', editor).forEach(function (el) { el.classList.toggle('is-step-on', Number(el.dataset.step) === n); });
    $$('.wiz__item', stepper).forEach(function (li, i) {
      // Jeda berurutan: maju → garis & centang terisi satu per satu ke kanan; mundur → terhapus ke kiri
      var k = i + 1, d = !old ? 0 : fwd ? Math.max(0, k - old) * 0.16 : Math.max(0, old - 1 - k) * 0.1;
      li.style.setProperty('--d', d.toFixed(2) + 's');
      li.classList.toggle('is-active', i + 1 === n);
      li.classList.toggle('is-done', i + 1 < n);
      var b = $('.wiz__btn', li);
      if (i + 1 === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    var pct = Math.round((n - 1) / (STEPS - 1) * 100);
    var prog = $('#st-progress');
    prog.style.setProperty('--p', pct + '%');
    prog.setAttribute('aria-valuenow', pct);
    $('#st-count').textContent = 'Langkah ' + n + ' dari ' + STEPS;
    $('#st-title').textContent = STEP_TITLES[n - 1];
    stPrev.disabled = n === 1;
    $('#st-next-label').textContent = n === STEPS ? 'Selesai & Simpan' : 'Lanjut';
    if (changed) {
      // Putar ulang animasi: konten masuk dari kanan (maju) / kiri (mundur), judul berganti
      form.dataset.dir = !old ? '' : fwd ? 'fwd' : 'back';
      [form, $('#st-title'), $('#st-count').parentNode].forEach(function (el) {
        el.classList.remove('is-swap'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
        if (el !== form && old) el.classList.add('is-swap');
      });
      window.dispatchEvent(new Event('resize'));   // peta lokasi (Leaflet) & kolom sticky menyesuaikan ukuran
      if (state.pending) save();                   // langsung simpan saat pindah langkah
    }
  }

  /* Revenue di stepper: field Revenue (Finance) dipindah ke langkah 1 supaya % operasional
     terlihat sejak langkah 3; di Finance diganti baris ringkas #s-rev-row. stepStop() mengembalikannya. */
  var revField = $('#rev-field'), revHome = revField.parentNode, revNext = revField.nextSibling;
  var revSlot = $('#rev-slot'), revInput = $('#f-revenue');
  function revSync() { revSlot.classList.toggle('is-filled', MH.parseRupiah(revInput.value) > 0); }
  function revToStep1(on) {
    // Paling atas langkah 1, dalam kotak gelap yang menonjol (judul kotak menggantikan label field)
    if (on) revSlot.appendChild(revField); else revHome.insertBefore(revField, revNext);
    revField.classList.toggle('rev-slot__field', on);
    revSlot.hidden = !on;
    $('#s-rev-row').hidden = !on;
    revSync();
  }
  revInput.addEventListener('input', revSync);
  $('#s-rev-edit').addEventListener('click', function () {
    stepGo(1); scrollToEditor();
    setTimeout(function () { $('#f-revenue').focus(); }, 300);
  });

  function stepStart() {
    editor.classList.remove('is-tabs');
    editor.classList.add('is-stepper');
    stepper.hidden = false;
    stepFoot.hidden = false;
    revToStep1(true);
    step = 0;
    stepGo(1);
  }

  function stepStop() {
    if (!step) return;
    step = 0;
    editor.classList.remove('is-stepper');
    stepper.hidden = true;
    stepFoot.hidden = true;
    revToStep1(false);
    $$('.is-step-on', editor).forEach(function (el) { el.classList.remove('is-step-on'); });
    delete form.dataset.dir;
    window.dispatchEvent(new Event('resize'));
  }

  stepper.addEventListener('click', function (e) {
    var b = e.target.closest('[data-go]');
    if (b) { stepGo(Number(b.dataset.go)); scrollToEditor(); }
  });
  stPrev.addEventListener('click', function () { stepGo(step - 1); scrollToEditor(); });
  stNext.addEventListener('click', function () {
    if (step < STEPS) { stepGo(step + 1); scrollToEditor(); return; }
    // Langkah terakhir: simpan semua, lalu tampilkan form lengkap
    stNext.disabled = true; stNext.classList.add('is-loading');
    var inv = state.tx && state.tx.invoice_no;
    flush().then(function () {
      stepStop();
      tabGo('7');                          // langsung ke tab Dokumen: cetak invoice / SPK, kirim WA
      MH.toast('Event ' + inv + ' tersimpan');
    }).catch(function (err) { MH.toast(err.message); })
      .finally(function () { stNext.disabled = false; stNext.classList.remove('is-loading'); });
  });


  /* =========================================================
     Editor bertab — satu bagian per tab (data-step), Finance tetap di kanan
     pada layar lebar (tab "Finance" hanya muncul di layar sempit).
     Daftar invoice dilipat saat transaksi terbuka.
     ========================================================= */
  var ebTabs = $('#eb-tabs'), finder = $('.tx-finder'), listToggle = $('#tx-list-toggle');
  var wide = window.matchMedia('(min-width: 1200px)');
  var tab = '1';

  function tabGo(k, opts) {
    k = String(k);
    if (k === '6' && wide.matches) k = '1';
    var changed = k !== tab || !editor.classList.contains('is-tabs');
    tab = k;
    editor.classList.add('is-tabs');
    $$('[data-step]', editor).forEach(function (el) { el.classList.toggle('is-tab-on', el.dataset.step === k); });
    $$('.eb-tab', ebTabs).forEach(function (b) {
      var on = b.dataset.tab === k;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    moveGlass(changed);
    if (changed) window.dispatchEvent(new Event('resize'));   // peta lokasi & kolom sticky menyesuaikan
    if (!(opts && opts.noScroll)) scrollToEditor();
  }

  /** Liquid Glass: lensa kaca meluncur ke tab aktif (posisi lewat transform, lebar mengikuti tab) */
  var glass = $('#eb-glass');
  var glassHover = null;   // tab yang sedang ditunjuk kursor (lensa mengikuti kursor)
  function moveGlass(animate) {
    var b = glassHover || $('.eb-tab[aria-selected="true"]', ebTabs);
    if (!b || !b.offsetWidth) { glass.classList.remove('is-on'); return; }
    glass.classList.toggle('is-peek', !!glassHover && glassHover.getAttribute('aria-selected') !== 'true');
    $$('.eb-tab', ebTabs).forEach(function (t) { t.classList.toggle('is-lens', t === b); });   // efek kaca pembesar
    var first = !glass.classList.contains('is-on');
    if (first) glass.style.transition = 'none';               // posisi awal tanpa animasi
    glass.style.width = b.offsetWidth + 'px';
    glass.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    glass.classList.add('is-on');
    if (first) { void glass.offsetWidth; glass.style.transition = ''; }
    else if (animate) { glass.classList.remove('is-moving'); void glass.offsetWidth; glass.classList.add('is-moving'); }
    // Tab aktif yang terpotong (layar sempit) digeser ke tampilan
    var track = b.parentNode;
    if (!glassHover && (b.offsetLeft < track.scrollLeft || b.offsetLeft + b.offsetWidth > track.scrollLeft + track.clientWidth)) {
      track.scrollTo({ left: b.offsetLeft - 24, behavior: 'smooth' });
    }
  }
  // Lensa mengikuti kursor: tunjuk tab → lensa meluncur ke sana; kursor keluar → kembali ke tab aktif
  var glassTrack = $('.eb-tabs__track', ebTabs), glassLeave = null;
  glassTrack.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch') return;
    var b = e.target.closest('.eb-tab');
    if (!b || b === glassHover) return;
    clearTimeout(glassLeave);
    glassHover = b;
    moveGlass(true);
  });
  glassTrack.addEventListener('pointerleave', function () {
    clearTimeout(glassLeave);
    glassLeave = setTimeout(function () { glassHover = null; moveGlass(true); }, 60);
  });
  ebTabs.addEventListener('click', function () { glassHover = null; });   // klik → lensa menetap di tab terpilih
  window.addEventListener('resize', MH.debounce(function () { if (!editor.hidden) moveGlass(false); }, 100));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!editor.hidden) moveGlass(false); });

  ebTabs.addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (b) tabGo(b.dataset.tab);
  });
  // Panah kiri/kanan berpindah tab (pola tablist)
  ebTabs.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var tabs = $$('.eb-tab', ebTabs).filter(function (b) { return b.offsetParent; });
    var i = tabs.findIndex(function (b) { return b.dataset.tab === tab; });
    var next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    if (next) { e.preventDefault(); tabGo(next.dataset.tab, { noScroll: true }); next.focus(); }
  });
  wide.addEventListener('change', function () { if (tab === '6' && wide.matches) tabGo('1', { noScroll: true }); });

  /** Angka di tab (jumlah crew / alat) atau titik merah bila data penting kosong */
  function setBadge(k, val, warn) {
    var b = $('[data-badge="' + k + '"]', ebTabs);
    if (!b) return;
    b.classList.toggle('is-warn', !!warn);
    b.textContent = warn ? '!' : (val || '');
    b.title = warn ? 'Ada data penting yang belum diisi' : '';
    b.hidden = !(warn || val);
  }
  function updateBadges(d) {
    setBadge('1', 0, !state.customer || !d.event_date);
    setBadge('2', 0, !d.shareloc || !d.load_in_time);
    setBadge('3', d.crew.filter(function (c) { return c.name.trim() || c.role || c.honor > 0; }).length);
    setBadge('8', d.plot_kamera ? d.plot_kamera.cams.length : 0);   // jumlah kamera di Plotting Kamera
    setBadge('4', d.equipment.filter(function (q) { return q.equipment_id || q.equipment_name; }).length + d.inventory.length);
    setBadge('6', 0, !d.revenue);
    if (!editor.hidden) moveGlass(false);   // lebar tab berubah bila badge muncul / angkanya berubah
  }

  function setListOpen(open) {
    finder.classList.toggle('is-compact', !open);
    listToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  listToggle.addEventListener('click', function () { setListOpen(finder.classList.contains('is-compact')); });
  search.addEventListener('focus', function () { setListOpen(true); });
  search.addEventListener('input', function () { setListOpen(true); });

  /* =========================================================
     Isi form dari data transaksi
     ========================================================= */
  /** Kunci snapshot: id alat, atau nama bila alatnya sudah tidak ada di Harga Alat */
  /** Kunci snapshot (sama dengan tx_eq_snapkey di includes/tx.php): alat rekanan (id / rekanan+nama), Omah Visual (id / nama) */
  function snapKey(eqId, name, rentalId, rekanan) {
    if (rentalId) return 'r:' + rentalId;
    if (rekanan) return 'rn:' + String(rekanan).toLowerCase() + '|' + String(name || '').toLowerCase();
    return eqId ? String(eqId) : 'n:' + String(name || '').toLowerCase();
  }

  function buildSnap(tx) {
    state.snap = {};
    tx.equipment.forEach(function (e) {
      state.snap[snapKey(e.equipment_id, e.equipment_name, e.rental_alat_id, e.rekanan) + '|' + e.tier] = e.unit_price;
    });
  }

  function fill(tx) {
    stepStop();   // buka transaksi (lama) → form lengkap
    state.tx = tx;
    state.pending = false;
    loadErr.hidden = true;
    buildSnap(tx);

    // Field sederhana
    $$('[data-f]', form).forEach(function (el) {
      var v = tx[el.dataset.f];
      if (el.dataset.money !== undefined) MH.setMoney(el, v);
      else el.value = v == null ? '' : v;
    });
    syncMethod();
    syncTermin();
    syncPic();
    conflictCheck();
    setEvPoint(tx.event_lat, tx.event_lng, { silent: true, pan: true });
    evLast = ''; ev.pick = false; evMsg.hidden = true;
    // Ada link tapi belum ada titik (data lama / link tak terbaca) → tawarkan menentukan titik di peta
    if ((tx.event_lat === null || tx.event_lat === undefined) && String(tx.shareloc || '').trim()) {
      evMsg.innerHTML = '<p class="evloc__info">Belum ada titik untuk absen intern di lokasi. <button type="button" class="evloc__link" data-ev-pick>Tentukan di peta</button></p>';
      evMsg.hidden = false;
    }
    // Transport
    $$('[data-transport]', form).forEach(function (el) { MH.setMoney(el, tx.transport[el.dataset.transport]); });

    // Customer
    setCustomer(tx.customer_id ? findCustomer(tx.customer_id) || {
      id: tx.customer_id, code: tx.customer.code, name: tx.customer.name, vendor: tx.customer.vendor
    } : null, tx.customer ? tx.customer.total_order : null);

    // Crew & alat (minimal baris default)
    crewBody.innerHTML = '';
    var crew = tx.crew.slice();
    while (crew.length < DEFAULT_CREW_ROWS) crew.push({ name: '', role: '', honor: 0 });
    crew.forEach(addCrewRow);

    if (MH.plotKamera) MH.plotKamera.set(tx.plot_kamera);   // Plotting Kamera Live Cam (tab Crew)

    eqBody.innerHTML = '';
    var eq = tx.equipment.slice();
    while (eq.length < DEFAULT_EQ_ROWS) eq.push({ equipment_id: null, equipment_name: '', tier: 'normal', unit_price: 0, qty: 1, days: 1 });
    eq.forEach(addEqRow);

    ownBody.innerHTML = '';
    var own = (tx.inventory || []).slice();
    while (own.length < 2) own.push({ item_id: null, item_name: '', qty: 1 });
    own.forEach(addOwnRow);

    $('#eb-inv').textContent = tx.invoice_no;
    markCurrent();
    editor.hidden = false;
    tabGo('1', { noScroll: true });       // selalu mulai dari tab pertama
    setListOpen(false);                   // daftar invoice dilipat → editor langsung terlihat
    listToggle.hidden = false;
    // Putar ulang efek zoom tiap kali transaksi dibuka
    editor.style.animation = 'none'; void editor.offsetWidth; editor.style.animation = '';
    recalc();
    setStatus('saved', tx.updated_at);

    // URL bisa dibagikan: transaksi.php?inv=...
    var url = 'transaksi.php?inv=' + encodeURIComponent(tx.invoice_no);
    if (location.search !== '?inv=' + encodeURIComponent(tx.invoice_no)) history.replaceState(null, '', url);
  }

  /* =========================================================
     1. Combobox customer
     ========================================================= */
  var custInput = $('#f-customer');

  function findCustomer(id) { return state.customers.find(function (c) { return c.id === id; }) || null; }

  function setCustomer(c, totalOrder) {
    state.customer = c;
    custInput.value = c ? c.code : '';
    $('#f-cname').value = c ? c.name : '';
    $('#f-cvendor').value = c ? (c.vendor || '—') : '';
    $('#f-corder').value = c ? (totalOrder != null ? totalOrder : (c.tx_count || 0)) + 'x' : '';
    $('#eb-cust').textContent = c ? '· ' + c.name : '';
  }

  MH.combobox(custInput, {
    source: function () { return state.customers; },
    filter: function (c, q) { return (c.code + ' ' + c.name + ' ' + (c.vendor || '')).toLowerCase().indexOf(q) !== -1; },
    render: function (c) {
      return '<span class="combo__code num">' + esc(c.code) + '</span>' +
             '<span class="combo__name">' + esc(c.name) + '</span>' +
             '<span class="combo__meta">' + esc(c.vendor || '') + '</span>';
    },
    onSelect: function (c) {
      var changed = !state.customer || state.customer.id !== c.id;
      // Total order: +1 bila transaksi ini belum terhitung untuk customer tsb
      var already = state.tx && state.tx.customer_id === c.id;
      setCustomer(c, (c.tx_count || 0) + (already ? 0 : 1));
      // WhatsApp ikut terisi bila masih kosong
      var wa = $('#f-wa');
      if (!wa.value && c.whatsapp) wa.value = c.whatsapp;
      if (changed) changedForm();
    },
    // Belum terdaftar → daftarkan customer baru langsung dari form transaksi
    addLabel: function (q) {
      return '<i class="ri-user-add-line" aria-hidden="true"></i><span>Daftarkan customer baru <b>' + esc(q) + '</b></span>';
    },
    onAdd: function (q) { openNewCustomer(q); }
  });

  /* Pop-up "Daftarkan Customer Baru" (dialog #nc-modal) → POST api/customers.php → langsung dipilih */
  var ncModal = $('#nc-modal'), ncForm = $('#nc-form'), ncErr = $('#nc-error'), ncSave = $('#nc-save');
  var NC_WA = /^\+?\d{8,16}$/;
  function openNewCustomer(q) {
    if (!ncModal) return;
    ncForm.reset();
    ncErr.hidden = true;
    ncForm.elements.name.value = q || '';
    ncForm.elements.whatsapp.value = $('#f-wa').value || '';
    MH.openModal(ncModal);
    setTimeout(function () { (q ? ncForm.elements.vendor : ncForm.elements.name).focus(); }, 50);
  }
  function ncError(msg, input) {
    ncErr.innerHTML = MH.errorHtml(msg);
    ncErr.hidden = false;
    if (input) { input.classList.add('is-invalid'); input.focus(); }
  }
  if (ncForm) {
    ncForm.addEventListener('input', function (e) { e.target.classList.remove('is-invalid'); ncErr.hidden = true; });
    ncForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = ncForm.elements, name = f.name.value.trim(), wa = f.whatsapp.value.replace(/[\s\-.()]+/g, '');
      if (!name) return ncError('Nama customer wajib diisi.', f.name);
      if (wa && !NC_WA.test(wa)) return ncError('No. WhatsApp tidak valid.', f.whatsapp);
      ncSave.disabled = true; ncSave.classList.add('is-loading');
      MH.api('api/customers.php', { method: 'POST', body: { name: name, vendor: f.vendor.value.trim(), whatsapp: wa } })
        .then(function (d) {
          var c = d.item;
          state.customers.push(c);
          setCustomer(c, (c.tx_count || 0) + 1);
          MH.closeModal(ncModal);
          setTimeout(function () { custInput.blur(); }, 0);   // fokus kembali ke kolom ID → jangan buka daftar lagi
          if (!$('#f-wa').value && c.whatsapp) $('#f-wa').value = c.whatsapp;
          changedForm();
          MH.toast('Customer ' + c.code + ' terdaftar');
        }, function (err) { ncError(err.message); })
        .then(function () { ncSave.disabled = false; ncSave.classList.remove('is-loading'); });
    });
  }
  // Ketikan yang tidak dipilih dikembalikan ke customer terpilih
  custInput.addEventListener('blur', function () {
    setTimeout(function () { custInput.value = state.customer ? state.customer.code : ''; }, 150);
  });

  /* =========================================================
     5. Crew
     ========================================================= */
  var crewBody = $('#crew-body');
  var ROLES = MH_DATA.crew_roles || [];

  /** <option> role crew; role lama di luar daftar tetap ditampilkan agar tidak hilang */
  function roleOptions(current) {
    var list = ROLES.slice();
    if (current && list.indexOf(current) === -1) list.push(current);
    return '<option value="">Pilih role…</option>' + list.map(function (r) {
      return '<option value="' + esc(r) + '"' + (r === current ? ' selected' : '') + '>' + esc(r) + '</option>';
    }).join('');
  }

  /* ---------------------------------------------------------
     Nama Crew = combobox akun (In-house, Freelance, Intern).
     Pilih akun → tr.dataset.userId terisi (job muncul di Jadwal Saya akun itu).
     Ketik bebas → crew "Tanpa akun" (user_id kosong), kecuali namanya sama persis dengan SATU akun.
     --------------------------------------------------------- */
  var ACCOUNTS = MH_DATA.crew_accounts || [];
  var TIPE_LABEL = { inhouse: 'In-house', freelance: 'Freelance', intern: 'Intern', admin: 'Admin' };
  var accById = {}, accByName = {};
  ACCOUNTS.forEach(function (a) {
    accById[a.id] = a;
    var k = nameKey(a.name);
    accByName[k] = k in accByName ? null : a;   // nama dipakai > 1 akun → tidak ditautkan otomatis
  });

  function initials(name) {
    return String(name || '').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
  }
  function accMeta(a) { return [a.jabatan, a.divisi].filter(Boolean).join(' · '); }

  /** Tampilan tautan baris: avatar inisial (tertaut) / "Tanpa akun" (nama diketik bebas) / kosong */
  function syncCrewLink(tr) {
    var uid = Number(tr.dataset.userId) || 0, a = uid ? accById[uid] : null;
    var tipe = a ? a.tipe : (tr.dataset.userTipe || '');
    var name = $('[data-c="name"]', tr).value.trim();
    var av = $('[data-c-av]', tr), tag = $('[data-c-tag]', tr), honor = $('[data-c="honor"]', tr);
    av.hidden = !uid;
    av.textContent = uid ? initials(a ? a.name : name) : '';
    av.title = uid ? (a ? a.name + ' · ' + (TIPE_LABEL[a.tipe] || '') : 'Akun tertaut') : '';
    if (uid && tipe) {
      tag.hidden = false;
      tag.className = 'crew-tag crew-tag--' + tipe;
      tag.textContent = TIPE_LABEL[tipe] || tipe;
      tag.title = tipe === 'intern' ? 'Intern tidak punya slip gaji — Honor + UM boleh 0' : 'Tertaut ke akun · muncul di Jadwal Saya';
    } else if (!uid && name) {
      tag.hidden = false;
      tag.className = 'crew-tag crew-tag--none';
      tag.textContent = 'Tanpa akun';
      tag.title = 'Tidak akan muncul di Jadwal Saya';
    } else {
      tag.hidden = true;
    }
    honor.placeholder = tipe === 'intern' ? '0 (intern)' : '0';
  }

  function setCrewAccount(tr, a) {
    if (a) {
      tr.dataset.userId = a.id;
      tr.dataset.userTipe = a.tipe;
      $('[data-c="name"]', tr).value = a.name;
    } else {
      delete tr.dataset.userId;
      delete tr.dataset.userTipe;
    }
    syncCrewLink(tr);
  }

  function addCrewRow(c) {
    var tr = document.createElement('tr');
    tr.innerHTML =
      '<td class="c muted num" data-no></td>' +
      '<td><div class="crew-who"><span class="crew__av crew-who__av" data-c-av hidden aria-hidden="true"></span>' +
        '<input class="input" data-c="name" maxlength="150" autocomplete="off" data-noac readonly placeholder="Cari akun atau ketik nama…" aria-label="Nama crew">' +
        '<span class="crew-tag" data-c-tag hidden></span></div></td>' +
      '<td><select class="input" data-c="role" aria-label="Role">' + roleOptions(c.role) + '</select></td>' +
      '<td><input class="input input--money" data-c="honor" placeholder="0" aria-label="Honor + UM"></td>' +
      '<td><button type="button" class="btn-icon" data-del aria-label="Hapus baris crew">' + MH.icon('trash') + '</button></td>';
    $('[data-c="name"]', tr).value = c.name || '';
    if (c.user_id) { tr.dataset.userId = c.user_id; if (c.user_tipe) tr.dataset.userTipe = c.user_tipe; }
    var h = $('[data-c="honor"]', tr);
    MH.moneyInput(h);
    MH.setMoney(h, c.honor);
    crewBody.appendChild(tr);
    renumber(crewBody);
    syncCrewLink(tr);
    return tr;
  }

  MH.comboDelegate(crewBody, {
    match: '[data-c="name"]',
    source: function () { return ACCOUNTS; },
    filter: function (a, q) { return (a.name + ' ' + (a.jabatan || '') + ' ' + (a.divisi || '') + ' ' + (TIPE_LABEL[a.tipe] || '')).toLowerCase().indexOf(q) !== -1; },
    render: function (a) {
      return '<span class="crew__av combo__av" aria-hidden="true">' + esc(initials(a.name)) + '</span>' +
             '<span class="combo__name">' + esc(a.name) + (accMeta(a) ? '<small class="combo__sub">' + esc(accMeta(a)) + '</small>' : '') + '</span>' +
             '<span class="crew-tag crew-tag--' + esc(a.tipe) + '">' + esc(TIPE_LABEL[a.tipe] || a.tipe) + '</span>';
    },
    minWidth: 320,
    onSelect: function (a, input) {
      var tr = input.closest('tr');
      setCrewAccount(tr, a);
      changedForm();
    }
  });

  // Mengetik: tautan lepas bila nama tidak lagi sama dengan akun tertaut; nama sama persis dengan satu akun → tertaut
  crewBody.addEventListener('input', function (e) {
    if (!e.target.matches('[data-c="name"]')) return;
    var tr = e.target.closest('tr'), k = nameKey(e.target.value);
    var cur = accById[Number(tr.dataset.userId) || 0];
    if (cur && nameKey(cur.name) === k) return;
    var hit = k ? accByName[k] : null;
    if (hit) { tr.dataset.userId = hit.id; tr.dataset.userTipe = hit.tipe; }
    else if (tr.dataset.userId && (!cur || nameKey(cur.name) !== k)) { delete tr.dataset.userId; delete tr.dataset.userTipe; }
    syncCrewLink(tr);
  });

  /* ---------------------------------------------------------
     PIC Event = combobox Admin + crew (pic_accounts). Admin hanya ada di sini, tidak di Nama Crew.
     Disimpan sebagai nama (kolom pic); nama yang sama dengan satu akun tampil tertaut (avatar + tipe).
     --------------------------------------------------------- */
  var picInput = $('#f-pic');
  var PIC_ACCOUNTS = MH_DATA.pic_accounts || ACCOUNTS, picByName = {};
  PIC_ACCOUNTS.forEach(function (a) { var k = nameKey(a.name); picByName[k] = k in picByName ? null : a; });
  function syncPic() {
    var a = picByName[nameKey(picInput.value)] || null;
    var av = $('#f-pic-av'), tag = $('#f-pic-tag');
    av.hidden = !a;
    av.textContent = a ? initials(a.name) : '';
    av.title = a ? a.name + (accMeta(a) ? ' · ' + accMeta(a) : '') : '';
    tag.hidden = !a;
    if (a) { tag.className = 'crew-tag crew-tag--' + a.tipe; tag.textContent = TIPE_LABEL[a.tipe] || a.tipe; }
  }
  MH.combobox(picInput, {
    source: function () { return PIC_ACCOUNTS; },
    filter: function (a, q) { return (a.name + ' ' + (a.jabatan || '') + ' ' + (a.divisi || '') + ' ' + (TIPE_LABEL[a.tipe] || '')).toLowerCase().indexOf(q) !== -1; },
    render: function (a) {
      return '<span class="crew__av combo__av" aria-hidden="true">' + esc(initials(a.name)) + '</span>' +
             '<span class="combo__name">' + esc(a.name) + (accMeta(a) ? '<small class="combo__sub">' + esc(accMeta(a)) + '</small>' : '') + '</span>' +
             '<span class="crew-tag crew-tag--' + esc(a.tipe) + '">' + esc(TIPE_LABEL[a.tipe] || a.tipe) + '</span>';
    },
    minWidth: 320,
    onSelect: function (a) {
      if (picInput.value === a.name) return;
      picInput.value = a.name;
      syncPic();
      changedForm();
    }
  });
  picInput.addEventListener('input', syncPic);

  $('#crew-add').addEventListener('click', function () {
    var tr = addCrewRow({});
    $('input', tr).focus();
  });

  /* =========================================================
     2b. Koordinat lokasi event (opsional) — tempel koordinat / link Google Maps
         (diparse di server, parser sama dengan Pengaturan → Lokasi Absen) + peta pin.
         Dipakai untuk absen intern di lokasi event pada hari H.
     ========================================================= */
  var ev = { lat: null, lng: null, map: null, marker: null, circle: null };
  var evMsg = $('#evloc-msg'), evMapEl = $('#evloc-map'), evL = null;
  var EV_RADIUS = Number(MH_DATA.radius_event) || 100;
  var EV_PUSAT = [-7.9666, 112.6326];   // pusat peta saat menentukan titik manual (Kota Malang)

  function evRound(n) { return Math.round(n * 1e7) / 1e7; }

  function evDraw(pan) {
    var has = ev.lat !== null && ev.lng !== null;
    $('#evloc-point').hidden = !has;
    evMapEl.hidden = !has && !ev.pick;
    if (has) {
      ev.pick = false;
      $('#evloc-coord').textContent = ev.lat.toFixed(6) + ', ' + ev.lng.toFixed(6);
      $('#evloc-maps').href = MH.mapsUrl(ev.lat, ev.lng);
    }
    if (!has && !ev.pick) return;
    MH.leaflet().then(function (L) {
      evL = L;
      if (!has) {   // mode "Tentukan di peta": peta Malang tanpa pin, ketuk peta untuk memasang titik
        if (!ev.map) {
          ev.map = MH.map(L, evMapEl, EV_PUSAT, 13);
          ev.map.on('click', function (e) { setEvPoint(e.latlng.lat, e.latlng.lng, { pan: false }); });
        }
        if (ev.marker) { ev.map.removeLayer(ev.marker); ev.map.removeLayer(ev.circle); ev.marker = ev.circle = null; }   // pin lama (setelah Hapus titik)
        ev.map.invalidateSize();
        ev.map.setView(EV_PUSAT, 13);
        return;
      }
      var ll = [ev.lat, ev.lng];
      if (!ev.map) {
        ev.map = MH.map(L, evMapEl, ll, 17);
        ev.map.on('click', function (e) { setEvPoint(e.latlng.lat, e.latlng.lng, { pan: false }); });
      }
      ev.map.invalidateSize();
      if (!ev.marker) {
        ev.marker = L.marker(ll, { draggable: true, icon: MH.pinIcon(L), keyboard: true, title: 'Titik lokasi event' }).addTo(ev.map);
        ev.marker.on('dragend', function () { var p = ev.marker.getLatLng(); setEvPoint(p.lat, p.lng, { pan: false }); });
        ev.circle = L.circle(ll, { radius: EV_RADIUS, color: '#0A0A0A', weight: 1.5, fillColor: '#0A0A0A', fillOpacity: 0.08 }).addTo(ev.map);
      } else {
        ev.marker.setLatLng(ll);
        ev.circle.setLatLng(ll);
      }
      if (pan) ev.map.setView(ll, Math.max(ev.map.getZoom(), 17));
    }).catch(function (err) {
      evMapEl.hidden = true;
      evMsg.innerHTML = MH.errorHtml(err.message);
      evMsg.hidden = false;
    });
  }

  /** Atur titik event. opts.silent = dari data server (tidak memicu autosave) */
  function setEvPoint(lat, lng, opts) {
    opts = opts || {};
    var ok = typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng);
    ev.lat = ok ? evRound(lat) : null;
    ev.lng = ok ? evRound(lng) : null;
    if (ok) evMsg.hidden = true;
    evDraw(opts.pan !== false);
    if (!opts.silent) changedForm();
  }

  /* Titik dibaca otomatis dari kolom Lokasi event (shareloc) saat link ditempel / kolom ditinggalkan.
     Koordinat polos (mis. "-7.96, 112.63") diubah jadi link Google Maps supaya shareloc tetap bisa dibuka crew. */
  var evLast = '', evSeq = 0;
  function evParse() {
    var inp = $('#f-shareloc'), teks = inp.value.trim();
    if (teks === evLast) return;
    evLast = teks;
    evMsg.hidden = true;
    if (!teks) return;
    var seq = ++evSeq;
    evMsg.innerHTML = '<p class="evloc__info">Membaca titik lokasi…</p>';
    evMsg.hidden = false;
    MH.api('api/lokasi.php', { method: 'POST', body: { aksi: 'parse', teks: teks } })
      .then(function (d) {
        if (seq !== evSeq) return;
        evMsg.hidden = true;
        setEvPoint(d.lat, d.lng, { pan: true });
        if (!/^https?:\/\//i.test(teks)) {          // koordinat polos → simpan sebagai link Maps
          inp.value = MH.mapsUrl(evRound(d.lat), evRound(d.lng));
          evLast = inp.value;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })
      .catch(function () {
        if (seq !== evSeq) return;
        evMsg.innerHTML = '<p class="evloc__info">Titik tidak terbaca dari link ini (link tetap tersimpan). ' +
          '<button type="button" class="evloc__link" data-ev-pick>Tentukan di peta</button></p>';
        evMsg.hidden = false;
      });
  }
  $('#f-shareloc').addEventListener('change', evParse);
  evMsg.addEventListener('click', function (e) {
    if (!e.target.closest('[data-ev-pick]')) return;
    ev.pick = true;
    evMsg.innerHTML = '<p class="evloc__info">Ketuk lokasi event di peta. Pin bisa digeser setelahnya.</p>';
    evDraw(false);
  });
  $('#f-shareloc').addEventListener('paste', function () { setTimeout(evParse, 0); });
  $('#f-shareloc').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); evParse(); } });
  $('#evloc-clear').addEventListener('click', function () { setEvPoint(null, null, {}); });


  /* =========================================================
     6. Sewa alat
     ========================================================= */
  var eqBody = $('#eq-body');

  /** Harga per unit: snapshot bila alat+tarif sama dengan yang tersimpan, selain itu harga saat ini */
  function unitPrice(eqId, tier, name, rentalId, rekanan) {
    var k = snapKey(eqId, name, rentalId, rekanan) + '|' + tier;
    if (k in state.snap) return state.snap[k];
    if (rekanan) {
      var a = rentalId && state.rentalById[rentalId];
      return a ? rentalPrice(a, tier) : null;
    }
    if (!eqId) return null;
    var e = state.eqById[eqId];
    return e ? MH.tierPrice(e.price_normal, tier) : 0;
  }

  /* --- Rekanan Rental per baris: dropdown "Rental" (Omah Visual = Harga Alat, selain itu alat rekanan) --- */
  function rekById(id) { return state.rekanan.find(function (k) { return k.id === id; }) || null; }
  function rekByName(n) { n = String(n || '').toLowerCase(); return state.rekanan.find(function (k) { return k.nama.toLowerCase() === n; }) || null; }

  /** Harga per unit alat rekanan: j8 / j12 / j24, rd = diskon rekanan dari harga 24 jam (sama dengan rental_tier_price) */
  function rentalPrice(a, tier) {
    var rk = rekById(a.rekanan_id), h24 = a.harga_24 || 0;
    if (tier === 'j8') return a.harga_8 || 0;
    if (tier === 'j12') return a.harga_12 || 0;
    if (tier === 'rd') return rk && rk.diskon ? Math.round(h24 * (100 - rk.diskon) / 100) : h24;
    return h24;
  }

  /** Pilihan tarif sebuah baris: Omah Visual = Normal/Diskon; rekanan = harga yang tersedia (+ diskon rekanan) */
  function tierOptions(tr, keep) {
    var rek = tr.dataset.rek;
    if (!rek) return TIERS.concat(keep === TIER_LEGACY[0] ? [TIER_LEGACY] : []);
    var rk = rekByName(rek), a = state.rentalById[tr.dataset.rentalId];
    var pool = a ? [a] : state.rental.filter(function (x) { return rk && x.rekanan_id === rk.id; });
    var has = function (k) { return pool.some(function (x) { return x[k] !== null; }); };
    var opts = [];
    if (has('harga_8')) opts.push(['j8', '8 Jam']);
    if (has('harga_12')) opts.push(['j12', '12 Jam']);
    if (has('harga_24') || !opts.length) opts.push(['j24', '24 Jam']);
    if (rk && rk.diskon && has('harga_24')) opts.push(['rd', 'Diskon ' + rk.diskon + '%']);
    if (keep && !opts.some(function (o) { return o[0] === keep; })) {
      opts.push([keep, { j8: '8 Jam', j12: '12 Jam', j24: '24 Jam', rd: 'Diskon' }[keep] || keep]);
    }
    return opts;
  }

  function fillTiers(tr, want) {
    var sel = $('[data-e="tier"]', tr), opts = tierOptions(tr, want);
    sel.innerHTML = opts.map(function (t) { return '<option value="' + t[0] + '">' + esc(t[1]) + '</option>'; }).join('');
    var ok = opts.some(function (o) { return o[0] === want; });
    sel.value = ok ? want : (tr.dataset.rek ? (opts.some(function (o) { return o[0] === 'j24'; }) ? 'j24' : opts[0][0]) : 'normal');
  }

  /** Dropdown Rental: Omah Visual + semua rekanan (rekanan yang sudah dihapus tetap tampil di baris lama) */
  function rekSelectHtml(rek) {
    var o = '<option value="">Omah Visual</option>' + state.rekanan.map(function (k) {
      return '<option value="' + esc(k.nama) + '">' + esc(k.nama) + '</option>';
    }).join('');
    if (rek && !rekByName(rek)) o += '<option value="' + esc(rek) + '">' + esc(rek) + ' (dihapus)</option>';
    return '<select class="input" data-e="rek" aria-label="Rental">' + o + '</select>';
  }

  var eqSeq = 0; // nama unik per baris alat (anti-autofill)

  function addEqRow(r) {
    var tr = document.createElement('tr');
    tr.dataset.eqId = r.equipment_id || '';
    tr.dataset.eqName = r.equipment_name || '';
    tr.dataset.rek = r.rekanan || '';
    tr.dataset.rentalId = r.rental_alat_id || '';
    tr.innerHTML =
      '<td class="c muted num" data-no></td>' +
      '<td>' + rekSelectHtml(r.rekanan) + '</td>' +
      '<td><input class="input" type="search" data-field="equipment" name="q_alt_' + (++eqSeq) + '" placeholder="Pilih alat…" aria-label="Nama alat"' +
        ' autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly></td>' +
      '<td><select class="input" data-e="tier" aria-label="Tarif"></select></td>' +
      '<td class="r num" data-e="price"></td>' +
      '<td><input class="input num" data-e="qty" type="number" min="0" max="9999" inputmode="numeric" aria-label="Qty"></td>' +
      '<td><input class="input num" data-e="days" type="number" min="0" max="999" inputmode="numeric" aria-label="Day"></td>' +
      '<td class="r num strong" data-e="total"></td>' +
      '<td><button type="button" class="btn-icon" data-del aria-label="Hapus baris alat">' + MH.icon('trash') + '</button></td>';

    $('[data-field="equipment"]', tr).value = r.equipment_name || '';
    $('[data-e="rek"]', tr).value = r.rekanan || '';
    fillTiers(tr, r.tier || (r.rekanan ? 'j24' : 'normal'));
    $('[data-e="qty"]', tr).value = r.qty != null ? r.qty : 1;
    $('[data-e="days"]', tr).value = r.days != null ? r.days : 1;

    eqBody.appendChild(tr);
    renumber(eqBody);
    return tr;
  }

  /** Isi baris dengan alat terpilih; harga sewa & total dihitung ulang di recalc() lalu autosave */
  function setRowEquipment(tr, e) {
    var rental = !!tr.dataset.rek;
    tr.dataset.eqId = e && !rental ? e.id : '';
    tr.dataset.rentalId = e && rental ? e.id : '';
    tr.dataset.eqName = e ? (rental ? e.nama : e.name) : '';
    $('[data-field="equipment"]', tr).value = tr.dataset.eqName;
    if (rental) fillTiers(tr, $('[data-e="tier"]', tr).value);   // harga yang tersedia bisa beda per alat
    changedForm();
  }

  /** Daftar alat untuk baris ini: Harga Alat (Omah Visual) atau alat rekanan terpilih */
  function rowSource(tr) {
    var rk = tr && tr.dataset.rek ? rekByName(tr.dataset.rek) : null;
    if (tr && tr.dataset.rek) return rk ? state.rental.filter(function (a) { return a.rekanan_id === rk.id; }) : [];
    return state.equipment;
  }

  // Ganti rental di sebuah baris → pilihan alat dikosongkan, tarif mengikuti rekanan
  eqBody.addEventListener('change', function (ev) {
    var sel = ev.target;
    if (!sel.matches('[data-e="rek"]')) return;
    var tr = sel.closest('tr');
    tr.dataset.rek = sel.value;
    tr.dataset.eqId = ''; tr.dataset.rentalId = ''; tr.dataset.eqName = '';
    $('[data-field="equipment"]', tr).value = '';
    fillTiers(tr, sel.value ? 'j24' : 'normal');
    changedForm();
    $('[data-field="equipment"]', tr).focus();
  });

  // Satu combobox untuk SEMUA baris (dari database, baris default, maupun "Tambah alat")
  MH.comboDelegate(eqBody, {
    match: '[data-field="equipment"]',
    source: function (input) { return rowSource(input && input.closest('tr')); },
    filter: function (e, q) { return ((e.name || e.nama) + ' ' + (e.category || e.kategori)).toLowerCase().indexOf(q) !== -1; },
    render: function (e) {
      if (e.nama !== undefined) {   // alat rekanan: harga 24 jam (atau harga yang ada)
        var h = e.harga_24 !== null ? e.harga_24 : (e.harga_12 !== null ? e.harga_12 : e.harga_8);
        return '<span class="combo__name">' + esc(e.nama) + '</span>' +
               '<span class="combo__price num">' + (h === null ? 'Belum diisi' : rp(h)) + '</span>';
      }
      return '<span class="combo__name">' + esc(e.name) + '</span>' +
             '<span class="combo__price num">' + (e.price_normal === null ? 'Belum diisi' : rp(e.price_normal)) + '</span>';
    },
    minWidth: 380,
    onSelect: function (e, input, tr) { if (tr) setRowEquipment(tr, e); }
  });

  // Ketikan bebas saat keluar dari input: cocokkan nama persis, selain itu kembali ke pilihan sebelumnya
  eqBody.addEventListener('focusout', function (ev) {
    var input = ev.target;
    if (!input.matches('[data-field="equipment"]')) return;
    var tr = input.closest('[data-row]');
    setTimeout(function () {
      if (!tr || !tr.isConnected || document.activeElement === input) return;
      var v = input.value.trim().toLowerCase();
      if (v === (tr.dataset.eqName || '').toLowerCase()) { input.value = tr.dataset.eqName; return; }
      if (!v) { if (tr.dataset.eqId) setRowEquipment(tr, null); return; }
      var hit = rowSource(tr).find(function (e) { return String(e.name || e.nama).toLowerCase() === v; });
      if (hit) setRowEquipment(tr, hit);
      else input.value = tr.dataset.eqName;
    }, 0);
  });

  $('#eq-add').addEventListener('click', function () {
    var tr = addEqRow({ tier: 'normal', qty: 1, days: 1 });
    $('[data-field="equipment"]', tr).focus();
  });

  /* =========================================================
     7. Alat inventaris milik sendiri (tanpa harga, tampil di SPK)
     ========================================================= */
  var ownBody = $('#own-body');
  var INVENTORY = MH_DATA.inventory || [];
  var invById = {};
  INVENTORY.forEach(function (it) { invById[it.id] = it; });
  var ownSeq = 0;

  function addOwnRow(r) {
    var tr = document.createElement('tr');
    tr.dataset.itemId = r.item_id || '';
    tr.dataset.itemName = r.item_name || '';
    tr.innerHTML =
      '<td class="c muted num" data-no></td>' +
      '<td><input class="input" type="search" data-field="own" name="q_inv_' + (++ownSeq) + '" placeholder="Pilih barang inventaris…" aria-label="Nama barang"' +
        ' autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly></td>' +
      '<td class="muted" data-o="cat"></td>' +
      '<td class="r num muted" data-o="stock"></td>' +
      '<td><input class="input num" data-o="qty" type="number" min="1" max="9999" inputmode="numeric" aria-label="Qty"></td>' +
      '<td><button type="button" class="btn-icon" data-del aria-label="Hapus baris barang">' + MH.icon('trash') + '</button></td>';
    $('[data-field="own"]', tr).value = r.item_name || '';
    $('[data-o="qty"]', tr).value = r.qty != null ? r.qty : 1;
    fillOwnInfo(tr);
    ownBody.appendChild(tr);
    renumber(ownBody);
    return tr;
  }

  function fillOwnInfo(tr) {
    var it = invById[tr.dataset.itemId];
    $('[data-o="cat"]', tr).textContent = it ? it.category : (tr.dataset.itemName ? 'Sudah dihapus' : '');
    $('[data-o="stock"]', tr).textContent = it ? it.qty + ' unit' : '';
  }

  function setRowOwn(tr, it) {
    tr.dataset.itemId = it ? it.id : '';
    tr.dataset.itemName = it ? it.name : '';
    $('[data-field="own"]', tr).value = it ? it.name : '';
    fillOwnInfo(tr);
    changedForm();
  }

  MH.comboDelegate(ownBody, {
    match: '[data-field="own"]',
    source: function () { return INVENTORY; },
    filter: function (it, q) { return (it.name + ' ' + it.category).toLowerCase().indexOf(q) !== -1; },
    render: function (it) {
      return '<span class="combo__name">' + esc(it.name) + '</span>' +
             '<span class="combo__price">' + esc(it.category) + ' · <span class="num">' + it.qty + '</span> unit</span>';
    },
    minWidth: 380,
    onSelect: function (it, input, tr) { if (tr) setRowOwn(tr, it); }
  });

  ownBody.addEventListener('focusout', function (ev) {
    var input = ev.target;
    if (!input.matches('[data-field="own"]')) return;
    var tr = input.closest('[data-row]');
    setTimeout(function () {
      if (!tr || !tr.isConnected || document.activeElement === input) return;
      var v = input.value.trim().toLowerCase();
      if (v === (tr.dataset.itemName || '').toLowerCase()) { input.value = tr.dataset.itemName; return; }
      if (!v) { if (tr.dataset.itemName) setRowOwn(tr, null); return; }
      var hit = INVENTORY.find(function (it) { return it.name.toLowerCase() === v; });
      if (hit) setRowOwn(tr, hit);
      else input.value = tr.dataset.itemName;
    }, 0);
  });

  $('#own-add').addEventListener('click', function () {
    var tr = addOwnRow({ qty: 1 });
    $('[data-field="own"]', tr).focus();
  });

  /** Baris data (tanpa baris peringatan bentrok) */
  function rows(tbody) { return $$('tr:not(.row-note)', tbody); }

  /* =========================================================
     Bentrok jadwal — crew / alat yang sama di tanggal & jam yang
     tumpang tindih dengan transaksi lain (dicek server, api/schedule.php).
     Hanya peringatan: transaksi tetap boleh disimpan.
     ========================================================= */
  function nameKey(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  var conflictReq = 0;

  var conflictCheck = MH.debounce(function () {
    if (!state.tx) return;
    var id = ++conflictReq;
    var body = {
      invoice_no: state.tx.invoice_no,
      event_date: $('#f-date').value,
      standby_time: $('#f-standby').value,
      load_in_time: $('#f-loadin').value,
      load_out_time: state.tx.load_out_time || '',   // tidak ada di form; pakai nilai tersimpan
      status: $('#f-status').value,
      crew: rows(crewBody).map(function (tr) { return $('[data-c="name"]', tr).value; }),
      equipment: rows(eqBody).map(function (tr) {
        return { equipment_id: Number(tr.dataset.eqId) || 0, qty: Number($('[data-e="qty"]', tr).value) || 0 };
      })
    };
    if (!body.event_date) { renderConflicts({ crew: {}, equipment: {} }); return; }
    MH.api('api/schedule.php', { method: 'POST', body: body })
      .then(function (d) { if (id === conflictReq) renderConflicts(d); })
      .catch(function () { /* peringatan saja: abaikan bila gagal */ });
  }, 500);

  function noteRow(tr, texts, cols) {
    var n = document.createElement('tr');
    n.className = 'row-note';
    n.innerHTML = '<td></td><td colspan="' + (cols - 1) + '"><div class="conflict-note">' + MH.icon('warn') +
      '<ul>' + texts.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div></td>';
    tr.after(n);
  }

  function renderConflicts(d) {
    $$('tr.row-note', form).forEach(function (n) { n.remove(); });
    rows(crewBody).forEach(function (tr) {
      var k = nameKey($('[data-c="name"]', tr).value);
      if (k && d.crew[k]) noteRow(tr, d.crew[k], 5);
    });
    rows(eqBody).forEach(function (tr) {
      var t = tr.dataset.eqId && d.equipment[tr.dataset.eqId];
      if (t) noteRow(tr, t, 9);
    });
  }

  /** Nomor urut tampil + data-row (indeks baris) untuk event delegation */
  function renumber(tbody) {
    rows(tbody).forEach(function (tr, i) {
      tr.dataset.row = i;
      var no = $('[data-no]', tr);
      if (no) no.textContent = i + 1;
    });
  }

  // Hapus baris (crew & alat)
  form.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (!del) return;
    var tr = del.closest('tr'), tbody = tr.parentNode;
    var note = tr.nextElementSibling;
    if (note && note.classList.contains('row-note')) note.remove();   // peringatan bentrok baris ini
    tr.remove();
    renumber(tbody);
    changedForm();
  });

  /* =========================================================
     Kumpulkan data & hitung live
     ========================================================= */
  function collect() {
    var d = { invoice_no: state.tx.invoice_no, customer_id: state.customer ? state.customer.id : null, transport: {}, crew: [], equipment: [] };
    $$('[data-f]', form).forEach(function (el) {
      d[el.dataset.f] = el.dataset.money !== undefined ? MH.parseRupiah(el.value) : el.value;
    });
    $$('[data-transport]', form).forEach(function (el) { d.transport[el.dataset.transport] = MH.parseRupiah(el.value); });
    d.event_lat = ev.lat; d.event_lng = ev.lng;
    rows(crewBody).forEach(function (tr) {
      d.crew.push({ name: $('[data-c="name"]', tr).value, role: $('[data-c="role"]', tr).value, honor: MH.parseRupiah($('[data-c="honor"]', tr).value),
                    user_id: Number(tr.dataset.userId) || null, user_tipe: tr.dataset.userTipe || null });
    });
    rows(eqBody).forEach(function (tr) {
      d.equipment.push({
        equipment_id: tr.dataset.eqId ? Number(tr.dataset.eqId) : null,
        equipment_name: tr.dataset.eqName || '',
        rental_alat_id: tr.dataset.rentalId ? Number(tr.dataset.rentalId) : null,
        rekanan: tr.dataset.rek || null,
        tier: $('[data-e="tier"]', tr).value,
        qty: Math.max(0, parseInt($('[data-e="qty"]', tr).value, 10) || 0),
        days: Math.max(0, parseInt($('[data-e="days"]', tr).value, 10) || 0)
      });
    });
    if (MH.plotKamera) d.plot_kamera = MH.plotKamera.get();
    d.inventory = [];
    rows(ownBody).forEach(function (tr) {
      if (!tr.dataset.itemName) return;
      d.inventory.push({
        item_id: tr.dataset.itemId ? Number(tr.dataset.itemId) : null,
        item_name: tr.dataset.itemName,
        qty: Math.max(1, parseInt($('[data-o="qty"]', tr).value, 10) || 1)
      });
    });
    return d;
  }

  function setText(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; }

  function recalc() {
    var d = collect();

    var tTr = 0;
    Object.keys(d.transport).forEach(function (k) { tTr += d.transport[k]; });
    var tCr = d.crew.reduce(function (s, c) { return s + c.honor; }, 0);

    var tEq = 0;
    rows(eqBody).forEach(function (tr, i) {
      var r = d.equipment[i];
      var unit = unitPrice(r.equipment_id, r.tier, r.equipment_name, r.rental_alat_id, r.rekanan);
      var total = (unit || 0) * r.qty * r.days;
      tEq += total;
      $('[data-e="price"]', tr).textContent = unit !== null ? rp(unit) : '—';
      $('[data-e="total"]', tr).textContent = unit !== null ? rp(total) : '—';
    });

    var ops = tTr + tCr + tEq;
    var net = d.revenue - ops;
    var sisa = Math.max(0, d.revenue - d.dp);

    setText('t-transport', rp(tTr));
    setText('t-crew', rp(tCr));
    setText('t-eq', rp(tEq));
    setText('t-own', d.inventory.reduce(function (s, o) { return s + o.qty; }, 0) + ' unit');
    updateBadges(d);
    setText('s-ops', rp(ops));
    setText('s-net', (net < 0 ? '− ' : '') + rp(Math.abs(net)));
    setText('s-margin', MH.pct(net, d.revenue, 1));
    setText('s-sisa', rp(sisa));
    setText('s-rev', rp(d.revenue));
    revSync();
    setText('a-total', rp(ops));
    setText('a-pct', MH.pct(ops, d.revenue, 2));
    // Ringkasan mini di langkah 3–5 stepper (.opsmini)
    var opsPct = d.revenue > 0 ? MH.pct(ops, d.revenue, 2) : 'isi revenue di langkah 1';
    $$('[data-ops="total"]', editor).forEach(function (el) { el.textContent = rp(ops); });
    // Batas operasional 40% dari revenue — lewat dari itu kotak ringkasan merah + label "Over batas 40%"
    var opsOver = d.revenue > 0 && ops / d.revenue > 0.4;
    $$('[data-ops="pct"]', editor).forEach(function (el) {
      el.textContent = opsPct;
      el.classList.toggle('is-empty', !(d.revenue > 0));
      el.closest('.opsmini').classList.toggle('is-over', opsOver);
    });
    setText('a-tr', rp(tTr));
    setText('a-cr', rp(tCr));
    setText('a-eq', rp(tEq));

    var segs = $$('.compbar__seg', $('#a-bar'));
    [tTr, tCr, tEq].forEach(function (v, i) { segs[i].style.flexGrow = ops ? v : 0; });
    $('#a-bar').classList.toggle('is-empty', !ops);
    $('#a-pct').classList.toggle('is-high', opsOver);

    renderReminders(d, { ops: ops, net: net, sisa: sisa });
    renderSpk(d.crew);
  }

  /* =========================================================
     Pusat Pengingat (kartu Akumulasi Operasional, #acc-card)
     Dihitung live dari isi form. Klik pengingat → buka tab & fokus ke field-nya.
     ========================================================= */
  var rmList = $('#rm-list'), rmState = $('#rm-state'), accCard = $('#acc-card');
  var ebRemind = $('#eb-remind');

  /** Selisih hari kalender dari hari ini ke tanggal event (negatif = sudah lewat); null bila kosong */
  function daysTo(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    if (!m) return null;
    var t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((new Date(+m[1], m[2] - 1, +m[3]) - t) / 864e5);
  }
  function hLabel(n) { return n === 0 ? 'hari ini' : n > 0 ? 'H-' + n : 'lewat ' + (-n) + ' hari'; }

  function renderReminders(d, x) {
    var items = [];
    var add = function (lvl, title, sub, tab, focus) { items.push({ lvl: lvl, title: title, sub: sub, tab: tab, focus: focus }); };
    var days = daysTo(d.event_date);

    // HANYA yang mendesak (sisanya sudah terlihat lewat persentase merah & titik merah di tab)
    if (!d.revenue) add('danger', 'Revenue belum diisi', 'Profit & invoice belum bisa dihitung', '6', '#f-revenue');
    else if (x.net < 0) add('danger', 'Rugi ' + rp(-x.net), 'Operasional ' + rp(x.ops) + ' melebihi revenue', '6', '#f-revenue');
    if (d.revenue && days !== null && days < 0 && x.sisa > 0 && d.termin_status !== 'Lunas') {
      add('danger', 'Tagihan belum lunas ' + rp(x.sisa), 'Event sudah ' + hLabel(days) + ' — kirim invoice ke klien', '7', '#inv-print');
    }
    if (d.revenue && days !== null && days >= 0 && days <= 3 && !d.dp) {
      add('danger', 'DP belum masuk', 'Event ' + hLabel(days), '6', '#f-dp');
    }
    if (!d.event_date) add('danger', 'Tanggal event belum diisi', 'Wajib untuk jadwal crew & SPK', '1', '#f-date');

    var danger = items.length;

    rmList.innerHTML = items.length ? items.map(function (it, i) {
      return '<li><button type="button" class="rm-item rm-item--' + it.lvl + '" data-rm="' + i + '">' +
        '<span class="rm-item__dot" aria-hidden="true"></span>' +
        '<span class="rm-item__txt"><b>' + esc(it.title) + '</b><small>' + esc(it.sub) + '</small></span>' +
        '<span class="rm-item__go" aria-hidden="true">Buka →</span></button></li>';
    }).join('') : '<li class="rm-ok">' + MH.icon('check') + '<span>Tidak ada yang mendesak.</span></li>';
    rmList._items = items;

    rmState.className = 'spot__state' + (danger ? ' is-danger' : ' is-ok');
    rmState.textContent = danger ? danger + ' mendesak' : 'Semua aman';
    accCard.classList.toggle('has-danger', danger > 0);

    ebRemind.hidden = !danger;
    $('#eb-remind-n').textContent = danger;
    ebRemind.title = items.length ? 'Lihat pengingat transaksi ini' : '';
  }

  function goReminder(it) {
    if (step && it.focus === '#f-revenue') stepGo(1);   // stepper: Revenue ada di langkah 1
    else if (it.tab !== '6' || !wide.matches) tabGo(it.tab, { noScroll: true });
    var el = $(it.focus, editor);
    if (!el) return;
    requestAnimationFrame(function () {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      try { el.focus({ preventScroll: true }); } catch (e) {}
    });
  }
  rmList.addEventListener('click', function (e) {
    var b = e.target.closest('[data-rm]');
    if (b && rmList._items) goReminder(rmList._items[Number(b.dataset.rm)]);
  });
  // Tombol lonceng di bar atas → tampilkan kartu pengingat
  ebRemind.addEventListener('click', function () {
    if (!wide.matches) tabGo('6', { noScroll: true });
    accCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    accCard.classList.remove('is-flash'); void accCard.offsetWidth; accCard.classList.add('is-flash');
    setTimeout(function () { accCard.classList.remove('is-flash'); }, 1600);
  });

  /* =========================================================
     Cetak SPK crew
     ========================================================= */
  var spkList = $('#spk-list'), spkTeam = $('#spk-team'), spkErr = $('#spk-error'),
      spkModal = $('#spk-modal'), spkHonor = $('#spk-honor');
  var spkPendingUrl = null;

  /** Crew yang akan tersimpan di server (aturan sama dengan tx_save: baris kosong dilewati) */
  function savedCrew(crew) {
    return crew.filter(function (c) { return c.name.trim() || c.role || c.honor > 0; });
  }

  function renderSpk(crew) {
    var list = savedCrew(crew);
    spkTeam.disabled = !list.length;
    if (!list.length) {
      spkList.innerHTML = '<li class="spk-list__empty">Belum ada crew. Isi nama crew di bagian 5.</li>';
      return;
    }
    spkList.innerHTML = list.map(function (c, i) {
      return '<li class="spk-list__row">' +
        '<span class="spk-list__no num">' + (i + 1) + '</span>' +
        '<span class="spk-list__who"><strong>' + esc(c.name.trim() || 'Nama belum diisi') + '</strong>' +
          '<span class="muted">' + esc(c.role || 'Jobdesk belum dipilih') + '</span></span>' +
        '<span class="spk-list__btns">' +
          (c.user_id && c.user_tipe === 'intern'
            ? '<button type="button" class="btn btn--secondary" data-ortu-crew="' + (i + 1) + '" title="Surat pemberitahuan & izin orang tua untuk anak magang">Surat Orang Tua</button>'
            : '') +
          '<button type="button" class="btn btn--secondary" data-spk-crew="' + (i + 1) + '">Cetak SPK</button>' +
        '</span>' +
      '</li>';
    }).join('');
  }

  /** Field penting yang masih kosong */
  function spkMissing() {
    var m = [];
    if (!$('#f-shareloc').value.trim()) m.push('Lokasi event (shareloc)');
    if (!$('#f-date').value) m.push('Tanggal Event');
    if (!$('#f-loadin').value) m.push('Jam Loading In');
    return m;
  }

  function spkUrl(crewNo) {
    var u = 'spk.php?inv=' + encodeURIComponent(state.tx.invoice_no);
    if (crewNo) u += '&crew=' + crewNo + (spkHonor.checked ? '&honor=1' : '');
    return u;
  }

  /** Buka tab baru langsung (masih dalam klik → tidak diblokir), simpan dulu, lalu arahkan ke SPK */
  function openSpk(url, btn) {
    btn = btn || spkTeam;
    spkErr.hidden = true;
    var w = window.open('about:blank', '_blank');
    if (!w) {
      spkErr.innerHTML = MH.errorHtml('Tab baru diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
      spkErr.hidden = false;
      return;
    }
    btn.classList.add('is-loading');
    flush().then(function () { w.location.href = url; })
      .catch(function (err) {
        w.close();
        spkErr.innerHTML = MH.errorHtml(err.message);
        spkErr.hidden = false;
      })
      .finally(function () { btn.classList.remove('is-loading'); });
  }

  // Invoice untuk klien (invoice.php) — simpan dulu, lalu buka di tab baru
  var invBtn = $('#inv-print');
  invBtn.addEventListener('click', function () {
    if (!state.tx) return;
    if (!MH.parseRupiah($('#f-revenue').value)) {
      spkErr.innerHTML = MH.errorHtml('Isi Revenue di Summary Finance dulu — nilai itu yang ditagihkan di invoice.');
      spkErr.hidden = false;
      return;
    }
    openSpk('invoice.php?inv=' + encodeURIComponent(state.tx.invoice_no), invBtn);
  });

  function requestSpk(crewNo) {
    if (!state.tx) return;
    var url = spkUrl(crewNo);
    var missing = spkMissing();
    if (!missing.length) { openSpk(url); return; }
    spkPendingUrl = url;
    $('#spk-missing').textContent = 'Data belum lengkap: ' + missing.join(', ') + '.';
    MH.openModal(spkModal);
  }

  spkTeam.addEventListener('click', function () { requestSpk(0); });
  spkList.addEventListener('click', function (e) {
    var o = e.target.closest('[data-ortu-crew]');
    if (o && state.tx) {
      openSpk('surat-ortu.php?inv=' + encodeURIComponent(state.tx.invoice_no) + '&crew=' + o.dataset.ortuCrew, o);
      return;
    }
    var b = e.target.closest('[data-spk-crew]');
    if (b) requestSpk(Number(b.dataset.spkCrew));
  });
  $('#spk-go').addEventListener('click', function () {
    MH.closeModal(spkModal);
    if (spkPendingUrl) openSpk(spkPendingUrl);
    spkPendingUrl = null;
  });

  /* =========================================================
     Autosave
     ========================================================= */
  var ebStatus = $('#eb-status'), ebSave = $('#eb-save');

  function hhmm(s) {
    var m = String(s || '').match(/(\d{2}):(\d{2})/);
    return m ? m[1] + '.' + m[2] : '';
  }

  var SAVE_TIMEOUT = 15000;   // request simpan lebih lama dari ini → dianggap gagal (tidak "Menyimpan…" selamanya)

  /** kind: 'saving' | 'saved' (at = updated_at) | 'dirty' | 'error' (at = pesan error) */
  function setStatus(kind, at) {
    ebStatus.dataset.kind = kind;
    ebStatus.removeAttribute('title');
    if (kind === 'saving') {
      ebStatus.innerHTML = '<span class="spinner"></span>Menyimpan…';
    } else if (kind === 'error') {
      var msg = at || 'Terjadi kesalahan.';
      ebStatus.title = msg;
      ebStatus.innerHTML = MH.icon('alert') + '<span class="editbar__err">Gagal menyimpan · ' + esc(msg) + '</span>' +
        '<button type="button" class="btn btn--secondary editbar__retry" id="eb-retry">' + MH.icon('retry') + 'Coba lagi</button>';
    } else if (kind === 'dirty') {
      ebStatus.textContent = 'Belum tersimpan';
    } else {
      var t = hhmm(at);
      ebStatus.innerHTML = MH.icon('check') + 'Tersimpan' + (t ? ' · ' + t : '');
    }
  }

  var autosave = MH.debounce(function () { save(); }, 700);

  function changedForm() {
    if (!state.tx) return;
    state.pending = true;
    recalc();
    setStatus('dirty');
    autosave();
    conflictCheck();
  }

  var inflight = null;   // Promise<boolean> request yang sedang berjalan

  /**
   * Kirim data form ke server. Hanya satu request dalam satu waktu;
   * perubahan selama request berjalan dikirim setelahnya.
   * Resolve true = tersimpan, false = gagal (tidak pernah reject).
   */
  function save() {
    autosave.cancel();
    if (!state.tx) return Promise.resolve(true);
    if (inflight) {
      state.pending = true;
      return inflight.then(function (ok) { return ok && state.pending ? save() : ok; });
    }

    state.pending = false;
    var payload = collect();
    var inv = payload.invoice_no;
    setStatus('saving');

    inflight = MH.api('api/transactions.php', { method: 'PUT', body: payload, timeout: SAVE_TIMEOUT })
      .then(function (d) {
        var tx = d.transaction;
        if (!state.tx || state.tx.invoice_no !== inv) return true; // sudah pindah invoice
        // Status ditulis DULU: error di langkah tampilan sesudahnya tidak boleh membuat "Menyimpan…" macet
        if (!state.pending) setStatus('saved', tx.updated_at);
        state.tx = tx;
        try {
          buildSnap(tx);                     // snapshot harga terbaru dari server
          if (tx.customer) {
            $('#f-corder').value = tx.customer.total_order + 'x';
            if (state.customer) state.customer.tx_count = tx.customer.total_order;
          }
          recalc();
          refreshList();                     // perbarui daftar (revenue, status, waktu)
        } catch (e) {
          if (window.console) console.error('[transaksi] tersimpan, tetapi gagal memperbarui tampilan', e);
        }
        return true;
      }, function (err) {
        if (state.tx && state.tx.invoice_no === inv) {
          state.pending = true;
          setStatus('error', err && err.message);
          if (window.console) console.error('[transaksi] gagal menyimpan', err);
        }
        return false;
      })
      .finally(function () { inflight = null; });

    return inflight.then(function (ok) { return ok && state.pending ? save() : ok; });
  }

  /** Pastikan perubahan tersimpan sebelum pindah invoice */
  function flush() {
    if (!state.tx || (!state.pending && !inflight)) return Promise.resolve();
    return save().then(function (ok) { if (!ok) throw new Error('Gagal menyimpan — coba lagi'); });
  }

  form.addEventListener('input', function (e) {
    if (e.target.matches('#f-customer, [data-field="equipment"], [data-field="own"], [data-noform]')) return; // combobox: simpan saat dipilih
    changedForm();
  });
  form.addEventListener('change', function (e) {
    if (e.target.matches('select, input[type="date"], input[type="time"]')) changedForm();
  });

  ebSave.addEventListener('click', function () { if (state.tx) { state.pending = true; save(); } });
  ebStatus.addEventListener('click', function (e) { if (e.target.closest('#eb-retry')) { state.pending = true; save(); } });

  // Kirim perubahan terakhir saat halaman ditutup
  window.addEventListener('pagehide', function () {
    if (state.tx && state.pending) {
      try {
        fetch('api/transactions.php', {
          method: 'PUT', keepalive: true, credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(collect())
        });
      } catch (e) {}
    }
  });
  window.addEventListener('beforeunload', function (e) {
    if (state.tx && (state.pending || inflight)) { e.preventDefault(); e.returnValue = ''; }
  });

  /* Metode bayar: placeholder bisa dipilih hanya selama belum ada pilihan */
  var methodSel = $('#f-method');
  function syncMethod() {
    var ph = $('option[data-placeholder]', methodSel);
    if (ph) ph.disabled = methodSel.value !== '';
  }
  methodSel.addEventListener('change', syncMethod);

  /* Status Termin = "Termin Berjalan" → tanda merah */
  var terminSel = $('#f-termin');
  function syncTermin() { terminSel.classList.toggle('is-termin', terminSel.value === 'Termin Berjalan'); }
  terminSel.addEventListener('change', syncTermin);

  /* Kolom kanan sticky hanya bila muat: tinggi kolom + 112px <= tinggi layar (≥ 1200px) */
  var side = $('.tx-col--side');
  function syncSticky() {
    var fits = window.innerWidth >= 1200 && side.offsetHeight > 0 &&
               side.offsetHeight + 112 <= window.innerHeight;
    side.classList.toggle('is-sticky', fits);
  }
  window.addEventListener('resize', syncSticky);
  window.addEventListener('load', syncSticky);
  if ('ResizeObserver' in window) new ResizeObserver(syncSticky).observe(side);  // isi kolom berubah
  syncSticky();

  /* =========================================================
     Mulai
     ========================================================= */
  $$('[data-money], [data-transport]', form).forEach(MH.moneyInput);

  // Plotting Kamera: operator dipilih dari nama crew di tabel crew; perubahan ikut autosave
  if (MH.plotKamera) {
    MH.plotKamera.crew(function () {
      return rows(crewBody).map(function (tr) { return $('[data-c="name"]', tr).value.trim(); })
        .filter(function (n, i, a) { return n && a.indexOf(n) === i; });
    });
    MH.plotKamera.onChange(function () { if (state.tx) changedForm(); });
  }

  Promise.all([MH.api('api/customers.php'), MH.api('api/equipment.php'), MH.api('api/transactions.php'),
               MH.api('api/rental.php').catch(function () { return { rekanan: [], alat: [] }; })])   // Rekanan Rental (opsional)
    .then(function (r) {
      state.rekanan = r[3].rekanan || [];
      state.rental = r[3].alat || [];
      state.rental.forEach(function (a) { state.rentalById[a.id] = a; });
      state.customers = r[0].items;
      state.equipment = r[1].items;
      r[1].items.forEach(function (e) { state.eqById[e.id] = e; });
      setCount(r[2].total);
      loadList();                          // tampilkan semua transaksi

      var p = new URLSearchParams(location.search);
      if (p.get('inv')) return openInvoice(p.get('inv'));
      if (p.get('new')) return createNew(p.get('customer'), p.get('date'));   // date: dari halaman Jadwal
    })
    .catch(function (err) { showLoadError(err.message); });
})();
