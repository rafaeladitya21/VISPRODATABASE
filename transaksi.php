<?php
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require_once __DIR__ . '/includes/tx.php';
require_once __DIR__ . '/includes/lokasi.php';
require __DIR__ . '/includes/layout.php';

/** Helper markup: <select> dari daftar opsi */
function options(array $opts, bool $blank = false): string
{
    $h = $blank ? '<option value="">—</option>' : '';
    foreach ($opts as $o) $h .= '<option value="' . e($o) . '">' . e($o) . '</option>';
    return $h;
}

/** Ringkasan mini akumulasi operasional (stepper langkah 3–5) — diisi transaksi.js → recalc() */
function ops_mini(): string
{
    return '<div class="opsmini" aria-live="polite">'
         . '<span class="opsmini__item"><small>Grand Total Operasional</small><strong class="num" data-ops="total">Rp 0</strong></span>'
         . '<span class="opsmini__item"><small>% dari revenue</small><strong class="num" data-ops="pct">—</strong></span>'
         . '<span class="opsmini__warn" role="alert">Over batas 40%</span>'
         . '</div>';
}

/** <option> metode bayar: placeholder + <optgroup> dari PAYMENT_METHODS (config.php) */
function payment_options(): string
{
    $h = '<option value="" data-placeholder>Pilih metode bayar…</option>';
    foreach (PAYMENT_METHODS as $group => $items) {
        $h .= '<optgroup label="' . e($group) . '">';
        foreach ($items as $v => $label) $h .= '<option value="' . e($v) . '">' . e($label) . '</option>';
        $h .= '</optgroup>';
    }
    return $h;
}

layout_start('Transaksi', 'transaksi');

/* Dua fitur di Transaksi (tab di atas halaman):
 *   ?tab=kas      → Keluar Masuk: catat uang masuk / keluar (includes/transaksi-kas-view.php)
 *   ?tab=runway   → Runway: set up saldo awal kas (includes/transaksi-runway-view.php)
 *   ?tab=customer → Input Transaksi Customer: transaksi client/event (form lengkap di bawah)
 * Admin tanpa fitur "Input Transaksi Client" (mis. Irfani) tidak mendapat tab Input Transaksi Customer.
 * ?inv= / ?new (tautan dari halaman lain) selalu membuka Input Transaksi Customer. */
$bisaClient = fitur_on($user, 'transaksi-client');
$txTab = ($_GET['tab'] ?? '') === 'customer' || isset($_GET['inv']) || isset($_GET['new']) ? 'customer'
       : (($_GET['tab'] ?? '') === 'runway' ? 'runway' : 'kas');
if (!$bisaClient && $txTab === 'customer') $txTab = 'kas';
function tx_tabs(string $aktif, bool $bisaClient): void
{
    $tabs = ['kas' => ['Keluar Masuk', 'ri-exchange-funds-line'], 'runway' => ['Runway', 'ri-timer-flash-line']];
    if ($bisaClient) $tabs['customer'] = ['Input Transaksi Customer', 'ri-file-list-3-line'];
    echo '<nav class="tx-tabs fbu" aria-label="Fitur transaksi">';
    foreach ($tabs as $k => [$label, $ic]) {
        $on = $k === $aktif;
        echo '<a class="tx-tabs__btn' . ($on ? ' is-active' : '') . '" href="transaksi.php?tab=' . $k . '"' . ($on ? ' aria-current="page"' : '') . '>'
           . '<i class="' . $ic . '" aria-hidden="true"></i>' . e($label) . '</a>';
    }
    echo '</nav>';
}
tx_tabs($txTab, $bisaClient);
if ($txTab === 'kas') { require __DIR__ . '/includes/transaksi-kas-view.php'; return; }
if ($txTab === 'runway') { require __DIR__ . '/includes/transaksi-runway-view.php'; return; }
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Transaksi</h1>
  </div>
  <div class="page-head__actions">
    <button class="btn btn--primary" type="button" id="tx-new">
      <span class="spinner btn__spinner" aria-hidden="true"></span>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      Transaksi Baru
    </button>
  </div>
</header>

