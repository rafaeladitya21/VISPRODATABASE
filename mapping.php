<?php
/**
 * Mapping Sekolah — SMA & SMK Malang Raya yang mau dituju untuk video angkatan / kerjaan lain (data: api/mapping.php).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require_once __DIR__ . '/includes/mapping.php';
require __DIR__ . '/includes/layout.php';

$tahun = mapping_tahun(date('Y-m-d'));
layout_start('Mapping Sekolah', 'mapping');
$x = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Mapping Sekolah</h1>
    <p class="page-head__sub">SMA dan SMK se-Malang Raya yang bisa ditawari video angkatan.</p>
  </div>
  <div class="page-head__actions">
    <select class="input mp-tahun" id="mp-tahun" aria-label="Angkatan">
      <?php for ($t = max(2027, $tahun - 1); $t <= $tahun + 1; $t++): ?>
      <option value="<?= $t ?>"<?= $t === $tahun ? ' selected' : '' ?>>Lulus <?= $t ?></option>
      <?php endfor; ?>
    </select>
  </div>
</header>

<div id="mp-error" hidden></div>

<section class="card mp-target fbu" aria-label="Target">
  <div class="mp-target__atas"><strong id="mp-deal">Memuat…</strong><span class="muted" id="mp-tahap"></span></div>
  <div class="progress" aria-hidden="true"><span class="progress__fill" id="mp-bar"></span></div>
  <p class="mp-kapan" id="mp-kapan"></p>
</section>

<div class="mp-alat fbu">
  <div class="seg seg--count" role="tablist" aria-label="Pilih daftar" id="mp-tab" data-tabs-content="#mp-isi">
    <button type="button" class="seg__btn is-active" role="tab" aria-selected="true" data-tab="dulu">Dituju dulu <small class="num" data-n="dulu">0</small></button>
    <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tab="jalan">Sedang jalan <small class="num" data-n="jalan">0</small></button>
    <button type="button" class="seg__btn" role="tab" aria-selected="false" data-tab="semua">Semua <small class="num" data-n="semua">0</small></button>
  </div>
  <input class="input mp-cari" type="search" id="mp-cari" placeholder="Cari sekolah atau kecamatan…" aria-label="Cari sekolah atau kecamatan" autocomplete="off" data-lpignore="true">
  <select class="input" id="mp-wilayah" aria-label="Wilayah"><option value="">Semua wilayah</option><option>Kota Malang</option><option>Kabupaten Malang</option><option>Kota Batu</option></select>
  <select class="input" id="mp-jenis" aria-label="SMA atau SMK"><option value="">SMA &amp; SMK</option><option>SMA</option><option>SMK</option></select>
  <button class="btn btn--secondary" type="button" id="mp-peta-btn" aria-pressed="false"><i class="ri-map-pin-line" aria-hidden="true"></i><span>Lihat peta</span></button>
</div>
<p class="mp-ket muted" id="mp-ket"></p>

<div id="mp-isi">
  <div class="card mp-peta" id="mp-peta" hidden></div>
  <section class="card card--flush" id="mp-daftar"><p class="empty">Memuat…</p></section>
</div>

<dialog class="modal mp-modal" id="mp-modal" aria-labelledby="mp-nama">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name" id="mp-nama"></span>
    <button class="btn-icon modal__close" type="button" data-close aria-label="Tutup"><?= $x ?></button>
  </div>
  <form class="window__body" id="mp-form" novalidate autocomplete="off" data-form-type="other">
    <input type="hidden" name="id">
    <div id="mp-info"></div>
    <fieldset class="field mp-tahapan">
      <legend class="field__label">Sudah sampai mana?</legend>
      <?php foreach (MAPPING_TAHAP as $k => $label): ?>
      <label><input type="radio" name="tahap" value="<?= $k ?>"><span><?= htmlspecialchars($label) ?></span></label>
      <?php endforeach; ?>
    </fieldset>
    <div class="mp-dua">
      <div class="field"><label class="field__label" for="mp-kn">Nama panitia / kontak</label><input class="input" id="mp-kn" name="kontak_nama" maxlength="120" placeholder="Mis. ketua angkatan" data-lpignore="true"></div>
      <div class="field"><label class="field__label" for="mp-kw">WA kontak</label><input class="input" id="mp-kw" name="kontak_wa" inputmode="tel" maxlength="20" placeholder="08…" data-lpignore="true"></div>
    </div>
    <div class="field"><label class="field__label" for="mp-ct">Catatan</label><textarea class="input" id="mp-ct" name="catatan" rows="3" maxlength="2000" placeholder="Mis. ketemu waka kesiswaan, minta penawaran minggu depan"></textarea></div>
    <details class="mp-betul">
      <summary>Betulkan kontak sekolah</summary>
      <div class="mp-dua">
        <div class="field"><label class="field__label" for="mp-t">Telepon</label><input class="input" id="mp-t" name="telp" inputmode="tel" maxlength="20" data-lpignore="true"></div>
        <div class="field"><label class="field__label" for="mp-w">WhatsApp</label><input class="input" id="mp-w" name="wa" inputmode="tel" maxlength="20" data-lpignore="true"></div>
      </div>
      <div class="field"><label class="field__label" for="mp-i">Instagram</label><input class="input" id="mp-i" name="ig" maxlength="120" placeholder="nama akun" autocapitalize="off" spellcheck="false" data-lpignore="true"></div>
    </details>
    <div id="mp-form-err" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Batal</button>
      <button class="btn btn--primary" type="submit" id="mp-simpan"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Simpan</span></button>
    </div>
  </form>
</dialog>
<?php layout_end(['mapping.js']); ?>
