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
      <img class="dft__logo" src="assets/img/logo.png" alt="Visual Production">
    </header>

    <div class="window dft__window">
      <div class="window__bar">
        <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="window__name">Pendaftaran Karyawan</span>
      </div>

<?php if (!$buka): ?>
      <div class="window__body dft__body">
        <h1 class="dft__title">Form belum dibuka</h1>
        <p class="dft__lead">Link pendaftaran ini sudah ditutup atau tidak berlaku. Minta link terbaru ke Admin Visual Production.</p>
      </div>
<?php else: ?>
      <div class="window__body dft__body" id="dft-view">
        <h1 class="dft__title">Data karyawan</h1>
        <p class="dft__lead">Isi data diri kamu dengan benar. Sudah punya akun? Tetap isi saja — data akun kamu diperbarui, riwayat job tidak hilang.</p>

        <form class="dft__form" id="dft-form" novalidate data-k="<?= e($k) ?>">
          <div class="dft-foto">
            <span class="dft-foto__ava" id="d-foto-prev" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg></span>
            <div class="dft-foto__body">
              <span class="field__label">Foto profil <span class="dft-opsional">(opsional)</span></span>
              <div class="dft-foto__btns">
                <label class="btn btn--secondary" for="d-foto" id="d-foto-btn">Pilih foto</label>
                <input class="sr-only" id="d-foto" type="file" accept="image/jpeg,image/png,image/webp">
                <button type="button" class="btn btn--secondary" id="d-foto-del" hidden>Hapus</button>
              </div>
              <p class="field__hint" id="d-foto-hint">Wajah terlihat jelas. Foto otomatis diperkecil.</p>
            </div>
          </div>

          <div class="field">
            <label class="field__label" for="d-name">Nama lengkap</label>
            <input class="input input--lg" id="d-name" name="name" maxlength="150" autocomplete="name" autocapitalize="words" required placeholder="Sesuai KTP">
          </div>
          <div class="field">
            <label class="field__label" for="d-wa">Nomor telepon / WhatsApp</label>
            <input class="input input--lg" id="d-wa" name="whatsapp" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" required placeholder="0812xxxxxxxx">
          </div>
          <div class="field">
            <label class="field__label" for="d-darurat">Nomor darurat</label>
            <input class="input input--lg" id="d-darurat" name="darurat_wa" type="tel" inputmode="tel" maxlength="20" autocomplete="off" required placeholder="0812xxxxxxxx">
            <p class="field__hint">Keluarga / kerabat yang bisa dihubungi kalau terjadi sesuatu saat kerja. Bukan nomor kamu sendiri.</p>
          </div>
          <div class="field">
            <label class="field__label" for="d-darurat-nama">Nama &amp; hubungan kontak darurat</label>
            <input class="input input--lg" id="d-darurat-nama" name="darurat_nama" maxlength="100" autocapitalize="words" required placeholder="mis. Ibu – Siti Aminah">
          </div>
          <div class="field">
            <label class="field__label" for="d-email">Gmail</label>
            <input class="input input--lg" id="d-email" name="email" type="email" inputmode="email" maxlength="190" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" required placeholder="nama@gmail.com">
            <p class="field__hint">Dipakai untuk masuk ke Management Hub.</p>
          </div>
          <div class="field">
            <label class="field__label" for="d-alamat">Alamat rumah</label>
            <textarea class="input" id="d-alamat" name="alamat" rows="3" maxlength="300" autocomplete="street-address" required placeholder="Jalan, RT/RW, kelurahan, kecamatan, kota"></textarea>
          </div>

          <fieldset class="mtipe">
            <legend class="field__label">Status kerja</legend>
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

          <fieldset class="dft__set" id="d-magang" hidden>
            <legend class="field__label">Data magang</legend>
            <div class="field">
              <label class="field__label dft__sublabel" for="d-sekolah">Asal sekolah / kampus</label>
              <input class="input input--lg" id="d-sekolah" name="sekolah" list="d-sekolah-list" maxlength="150" autocapitalize="words" placeholder="mis. SMKN 2 Singosari">
              <datalist id="d-sekolah-list"><?php foreach ($sekolahList as $s) echo '<option value="' . e($s) . '">'; ?></datalist>
            </div>
            <div class="field">
              <label class="field__label dft__sublabel" for="d-kelas">Kelas / jurusan</label>
              <input class="input input--lg" id="d-kelas" name="kelas" maxlength="100" placeholder="mis. XII Multimedia">
            </div>
            <div class="dft__grid dft__grid--2">
              <div class="field">
                <label class="field__label dft__sublabel" for="d-mulai">Mulai magang</label>
                <input class="input input--lg" id="d-mulai" name="magang_mulai" type="date">
              </div>
              <div class="field">
                <label class="field__label dft__sublabel" for="d-selesai">Selesai magang</label>
                <input class="input input--lg" id="d-selesai" name="magang_selesai" type="date">
              </div>
            </div>
          </fieldset>

          <div class="field">
            <label class="field__label" for="d-role">Role</label>
            <input class="input input--lg" id="d-role" name="role_kerja" list="d-role-list" maxlength="60" autocapitalize="words" required placeholder="mis. Videographer">
            <datalist id="d-role-list"><?php foreach (DAFTAR_ROLE as $r) echo '<option value="' . e($r) . '">'; ?></datalist>
          </div>

          <fieldset class="dft__set" id="d-rek-set">
            <legend class="field__label">Rekening untuk transfer gaji</legend>
            <div class="field" role="radiogroup" aria-labelledby="d-bank-label">
              <span class="field__label dft__sublabel" id="d-bank-label">Bank / e-wallet</span>
              <div class="bk-grid">
