<?php
/**
 * Kebijakan Privasi — halaman PUBLIK (tanpa login). Dicantumkan di Google Auth Platform › Branding
 * sebagai "Application privacy policy link" (wajib agar aplikasi OAuth bisa di-publish).
 */
declare(strict_types=1);
require_once __DIR__ . '/includes/db.php';
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Kebijakan Privasi — Management Hub</title>
  <?= favicon_tags() ?>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="<?= asset('assets/css/style.css') ?>">
  <style>
    .privasi { max-width: 720px; margin: 0 auto; padding: 56px 24px 80px; line-height: 1.65; color: var(--ink); }
    .privasi h1 { font-size: 30px; letter-spacing: -0.03em; margin: 0 0 6px; }
    .privasi h2 { font-size: 18px; margin: 32px 0 8px; }
    .privasi p, .privasi li { font-size: 15px; color: var(--ink-2, var(--ink)); }
    .privasi ul { padding-left: 20px; margin: 8px 0; }
    .privasi__meta { color: var(--muted); font-size: 13px; margin: 0 0 28px; }
    .privasi a { color: inherit; }
  </style>
</head>
<body>
  <main class="privasi">
    <h1>Kebijakan Privasi</h1>
    <p class="privasi__meta">Management Hub — Visual Production · Berlaku sejak 5 Desember 2026</p>

    <p>Management Hub adalah aplikasi internal Visual Production untuk mengelola jadwal, absensi, tugas,
       transaksi, dan data kerja tim. Aplikasi ini hanya dapat dipakai oleh karyawan, anak magang, guru pendamping,
       dan admin yang akunnya telah didaftarkan oleh Admin Visual Production.</p>

    <h2>Masuk dengan Google</h2>
    <p>Saat Anda masuk dengan Google, kami hanya meminta <strong>alamat email</strong> akun Google Anda
       (cakupan <em>openid</em> dan <em>email</em>). Email itu dipakai semata-mata untuk mencocokkan Anda dengan akun
       yang sudah terdaftar di Management Hub. Kami tidak mengakses kontak, file, Gmail, atau data Google lainnya,
       dan tidak menyimpan kata sandi Google Anda.</p>

    <h2>Data yang kami simpan</h2>
    <ul>
      <li>Data akun: nama, email, peran/jabatan, dan foto profil (bila diunggah).</li>
      <li>Data kerja: absensi dan lokasi saat absen, jurnal, tugas, jadwal, serta slip gaji.</li>
      <li>Catatan masuk: waktu dan hasil percobaan masuk, untuk keamanan akun.</li>
    </ul>

    <h2>Penggunaan dan pembagian data</h2>
    <p>Data hanya dipakai untuk keperluan operasional internal Visual Production. Data tidak dijual dan tidak dibagikan
       kepada pihak lain, kecuali penyedia layanan yang menjalankan aplikasi ini (hosting dan database) atau bila
       diwajibkan oleh hukum.</p>

    <h2>Penyimpanan dan penghapusan</h2>
    <p>Data disimpan selama akun Anda aktif atau selama dibutuhkan untuk administrasi perusahaan. Untuk meminta
       perbaikan atau penghapusan data, hubungi Admin Visual Production.</p>

    <h2>Kontak</h2>
    <p>Pertanyaan tentang kebijakan ini dapat disampaikan kepada Admin Visual Production.</p>

    <p style="margin-top:40px"><a href="login.php">← Kembali ke halaman masuk</a></p>
  </main>
</body>
</html>
