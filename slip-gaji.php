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
    <p class="page-head__sub">Slip yang diajukan karyawan · Diajukan → Disetujui → Dibayar</p>
  </div>
  <div class="page-head__actions">
    <label class="year-select">
      <span class="sr-only">Periode</span>
      <input class="input" type="month" id="pr-periode" aria-label="Filter periode">
    </label>
  </div>
</header>

<div class="seg seg-filter fbu" id="pr-chips" role="group" aria-label="Filter status">
  <button type="button" class="seg__btn" data-st="diajukan">Diajukan <small data-c="diajukan">0</small></button>
  <button type="button" class="seg__btn" data-st="disetujui">Disetujui <small data-c="disetujui">0</small></button>
  <button type="button" class="seg__btn" data-st="dibayar">Dibayar <small data-c="dibayar">0</small></button>
  <button type="button" class="seg__btn" data-st="dikembalikan">Dikembalikan <small data-c="dikembalikan">0</small></button>
  <button type="button" class="seg__btn" data-st="semua">Semua <small data-c="semua">0</small></button>
</div>

<div id="pr-error" hidden></div>
<div class="seg seg--count fbu" role="tablist" aria-label="Filter tipe karyawan" id="pr-tipe" data-tabs-content="#pr-body">
  <button type="button" class="seg__btn" role="tab" data-tipe="semua">Semua <small class="num" data-tc="semua">0</small></button>
  <button type="button" class="seg__btn" role="tab" data-tipe="inhouse">In-house <small class="num" data-tc="inhouse">0</small></button>
  <button type="button" class="seg__btn" role="tab" data-tipe="freelance">Freelance <small class="num" data-tc="freelance">0</small></button>
</div>


<section class="card card--flush fbu">
  <div class="table-wrap">
    <table class="table">
      <thead>
        <tr>
          <th>Karyawan</th><th>Tipe</th><th>Periode</th><th class="r">Pekerjaan</th><th class="r">Total Fee</th><th class="r">Gaji Pokok</th>
          <th class="r">Sub Total</th><th>Status</th><th style="width:96px"><span class="sr-only">Aksi</span></th>
        </tr>
      </thead>
      <tbody id="pr-body"><tr><td colspan="9" class="empty">Memuat…</td></tr></tbody>
    </table>
  </div>
</section>

<!-- Laporan bulanan: SEMUA slip per karyawan (dibayar + masih berjalan) -->
<section class="card card--flush fbu pr-report" aria-labelledby="rk-title">
  <div class="card__head card__head--pad">
    <div>
      <h2 class="card__title" id="rk-title">Laporan bulan</h2>
      <p class="card__sub">Total semua slip per karyawan — slip yang sudah dibayar + slip yang masih berjalan (termasuk draft). Klik slip untuk melihat isinya.</p>
    </div>
  </div>
  <div class="table-wrap">
    <table class="table">
      <thead><tr><th>Karyawan</th><th>Tipe</th><th>Slip</th><th class="r">Sudah dibayar</th><th class="r">Masih berjalan</th><th class="r">Total bulan</th></tr></thead>
      <tbody id="rk-body"><tr><td colspan="6" class="empty">Memuat…</td></tr></tbody>
      <tfoot id="rk-foot"></tfoot>
    </table>
  </div>
</section>

<!-- Rekap tahunan: karyawan × bulan + ekspor Excel (api/payroll.php?rekap=) -->
<section class="card card--flush fbu pr-report" aria-labelledby="ry-title">
  <div class="card__head card__head--pad ry-head">
    <div>
      <h2 class="card__title" id="ry-title">Rekap tahunan</h2>
      <p class="card__sub">Total semua slip per karyawan per bulan (termasuk yang belum dibayar). Ekspor ke Excel untuk arsip atau transfer.</p>
    </div>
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
</section>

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
