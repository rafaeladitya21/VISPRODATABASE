<?php
/** Slip Gaji — admin: daftar slip yang diajukan karyawan, Setujui / Kembalikan / Tandai Dibayar. */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';
require_once __DIR__ . '/includes/daftar.php';   // bank_logo_map(): logo bank di rekening tujuan transfer

layout_start('Slip Gaji', 'slip-gaji');
?>
<script type="application/json" id="bank-logo"><?= json_encode(bank_logo_map(), JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Slip Gaji</h1>
    <p class="page-head__sub">Klik slip untuk cek isinya · Setujui → Transfer</p>
  </div>
  <div class="page-head__actions">
    <div class="sc-nav">
      <button class="btn-icon sc-nav__btn" type="button" id="sg-prev" aria-label="Bulan sebelumnya">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
      </button>
      <h2 class="sc-nav__title num" id="sg-bulan" aria-live="polite">&nbsp;</h2>
      <button class="btn-icon sc-nav__btn" type="button" id="sg-next" aria-label="Bulan berikutnya">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>
    </div>
  </div>
</header>

<div id="pr-error" hidden></div>
<!-- Perlu tindakan (semua bulan) — diisi slip-gaji.js -->
<div class="sg-todo fbu" id="sg-todo" hidden></div>

<section class="card card--flush sg-card fbu" aria-label="Daftar slip">
  <div id="sg-month">
    <div class="sg-sum" id="sg-sum"></div>
    <div class="seg sg-tabs" id="sg-tabs" role="group" aria-label="Filter status">
      <button type="button" class="seg__btn" data-f="semua">Semua <small class="num">0</small></button>
      <button type="button" class="seg__btn" data-f="setuju">Perlu disetujui <small class="num">0</small></button>
      <button type="button" class="seg__btn" data-f="transfer">Siap ditransfer <small class="num">0</small></button>
      <button type="button" class="seg__btn" data-f="dibayar">Dibayar <small class="num">0</small></button>
    </div>
  </div>
  <div class="sg-mode" id="sg-mode" hidden>
    <button type="button" class="sg-mode__back" id="sg-back">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>Kembali ke bulan
    </button>
    <h2 class="card__title" id="sg-mode-title"></h2>
  </div>
  <ul class="sg-list" id="sg-list"><li class="sg-empty">Memuat…</li></ul>
</section>

<!-- Rekap tahunan + ekspor Excel (api/payroll.php?rekap=) — dilipat agar halaman ringkas -->
<details class="card card--flush sg-rekap fbu">
  <summary class="sg-rekap__sum">
    <span><strong>Rekap tahunan &amp; ekspor Excel</strong><small>Total per karyawan per bulan · daftar transfer</small></span>
    <svg class="icon sg-rekap__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
  </summary>
  <div class="card__head card__head--pad ry-head">
    <div class="ry-tools">
      <label class="year-select"><span class="sr-only">Tahun rekap</span>
        <select class="input" id="ry-year" aria-label="Tahun rekap"></select>
      </label>
      <a class="btn btn--secondary" id="ry-csv-rekap" href="#" download>Ekspor rekap</a>
      <a class="btn btn--secondary" id="ry-csv-detail" href="#" download>Ekspor detail slip</a>
      <a class="btn btn--primary" id="ry-csv-transfer" href="api/payroll.php?rekap=0&amp;csv=transfer" download title="Slip Disetujui yang belum dibayar + bank & nomor rekening">Daftar transfer</a>
    </div>
  </div>
  <div class="ry-sum" id="ry-sum"></div>
  <div class="table-wrap ry-wrap">
    <table class="table ry-table">
      <thead id="ry-head"></thead>
      <tbody id="ry-body"><tr><td class="empty">Memuat…</td></tr></tbody>
      <tfoot id="ry-foot"></tfoot>
    </table>
  </div>
</details>

<dialog class="modal modal--wide" id="pr-modal" aria-labelledby="pr-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="pr-modal-title">Slip gaji</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <div class="window__body" id="pr-detail"></div>
</dialog>
<?php layout_end(['slip-gaji.js'], ['today' => date('Y-m-d')]); ?>
