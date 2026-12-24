<?php
/**
 * Form pendaftaran karyawan — halaman PUBLIK (tanpa login). Hanya bisa dibuka lewat link dari Admin
 * (Akun Karyawan → Form Pendaftaran): daftar.php?k=KODE. Lihat includes/daftar.php.
 */
declare(strict_types=1);
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/daftar.php';

$k = (string)($_GET['k'] ?? '');
try {
    $buka = daftar_token_valid($k);
    $sekolahList = $buka ? db()->query("SELECT DISTINCT sekolah FROM users WHERE role = 'karyawan' AND tipe = 'guru' AND aktif = 1 AND sekolah IS NOT NULL ORDER BY sekolah")->fetchAll(PDO::FETCH_COLUMN) : [];
} catch (Throwable $e) {
    error_log('[daftar] ' . $e->getMessage());
    $buka = false;
    $sekolahList = [];
}
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
$err = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.75v3.75M8 11h.01"/></svg>';
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Pendaftaran Karyawan — Visual Production</title>
  <?= favicon_tags() ?>
  <link rel="preload" href="assets/fonts/Satoshi-Bold.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="<?= asset('assets/vendor/remixicon/remixicon.css') ?>"><!-- Remix Icon 4.9.1 (lokal): <i class="ri-wallet-3-line"></i> -->
  <link rel="stylesheet" href="<?= asset('assets/css/style.css') ?>">
</head>
<body class="dft-page">
  <main class="dft">
    <header class="dft__head">
      <img class="dft__logo" src="assets/img/logo/logo.png" alt="Visual Production">
    </header>

    <div class="window dft__window">
<?php if (!$buka): ?>
      <div class="window__body dft__body">
        <h1 class="dft__title">Form belum dibuka</h1>
        <p class="dft__lead">Link pendaftaran ini sudah ditutup atau tidak berlaku. Minta link terbaru ke Admin Visual Production.</p>
      </div>
