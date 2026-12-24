<?php
declare(strict_types=1);
require_once __DIR__ . '/includes/db.php';

// Sudah login → langsung ke beranda sesuai role
// (mode development: halaman login tetap bisa dibuka, tombol Masuk langsung ke dashboard)
if (!dev_no_login() && ($u = current_user())) { header('Location: ' . home_path($u)); exit; }

// Lupa kata sandi → chat WhatsApp ke Admin (Pengaturan → WhatsApp Admin); gagal baca DB = tanpa nomor
try { $waAdmin = preg_replace('/\D+/', '', setting('wa_admin')); } catch (Throwable $e) { $waAdmin = ''; }
if (str_starts_with($waAdmin, '0')) $waAdmin = '62' . substr($waAdmin, 1);
// Masuk dengan Google aktif bila kunci OAuth diisi di environment (lihat api/google.php)
$googleOn = (getenv('GOOGLE_CLIENT_ID') ?: '') !== '' && (getenv('GOOGLE_CLIENT_SECRET') ?: '') !== '';
// Pesan gagal dari api/google.php (?err=…)
$loginErr = mb_substr(trim((string)($_GET['err'] ?? '')), 0, 200);
?>
<!doctype html>
<html lang="id" class="no-js">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Masuk — Management Hub</title>
  <?= favicon_tags() ?>
  <script>document.documentElement.classList.replace('no-js', 'js');</script>
  <link rel="preload" href="assets/fonts/Satoshi-Bold.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="<?= asset('assets/vendor/remixicon/remixicon.css') ?>"><!-- Remix Icon 4.9.1 (lokal): <i class="ri-wallet-3-line"></i> -->
  <link rel="stylesheet" href="<?= asset('assets/css/style.css') ?>">
</head>
<body>
  <main class="login" id="login">

    <!-- Kiri: panel brand -->
    <section class="login__brand">
      <canvas class="matrix matrix--brand" data-matrix aria-hidden="true"></canvas>

      <div class="fbu" style="--d:650ms">
        <img class="login__logo" src="assets/img/logo/logo.png" alt="Visual Production">
        <span class="login__wordmark" hidden>Visual Production.id</span>
      </div>

      <h1 class="login__title" data-split data-start="750" data-stagger="35"
          aria-label="Management Hub, Visual Production">
        <span class="login__line" data-line>Management Hub</span>
        <span class="login__line login__line--muted" data-line>Visual Production</span>
      </h1>

      <p class="login__foot fbu" style="--d:1900ms">© 2026</p>
    </section>

    <!-- Kanan: kartu login -->
    <section class="login__auth">
      <canvas class="matrix matrix--auth" data-matrix aria-hidden="true"></canvas>

      <div class="login__wrap fbu" style="--d:1000ms">
        <div class="window login__window" id="login-window">
          <div class="window__bar">
            <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="window__name">Management Hub</span>
          </div>

          <div class="window__body" id="login-view">
            <h2 class="login__heading" data-split data-start="1200" data-stagger="55" aria-label="Masuk">Masuk</h2>

            <!-- Masuk hanya lewat Google (api/google.php); login email & kata sandi dimatikan -->
            <div class="login__form fbu" style="--d:1300ms" id="login-google">
              <p class="login__hint">Masuk dengan akun Google yang emailnya terdaftar di Management Hub.</p>

              <p class="field__error" id="form-error" role="alert"<?= $loginErr === '' ? ' hidden' : '' ?>>
                <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.75v3.75M8 11h.01"/></svg>
                <span id="form-error-text"><?= e($loginErr) ?></span>
              </p>

              <a class="btn btn--google btn--lg btn--block" id="btn-google" href="api/google.php">
                <span class="spinner btn__spinner" aria-hidden="true"></span>
                <svg class="btn--google__logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
                <span class="btn__label">Masuk dengan Google</span>
              </a>
              <?php if (dev_no_login()): ?>
                <a class="login__dev" href="dashboard.php">Mode development: masuk tanpa Google</a>
              <?php endif; ?>
            </div>

          </div>
        </div>
      </div>
    </section>

  </main>

  <script src="<?= asset('assets/js/matrix-trail.js') ?>" defer></script>
  <script src="<?= asset('assets/js/login.js') ?>" defer></script>
</body>
</html>