<?php foreach (DAFTAR_BANK as $b): $logo = bank_logo($b); $ikon = in_array($b, DAFTAR_BANK_IKON, true); ?>
                <label class="bk-opt<?= $logo && !$ikon ? ' bk-opt--logo' : '' ?>" title="<?= e($b) ?>">
                  <input type="radio" name="bank_pilih" value="<?= e($b) ?>">
                  <span class="bk-logo<?= $logo ? '' : ' bk-logo--txt' ?>" aria-hidden="true"><?= $logo ? '<img src="' . asset($logo) . '" alt="" width="84" height="36">' : e(mb_strtoupper(mb_substr(preg_replace('/^Bank\s+/i', '', $b), 0, 3))) ?></span>
                  <span class="<?= $logo && !$ikon ? 'sr-only' : 'bk-name' ?>"><?= e($b) ?></span>
                </label>
<?php endforeach; ?>
                <label class="bk-opt">
                  <input type="radio" name="bank_pilih" value="">
                  <span class="bk-logo bk-logo--txt" aria-hidden="true">+</span>
                  <span class="bk-name">Lainnya</span>
                </label>
              </div>
              <input class="input input--lg" id="d-bank" name="bank" maxlength="60" placeholder="Tulis nama bank / e-wallet" aria-label="Nama bank / e-wallet lainnya" hidden>
            </div>
            <div class="field">
              <label class="field__label dft__sublabel" for="d-rek">Nomor rekening</label>
              <input class="input input--lg" id="d-rek" name="no_rekening" inputmode="numeric" autocomplete="off" maxlength="34" required placeholder="1234567890">
            </div>
            <div class="field">
              <label class="field__label dft__sublabel" for="d-atas">Atas nama</label>
              <input class="input input--lg" id="d-atas" name="atas_nama" maxlength="150" autocapitalize="words" placeholder="Boleh kosong">
            </div>
          </fieldset>

          <div class="dft__grid">
            <div class="field">
              <label class="field__label" for="d-pass">Buat kata sandi</label>
              <input class="input input--lg" id="d-pass" name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password" required placeholder="Minimal 8 karakter">
            </div>
            <div class="field">
              <label class="field__label" for="d-pass2">Ulangi kata sandi</label>
              <input class="input input--lg" id="d-pass2" name="password2" type="password" minlength="8" maxlength="72" autocomplete="new-password" required>
            </div>
          </div>
          <label class="check" for="d-show"><input type="checkbox" id="d-show"><span>Tampilkan kata sandi</span></label>

          <!-- Jebakan bot: tersembunyi dari manusia -->
          <div class="dft__hp" aria-hidden="true">
            <label for="d-situs">Situs</label><input id="d-situs" name="situs" tabindex="-1" autocomplete="off">
          </div>

          <p class="field__error" id="dft-error" role="alert" hidden><?= $err ?><span id="dft-error-text"></span></p>

          <button class="btn btn--primary btn--lg btn--block" type="submit" id="dft-submit">
            <span class="spinner btn__spinner" aria-hidden="true"></span>
            <span class="btn__label">Kirim Data</span>
          </button>
        </form>
      </div>

      <div class="window__body dft__body" id="dft-done" hidden>
        <h1 class="dft__title" tabindex="-1" id="dft-done-title">Terima kasih!</h1>
        <p class="dft__lead" id="dft-done-baru">Data <strong data-done-name></strong> sudah masuk. Admin akan memeriksa dan mengaktifkan akun kamu.
          Setelah aktif, masuk di <a href="login.php">halaman login</a> memakai Gmail dan kata sandi yang tadi kamu buat.</p>
        <p class="dft__lead" id="dft-done-update" hidden>Data akun <strong data-done-name></strong> sudah diperbarui (foto profil ikut diganti bila kamu memilih foto). Riwayat job dan slip gaji tetap aman.
          Kata sandi <strong>tidak berubah</strong> — tetap masuk di <a href="login.php">halaman login</a> dengan
          <span id="dft-done-email">email</span> dan kata sandi lama kamu.</p>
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

    /* ---------- Pesan error: tepat di bawah isian yang salah (HP: langsung terlihat) ---------- */
    function clearErrors() {
      form.querySelectorAll('.dft-err').forEach(function (el) { el.remove(); });
      form.querySelectorAll('.is-invalid').forEach(function (el) { el.classList.remove('is-invalid'); el.removeAttribute('aria-invalid'); });
      box.hidden = true;
    }
    function fail(msg, input) {
      clearErrors();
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

    /* ---------- Draf otomatis: isian tidak hilang bila HP me-reload halaman (tanpa kata sandi) ---------- */
    var DRAFT_KEY = 'mh-daftar-draft', DRAFT_FIELDS = ['name', 'whatsapp', 'darurat_wa', 'darurat_nama', 'email', 'alamat', 'role_kerja', 'bank', 'no_rekening', 'atas_nama',
                                                       'sekolah', 'kelas', 'magang_mulai', 'magang_selesai'];
    function store() { try { return window.localStorage; } catch (e) { return null; } }
    function saveDraft() {
      var s = store(); if (!s) return;
      var d = { foto: foto };
      DRAFT_FIELDS.forEach(function (n) { d[n] = f[n].value; });
      var t = form.querySelector('input[name="tipe"]:checked'), b = form.querySelector('input[name="bank_pilih"]:checked');
      d.tipe = t ? t.value : ''; d.bank_pilih = b ? b.value : null;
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

    /* ---------- Pilih bank: kotak berlogo → nama bank; "Lainnya" → ketik sendiri ---------- */
    function syncBank(focus) {
      var b = form.querySelector('input[name="bank_pilih"]:checked');
      var lain = !!b && b.value === '';
      f.bank.hidden = !lain;
      if (b && !lain) f.bank.value = b.value;
      if (lain && focus) f.bank.focus();
    }
    // Intern: tampilkan data magang, sembunyikan rekening (magang tanpa gaji)
    function tipeNow() { var t = form.querySelector('input[name="tipe"]:checked'); return t ? t.value : ''; }
    function syncTipe() {
      var intern = tipeNow() === 'intern';
      document.getElementById('d-magang').hidden = !intern;
      document.getElementById('d-rek-set').hidden = intern;
    }
    form.addEventListener('change', function (e) {
      if (e.target.name === 'tipe') syncTipe();
      if (e.target.name === 'bank_pilih') { if (e.target.value === '') f.bank.value = ''; syncBank(true); }
      queueDraft();
    });
    form.addEventListener('input', queueDraft);
    document.getElementById('d-show').addEventListener('change', function (e) {
      f.password.type = f.password2.type = e.target.checked ? 'text' : 'password';
    });

    /* Pulihkan draf */
    (function () {
      var s = store(), d = null;
      try { d = s && JSON.parse(s.getItem(DRAFT_KEY) || 'null'); } catch (e) { d = null; }
      if (!d || typeof d !== 'object') return;
      DRAFT_FIELDS.forEach(function (n) { if (typeof d[n] === 'string') f[n].value = d[n]; });
      form.querySelectorAll('input[name="tipe"]').forEach(function (r) { r.checked = r.value === d.tipe; });
      if (typeof d.bank_pilih === 'string') form.querySelectorAll('input[name="bank_pilih"]').forEach(function (r) { r.checked = r.value === d.bank_pilih; });
      syncBank(false);
      syncTipe();
      if (d.foto) setFoto(d.foto);
    })();

    /* ---------- Kirim ---------- */
    // Pesan server → isian yang dimaksud
    var FIELD_BY_MSG = [[/email|gmail/i, 'email'], [/darurat/i, 'darurat_wa'], [/telepon|whatsapp/i, 'whatsapp'], [/alamat/i, 'alamat'], [/rekening/i, 'no_rekening'], [/sekolah/i, 'sekolah'], [/kelas/i, 'kelas'],
                        [/selesai magang/i, 'magang_selesai'], [/mulai magang/i, 'magang_mulai'],
                        [/bank/i, 'bank'], [/role/i, 'role_kerja'], [/sandi/i, 'password'], [/nama lengkap/i, 'name'], [/foto/i, 'foto']];
    function fieldFor(msg) {
      for (var i = 0; i < FIELD_BY_MSG.length; i++) if (FIELD_BY_MSG[i][0].test(msg)) {
        var n = FIELD_BY_MSG[i][1];
        if (n === 'foto') return fotoIn;
        if (n === 'bank' && f.bank.hidden) return f.bank_pilih[0];
        return f[n];
      }
      return null;
    }
    var sending = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      clearErrors();
      var v = function (n) { return String(f[n].value || '').trim(); };
      if (!v('name')) return fail('Isi nama lengkap.', f.name);
      if (v('whatsapp').replace(/\D/g, '').length < 8) return fail('Isi nomor telepon / WhatsApp yang benar (min. 8 angka).', f.whatsapp);
      if (v('darurat_wa').replace(/\D/g, '').length < 8) return fail('Isi nomor darurat yang benar (min. 8 angka).', f.darurat_wa);
      if (v('darurat_wa').replace(/\D/g, '') === v('whatsapp').replace(/\D/g, '')) return fail('Nomor darurat harus nomor keluarga / kerabat, bukan nomor kamu sendiri.', f.darurat_wa);
      if (!v('darurat_nama')) return fail('Isi nama & hubungan kontak darurat (mis. Ibu – Siti).', f.darurat_nama);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) return fail('Isi alamat Gmail yang benar.', f.email);
      if (v('alamat').length < 10) return fail('Isi alamat rumah lengkap.', f.alamat);
      var tipe = tipeNow(), intern = tipe === 'intern';
      if (!tipe) return fail('Pilih status kerja: In-house, Freelance, atau Intern.', f.tipe[0]);
      if (intern) {
        if (!v('sekolah')) return fail('Isi asal sekolah / kampus.', f.sekolah);
        if (!v('kelas')) return fail('Isi kelas / jurusan.', f.kelas);
        if (!v('magang_mulai')) return fail('Isi tanggal mulai magang.', f.magang_mulai);
        if (!v('magang_selesai')) return fail('Isi tanggal selesai magang.', f.magang_selesai);
        if (v('magang_selesai') < v('magang_mulai')) return fail('Tanggal selesai harus sesudah tanggal mulai.', f.magang_selesai);
      }
      if (!v('role_kerja')) return fail('Isi role kamu (mis. Videographer).', f.role_kerja);
      var rek = '';
      if (!intern) {
        if (!form.querySelector('input[name="bank_pilih"]:checked')) return fail('Pilih bank / e-wallet.', f.bank_pilih[0]);
        if (!v('bank')) return fail('Tulis nama bank / e-wallet.', f.bank);
        rek = v('no_rekening').replace(/[\s.\-]/g, '');
        if (!/^\d{5,30}$/.test(rek)) return fail('Nomor rekening hanya angka (5–30 digit).', f.no_rekening);
      }
      if (f.password.value.length < 8) return fail('Kata sandi minimal 8 karakter.', f.password);
      if (f.password.value !== f.password2.value) return fail('Ulangi kata sandi tidak sama.', f.password2);
      var data = { k: form.dataset.k, tipe: tipe, foto: foto };
      ['name', 'whatsapp', 'darurat_wa', 'darurat_nama', 'email', 'alamat', 'role_kerja', 'bank', 'atas_nama', 'password', 'password2', 'situs']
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