<?php else: ?>
      <div class="window__body dft__body" id="dft-view">
        <div class="dft-steps">
          <span id="dft-ke">Langkah 1 dari 3</span>
          <span class="dft-steps__bar" aria-hidden="true"><i class="is-on"></i><i></i><i></i></span>
        </div>
        <h1 class="dft__title" id="dft-judul" tabindex="-1">Data diri</h1>

        <form class="dft__form" id="dft-form" novalidate data-k="<?= e($k) ?>">
          <div class="dft-step" data-step="1">
            <fieldset class="mtipe">
              <legend class="field__label">Kamu mendaftar sebagai</legend>
              <label class="mtipe__opt">
                <input type="radio" name="tipe" value="inhouse" required>
                <span class="mtipe__txt"><strong>In-house</strong><small>Karyawan tetap</small></span>
              </label>
              <label class="mtipe__opt">
                <input type="radio" name="tipe" value="freelance">
                <span class="mtipe__txt"><strong>Freelance</strong><small>Dibayar per job</small></span>
              </label>
              <label class="mtipe__opt">
                <input type="radio" name="tipe" value="intern">
                <span class="mtipe__txt"><strong>Intern</strong><small>Magang / PKL</small></span>
              </label>
            </fieldset>
            <div class="field">
              <label class="field__label" for="d-name">Nama lengkap</label>
              <input class="input input--lg" id="d-name" name="name" maxlength="150" autocomplete="name" autocapitalize="words" required>
            </div>
            <div class="field">
              <label class="field__label" for="d-wa">Nomor WhatsApp</label>
              <input class="input input--lg" id="d-wa" name="whatsapp" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" required placeholder="0812xxxxxxxx">
            </div>
            <div class="field">
              <label class="field__label" for="d-email">Gmail</label>
              <input class="input input--lg" id="d-email" name="email" type="email" inputmode="email" maxlength="190" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" required placeholder="nama@gmail.com">
              <p class="field__hint">Dipakai untuk masuk dengan Google, jadi pastikan benar.</p>
            </div>
          </div>

          <div class="dft-step" data-step="2" hidden>
            <fieldset class="field pilih">
              <legend class="field__label">Role</legend>
              <div class="rolebar" id="d-rolebar">
                <button type="button" class="rolebar__nav" data-geser="-1" aria-label="Role sebelumnya" tabindex="-1" hidden><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
                <div class="rolebar__track">
                  <?php foreach (DAFTAR_ROLE as $r): ?><label class="pilih__opt"><input type="radio" name="role_pilih" value="<?= e($r) ?>"><span><?= e($r) ?></span></label><?php endforeach; ?>
                  <label class="pilih__opt"><input type="radio" name="role_pilih" value="lain"><span>Lainnya</span></label>
                </div>
                <button type="button" class="rolebar__nav rolebar__nav--kanan" data-geser="1" aria-label="Role berikutnya" tabindex="-1" hidden><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
              </div>
              <input class="input input--lg" id="d-role" name="role_kerja" maxlength="60" autocapitalize="words" placeholder="Tulis role kamu" aria-label="Role lainnya" hidden>
            </fieldset>
            <div class="dft-grup" id="d-magang" hidden>
              <div class="field">
                <label class="field__label" for="d-sekolah">Asal sekolah / kampus</label>
                <input class="input input--lg" id="d-sekolah" name="sekolah" maxlength="150" autocapitalize="words" placeholder="mis. SMKN 2 Singosari">
                <?php if ($sekolahList): ?><div class="pilih__list"><?php foreach ($sekolahList as $s): ?><button type="button" class="pilih__opt" data-sekolah="<?= e($s) ?>"><?= e($s) ?></button><?php endforeach; ?></div><?php endif; ?>
              </div>
              <div class="field">
                <label class="field__label" for="d-kelas">Kelas / jurusan</label>
                <input class="input input--lg" id="d-kelas" name="kelas" maxlength="100" placeholder="mis. XII Multimedia">
              </div>
              <div class="dft__grid dft__grid--2">
                <div class="field">
                  <label class="field__label" for="d-mulai">Mulai magang</label>
                  <input class="input input--lg" id="d-mulai" name="magang_mulai" type="date">
                </div>
                <div class="field">
                  <label class="field__label" for="d-selesai">Selesai magang</label>
                  <input class="input input--lg" id="d-selesai" name="magang_selesai" type="date">
                </div>
              </div>
            </div>
            <div class="dft-grup" id="d-rek-set">
              <fieldset class="field pilih">
                <legend class="field__label">Bank / e-wallet untuk gaji</legend>
                <div class="bk-grid" id="d-bank-grid">
<?php foreach ([...DAFTAR_BANK_UTAMA, ...array_diff(DAFTAR_BANK, DAFTAR_BANK_UTAMA)] as $b): $logo = bank_logo($b); $ikon = in_array($b, DAFTAR_BANK_IKON, true); ?>
                  <label class="bk-opt<?= $logo && !$ikon ? ' bk-opt--logo' : '' ?>" title="<?= e($b) ?>"<?= in_array($b, DAFTAR_BANK_UTAMA, true) ? '' : ' data-lain hidden' ?>>
                    <input type="radio" name="bank_pilih" value="<?= e($b) ?>">
                    <?php if ($logo): ?><span class="bk-logo" aria-hidden="true"><img src="<?= asset($logo) ?>" alt="" width="84" height="36"></span><?php endif; ?>
                    <span class="<?= $logo && !$ikon ? 'sr-only' : 'bk-name' ?>"><?= e($b) ?></span>
                  </label>
