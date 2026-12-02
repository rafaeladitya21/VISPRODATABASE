<?php
/**
 * Database Web — isi form "Let's talk" dari visualproduction.id (tabel leads_web, data: api/leadsweb.php).
 * Bisa ganti status, hubungi lewat WhatsApp, jadikan Lead (CRM), atau hapus.
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';

layout_start('Database Web', 'database-web');
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Database Web</h1>
    <p class="page-head__sub">Pesan masuk dari form "Let's talk" di visualproduction.id</p>
  </div>
</header>

<div id="dw-error" hidden></div>

<section class="kpis fbu" aria-label="Ringkasan database web">
  <article class="card kpi">
    <p class="kpi__label">Total pesan</p>
    <p class="kpi__value num" id="dw-total">—</p>
    <p class="kpi__sub" id="dw-month">&nbsp;</p>
  </article>
  <article class="card kpi kpi--dark">
    <p class="kpi__label">Baru – belum dihubungi</p>
    <p class="kpi__value num" id="dw-new">—</p>
    <p class="kpi__sub">perlu follow-up</p>
  </article>
  <article class="card kpi">
    <p class="kpi__label">Sudah dihubungi</p>
    <p class="kpi__value num" id="dw-contacted">—</p>
    <p class="kpi__sub">&nbsp;</p>
  </article>
  <article class="card kpi">
    <p class="kpi__label">Jadi lead</p>
    <p class="kpi__value num" id="dw-converted">—</p>
    <p class="kpi__sub">sudah masuk menu Leads</p>
  </article>
</section>

<div class="ld-tools fbu">
  <label class="search">
    <span class="sr-only">Cari nama, vendor, nomor, atau pesan</span>
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input class="input" type="search" id="dw-search" name="q_dw_7k2" placeholder="Cari nama, vendor, pesan…"
           autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-form-type="other" data-noac readonly>
  </label>
  <div class="seg ld-chips" id="dw-status" role="group" aria-label="Filter status"></div>
</div>

<section class="card card--flush fbu">
  <div class="table-wrap">
    <table class="table dw-table">
      <thead>
        <tr>
          <th class="nw">Masuk</th>
          <th>Nama</th>
          <th>No. WhatsApp</th>
          <th>Vendor</th>
          <th>Pesan</th>
          <th>Status</th>
          <th class="r">Aksi</th>
        </tr>
      </thead>
      <tbody id="dw-rows">
        <tr><td colspan="7" class="c muted">Memuat…</td></tr>
      </tbody>
    </table>
  </div>
</section>
<?php layout_end(['database-web.js']); ?>
