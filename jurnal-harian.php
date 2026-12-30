<?php
/**
 * Jurnal Harian — sheet mingguan semua crew (in-house, intern, freelance): baris = orang, kolom = hari (tanpa Rabu, libur).
 * Isi kotak = kegiatan dari tabel jurnal; klik kotak → jurnal lengkap. Data: api/jurnalharian.php.
 * Pengisian: karyawan/beranda.php (in-house & freelance) dan magang/jurnal.php (intern).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';

layout_start('Jurnal Harian', 'jurnal-harian');
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Jurnal Harian</h1>
    <p class="page-head__sub">Siapa mengerjakan apa setiap hari · Rabu libur · klik kotak untuk melihat lengkapnya</p>
  </div>
</header>

<div class="ct-bar fbu">
  <div class="sc-nav">
    <button class="btn-icon sc-nav__btn" type="button" id="jh-prev" aria-label="Minggu sebelumnya"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
    <h2 class="sc-nav__title" id="jh-title" aria-live="polite">&nbsp;</h2>
    <button class="btn-icon sc-nav__btn" type="button" id="jh-next" aria-label="Minggu berikutnya"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
    <button class="btn btn--secondary sc-today" type="button" id="jh-today">Minggu ini</button>
  </div>
  <select class="input tg-select" id="jh-tipe" aria-label="Filter tipe">
    <option value="">Semua crew</option><option value="inhouse">In-house</option><option value="intern">Intern</option><option value="freelance">Freelance</option>
  </select>
</div>

<div id="jh-error" hidden></div>
<section class="card card--flush fbu">
  <div class="jh-scroll"><table class="jh" id="jh-table"><tbody><tr><td class="empty">Memuat…</td></tr></tbody></table></div>
</section>

<dialog class="modal jh-modal" id="jh-modal" aria-labelledby="jh-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="jh-modal-title"></span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
  </div>
  <div class="window__body" id="jh-isi"></div>
</dialog>
<?php layout_end(['jurnal-harian.js']); ?>
