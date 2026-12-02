<?php
/**
 * Halaman Transaksi — mode kas (Admin yang fitur "Input Transaksi Client" dimatikan, mis. Irfani).
 * Hanya mencatat uang masuk / keluar ke buku kas (api/kas.php), bukan transaksi client/event.
 * Dipanggil dari transaksi.php sesudah layout_start(); JS: assets/js/transaksi-kas.js.
 */
declare(strict_types=1);
require_once __DIR__ . '/kas.php';
?>
<header class="page-head fbu">
  <h1 class="sr-only">Transaksi</h1>
  <label class="search tx-finder__search tx-head-search">
    <span class="sr-only">Cari transaksi</span>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input class="input" type="search" id="tx-search" name="q_kas_7f1" placeholder="Cari nama transaksi…"
           autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
  </label>
  <div class="page-head__actions">
    <button class="btn btn--secondary tk-new" type="button" id="tx-new">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      Transaksi Baru
    </button>
  </div>
</header>

<!-- Tabel Nama · Total · Type -->
<section class="card card--flush tx-kas" aria-label="Pemasukan dan pengeluaran">
  <div class="table-wrap">
    <table class="table">
      <thead>
        <tr><th>Tanggal</th><th>Nama</th><th>Customer</th><th>Vendor</th><th class="r">Total</th><th>Type</th></tr>
      </thead>
      <tbody id="tx-kas-body"><tr><td colspan="6" class="tx-kas__empty">Memuat…</td></tr></tbody>
    </table>
  </div>
</section>

<!-- Transaksi Baru: uang masuk / keluar → POST api/kas.php -->
<dialog class="modal tk-modal" id="tk-modal" aria-labelledby="tk-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="tk-title">Transaksi Baru</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="tk-form" novalidate autocomplete="off" data-form-type="other">
    <div class="seg tk-jenis" role="group" aria-label="Type">
      <button class="seg__btn is-active" type="button" data-jenis="masuk" aria-pressed="true">Pemasukan</button>
      <button class="seg__btn" type="button" data-jenis="keluar" aria-pressed="false">Pengeluaran</button>
    </div>
    <div class="field">
      <label class="field__label" for="tk-ket">Nama transaksi</label>
      <input class="input" id="tk-ket" name="keterangan" maxlength="255" placeholder="Mis. Pelunasan wedding Rani &amp; Dafa" data-lpignore="true">
    </div>
    <div class="grid2">
      <div class="field">
        <label class="field__label" for="tk-cust">Customer <span class="lk-opt">(opsional)</span></label>
        <div class="combo">
          <input class="input" type="search" id="tk-cust" name="q_tkc_3a9" placeholder="Cari nama / ID / vendor…"
                 autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="tk-vendor">Vendor</label>
        <input class="input" id="tk-vendor" readonly tabindex="-1" placeholder="—">
      </div>
    </div>
    <div class="grid2">
      <div class="field">
        <label class="field__label" for="tk-nominal">Total</label>
        <div class="lk-prefix">
          <span aria-hidden="true">Rp</span>
          <input class="input input--money" id="tk-nominal" name="nominal" placeholder="0" maxlength="19" data-lpignore="true">
        </div>
      </div>
      <div class="field">
        <label class="field__label" for="tk-tanggal">Tanggal</label>
        <input class="input" id="tk-tanggal" name="tanggal" type="date" min="2000-01-01" max="2100-12-31">
      </div>
    </div>
    <div class="field">
      <label class="field__label" for="tk-kategori">Kategori</label>
      <select class="input" id="tk-kategori" name="kategori"></select>
    </div>
    <div id="tk-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tk-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span>
        <span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>
<?php
layout_end(['transaksi-kas.js'], ['kas_kategori' => KAS_KATEGORI]);
