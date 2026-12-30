<?php
/**
 * CCTV — dinding pantau kamera kantor (data: api/cctv.php, pemutar: assets/js/cctv.js).
 * Setiap petak = satu kamera; videonya dari tautan yang diisi Admin (HLS, YouTube, MP4, MJPEG / foto, atau halaman web).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';

layout_start('CCTV', 'cctv');
$x = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">CCTV</h1>
    <p class="page-head__sub" id="cc-sub">Pantau kegiatan di kantor</p>
  </div>
  <div class="page-head__actions">
    <button class="btn btn--secondary" type="button" id="cc-reload"><i class="ri-refresh-line" aria-hidden="true"></i>Muat ulang video</button>
    <button class="btn btn--primary" type="button" id="cc-add"><i class="ri-add-line" aria-hidden="true"></i>Tambah CCTV</button>
  </div>
</header>

<div id="cc-error" hidden></div>
<section class="cc-grid fbu" id="cc-grid" aria-label="Daftar kamera"><p class="empty">Memuat…</p></section>

<!-- Tambah / ubah kamera -->
<dialog class="modal" id="cc-modal" aria-labelledby="cc-modal-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="cc-modal-title">Atur CCTV</span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><?= $x ?></button>
  </div>
  <form class="window__body" id="cc-form" novalidate autocomplete="off" data-form-type="other">
    <input type="hidden" name="id">
    <div class="field">
      <label class="field__label" for="cc-nama">Nama kamera</label>
      <input class="input" id="cc-nama" name="nama" maxlength="80" required placeholder="Mis. CCTV 1" data-lpignore="true">
    </div>
    <div class="field">
      <label class="field__label" for="cc-lokasi">Lokasi <span class="muted">(opsional)</span></label>
      <input class="input" id="cc-lokasi" name="lokasi" maxlength="120" placeholder="Mis. Ruang editing" data-lpignore="true">
    </div>
    <div class="field">
      <label class="field__label" for="cc-url">Tautan video</label>
      <input class="input" autofocus id="cc-url" name="url" type="url" inputmode="url" maxlength="1000" placeholder="https://…" spellcheck="false" data-lpignore="true">
      <p class="field__hint">Bisa tautan HLS (.m3u8), YouTube Live, MP4, MJPEG / foto, atau halaman web kamera. Alamat <strong>rtsp://</strong> tidak bisa diputar di browser.</p>
    </div>
    <div class="field">
      <label class="field__label" for="cc-jenis">Jenis tautan</label>
      <select class="input" id="cc-jenis" name="jenis">
        <option value="auto">Otomatis</option>
        <option value="hls">Siaran HLS (.m3u8)</option>
        <option value="video">File video (MP4 / WebM)</option>
        <option value="gambar">MJPEG / foto</option>
        <option value="halaman">Halaman web / embed</option>
      </select>
    </div>
    <div id="cc-form-err" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--danger-ghost cc-del" type="button" id="cc-del">Hapus</button>
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="cc-save"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span></button>
    </div>
  </form>
</dialog>

<!-- Tampilan besar -->
<dialog class="modal cc-big" id="cc-big" aria-labelledby="cc-big-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="cc-big-title"></span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><?= $x ?></button>
  </div>
  <div class="cc-view" id="cc-big-view"></div>
  <div class="cc-big__foot">
    <span class="muted" id="cc-big-lokasi"></span>
    <a class="btn btn--secondary" id="cc-big-link" target="_blank" rel="noopener noreferrer">Buka tautan asli</a>
  </div>
</dialog>
<?php layout_end(['vendor/hls.light.min.js', 'cctv.js']); ?>