<?php endforeach; ?>
                  <label class="bk-opt" data-lain hidden><input type="radio" name="bank_pilih" value="lain"><span class="bk-name">Tulis sendiri</span></label>
                  <button type="button" class="bk-opt bk-opt--lain" id="d-bank-lain"><span class="bk-name">Bank lain</span></button>
                </div>
                <input class="input input--lg" id="d-bank" name="bank" maxlength="60" placeholder="Tulis nama bank / e-wallet" aria-label="Nama bank / e-wallet lainnya" hidden>
              </fieldset>
              <div class="field">
                <label class="field__label" for="d-rek">Nomor rekening</label>
                <input class="input input--lg" id="d-rek" name="no_rekening" inputmode="numeric" autocomplete="off" maxlength="34" required>
              </div>
              <label class="check" for="d-beda"><input type="checkbox" id="d-beda"><span>Rekening atas nama orang lain</span></label>
              <div class="field" id="d-atas-wrap" hidden>
                <label class="field__label" for="d-atas">Nama pemilik rekening</label>
                <input class="input input--lg" id="d-atas" name="atas_nama" maxlength="150" autocapitalize="words">
              </div>
            </div>
          </div>

          <div class="dft-step" data-step="3" hidden>
            <div class="field">
              <label class="field__label" for="d-alamat">Alamat rumah</label>
              <textarea class="input" id="d-alamat" name="alamat" rows="2" maxlength="300" autocomplete="street-address" required placeholder="Jalan, RT/RW, kelurahan, kecamatan, kota"></textarea>
            </div>
            <div class="field">
              <label class="field__label" for="d-darurat-nama">Keluarga yang bisa dihubungi saat darurat</label>
              <input class="input input--lg" id="d-darurat-nama" name="darurat_nama" maxlength="100" autocapitalize="words" required placeholder="mis. Ibu – Siti Aminah">
            </div>
            <div class="field">
              <label class="field__label" for="d-darurat">Nomor WhatsApp keluarga</label>
              <input class="input input--lg" id="d-darurat" name="darurat_wa" type="tel" inputmode="tel" maxlength="20" autocomplete="off" required placeholder="0812xxxxxxxx">
            </div>
            <div class="dft-foto">
              <span class="dft-foto__ava" id="d-foto-prev" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg></span>
              <div class="dft-foto__body">
                <span class="field__label">Foto profil <span class="dft-opsional">(boleh nanti)</span></span>
                <div class="dft-foto__btns">
                  <label class="btn btn--secondary" for="d-foto" id="d-foto-btn">Pilih foto</label>
                  <input class="sr-only" id="d-foto" type="file" accept="image/jpeg,image/png,image/webp">
                  <button type="button" class="btn btn--secondary" id="d-foto-del" hidden>Hapus</button>
                </div>
                <p class="field__hint" id="d-foto-hint"></p>
              </div>
            </div>
          </div>

          <!-- Jebakan bot: tersembunyi dari manusia -->
          <div class="dft__hp" aria-hidden="true">
            <label for="d-situs">Situs</label><input id="d-situs" name="situs" tabindex="-1" autocomplete="off">
          </div>

          <p class="field__error" id="dft-error" role="alert" hidden><?= $err ?><span id="dft-error-text"></span></p>

          <div class="dft-nav">
            <button class="btn btn--secondary btn--lg" type="button" id="dft-back" hidden>Kembali</button>
            <button class="btn btn--primary btn--lg" type="submit" id="dft-submit">
              <span class="spinner btn__spinner" aria-hidden="true"></span>
              <span class="btn__label" id="dft-submit-label">Lanjut</span>
            </button>
          </div>
        </form>
      </div>

      <div class="window__body dft__body" id="dft-done" hidden>
        <h1 class="dft__title" tabindex="-1" id="dft-done-title">Terima kasih!</h1>
        <p class="dft__lead" id="dft-done-baru">Data <strong data-done-name></strong> sudah masuk. Admin akan memeriksa dan mengaktifkan akun kamu.
          Setelah aktif, buka <a href="login.php">halaman login</a> lalu tekan <strong>Masuk dengan Google</strong> memakai Gmail yang tadi kamu isi.</p>
        <p class="dft__lead" id="dft-done-update" hidden>Data akun <strong data-done-name></strong> sudah diperbarui (foto profil ikut diganti bila kamu memilih foto). Riwayat job dan slip gaji tetap aman.
          Cara masuk <strong>tidak berubah</strong>: buka <a href="login.php">halaman login</a> lalu tekan Masuk dengan Google memakai
          <span id="dft-done-email">email</span>.</p>
      </div>
<?php endif; ?>
    </div>
    <p class="dft__foot">© <?= date('Y') ?> Visual Production</p>
  </main>