<!-- A. Daftar invoice -->
<section class="card fbu tx-finder">
  <div class="tx-finder__bar">
    <label class="search tx-finder__search">
      <span class="sr-only">Cari invoice</span>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input class="input" type="search" id="tx-search" name="q_inv_2d6" placeholder="Cari no. invoice, customer, event…"
             autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
    </label>
    <span class="tx-finder__count num" id="tx-count"></span>
    <button class="tx-finder__toggle" type="button" id="tx-list-toggle" aria-controls="tx-results" aria-expanded="true" hidden>
      <span>Daftar invoice</span>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
  </div>
  <div class="table-wrap" id="tx-results">
    <table class="table">
      <thead>
        <tr>
          <th>No. Invoice</th><th>Customer</th><th>Event</th>
          <th class="r">Revenue</th><th>Status</th><th>Diperbarui</th>
          <th style="width:52px"><span class="sr-only">Hapus</span></th>
        </tr>
      </thead>
      <tbody id="tx-results-body"></tbody>
    </table>
  </div>
</section>

<div id="tx-load-error" hidden></div>

<!-- Daftarkan customer baru dari form transaksi (combobox ID Customer → "Daftarkan customer baru") — transaksi.js → openNewCustomer -->
<dialog class="modal" id="nc-modal" aria-labelledby="nc-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="nc-modal-title">Daftarkan Customer Baru</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="nc-form" novalidate autocomplete="off" data-form-type="other">
    <div class="field">
      <label class="field__label" for="nc-name">Nama customer</label>
      <input class="input" id="nc-name" name="name" maxlength="150" required data-noform>
    </div>
    <div class="field">
      <label class="field__label" for="nc-vendor">Vendor / instansi</label>
      <input class="input" id="nc-vendor" name="vendor" maxlength="150" data-noform>
    </div>
    <div class="field">
      <label class="field__label" for="nc-wa">No. WhatsApp</label>
      <input class="input" id="nc-wa" name="whatsapp" type="tel" inputmode="tel" maxlength="30" placeholder="08123456789" data-noform>
    </div>
    <div id="nc-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="nc-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span>
        <span>Daftarkan</span>
      </button>
    </div>
  </form>
</dialog>

