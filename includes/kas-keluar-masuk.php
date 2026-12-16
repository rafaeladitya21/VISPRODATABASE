<?php
/**
 * Bagian "Keluar Masuk" di halaman Laporan (dulu tab Keluar Masuk di Transaksi):
 * tabel uang masuk / keluar dari buku kas (api/kas.php), dikelompokkan per project (dipilih manual per catatan),
 * + pop-up "Transaksi Baru" (pemasukan / pengeluaran + project) dan pop-up "Project baru".
 * Dipanggil dari laporan.php; JS: assets/js/transaksi-kas.js (id tx-search, tx-new, tx-kas-body, tk-*).
 */
declare(strict_types=1);
?>
<!-- Keluar Masuk: Tanggal · Nama · Customer · Vendor · Total · Type -->
<section class="card card--flush tx-kas fbu" aria-labelledby="tx-kas-title">
  <div class="lk-tbl-head tx-kas__head">
    <h2 class="card__title" id="tx-kas-title">Keluar Masuk</h2>
    <div class="lk-tbl-tools">
      <label class="search tx-kas__search">
        <span class="sr-only">Cari transaksi</span>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input class="input" type="search" id="tx-search" name="q_kas_7f1" placeholder="Cari nama transaksi…"
               autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
      </label>
      <button class="btn btn--primary" type="button" id="tx-new">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        Transaksi Baru
      </button>
    </div>
  </div>
  <div class="table-wrap">
    <table class="table">
      <thead>
        <tr><th>Tanggal</th><th>Nama</th><th>Customer</th><th>Vendor</th><th class="r">Total</th><th>Type</th><th class="tx-kas__aksi"><span class="sr-only">Hapus</span></th></tr>
      </thead>
      <tbody id="tx-kas-body"><tr><td colspan="7" class="tx-kas__empty">Memuat…</td></tr></tbody>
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
      <label class="field__label" for="tk-ket" id="tk-ket-label">Nama event</label>
      <input class="input" id="tk-ket" name="keterangan" maxlength="255" placeholder="Mis. Pelunasan wedding Rani &amp; Dafa" data-lpignore="true">
    </div>
    <div class="field" id="tk-cust-field">
      <label class="field__label" for="tk-cust">Nama customer <span class="lk-opt">(opsional)</span></label>
      <!-- Teks bebas: tidak ditautkan ke data Customer (Vendor tidak diisi dari form ini) -->
      <input class="input" id="tk-cust" name="customer_nama" maxlength="150" placeholder="Nama customer"
             autocomplete="off" data-lpignore="true" data-form-type="other">
    </div>
    <div class="field">
      <label class="field__label" for="tk-proj">Project <span class="lk-opt">(opsional)</span></label>
      <!-- Diisi transaksi-kas.js: Tanpa project · daftar project · + Project baru… -->
      <select class="input" id="tk-proj" name="project"></select>
      <input class="input tk-proj-baru" id="tk-proj-baru" name="project_baru" maxlength="100" placeholder="Nama project baru, mis. Preston Fest"
             autocomplete="off" data-lpignore="true" data-form-type="other" hidden>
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

<!-- Project baru dari pilihan project di baris tabel → catatan itu langsung masuk project baru -->
<dialog class="modal tp-modal" id="tp-modal" aria-labelledby="tp-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="tp-title">Project baru</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <form class="window__body" id="tp-form" novalidate autocomplete="off" data-form-type="other">
    <p class="tp-for" id="tp-for"></p>
    <div class="field">
      <label class="field__label" for="tp-nama">Nama project</label>
      <input class="input" id="tp-nama" name="nama" maxlength="100" placeholder="Mis. Preston Fest" data-lpignore="true" data-form-type="other">
    </div>
    <div id="tp-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="tp-save">
        <span class="spinner btn__spinner" aria-hidden="true"></span>
        <span>Simpan</span>
      </button>
    </div>
  </form>
</dialog>
