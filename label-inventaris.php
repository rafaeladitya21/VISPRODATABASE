<?php
/**
 * Cetak label QR unit inventaris (stiker A4) — dibuka dari Inventaris → panel alat → "Cetak label QR".
 *   label-inventaris.php?item=ID[,ID…]   semua unit alat tsb
 *   label-inventaris.php?units=ID[,ID…]  unit tertentu
 *   label-inventaris.php                 semua unit semua alat
 *   &size=s|m|l|p|x                      ukuran label (default m) · p = panjang (strip untuk kabel, tripod, sisi case)
 *                                        · x = 2×1 (kotak pas 50 × 25 mm, rasio 2:1)
 * QR berisi URL inventaris.php?unit=KODE: discan kamera HP biasa → langsung membuka unit itu
 * (scanner di halaman Inventaris juga membaca URL ini atau kodenya saja).
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require_once __DIR__ . '/includes/inventory.php';

$ids = fn(string $k) => array_values(array_filter(array_map('intval', explode(',', (string)($_GET[$k] ?? ''))), fn($v) => $v > 0));
$itemIds = $ids('item');
$unitIds = $ids('units');
$size = in_array($_GET['size'] ?? '', ['s', 'm', 'l', 'p', 'x'], true) ? $_GET['size'] : 'm';

try {
    $sql = 'SELECT u.id, u.code, u.serial_no, i.name, i.category FROM inventory_units u JOIN inventory_items i ON i.id = u.item_id';
    $args = [];
    if ($unitIds) {
        $sql .= ' WHERE u.id IN (' . implode(',', array_fill(0, count($unitIds), '?')) . ')';
        $args = $unitIds;
    } elseif ($itemIds) {
        $sql .= ' WHERE u.item_id IN (' . implode(',', array_fill(0, count($itemIds), '?')) . ')';
        $args = $itemIds;
    }
    $st = db()->prepare($sql . ' ORDER BY i.name, u.id');
    $st->execute($args);
    $units = $st->fetchAll();
} catch (PDOException $e) {
    error_log('[label-inventaris] ' . $e->getMessage());
    http_response_code(500);
    exit('Gagal mengakses database.');
}

// URL absolut halaman Inventaris (lokal: /management-hub/…, Vercel: domain utama)
$https = ($_SERVER['HTTPS'] ?? '') === 'on' || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
$dir = rtrim(str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
$base = ($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . $dir . '/inventaris.php?unit=';

$judul = count($units) . ' label';
if (count($itemIds) === 1 && $units) $judul = $units[0]['name'] . ' — ' . $judul;
$qs = fn(string $s) => e('?' . http_build_query(array_filter(['item' => implode(',', $itemIds), 'units' => implode(',', $unitIds), 'size' => $s])));
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Label QR — <?= e($judul) ?></title>
  <?= favicon_tags() ?>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
  <style>
    @page { size: A4 portrait; margin: 8mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font: 10pt/1.3 'Plus Jakarta Sans', sans-serif; color: #0A0A0A; background: #E5E5E5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .toolbar { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px 16px; padding: 12px; background: #0A0A0A; color: #D4D4D4; font-size: 13px; }
    .toolbar button { height: 40px; padding: 0 18px; border: 0; border-radius: 8px; font: 600 14px 'Plus Jakarta Sans', sans-serif; background: #fff; cursor: pointer; }
    .sizes { display: flex; gap: 4px; padding: 3px; border-radius: 9px; background: #262626; }
    .sizes a { padding: 6px 12px; border-radius: 6px; color: #D4D4D4; text-decoration: none; font-weight: 600; }
    .sizes a.on { background: #fff; color: #0A0A0A; }
    .sheet { width: 210mm; min-height: 297mm; margin: 24px auto; padding: 8mm; background: #fff; box-shadow: 0 8px 32px rgba(0,0,0,.12); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, var(--w)); gap: 3mm; }
    .s { --w: 30mm; --qr: 20mm; --f: 7pt; }
    .m { --w: 45mm; --qr: 24mm; --f: 8pt; }
    .l { --w: 62mm; --qr: 34mm; --f: 9.5pt; }
    .p { --w: 95mm; --qr: 15mm; --f: 8pt; }
    .p .lbl { gap: 3mm; padding: 2mm 3mm; }
    .p .name { -webkit-line-clamp: 1; margin-top: .3mm; }
    .p .sn, .p .brand { display: inline; margin: 0; }
    .p .sn + .brand::before { content: ' · '; }
    .x { --w: 50mm; --qr: 19mm; --f: 7pt; }
    .x .lbl { height: 25mm; gap: 2mm; padding: 2mm 2.5mm; overflow: hidden; }
    .x .name { -webkit-line-clamp: 2; }
    .x .brand { display: none; }
    .lbl { width: var(--w); display: flex; align-items: center; gap: 2.5mm; padding: 2.5mm; border: 0.3mm dashed #BDBDBD; border-radius: 2mm; break-inside: avoid; page-break-inside: avoid; }
    .s .lbl { flex-direction: column; text-align: center; gap: 1mm; }
    .qr { flex: none; width: var(--qr); height: var(--qr); }
    .qr svg { display: block; width: 100%; height: 100%; }
    .txt { min-width: 0; font-size: var(--f); }
    .code { display: block; font-weight: 700; font-size: calc(var(--f) * 1.35); letter-spacing: .02em; font-variant-numeric: tabular-nums; }
    .name { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; margin-top: .6mm; font-weight: 600; }
    .s .name { -webkit-line-clamp: 1; }
    .sn { display: block; margin-top: .6mm; color: #525252; word-break: break-all; }
    .brand { display: block; margin-top: .8mm; color: #8A8A8A; font-size: calc(var(--f) * .85); }
    .s .brand, .s .sn { display: none; }
    .empty { padding: 40px; text-align: center; color: #6B6B6B; }
    @media print { body { background: #fff; } .toolbar { display: none; } .sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; } }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><strong><?= e($judul) ?></strong> · potong di garis putus-putus, tempel di badan alat / case.</span>
    <nav class="sizes" aria-label="Ukuran label">
      <a href="<?= $qs('s') ?>" class="<?= $size === 's' ? 'on' : '' ?>">Kecil</a>
      <a href="<?= $qs('m') ?>" class="<?= $size === 'm' ? 'on' : '' ?>">Sedang</a>
      <a href="<?= $qs('l') ?>" class="<?= $size === 'l' ? 'on' : '' ?>">Besar</a>
      <a href="<?= $qs('p') ?>" class="<?= $size === 'p' ? 'on' : '' ?>">Panjang</a>
      <a href="<?= $qs('x') ?>" class="<?= $size === 'x' ? 'on' : '' ?>">2×1</a>
    </nav>
    <button type="button" onclick="window.print()">Cetak</button>
  </div>
  <main class="sheet">
    <?php if (!$units): ?>
      <p class="empty">Tidak ada unit untuk dicetak.</p>
    <?php else: ?>
    <div class="grid <?= $size ?>">
      <?php foreach ($units as $u): ?>
      <div class="lbl">
        <div class="qr" data-qr="<?= e($base . rawurlencode($u['code'])) ?>"></div>
        <div class="txt">
          <span class="code"><?= e($u['code']) ?></span>
          <span class="name"><?= e($u['name']) ?></span>
          <?php if ($u['serial_no']): ?><span class="sn">SN <?= e($u['serial_no']) ?></span><?php endif; ?>
          <span class="brand">Aset inventaris · jangan dilepas</span>
        </div>
      </div>
      <?php endforeach; ?>
    </div>
    <?php endif; ?>
  </main>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"
          integrity="sha512-ZDSPMa/JM1D+7kdg2x3BsruQ6T/JpJo3jWDWkCZsP+5yVyp1KfESqLI+7RqB5k24F7p2cV7i2YHh/890y6P6Sw=="
          crossorigin="anonymous" referrerpolicy="no-referrer"></script>
  <script>
    (function () {
      if (!window.qrcode) return;
      document.querySelectorAll('[data-qr]').forEach(function (el) {
        try {
          var qr = qrcode(0, 'M');
          qr.addData(el.getAttribute('data-qr'));
          qr.make();
          el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
          var svg = el.querySelector('svg');
          svg.setAttribute('aria-hidden', 'true');
          svg.setAttribute('shape-rendering', 'crispEdges');
        } catch (e) { el.textContent = ''; }
      });
    })();
  </script>
</body>
</html>
