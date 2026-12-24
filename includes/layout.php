<?php
/**
 * Kerangka halaman aplikasi (head, sidebar, penutup).
 * Pemakaian:
 *   require 'includes/auth-check.php';
 *   require 'includes/layout.php';
 *   layout_start('Pengaturan', 'pengaturan');
 *   ...konten...
 *   layout_end(['pengaturan.js']);
 */
declare(strict_types=1);
require_once __DIR__ . '/sidebar.php';
require_once __DIR__ . '/calc.php';
require_once __DIR__ . '/tema.php';

function layout_start(string $title, string $active): void
{
    global $user;
    ?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <?php if (app_base() !== ''): ?><base href="<?= e(app_base()) ?>"><?php endif; ?>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf-token" content="<?= e(csrf_token()) ?>">
  <title><?= e($title) ?> — Management Hub</title>
  <?= favicon_tags() ?>
  <script>
    // Tema dipasang sebelum CSS dirender (tanpa kedip). Belum pernah memilih → ikuti sistem.
    (function () {
      var t = null;
      try { t = localStorage.getItem('mh-theme'); } catch (e) {}
      if (t !== 'dark' && t !== 'light') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', t);
    })();
  </script>
  <link rel="preload" href="assets/fonts/Satoshi-Bold.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="<?= asset('assets/vendor/remixicon/remixicon.css') ?>"><!-- Remix Icon 4.9.1 (lokal): <i class="ri-wallet-3-line"></i> -->
  <link rel="stylesheet" href="<?= asset('assets/css/style.css') ?>">
  <link rel="stylesheet" href="<?= asset('assets/css/segmented.css') ?>">
  <link rel="stylesheet" href="<?= asset('assets/css/select.css') ?>">
  <link rel="stylesheet" href="<?= asset('assets/css/datepicker.css') ?>">
  <link rel="stylesheet" href="<?= asset('assets/css/timepicker.css') ?>">
  <?php $natal = tema_natal($user); if ($natal): ?>
  <link rel="stylesheet" href="<?= asset('assets/css/natal.css') ?>">
  <?php endif; ?>
</head>
<?php $area = user_area($user); ?>
<body class="app-body area-<?= e((string)$area) ?><?= $natal ? ' tema-natal' : '' ?>">
  <div class="app">
    <?php render_sidebar($active, $user); ?>
    <?php if (in_array($area, ['karyawan', 'magang'], true)) render_tabbar($area, $active); ?>
    <div class="nav-scrim" data-nav-close aria-hidden="true"></div>
    <main class="main" id="main">
      <!-- Header kanan atas: mode gelap/terang (assets/js/app.js → [data-theme-toggle]) · Keluar.
           Di HP: tombol ☰ + logo + judul halaman di kiri; menu (sidebar) muncul sebagai drawer dari kiri. -->
      <div class="topbar" role="toolbar" aria-label="Akun &amp; tampilan">
        <button type="button" class="topbar__menu" aria-label="Buka menu" aria-controls="sidebar" aria-expanded="false" data-nav-open>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
        </button>
        <a class="topbar__brand" href="<?= e(home_path($user)) ?>" aria-label="Beranda">
          <span class="topbar__mark"><img src="assets/img/logo/logo-mark.png" alt=""></span>
          <span class="topbar__title"><?= e($title) ?></span>
        </a>
        <?php if (in_array(user_area($user), ['admin', 'karyawan', 'magang'], true)): ?>
        <!-- Notifikasi (crew: diplot / tugas · admin: salinan semuanya) — assets/js/notif.js ↔ api/notif.php -->
        <div class="nt" data-uid="<?= (int)$user['id'] ?>" data-nama="<?= e(explode(' ', trim((string)$user['name']))[0]) ?>" data-area="<?= e(user_area($user)) ?>">
          <button type="button" class="topbar__btn nt__btn" id="nt-btn" aria-label="Notifikasi" aria-haspopup="true" aria-expanded="false" aria-controls="nt-panel">
            <i class="ri-notification-3-line" aria-hidden="true"></i><b class="nt__badge num" id="nt-badge" hidden>0</b>
          </button>
          <div class="nt__panel" id="nt-panel" role="dialog" aria-label="Notifikasi" hidden>
            <div class="nt__head"><button type="button" class="nt__close" id="nt-close" aria-label="Tutup notifikasi"><i class="ri-arrow-left-s-line" aria-hidden="true"></i></button><strong>Notifikasi</strong><button type="button" class="nt__all" id="nt-all">Baca semua</button></div>
            <?php if (user_area($user) === 'admin'): ?>
            <button type="button" class="nt__enable nt__kirim" id="nt-kirim"><i class="ri-chat-new-line" aria-hidden="true"></i>Kirim pesan ke tim</button>
            <?php endif; ?>
            <button type="button" class="nt__enable" id="nt-enable" hidden><i class="ri-volume-up-line" aria-hidden="true"></i>Aktifkan suara &amp; notifikasi HP</button>
            <button type="button" class="nt__enable" id="nt-ios" hidden><i class="ri-smartphone-line" aria-hidden="true"></i>iPhone: pasang aplikasi supaya notifikasi masuk saat HP terkunci</button>
            <button type="button" class="nt__enable nt__tes" id="nt-tes" hidden><i class="ri-send-plane-line" aria-hidden="true"></i>Kirim notifikasi tes ke HP ini</button>
            <ul class="nt__list" id="nt-list"><li class="nt__empty">Memuat…</li></ul>
          </div>
        </div>
        <?php endif; ?>
        <button type="button" class="topbar__btn topbar__theme" role="switch" aria-checked="false" aria-label="Mode gelap" data-theme-toggle>
          <svg class="icon topbar__moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>
          <svg class="icon topbar__sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>
          <span class="topbar__moon">Mode gelap</span><span class="topbar__sun">Mode terang</span>
        </button>
        <form method="post" action="logout.php" class="topbar__form">
          <button class="topbar__btn topbar__logout" type="submit">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3"/></svg><span>Keluar</span>
          </button>
        </form>
      </div>
      <?php if ($natal) natal_hiasan(); ?>
    <?php
}