<?php if ($buka): ?>
  <script>
  (function () {
    'use strict';
    var form = document.getElementById('dft-form'), f = form.elements;
    var btn = document.getElementById('dft-submit'), box = document.getElementById('dft-error'), boxText = document.getElementById('dft-error-text');
    var ERR_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.75v3.75M8 11h.01"/></svg>';

    /* ---------- 3 langkah: tombol Lanjut memeriksa langkah ini saja; data dikirim di langkah terakhir ---------- */
    var langkah = 1, AKHIR = 3;
    function judul() {
      return langkah === 1 ? 'Data diri' : langkah === 2 ? (tipeNow() === 'intern' ? 'Data magang' : 'Kerja & rekening') : 'Alamat & kontak darurat';
    }
    function buka(n) {
      langkah = n;
      form.querySelectorAll('[data-step]').forEach(function (el) { el.hidden = +el.dataset.step !== n; });
      document.getElementById('dft-ke').textContent = 'Langkah ' + n + ' dari ' + AKHIR;
      document.querySelectorAll('.dft-steps__bar i').forEach(function (el, i) { el.classList.toggle('is-on', i < n); });
      document.getElementById('dft-judul').textContent = judul();
      document.getElementById('dft-back').hidden = n === 1;
      document.getElementById('dft-submit-label').textContent = n === AKHIR ? 'Kirim Data' : 'Lanjut';
    }
    function pindah(n) {
      clearErrors();
      buka(n);
      if (n === 2) { tampilRole('auto'); panahRole(); }   // baru bisa diukur setelah langkahnya tampil
      window.scrollTo(0, 0);
      document.getElementById('dft-judul').focus({ preventScroll: true });
    }
    document.getElementById('dft-back').addEventListener('click', function () { pindah(langkah - 1); });

    /* ---------- Pesan error: tepat di bawah isian yang salah (HP: langsung terlihat) ---------- */
    function clearErrors() {
      form.querySelectorAll('.dft-err').forEach(function (el) { el.remove(); });
      form.querySelectorAll('.is-invalid').forEach(function (el) { el.classList.remove('is-invalid'); el.removeAttribute('aria-invalid'); });
      box.hidden = true;
    }
    function fail(msg, input) {
      clearErrors();
      var di = input && input.closest('[data-step]');
      if (di && +di.dataset.step !== langkah) buka(+di.dataset.step);   // error dari server bisa untuk langkah sebelumnya
      if (!input) {
        boxText.textContent = msg; box.hidden = false;
        box.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      var wrap = input.closest('.field, fieldset, .dft-foto') || input.parentNode;
      var p = document.createElement('p');
      p.className = 'field__error dft-err'; p.setAttribute('role', 'alert');
      p.innerHTML = ERR_ICON; p.appendChild(document.createTextNode(msg));
      wrap.appendChild(p);
      if (input.type !== 'radio') { input.classList.add('is-invalid'); input.setAttribute('aria-invalid', 'true'); }
      wrap.scrollIntoView({ block: 'center', behavior: 'smooth' });
      try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
    }
    form.addEventListener('input', function (e) {
      var w = e.target.closest && e.target.closest('.field, fieldset');
      if (w) w.querySelectorAll('.dft-err').forEach(function (el) { el.remove(); });
      if (e.target.classList) { e.target.classList.remove('is-invalid'); e.target.removeAttribute('aria-invalid'); }
    });
    form.addEventListener('change', function (e) {
      if (e.target.type !== 'radio') return;
      var w = e.target.closest('.field, fieldset');
      if (w) w.querySelectorAll('.dft-err').forEach(function (el) { el.remove(); });
    });

    /* ---------- Draf otomatis: isian tidak hilang bila HP me-reload halaman ---------- */
    var DRAFT_KEY = 'mh-daftar-draft', DRAFT_FIELDS = ['name', 'whatsapp', 'darurat_wa', 'darurat_nama', 'email', 'alamat', 'role_kerja', 'bank', 'no_rekening', 'atas_nama',
                                                       'sekolah', 'kelas', 'magang_mulai', 'magang_selesai'];
    function store() { try { return window.localStorage; } catch (e) { return null; } }
    function saveDraft() {
      var s = store(); if (!s) return;
      var d = { foto: foto };
      DRAFT_FIELDS.forEach(function (n) { d[n] = f[n].value; });
      d.tipe = tipeNow(); d.bank_pilih = f.bank_pilih.value;
      try { s.setItem(DRAFT_KEY, JSON.stringify(d)); } catch (e) { try { delete d.foto; s.setItem(DRAFT_KEY, JSON.stringify(d)); } catch (e2) {} }
    }
    function clearDraft() { var s = store(); if (s) try { s.removeItem(DRAFT_KEY); } catch (e) {} }
    var draftTimer = null;
    function queueDraft() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 400); }

    /* ---------- Foto profil: dipotong persegi (tengah) & diperkecil ke 256 px JPEG → ±15–30 KB ---------- */
    var foto = '', fotoPrev = document.getElementById('d-foto-prev'), fotoIn = document.getElementById('d-foto');
    var fotoDel = document.getElementById('d-foto-del'), fotoHint = document.getElementById('d-foto-hint'), FOTO_HINT = fotoHint.textContent;
    var FOTO_ICON = fotoPrev.innerHTML;
    function setFoto(url) {
      foto = /^data:image\/(jpeg|png|webp);base64,/.test(url || '') ? url : '';
      fotoPrev.innerHTML = foto ? '<img src="' + foto + '" alt="">' : FOTO_ICON;
      fotoPrev.classList.toggle('has-foto', !!foto);
      fotoDel.hidden = !foto;
      document.getElementById('d-foto-btn').textContent = foto ? 'Ganti foto' : 'Pilih foto';
    }
    function fotoMsg(msg, err) { fotoHint.textContent = msg; fotoHint.classList.toggle('is-error', !!err); }
    function kecilkan(img) {
      var S = 256, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, sisi = Math.min(w, h);
      if (!sisi) throw new Error('kosong');
      var c = document.createElement('canvas'); c.width = c.height = S;
      var g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, (w - sisi) / 2, (h - sisi) / 2, sisi, sisi, 0, 0, S, S);
      var q = 0.82, out = c.toDataURL('image/jpeg', q);
      while (out.length > 100000 && q > 0.4) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }   // maks. ±75 KB
      if (out.length > 100000 || out.indexOf('data:image/jpeg') !== 0) throw new Error('besar');
      return out;
    }
    fotoIn.addEventListener('change', function () {
      var file = fotoIn.files && fotoIn.files[0];
      fotoIn.value = '';
      fotoMsg(FOTO_HINT);
      if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return fotoMsg('Pilih foto JPG, PNG, atau WebP (foto HEIC iPhone: screenshot dulu).', true);
      if (file.size > 15 * 1048576) return fotoMsg('File terlalu besar (maks. 15 MB).', true);
      fotoMsg('Memproses foto…');
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        try { setFoto(kecilkan(img)); fotoMsg('Foto siap.'); queueDraft(); } catch (e) { fotoMsg('Foto tidak bisa diproses. Coba foto lain.', true); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); fotoMsg('Foto tidak bisa dibaca. Coba foto lain.', true); };
      img.src = url;
    });
    fotoDel.addEventListener('click', function () { setFoto(''); fotoMsg(FOTO_HINT); queueDraft(); });

    /* ---------- Role: tombol pilihan; "Lainnya" → ketik sendiri ---------- */
    function rolePilih() { var r = form.querySelector('input[name="role_pilih"]:checked'); return r ? r.value : ''; }
    function syncRole(focus) {
      var r = rolePilih(), lain = r === 'lain';
      f.role_kerja.hidden = !lain;
      if (!lain) f.role_kerja.value = r;
      if (lain && focus) f.role_kerja.focus();
    }
    // Nav bar role: satu baris yang bisa digeser; panah muncul bila masih ada role di sisi itu
    var roleBar = document.getElementById('d-rolebar'), roleTrack = roleBar.querySelector('.rolebar__track');
    var halus = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    function panahRole() {
      var maks = roleTrack.scrollWidth - roleTrack.clientWidth;
      roleBar.querySelector('[data-geser="-1"]').hidden = roleTrack.scrollLeft < 4;
      roleBar.querySelector('[data-geser="1"]').hidden = roleTrack.scrollLeft > maks - 4;
    }
    function tampilRole(gerak) {   // role terpilih digeser ke tengah
      var r = form.querySelector('input[name="role_pilih"]:checked'), o = r && r.closest('label');
      if (o) roleTrack.scrollTo({ left: o.offsetLeft - (roleTrack.clientWidth - o.offsetWidth) / 2, behavior: gerak });
    }
    roleTrack.addEventListener('scroll', panahRole, { passive: true });
    roleBar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-geser]');
      if (b) roleTrack.scrollBy({ left: b.dataset.geser * roleTrack.clientWidth * 0.7, behavior: halus });
    });
    window.addEventListener('resize', panahRole);

    // Sekolah yang sudah dikenal: sekali tekan mengisi kolomnya
    function syncSekolah() {
      form.querySelectorAll('[data-sekolah]').forEach(function (b) { b.classList.toggle('is-on', b.dataset.sekolah === f.sekolah.value.trim()); });
    }
    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sekolah]');
      if (!b) return;
      f.sekolah.value = b.dataset.sekolah;
      f.sekolah.dispatchEvent(new Event('input', { bubbles: true }));
    });
    f.sekolah.addEventListener('input', syncSekolah);

    /* ---------- Pilih bank dari daftar; "Lainnya" → ketik sendiri. Atas nama hanya bila rekening milik orang lain ---------- */
    var beda = document.getElementById('d-beda');
    // Ringkas = 6 kotak: bank utama + "Bank lain"; bank terpilih dari daftar panjang menggantikan bank utama terakhir
    var bankGrid = document.getElementById('d-bank-grid'), bankLain = document.getElementById('d-bank-lain'), bankTekan = false;
    function aturBank(semua) {
      var r = form.querySelector('input[name="bank_pilih"]:checked'), pilihan = r && r.closest('[data-lain]');
      bankGrid.querySelectorAll('[data-lain]').forEach(function (el) { el.hidden = !semua && el !== pilihan; });
      var utama = bankGrid.querySelectorAll('label:not([data-lain])');
      utama[utama.length - 1].hidden = !semua && !!pilihan;
      bankLain.hidden = semua;
    }
    bankLain.addEventListener('click', function () {
      aturBank(true);
      (form.querySelector('input[name="bank_pilih"]:checked') || bankGrid.querySelector('input')).focus({ preventScroll: true });   // fokus tidak hilang bersama tombolnya
    });
    // Ditekan → daftar menutup. Dengan panah keyboard tetap terbuka supaya semua bank bisa dilewati
    bankGrid.addEventListener('pointerdown', function () { bankTekan = true; });
    bankGrid.addEventListener('keydown', function () { bankTekan = false; });
    bankGrid.addEventListener('click', function (e) {
      if (e.target.name !== 'bank_pilih' || !bankTekan || !bankLain.hidden) return;
      aturBank(false);
      bankGrid.closest('fieldset').scrollIntoView({ block: 'nearest' });
    });
    function syncBank(focus) {
      var b = f.bank_pilih.value, lain = b === 'lain';
      f.bank.hidden = !lain;
      if (!lain) f.bank.value = b;
      if (lain && focus) f.bank.focus();
    }
    function syncAtas(focus) {
      document.getElementById('d-atas-wrap').hidden = !beda.checked;
      if (beda.checked && focus) f.atas_nama.focus();
    }
    beda.addEventListener('change', function () { if (!beda.checked) f.atas_nama.value = ''; syncAtas(true); });
    // Intern: tampilkan data magang, sembunyikan rekening (magang tanpa gaji)
    function tipeNow() { var t = form.querySelector('input[name="tipe"]:checked'); return t ? t.value : ''; }
    function syncTipe() {
      var intern = tipeNow() === 'intern';
      document.getElementById('d-magang').hidden = !intern;
      document.getElementById('d-rek-set').hidden = intern;
    }
    form.addEventListener('change', function (e) {
      if (e.target.name === 'tipe') syncTipe();
      if (e.target.name === 'role_pilih') { if (e.target.value === 'lain') f.role_kerja.value = ''; syncRole(true); tampilRole(halus); }
      if (e.target.name === 'bank_pilih') { if (e.target.value === 'lain') f.bank.value = ''; syncBank(true); }
      queueDraft();
    });
    form.addEventListener('input', queueDraft);

    /* Pulihkan draf */
    (function () {
      var s = store(), d = null;
      try { d = s && JSON.parse(s.getItem(DRAFT_KEY) || 'null'); } catch (e) { d = null; }
      if (!d || typeof d !== 'object') return;
      DRAFT_FIELDS.forEach(function (n) { if (typeof d[n] === 'string') f[n].value = d[n]; });
      form.querySelectorAll('input[name="tipe"]').forEach(function (r) { r.checked = r.value === d.tipe; });
      if (d.role_kerja) {
        var cocok = Array.prototype.filter.call(form.querySelectorAll('input[name="role_pilih"]'), function (r) { return r.value === d.role_kerja; })[0];
        (cocok || form.querySelector('input[name="role_pilih"][value="lain"]')).checked = true;
        syncRole(false);
      }
      syncSekolah();
      f.bank_pilih.value = d.bank_pilih || (d.bank ? 'lain' : '');
      syncBank(false);
      aturBank(false);   // draf: bank terpilih harus terlihat
      beda.checked = !!d.atas_nama;
      syncAtas(false);
      syncTipe();
      if (d.foto) setFoto(d.foto);
    })();

    /* ---------- Kirim ---------- */
    // Pesan server → isian yang dimaksud
    var FIELD_BY_MSG = [[/email|gmail/i, 'email'], [/darurat/i, 'darurat_wa'], [/telepon|whatsapp/i, 'whatsapp'], [/alamat/i, 'alamat'], [/rekening/i, 'no_rekening'], [/sekolah/i, 'sekolah'], [/kelas/i, 'kelas'],
                        [/selesai magang/i, 'magang_selesai'], [/mulai magang/i, 'magang_mulai'],
                        [/bank/i, 'bank'], [/role/i, 'role_kerja'], [/nama lengkap/i, 'name'], [/foto/i, 'foto']];
    function fieldFor(msg) {
      for (var i = 0; i < FIELD_BY_MSG.length; i++) if (FIELD_BY_MSG[i][0].test(msg)) {
        var n = FIELD_BY_MSG[i][1];
        if (n === 'foto') return fotoIn;
        if (n === 'role_kerja' && f.role_kerja.hidden) return f.role_pilih[0];
        if (n === 'bank' && f.bank.hidden) return f.bank_pilih[0];
        return f[n];
      }
      return null;
    }
    /** Periksa satu langkah; false = ada isian yang salah (pesannya sudah tampil) */
    function salah(msg, input) { fail(msg, input); return false; }
    function v(n) { return String(f[n].value || '').trim(); }
    function angka(n) { return v(n).replace(/\D/g, ''); }
    function rekening() { return v('no_rekening').replace(/[\s.\-]/g, ''); }
    function periksa(n) {
      var intern = tipeNow() === 'intern';
      if (n === 1) {
        if (!tipeNow()) return salah('Pilih salah satu: In-house, Freelance, atau Intern.', f.tipe[0]);
        if (!v('name')) return salah('Isi nama lengkap.', f.name);
        if (angka('whatsapp').length < 8) return salah('Isi nomor WhatsApp yang benar (min. 8 angka).', f.whatsapp);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) return salah('Isi alamat Gmail yang benar.', f.email);
      } else if (n === 2) {
        if (!rolePilih()) return salah('Pilih role kamu.', f.role_pilih[0]);
        if (!v('role_kerja')) return salah('Tulis role kamu.', f.role_kerja);
        if (intern) {
          if (!v('sekolah')) return salah('Isi asal sekolah / kampus.', f.sekolah);
          if (!v('kelas')) return salah('Isi kelas / jurusan.', f.kelas);
          if (!v('magang_mulai')) return salah('Isi tanggal mulai magang.', f.magang_mulai);
          if (!v('magang_selesai')) return salah('Isi tanggal selesai magang.', f.magang_selesai);
          if (v('magang_selesai') < v('magang_mulai')) return salah('Tanggal selesai harus sesudah tanggal mulai.', f.magang_selesai);
        } else {
          if (!f.bank_pilih.value) return salah('Pilih bank / e-wallet.', f.bank_pilih[0]);
          if (!v('bank')) return salah('Tulis nama bank / e-wallet.', f.bank);
          if (!/^\d{5,30}$/.test(rekening())) return salah('Nomor rekening hanya angka (5–30 digit).', f.no_rekening);
          if (beda.checked && !v('atas_nama')) return salah('Isi nama pemilik rekening.', f.atas_nama);
        }
      } else {
        if (v('alamat').length < 10) return salah('Isi alamat rumah lengkap.', f.alamat);
        if (!v('darurat_nama')) return salah('Isi nama & hubungannya (mis. Ibu – Siti).', f.darurat_nama);
        if (angka('darurat_wa').length < 8) return salah('Isi nomor keluarga yang benar (min. 8 angka).', f.darurat_wa);
        if (angka('darurat_wa') === angka('whatsapp')) return salah('Isi nomor keluarga, bukan nomor kamu sendiri.', f.darurat_wa);
      }
      return true;
    }
    var sending = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      clearErrors();
      if (langkah < AKHIR) { if (periksa(langkah)) pindah(langkah + 1); return; }
      for (var n = 1; n <= AKHIR; n++) if (!periksa(n)) return;
      var tipe = tipeNow(), intern = tipe === 'intern', rek = intern ? '' : rekening();
      var data = { k: form.dataset.k, tipe: tipe, foto: foto };
      ['name', 'whatsapp', 'darurat_wa', 'darurat_nama', 'email', 'alamat', 'role_kerja', 'bank', 'atas_nama', 'situs']
        .forEach(function (n) { data[n] = f[n].value; });
      if (intern) {
        data.bank = ''; data.atas_nama = '';   // intern tanpa rekening
        ['sekolah', 'kelas', 'magang_mulai', 'magang_selesai'].forEach(function (n) { data[n] = v(n); });
      }
      data.email = v('email').toLowerCase();
      data.no_rekening = rek;

      sending = true; btn.disabled = true; btn.classList.add('is-loading');
      var ctl = window.AbortController ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { ctl.abort(); }, 30000) : null;
      fetch('api/daftar.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                                body: JSON.stringify(data), signal: ctl ? ctl.signal : undefined })
        .then(function (r) {
          return r.json().catch(function () { return { ok: false, message: 'Server sedang bermasalah. Coba lagi beberapa saat lagi.' }; });
        })
        .then(function (d) {
          if (!d || !d.ok) { var er = new Error((d && d.message) || 'Gagal mengirim data.'); er.server = true; throw er; }
          clearDraft();
          document.getElementById('dft-view').hidden = true;
          document.querySelectorAll('[data-done-name]').forEach(function (el) { el.textContent = d.name || v('name'); });
          var upd = d.mode === 'update';
          document.getElementById('dft-done-baru').hidden = upd;
          document.getElementById('dft-done-update').hidden = !upd;
          if (upd) document.getElementById('dft-done-email').textContent = d.email_beda && d.email ? 'email akun ' + d.email : 'Gmail';
          document.getElementById('dft-done').hidden = false;
          window.scrollTo(0, 0);
          document.getElementById('dft-done-title').focus();
        })
        .catch(function (err) {
          if (err && err.server) return fail(err.message, fieldFor(err.message));
          // Gagal jaringan / waktu habis (pesan bawaan beda di tiap browser)
          fail(err && err.name === 'AbortError' ? 'Koneksi terlalu lama. Periksa sinyal lalu tekan Kirim Data lagi — isian kamu tidak hilang.'
                                                : 'Koneksi terputus. Periksa sinyal lalu tekan Kirim Data lagi — isian kamu tidak hilang.', null);
        })
        .then(function () { if (timer) clearTimeout(timer); sending = false; btn.disabled = false; btn.classList.remove('is-loading'); });
    });
  })();
  </script>
<?php endif; ?>
</body>
</html>
