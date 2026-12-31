<?php
/**
 * Pengingat — tekan mic, bilang mau diingatkan apa & jam berapa, lalu masuk sebagai notifikasi HP (data: api/pengingat.php).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';

layout_start('Pengingat', 'pengingat');
$x = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Pengingat</h1>
    <p class="page-head__sub">Bilang mau diingatkan apa dan jam berapa. Nanti masuk notifikasi ke HP kamu.</p>
  </div>
</header>

<section class="card pg-atas fbu" aria-label="Bikin pengingat">
  <button class="pg-mic" type="button" id="pg-mic" aria-pressed="false" aria-label="Mulai ngomong"><i class="ri-mic-line" aria-hidden="true"></i></button>
  <p class="pg-dengar" id="pg-dengar" aria-live="polite">Tekan lalu ngomong</p>
  <p class="pg-contoh muted">Contoh: “Ingatkan aku besok jam 3 sore telepon SMAN 5”</p>
  <form class="pg-ketik" id="pg-ketik" autocomplete="off" data-form-type="other">
    <input class="input" id="pg-teks" maxlength="300" placeholder="Atau ketik di sini" aria-label="Ketik pengingat" data-lpignore="true">
    <button class="btn btn--secondary" type="submit">Lanjut</button>
  </form>
</section>
<p class="pg-izin" id="pg-izin" hidden><i class="ri-notification-off-line" aria-hidden="true"></i><span>Notifikasi di perangkat ini belum aktif. Tekan lonceng di atas, lalu aktifkan notifikasinya.</span></p>

<div id="pg-error" hidden></div>
<section class="card card--flush" id="pg-daftar" aria-label="Daftar pengingat"><p class="empty">Memuat…</p></section>

<dialog class="modal pg-modal" id="pg-modal" aria-labelledby="pg-judul">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="pg-judul">Sudah benar?</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><?= $x ?></button>
  </div>
  <form class="window__body" id="pg-form" novalidate autocomplete="off" data-form-type="other">
    <p class="pg-ket" id="pg-ket" hidden></p>
    <div class="field"><label class="field__label" for="pg-isi">Diingatkan apa?</label><input class="input" id="pg-isi" maxlength="200" data-lpignore="true"></div>
    <div class="pg-dua">
      <div class="field"><label class="field__label" for="pg-tgl">Tanggal</label><input class="input" type="date" id="pg-tgl"></div>
      <div class="field"><label class="field__label" for="pg-jam">Jam</label><input class="input" type="time" id="pg-jam"></div>
    </div>
    <div id="pg-form-err" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="pg-simpan"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span></button>
    </div>
  </form>
</dialog>
<?php layout_end(['ucapan.js', 'pengingat.js']); ?>