<!-- Editor -->
<div class="tx-editor" id="tx-editor" hidden>

  <!-- B. Bar sedang diedit -->
  <div class="editbar" id="editbar">
    <div class="editbar__info">
      <span class="editbar__label">Sedang diedit</span>
      <span class="editbar__title"><strong class="num" id="eb-inv"></strong> <span id="eb-cust"></span></span>
    </div>
    <div class="editbar__actions">
      <button class="eb-remind" type="button" id="eb-remind" hidden>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
        <span id="eb-remind-n">0</span><span class="eb-remind__txt">mendesak</span>
      </button>
      <span class="editbar__status" id="eb-status" role="status" aria-live="polite"></span>
      <button class="btn-icon editbar__del" type="button" id="eb-delete" aria-label="Hapus transaksi ini">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
      </button>
      <button class="btn btn--light" type="button" id="eb-save">Simpan ke Database</button>
    </div>
    <!-- Tab bagian form (transaksi.js → tabGo). Tidak tampil saat stepper Transaksi Baru. -->
    <!-- Tab bagian form: kapsul + lensa putih yang bergeser ke tab aktif / mengikuti kursor (transaksi.js → moveGlass) -->
    <nav class="eb-tabs" id="eb-tabs" aria-label="Bagian transaksi">
      <div class="eb-tabs__track" role="tablist">
        <span class="eb-tabs__glass" id="eb-glass" aria-hidden="true"></span>
        <?php foreach ([
          ['1', 'Client & Proyek'], ['2', 'Jadwal & Teknis'], ['3', 'Crew'], ['8', 'Plotting Kamera'], ['4', 'Alat'],
          ['5', 'Transport'], ['6', 'Finance'], ['7', 'Dokumen'],
        ] as [$k, $label]): ?>
          <button class="eb-tab<?= $k === '6' ? ' eb-tab--fin' : '' ?>" type="button" role="tab" data-tab="<?= $k ?>" aria-selected="false">
            <?= e($label) ?><span class="eb-tab__badge num" data-badge="<?= $k ?>" hidden></span>
          </button>
        <?php endforeach; ?>
      </div>
    </nav>
  </div>

  <!-- Stepper: hanya saat "Transaksi Baru" (transaksi.js → stepStart). Isi tetap tersimpan otomatis tiap langkah. -->
  <nav class="wiz" id="tx-stepper" aria-label="Langkah membuat transaksi" hidden>
    <div class="wiz__head">
      <div>
        <p class="wiz__eyebrow">Transaksi baru · <span id="st-count">Langkah 1 dari 6</span></p>
        <h2 class="wiz__title" id="st-title">Client &amp; Proyek</h2>
      </div>    </div>
    <div class="wiz__progress" role="progressbar" aria-label="Kemajuan pengisian" aria-valuemin="0" aria-valuemax="100" id="st-progress"><i></i></div>
    <ol class="wiz__list">
      <?php foreach ([
        ['Client & Proyek', 'Customer, event, tanggal'],
        ['Jadwal & Teknis', 'Jam, lokasi, catatan'],
        ['Crew', 'Tim & honor'],
        ['Alat', 'Sewa & inventaris'],
        ['Transport', 'Biaya perjalanan'],
        ['Finance', 'Revenue, DP, status'],
      ] as $i => [$label, $sub]): ?>
        <li class="wiz__item">
          <button class="wiz__btn" type="button" data-go="<?= $i + 1 ?>">
            <span class="wiz__dot" aria-hidden="true"><span class="wiz__no"><?= $i + 1 ?></span>
              <svg class="wiz__check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>
            <span class="wiz__txt"><b><?= e($label) ?></b><small><?= e($sub) ?></small></span>
          </button>
        </li>
      <?php endforeach; ?>
    </ol>
  </nav>

  <div class="tx-form" id="tx-form" role="group" aria-label="Form transaksi">
  <!-- Dua kolom: kiri = bagian per tab (data-step) · kanan sticky = Finance + akumulasi (selalu tampil di layar lebar) -->
  <div class="tx-layout">
    <div class="tx-col">

      <!-- 1. Info client & proyek -->
      <section class="card" data-step="1">
        <h2 class="sec-title"><span class="sec-num">1</span>Info Client &amp; Proyek</h2>
        <div class="rev-slot" id="rev-slot" hidden>
          <div class="rev-slot__txt">
            <p class="rev-slot__eyebrow">Wajib diisi dulu</p>
            <p class="rev-slot__title">Nilai Deal / Revenue</p>
            <p class="rev-slot__hint">Dipakai untuk menghitung % biaya operasional di langkah Crew, Alat &amp; Transport.</p>
          </div>
        </div>
        <div class="grid2">
          <div class="field">
            <label class="field__label" for="f-customer">ID Customer</label>
            <div class="combo">
              <input class="input" type="search" id="f-customer" name="q_cid_5e3" placeholder="Cari ID / nama / vendor…"
                     autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
            </div>
          </div>
          <div class="field">
            <label class="field__label" for="f-cname">Nama Customer</label>
            <input class="input" id="f-cname" readonly tabindex="-1">
          </div>
          <div class="field">
            <label class="field__label" for="f-cvendor">Nama Vendor</label>
            <input class="input" id="f-cvendor" readonly tabindex="-1">
          </div>
          <div class="field">
            <label class="field__label" for="f-corder">Total Order</label>
            <input class="input num" id="f-corder" readonly tabindex="-1">
          </div>
          <div class="field">
            <label class="field__label" for="f-wa">No. WhatsApp</label>
            <input class="input" id="f-wa" data-f="whatsapp" type="tel" inputmode="tel" maxlength="30">
          </div>
          <div class="field">
            <label class="field__label" for="f-event">Nama Event</label>
            <input class="input" id="f-event" data-f="event_name" maxlength="200">
          </div>
          <div class="field">
            <label class="field__label" for="f-date">Tanggal Event</label>
            <input class="input" id="f-date" data-f="event_date" type="date">
          </div>
          <div class="field">
            <label class="field__label" for="f-loc">Lokasi Acara</label>
            <input class="input" id="f-loc" data-f="location" maxlength="255">
          </div>
          <div class="field">
            <label class="field__label" for="f-pic">PIC Event</label>
            <div class="combo crew-who">
              <span class="crew__av crew-who__av" id="f-pic-av" hidden aria-hidden="true"></span>
              <input class="input" id="f-pic" data-f="pic" maxlength="150" placeholder="Cari nama karyawan…"
                     autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
              <span class="crew-tag" id="f-pic-tag" hidden></span>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. Jadwal & teknis -->
      <section class="card" data-step="2">
        <h2 class="sec-title"><span class="sec-num">2</span>Jadwal &amp; Teknis Acara</h2>
        <div class="grid2">
          <div class="field">
            <label class="field__label" for="f-standby">Standby Lokasi</label>
            <input class="input" id="f-standby" data-f="standby_time" type="time">
          </div>
          <div class="field">
            <label class="field__label" for="f-shareloc">Shareloc Lokasi</label>
            <input class="input" id="f-shareloc" data-f="shareloc" type="url" placeholder="https://maps…" maxlength="500">
          </div>
          <div class="field span2 evloc" id="evloc">
            <label class="field__label" for="f-evloc">Koordinat lokasi event <span class="muted">(opsional)</span></label>
            <div class="evloc__row">
              <input class="input" id="f-evloc" placeholder="-7.9666, 112.6326 atau link Google Maps" autocomplete="off" data-noform>
              <button class="btn btn--secondary" type="button" id="evloc-parse"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Pakai</span></button>
            </div>
            <div id="evloc-msg" aria-live="polite" hidden></div>
            <div class="evloc__point" id="evloc-point" hidden>
              <span class="evloc__coord num" id="evloc-coord"></span>
              <a class="evloc__link" id="evloc-maps" target="_blank" rel="noopener">Buka di Maps</a>
              <button class="evloc__link" type="button" id="evloc-clear">Hapus titik</button>
            </div>
            <div class="lk-map evloc__map" id="evloc-map" role="application" aria-label="Peta lokasi event — geser pin atau klik peta untuk memindahkan titik" hidden></div>
            <p class="field__hint">Intern yang bertugas di event ini bisa absen dalam radius <?= radius_intern() ?> m dari titik ini pada hari H (selain di kantor).</p>
          </div>
          <div class="field">
            <label class="field__label" for="f-loadin">Jam Loading In</label>
            <input class="input" id="f-loadin" data-f="load_in_time" type="time">
          </div>
          <!-- Dress Code Crew: pilihan bergambar (assets/js/dresscode.js); nilai teks tetap di #f-dress (kolom dress_code) -->
          <div class="field span2">
            <p class="field__label" id="f-dress-lb">Dress Code Crew</p>
            <p class="field__hint dc__desc">Tentukan warna kemeja dan celana panjang, atau bebas</p>
            <input type="hidden" id="f-dress" data-f="dress_code" data-dresscode>
            <div class="dc" data-dc-for="f-dress" role="group" aria-labelledby="f-dress-lb"></div>
          </div>
          <div class="field span2">
            <label class="field__label" for="f-notes">Catatan Teknis</label>
            <textarea class="input" id="f-notes" data-f="tech_notes" rows="3" maxlength="5000"></textarea>
          </div>
        </div>
      </section>

      <!-- 4. Transport & akomodasi -->
      <section class="card" data-step="5">
        <h2 class="sec-title"><span class="sec-num">4</span>Biaya Transport &amp; Akomodasi</h2>
        <div class="costlist">
          <?php foreach (TRANSPORT_ITEMS as $key => $label): ?>
            <div class="costlist__row">
              <label for="tr-<?= e($key) ?>"><?= e($label) ?></label>
              <input class="input input--money" id="tr-<?= e($key) ?>" data-transport="<?= e($key) ?>" placeholder="0">
            </div>
          <?php endforeach; ?>
          <div class="costlist__total"><?= ops_mini() ?><span>Total Transport</span><strong class="num" id="t-transport">Rp 0</strong></div>
        </div>
      </section>

      <!-- 5. Crew -->
      <section class="card" data-step="3">
        <h2 class="sec-title"><span class="sec-num">5</span>Rekap Gaji &amp; Honor Crew</h2>
        <div class="table-wrap">
          <table class="table table--form">
            <thead>
              <tr><th class="c" style="width:44px">No</th><th>Nama Crew</th><th>Role</th><th class="r">Honor + UM</th><th style="width:52px"><span class="sr-only">Hapus</span></th></tr>
            </thead>
            <tbody id="crew-body"></tbody>
          </table>
        </div>
        <p class="card__sub crew-hint">Pilih nama dari daftar akun (In-house, Freelance, Intern) supaya job muncul di <strong>Jadwal Saya</strong> orang tersebut.
          Nama yang diketik bebas tetap tersimpan sebagai crew <em>tanpa akun</em>.</p>
        <div class="rowfoot">
          <button class="btn btn--dashed" type="button" id="crew-add">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Tambah crew
          </button>
          <?= ops_mini() ?>
          <div class="rowfoot__total"><span>Total Biaya Crew</span><strong class="num" id="t-crew">Rp 0</strong></div>
        </div>
      </section>

      <!-- Plotting Kamera Live Cam — tab sendiri setelah Crew (data-step 8; tidak ada di stepper Transaksi Baru).
           Denah venue, klik untuk taruh kamera (assets/js/plot-kamera.js) -->
      <section class="card plot-kamera" data-step="8" id="plot-kamera">
        <div class="pk-head">
          <div>
            <h2 class="sec-title"><span class="sec-num">◎</span>Plotting Kamera Live Cam</h2>
            <p class="card__sub">Klik 2× di denah untuk menambah kamera, klik kamera untuk mengaturnya.</p>
          </div>
          <div class="pk-tools">
            <label class="pk-venue"><span class="sr-only">Denah venue</span>
              <select class="input" id="pk-venue-sel" aria-label="Denah venue"><option value="konser">Denah: Konser</option></select>
            </label>
            <span class="pk-count num" id="pk-count">0 kamera</span>
            <button class="btn btn--secondary" type="button" id="pk-clear">Kosongkan</button>
          </div>
        </div>
        <div class="pk-body">
          <div class="pk-stagewrap">
          <div class="pk-canvas">
            <svg id="pk-svg" viewBox="0 0 1000 640" role="img" aria-label="Denah konser: panggung di atas, barikade, area penonton. Klik untuk menaruh kamera.">
              <defs id="pk-defs"></defs>
              <g id="pk-venue"></g>
              <g id="pk-cams"></g>
            </svg>
          </div>
          <div class="pk-legend" id="pk-legend" hidden></div>
          </div>
          <div class="pk-side">
            <aside class="pk-panel" id="pk-panel" aria-live="polite"></aside>
            <div class="pk-list" id="pk-list"></div>
          </div>
        </div>
      </section>

      <!-- 6. Sewa alat (tab Alat) -->
      <section class="card tx-equip" data-step="4">
        <h2 class="sec-title"><span class="sec-num">6</span>Tabel Sewa Alat &amp; Equipment</h2>
        <div class="table-wrap tx-equip__scroll">
          <table class="table table--form table--equip">
            <thead>
              <tr>
                <th class="c" style="width:44px">No</th>
                <th style="width:170px">Rental</th>
                <th style="min-width:240px">Nama Alat</th>
                <th style="width:150px">Tarif</th>
                <th class="r" style="width:130px">Harga Sewa</th>
                <th style="width:84px">Qty</th>
                <th style="width:84px">Day</th>
                <th class="r" style="width:140px">Total Sewa</th>
                <th style="width:52px"><span class="sr-only">Hapus</span></th>
              </tr>
            </thead>
            <tbody id="eq-body"></tbody>
          </table>
        </div>
        <div class="rowfoot">
          <button class="btn btn--dashed" type="button" id="eq-add">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Tambah alat
          </button>
          <?= ops_mini() ?>
          <div class="totalbox"><span>Total Biaya Sewa Alat</span><strong class="num" id="t-eq">Rp 0</strong></div>
        </div>
      </section>

      <!-- 7. Alat inventaris milik sendiri — tanpa harga, ikut tercetak di SPK -->
      <section class="card tx-equip" data-step="4">
        <h2 class="sec-title"><span class="sec-num">7</span>Alat Inventaris (Milik Sendiri)</h2>
        <p class="card__sub">Barang dari halaman Inventaris yang dibawa ke event. Tidak dihitung ke biaya — hanya untuk SPK &amp; checklist crew.</p>
        <div class="table-wrap tx-equip__scroll">
          <table class="table table--form table--equip">
            <thead>
              <tr>
                <th class="c" style="width:44px">No</th>
                <th style="min-width:240px">Nama Barang</th>
                <th style="width:180px">Kategori</th>
                <th class="r" style="width:110px">Stok</th>
                <th style="width:84px">Qty</th>
                <th style="width:52px"><span class="sr-only">Hapus</span></th>
              </tr>
            </thead>
            <tbody id="own-body"></tbody>
          </table>
        </div>
        <div class="rowfoot">
          <button class="btn btn--dashed" type="button" id="own-add">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Tambah barang inventaris
          </button>
          <div class="totalbox"><span>Total Barang</span><strong class="num" id="t-own">0 unit</strong></div>
        </div>
      </section>

      <!-- Cetak dokumen (tab Dokumen): invoice & SPK. Input di sini diberi data-noform agar tidak memicu autosave -->
      <section class="card spk-card" id="spk-card" data-step="7">
        <div class="card__head">
          <div>
            <h2 class="card__title">Cetak Dokumen</h2>
            <p class="card__sub">Invoice untuk klien &amp; Surat Perintah Kerja (SPK) untuk crew di bagian 5. Perubahan disimpan dulu sebelum dicetak.</p>
          </div>
          <div class="doc-actions">
          <button class="btn btn--secondary" type="button" id="inv-print">
            <span class="spinner btn__spinner" aria-hidden="true"></span>
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>
            Cetak Invoice
          </button>
          <button class="btn btn--primary" type="button" id="spk-team">
            <span class="spinner btn__spinner" aria-hidden="true"></span>
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V4h10v4M7 17H5a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M7 14h10v6H7z"/></svg>
            Cetak SPK Tim
          </button>
          </div>
        </div>
        <ul class="spk-list" id="spk-list"></ul>
        <label class="check">
          <input type="checkbox" id="spk-honor" checked data-noform>
          <span>Tampilkan honor di SPK <small class="muted">(hanya SPK perorangan — SPK tim tidak memuat honor)</small></span>
        </label>
        <div id="spk-error" hidden></div>
      </section>

      <!-- Akumulasi operasional + Pusat Pengingat (spotlight). Di layar lebar selalu tampil di bawah tab aktif
           (mengisi ruang kosong); di layar sempit / stepper ikut tab "Finance" (data-step 6). Langkah 3–5 stepper cukup ringkasan mini (.opsmini).
           Pengingat dihitung live di transaksi.js → renderReminders(). -->
      <section class="card tx-acc spot" data-step="6" id="acc-card" aria-labelledby="acc-title">
        <div class="spot__head">
          <div>
            <p class="spot__eyebrow">Pusat Pengingat</p>
            <h2 class="spot__title" id="acc-title">Akumulasi Operasional</h2>
          </div>
          <span class="spot__state" id="rm-state" role="status" aria-live="polite"></span>
        </div>
        <div class="spot__body">
          <div class="acc">
            <div class="spot__big">
              <span>Grand Total Operasional</span>
              <strong class="num" id="a-total">Rp 0</strong>
            </div>
            <div class="spot__pct">
              <span>Persentase dari revenue</span>
              <strong class="num" id="a-pct">—</strong>
            </div>
            <div class="compbar" id="a-bar" role="img" aria-label="Komposisi operasional">
              <i class="compbar__seg compbar__seg--1"></i><i class="compbar__seg compbar__seg--2"></i><i class="compbar__seg compbar__seg--3"></i>
            </div>
            <ul class="legend">
              <li><i class="legend__dot legend__dot--1"></i>Transport<strong class="num" id="a-tr">Rp 0</strong></li>
              <li><i class="legend__dot legend__dot--2"></i>Crew<strong class="num" id="a-cr">Rp 0</strong></li>
              <li><i class="legend__dot legend__dot--3"></i>Sewa Alat<strong class="num" id="a-eq">Rp 0</strong></li>
            </ul>
          </div>
          <div class="spot__remind">
            <p class="spot__label">Mendesak</p>
            <ul class="rm-list" id="rm-list"></ul>
          </div>
        </div>
      </section>
    </div>

    <!-- Kolom kanan -->
    <div class="tx-col tx-col--side">
      <!-- 3. Summary finance & termin -->
      <section class="window window--flat" data-step="6">
        <div class="window__bar">
          <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="window__name">Summary Finance</span>
        </div>
        <div class="window__body">
          <h2 class="sec-title"><span class="sec-num">3</span>Summary Finance &amp; Termin</h2>
          <div class="fin">
            <!-- Revenue: di stepper Transaksi Baru dipindah (JS) ke langkah 1 supaya % operasional terlihat sejak langkah 3;
                 di sini diganti baris ringkas #s-rev-row -->
            <div class="field" id="rev-field">
              <label class="field__label" for="f-revenue">Revenue</label>
              <input class="input input--money input--big" id="f-revenue" data-f="revenue" data-money placeholder="0">
            </div>
            <div class="fin__row" id="s-rev-row" hidden>
              <span>Revenue <button class="linkbtn" type="button" id="s-rev-edit">ubah di langkah 1</button></span>
              <strong class="num" id="s-rev">Rp 0</strong>
            </div>
            <div class="fin__row"><span>Total Operasional Proyek</span><strong class="num" id="s-ops">Rp 0</strong></div>
            <div class="fin__net">
              <span>Net Profit</span>
              <strong class="num" id="s-net">Rp 0</strong>
              <small>Margin <span class="num" id="s-margin">—</span></small>
            </div>
            <div class="field">
              <label class="field__label" for="f-dp">Total DP / Uang Masuk</label>
              <input class="input input--money" id="f-dp" data-f="dp" data-money placeholder="0">
            </div>
            <div class="fin__row"><span>Sisa Tagihan / Piutang</span><strong class="num" id="s-sisa">Rp 0</strong></div>
            <div class="field">
              <label class="field__label" for="f-method">Metode Bayar</label>
              <select class="input" id="f-method" data-f="payment_method"><?= payment_options() ?></select>
            </div>
            <div class="field">
              <label class="field__label" for="f-termin">Status Termin</label>
              <select class="input" id="f-termin" data-f="termin_status"><?= options(TX_TERMIN) ?></select>
            </div>
            <div class="field">
              <label class="field__label" for="f-status">Status Transaksi</label>
              <select class="input" id="f-status" data-f="status"><?= options(TX_STATUS) ?></select>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div><!-- /.tx-layout -->

  </div>

  <!-- Navigasi stepper -->
  <div class="wiz-foot" id="tx-stepper-foot" hidden>
    <button class="btn btn--secondary" type="button" id="st-prev">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>Kembali
    </button>
    <span class="wiz-foot__info">Tersimpan otomatis setiap langkah</span>
    <button class="btn btn--primary" type="button" id="st-next">
      <span class="spinner btn__spinner" aria-hidden="true"></span>
      <span id="st-next-label">Lanjut</span>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
    </button>
  </div>

</div>

<!-- Peringatan data SPK belum lengkap -->
<dialog class="modal" id="spk-modal" aria-labelledby="spk-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name">Cetak SPK</span>
  </div>
  <div class="window__body">
    <h2 class="modal__title" id="spk-modal-title">Data belum lengkap</h2>
    <p class="card__sub" id="spk-missing"></p>
    <p class="card__sub">Bagian yang kosong akan tercetak sebagai “—”. Tetap lanjut cetak?</p>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close autofocus>Lengkapi dulu</button>
      <button class="btn btn--primary" type="button" id="spk-go">Tetap Cetak</button>
    </div>
  </div>
</dialog>
<?php
$inventory = array_map(fn($r) => ['id' => (int)$r['id'], 'name' => $r['name'], 'category' => $r['category'], 'qty' => (int)$r['qty']],
    db()->query('SELECT id, name, category, qty FROM inventory_items ORDER BY category, name')->fetchAll());
layout_end(['dresscode.js', 'plot-kamera.js', 'transaksi.js'],['crew_accounts' => crew_accounts(), 'radius_event' => radius_intern(), 'inventory' => $inventory]);
?>
