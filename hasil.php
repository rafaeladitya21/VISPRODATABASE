<?php
/**
 * Halaman hasil untuk KLIEN — PUBLIK (tanpa login), satu link rahasia per event: hasil.php?k=KODE.
 * Klien membuka hasil yang sudah dicek Admin, lalu Setujui atau Minta revisi. Logika: includes/tugas-klien.php, api/hasil.php.
 */
declare(strict_types=1);
require_once __DIR__ . '/includes/db.php';
require_once __DIR__ . '/includes/tugas-klien.php';

$k = (string)($_GET['k'] ?? '');
try {
    $data = klien_halaman($k);
} catch (Throwable $e) {
    error_log('[hasil] ' . $e->getMessage());
    $data = null;
}
if (!$data) http_response_code(404);
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
header('Referrer-Policy: no-referrer');   // kode link tidak ikut terkirim ke Google Drive dll.
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Hasil — Visual Production</title>
  <?= favicon_tags() ?>
  <link rel="preload" href="assets/fonts/Satoshi-Bold.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="<?= asset('assets/css/style.css') ?>">
</head>
<body class="dft-page">
  <main class="dft">
    <header class="dft__head"><img class="dft__logo" src="assets/img/logo/logo.png" alt="Visual Production"></header>
    <div class="window dft__window">
      <div class="window__body dft__body">
<?php if (!$data): ?>
        <h1 class="dft__title">Link tidak berlaku</h1>
        <p class="dft__lead">Link ini salah atau sudah diganti. Minta link terbaru ke Admin Visual Production.</p>
<?php else: ?>
        <h1 class="dft__title"><?= e($data['event']) ?></h1>
        <p class="dft__lead"><?= e(implode(' · ', array_filter([$data['client'], $data['tanggal']]))) ?></p>
        <p class="dft__lead">Buka hasilnya, lalu setujui atau tulis bagian yang perlu direvisi.</p>
        <ul class="hs-list" id="hs-list" data-k="<?= e($k) ?>"></ul>
        <noscript><p class="dft__lead">Aktifkan JavaScript untuk membuka halaman ini.</p></noscript>
        <script type="application/json" id="hs-data"><?= json_encode($data['items'], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
        <script src="<?= asset('assets/js/hasil.js') ?>" defer></script>
<?php endif; ?>
      </div>
    </div>
  </main>
</body>
</html>