/**
 * Bar menu bawah di HP (≤ 900px) untuk karyawan/freelance & intern: menu utama selalu terlihat,
 * tanpa harus membuka drawer ☰. Desktop: disembunyikan (CSS .tabbar).
 */
function render_tabbar(string $area, string $active): void
{
    $pendek = ['k-beranda' => 'Beranda', 'k-jadwal' => 'Jadwal', 'k-slip' => 'Slip Gaji',
               'm-beranda' => 'Beranda', 'm-jurnal' => 'Jurnal', 'm-jadwal' => 'Jadwal'];
    $items = sidebar_menu($area)['MENU'] ?? [];
    ?>
    <nav class="tabbar" aria-label="Menu utama">
      <?php foreach ($items as $key => [$label, $href, $icon]): $on = $key === $active; ?>
      <a class="tabbar__item<?= $on ? ' is-active' : '' ?>" href="<?= e($href) ?>"<?= $on ? ' aria-current="page"' : '' ?>>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><?= SIDEBAR_ICONS[$icon] ?></svg>
        <span><?= e($pendek[$key] ?? $label) ?></span>
      </a>
      <?php endforeach; ?>
    </nav>
    <?php
}

function layout_end(array $scripts = [], array $data = []): void
{
    // Data awal untuk JS (mis. daftar pos transport)
    $data += ['transport' => TRANSPORT_ITEMS, 'crew_roles' => CREW_ROLES, 'payment' => payment_methods_flat()];
    ?>
      <?php if (tema_natal($GLOBALS['user'] ?? null)) natal_kredit(); ?>
    </main>
  </div>
  <script>window.MH_DATA = <?= json_encode($data, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?>;</script>
  <script src="<?= asset('assets/js/app.js') ?>"></script>
  <script src="<?= asset('assets/js/segmented.js') ?>" defer></script>
  <script src="<?= asset('assets/js/select.js') ?>" defer></script>
  <script src="<?= asset('assets/js/datepicker.js') ?>" defer></script>
  <script src="<?= asset('assets/js/timepicker.js') ?>" defer></script>
  <?php if (($GLOBALS['user']['role'] ?? '') === 'admin' && !dev_no_login()): ?>
  <script src="<?= asset('assets/js/aktif.js') ?>"></script><?php /* waktu aktif Admin → api/aktif.php */ ?>
  <?php endif; ?>
  <?php if (in_array(user_area($GLOBALS['user'] ?? null), ['admin', 'karyawan', 'magang'], true)): ?>
  <script src="<?= asset('assets/js/notif.js') ?>"></script><?php /* lonceng + bunyi "ting" saat diplot ke event */ ?>
  <script src="<?= asset('assets/js/chat.js') ?>" defer></script><?php /* chat grup tim (pojok kanan bawah) → api/chat.php */ ?>
  <?php endif; ?>
  <?php if (tema_natal($GLOBALS['user'] ?? null)): ?>
  <script src="<?= asset('assets/js/natal.js') ?>" defer></script>
  <?php endif; ?>
  <?php foreach ($scripts as $s): ?>
  <script src="<?= asset('assets/js/' . $s) ?>"></script>
  <?php endforeach; ?>
</body>
</html>
    <?php
}
