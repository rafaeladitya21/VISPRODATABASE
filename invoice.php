<?php
/**
 * Cetak Invoice untuk klien — A4 portrait, otomatis membuka dialog cetak (Simpan sebagai PDF).
 *   invoice.php?inv=INV-2026-0011            → invoice
 *   &noprint=1                               → jangan panggil window.print() otomatis
 * Isi: kop · ditagihkan kepada & detail event · rincian (jasa produksi = revenue, cakupan crew/alat tanpa harga)
 *      · subtotal / DP / sisa tagihan + terbilang · info pembayaran (Pengaturan → info_invoice) · tanda tangan.
 * Biaya internal (honor crew, sewa alat, transport) TIDAK pernah tampil di invoice.
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require_once __DIR__ . '/includes/tx.php';

function inv_rp(int $n): string { return 'Rp ' . number_format($n, 0, ',', '.'); }
function inv_filled(?string $s): bool { return $s !== null && trim($s) !== ''; }

/** 1250000 → "satu juta dua ratus lima puluh ribu" */
function terbilang(int $n): string
{
    $sat = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
    if ($n < 12)         return $sat[$n];
    if ($n < 20)         return terbilang($n - 10) . ' belas';
    if ($n < 100)        return trim(terbilang(intdiv($n, 10)) . ' puluh ' . terbilang($n % 10));
    if ($n < 200)        return trim('seratus ' . terbilang($n - 100));
    if ($n < 1000)       return trim(terbilang(intdiv($n, 100)) . ' ratus ' . terbilang($n % 100));
    if ($n < 2000)       return trim('seribu ' . terbilang($n - 1000));
    if ($n < 1000000)    return trim(terbilang(intdiv($n, 1000)) . ' ribu ' . terbilang($n % 1000));
    if ($n < 1000000000) return trim(terbilang(intdiv($n, 1000000)) . ' juta ' . terbilang($n % 1000000));
    return trim(terbilang(intdiv($n, 1000000000)) . ' miliar ' . terbilang($n % 1000000000));
}
function terbilang_rp(int $n): string { return $n <= 0 ? 'nol rupiah' : ucfirst(preg_replace('/\s+/', ' ', terbilang($n))) . ' rupiah'; }

function inv_fail(int $code, string $msg): never
{
    http_response_code($code);
    echo '<!doctype html><meta charset="utf-8"><title>Invoice</title>'
       . '<p style="font:15px/1.5 sans-serif;padding:32px">' . e($msg) . '</p>';
    exit;
}

$inv = (string)($_GET['inv'] ?? '');
try {
    $id = $inv !== '' ? tx_id_by_invoice($inv) : null;
    $tx = $id ? tx_full($id) : null;
    $infoBayar = $tx ? setting('info_invoice') : '';
    $waAdmin   = $tx ? setting('wa_admin') : '';
} catch (PDOException $e) {
    error_log('[invoice] ' . $e->getMessage());
    inv_fail(500, 'Gagal mengakses database.');
}
if (!$tx) inv_fail(404, 'Invoice tidak ditemukan.');

$autoPrint = empty($_GET['noprint']);
$c       = $tx['customer'] ?? [];
$revenue = (int)$tx['revenue'];
$dp      = (int)$tx['dp'];
$sisa    = max(0, $revenue - $dp);
$lunas   = $revenue > 0 && ($sisa === 0 || $tx['termin_status'] === 'Lunas');
if ($lunas) $sisa = 0;
$event   = inv_filled($tx['event_name']) ? $tx['event_name'] : 'Event';

// Cakupan pekerjaan (tanpa harga): role crew dikelompokkan, alat sewa & inventaris per nama
$roles = [];
foreach ($tx['crew'] as $m) {
    if (!inv_filled($m['name']) && !inv_filled($m['role'])) continue;
    $r = inv_filled($m['role']) ? trim($m['role']) : 'Crew';
    $roles[$r] = ($roles[$r] ?? 0) + 1;
}
$alat = [];
foreach (array_merge(
    array_map(fn($q) => [$q['equipment_name'], (int)$q['qty']], $tx['equipment']),
    array_map(fn($o) => [$o['item_name'], (int)$o['qty']], $tx['inventory'] ?? [])
) as [$name, $qty]) {
    if (!inv_filled($name) || $qty <= 0) continue;
    $alat[$name] = ($alat[$name] ?? 0) + $qty;
}
$qtyText = fn(array $list) => implode(', ', array_map(fn($k, $v) => $k . ($v > 1 ? ' ×' . $v : ''), array_keys($list), $list));

$payLabel = $tx['payment_label'] ?? '';
$terbit   = date('Y-m-d');
// Baris rekening dari Pengaturan → "Info pembayaran di invoice" (satu baris = satu poin)
$rekening = array_values(array_filter(array_map('trim', explode("\n", (string)$infoBayar)), 'strlen'));
// Metode yang diterima: nama grup PAYMENT_METHODS (Transfer Bank / Tunai / QRIS)
$metodeDiterima = [];
foreach (PAYMENT_METHODS as $group => $items) {
    if ($group === 'Lainnya') foreach ($items as $label) $metodeDiterima[] = $label;
    else $metodeDiterima[] = $group;
}
$waTampil = preg_replace('/\D+/', '', (string)$waAdmin);

// Rincian baris tabel: jasa utama (= revenue) + cakupan (tanpa harga, hanya keterangan)
$rows = [['Jasa Produksi Visual — ' . $event, 1, $revenue]];
$pekerjaan = 'Jasa produksi visual untuk ' . $event
    . (inv_filled($tx['event_date']) ? ' pada ' . tgl_id($tx['event_date']) : '')
    . (inv_filled($tx['location']) ? ' di ' . $tx['location'] : '') . '.';
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title><?= e($tx['invoice_no']) ?> — <?= e($c['name'] ?? $event) ?></title>
  <link rel="preload" href="assets/fonts/Satoshi-Bold.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
  <style>
    @font-face { font-family: 'Satoshi'; src: url('assets/fonts/Satoshi-Bold.woff2') format('woff2'); font-weight: 700; font-display: block; }
    /* A4, margin 0 → header & footer hitam menempel tepi kertas; jarak isi diatur .body */
    @page { size: A4; margin: 0; }
    :root { --ink: #0A0A0A; --ink-2: #262626; --grey: #9E9E9E; --text-2: #3A3A3A; --muted: #707070; --line: #D9D9D9; --line-2: #EFEFEF; --soft: #F6F6F6; color-scheme: light; }
    * { box-sizing: border-box; }
    html, body { margin: 0; }
    body {
      font-family: 'Plus Jakarta Sans', sans-serif; font-size: 9.5pt; line-height: 1.5;
      color: var(--ink); background: #E5E5E5;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    p { margin: 0; }
    .num { font-variant-numeric: tabular-nums; }
    .r { text-align: right; } .c { text-align: center; }

    .toolbar {
      position: sticky; top: 0; z-index: 5; display: flex; align-items: center; justify-content: center; gap: 12px;
      padding: 12px 16px; background: var(--ink); color: #D4D4D4; font-size: 13px;
    }
    .toolbar button { height: 40px; padding: 0 18px; border: 0; border-radius: 8px; font: 600 14px 'Plus Jakarta Sans', sans-serif; color: var(--ink); background: #fff; cursor: pointer; }
    .toolbar button:hover { background: #EEEEEE; }

    /* Lembar A4 */
    .sheet {
      position: relative; display: flex; flex-direction: column;
      width: 210mm; height: 297mm; margin: 24px auto;
      background: #fff; box-shadow: 0 8px 32px rgba(0,0,0,.14); overflow: hidden;
    }
    /* Watermark logo di tengah, transparan */
    .wm {
      position: absolute; left: 50%; top: 52%; width: 125mm; transform: translate(-50%, -50%);
      filter: invert(1); opacity: .045; pointer-events: none; z-index: 0;
    }
    .sheet > *:not(.wm) { position: relative; z-index: 1; }

    /* Header: logo kiri · INVOICE kanan · pita diagonal */
    .head { display: flex; align-items: flex-start; justify-content: space-between; padding: 13mm 15mm 0; }
    .head__logo { height: 9mm; width: auto; filter: invert(1); display: block; }
    .head__tag { margin-top: 4px; font-size: 8pt; letter-spacing: .02em; color: var(--muted); }
    .head__title { font-family: 'Satoshi', 'Plus Jakarta Sans', sans-serif; font-size: 30pt; line-height: 1; letter-spacing: .01em; margin: 0; }
    .band { display: block; width: 100%; height: 16mm; margin-top: 4mm; }

    .body { flex: 1; display: flex; flex-direction: column; padding: 6mm 15mm 0; }

    /* Info: klien kiri · nomor & tanggal kanan */
    .info { display: grid; grid-template-columns: 1fr auto; gap: 16px; align-items: start; }
    .kv { display: grid; grid-template-columns: 26mm 1fr; gap: 1px 10px; margin: 0; }
    .kv dt { color: var(--muted); font-weight: 600; }
    .kv dd { margin: 0; font-weight: 500; overflow-wrap: anywhere; }
    .kv--right { grid-template-columns: auto auto; text-align: right; }
    .kv--right dt { text-align: right; }
    .kv--right dd { font-weight: 700; }
    .pill { display: inline-block; padding: 0 8px; font-size: 7.5pt; font-weight: 800; letter-spacing: .06em; border-radius: 99px; border: 1.5px solid var(--ink); }
    .pill--solid { color: #fff; background: var(--ink); }

    /* Tabel rincian */
    table { width: 100%; margin-top: 8mm; border-collapse: collapse; }
    thead th {
      padding: 7px 10px; font-size: 9pt; font-weight: 700; text-align: left; color: #fff; background: var(--ink);
    }
    thead th.r { text-align: right; } thead th.c { text-align: center; }
    tbody td { padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
    tbody tr:nth-child(even) td { background: rgba(0,0,0,.025); }
    .item { font-weight: 700; }
    .scope { margin-top: 3px; font-size: 8.3pt; color: var(--text-2); }
    .scope b { font-weight: 600; color: var(--muted); }
    .rows-empty td { height: 7mm; }

    /* Ringkasan kanan */
    .sum { width: 82mm; margin: 4mm 0 0 auto; }
    .sum div { display: flex; justify-content: space-between; gap: 12px; padding: 3px 10px; }
    .sum dt { color: var(--text-2); } .sum dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
    .sum .sep { border-top: 1px solid var(--line); margin-top: 3px; padding-top: 6px; }
    .sum .due { margin-top: 6px; padding: 8px 10px; color: #fff; background: var(--ink); }
    .sum .due dt { color: #fff; font-weight: 700; font-size: 10.5pt; }
    .sum .due dd { font-size: 13pt; font-weight: 800; }
    .sum { margin-left: auto; } .sum dl { margin: 0; }
    .words { width: 82mm; margin: 4px 0 0 auto; font-size: 8pt; font-style: italic; color: var(--muted); text-align: right; }

    /* Keterangan bawah */
    .notes { margin-top: 6mm; font-size: 9pt; }
    .notes h3 { margin: 0 0 2px; font-family: 'Satoshi', 'Plus Jakarta Sans', sans-serif; font-size: 11pt; }
    .notes .block { margin-top: 4mm; }
    .bank { margin: 2px 0 0; padding: 0; list-style: none; }
    .bank li { position: relative; padding-left: 14px; }
    .bank li::before { content: ""; position: absolute; left: 2px; top: .62em; width: 6px; height: 6px; background: var(--ink); transform: rotate(45deg); }
    .statement { margin-top: 6mm; font-size: 8.8pt; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; }

    /* Tanda tangan */
    .signs { display: flex; justify-content: space-between; gap: 20mm; margin-top: 9mm; }
    .sign { width: 62mm; }
    .sign__space { height: 15mm; }
    .sign__line { border-top: 1px dotted var(--ink); padding-top: 3px; }
    .sign__name { font-weight: 700; }
    .sign__sub { font-size: 8.3pt; color: var(--muted); }
    .sign--right { text-align: right; }

    /* Footer: pita diagonal + blok hitam */
    .foot { margin-top: auto; }
    .foot__band { display: block; width: 100%; height: 14mm; margin-bottom: -1px; }
    .foot__bar { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; padding: 3mm 15mm 7mm; color: #fff; background: var(--ink); font-size: 8.5pt; }
    .foot__contact { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 3px; }
    .foot__contact li { display: flex; align-items: center; gap: 8px; }
    .foot__contact svg { width: 13px; height: 13px; flex: none; fill: none; stroke: #fff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .foot__brand { text-align: right; }
    .foot__brand strong { display: block; font-family: 'Satoshi', 'Plus Jakarta Sans', sans-serif; font-size: 11pt; letter-spacing: .04em; }
    .foot__brand span { color: #BDBDBD; }

    /* Cap LUNAS */
    .stamp {
      position: absolute !important; top: 74mm; left: 50%; transform: translateX(-50%) rotate(-12deg);
      padding: 4px 18px; font: 800 28pt/1 'Plus Jakarta Sans', sans-serif; letter-spacing: .14em;
      color: rgba(10,10,10,.16); border: 4px solid rgba(10,10,10,.16); border-radius: 8px; pointer-events: none;
    }

    @media screen and (max-width: 840px) {
      .sheet { width: auto; height: auto; min-height: 0; margin: 12px; }
      .head, .body, .foot__bar { padding-left: 16px; padding-right: 16px; }
      .info { grid-template-columns: 1fr; }
      .kv--right { text-align: left; } .kv--right dt { text-align: left; }
      .sum, .words { width: 100%; }
    }
    @media print {
      html, body { background: #fff !important; }
      .toolbar { display: none !important; }
      .sheet { margin: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><?= e($tx['invoice_no']) ?></span>
    <button type="button" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>

  <main class="sheet">
    <img class="wm" src="<?= asset('assets/img/logo/logo-mark.png') ?>" alt="" aria-hidden="true">
    <?php if ($lunas): ?><div class="stamp" aria-hidden="true">LUNAS</div><?php endif; ?>

    <!-- Header -->
    <header>
      <div class="head">
        <div>
          <img class="head__logo" src="<?= asset('assets/img/logo/logo.png') ?>" alt="Visual Production">
          <p class="head__tag">Jasa Produksi Visual · Live Streaming · Dokumentasi Event</p>
        </div>
        <h1 class="head__title">INVOICE</h1>
      </div>
      <!-- Pita diagonal: hitam tebal + abu-abu, patah di tengah (seperti kilat) -->
      <svg class="band" viewBox="0 0 210 16" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="0,9 112,9 121,3 210,3 210,6.2 123,6.2 114,12.2 0,12.2" fill="#9E9E9E"/>
        <polygon points="0,11.2 108,11.2 117,5.2 210,5.2 210,9.6 120,9.6 111,15.6 0,15.6" fill="#0A0A0A"/>
      </svg>
    </header>

    <div class="body">
      <!-- Info klien & nomor invoice -->
      <div class="info">
        <dl class="kv">
          <?php if (inv_filled($c['vendor'] ?? null)): ?><dt>Perusahaan</dt><dd><?= e($c['vendor']) ?></dd><?php endif; ?>
          <dt>Klien</dt><dd><?= e($c['name'] ?? '—') ?><?= inv_filled($c['code'] ?? null) ? ' <span style="color:var(--muted)">(' . e($c['code']) . ')</span>' : '' ?></dd>
          <?php if (inv_filled($tx['whatsapp'])): ?><dt>WhatsApp</dt><dd class="num"><?= e($tx['whatsapp']) ?></dd><?php endif; ?>
          <dt>Event</dt><dd><?= e($event) ?></dd>
          <?php if (inv_filled($tx['location'])): ?><dt>Lokasi</dt><dd><?= e($tx['location']) ?></dd><?php endif; ?>
        </dl>
        <dl class="kv kv--right">
          <dt>Nomor Invoice</dt><dd class="num"><?= e($tx['invoice_no']) ?></dd>
          <dt>Tanggal Invoice</dt><dd><?= e(tgl_id($terbit, false)) ?></dd>
          <?php if (inv_filled($tx['event_date'])): ?><dt>Tanggal Event</dt><dd><?= e(tgl_id($tx['event_date'], false)) ?></dd><?php endif; ?>
          <dt>Status</dt>
          <dd><?php if ($lunas): ?><span class="pill pill--solid">LUNAS</span>
            <?php elseif ($dp > 0): ?><span class="pill">DP DITERIMA</span>
            <?php else: ?><span class="pill">BELUM DIBAYAR</span><?php endif; ?></dd>
        </dl>
      </div>

      <!-- Rincian -->
      <table>
        <thead><tr>
          <th>Deskripsi</th><th class="c" style="width:16mm">Jumlah</th>
          <th class="r" style="width:34mm">Harga Satuan</th><th class="r" style="width:34mm">Total Harga</th>
        </tr></thead>
        <tbody>
          <?php foreach ($rows as [$desc, $qty, $price]): ?>
            <tr>
              <td>
                <p class="item"><?= e($desc) ?></p>
                <?php if ($roles): ?><p class="scope"><b>Crew:</b> <?= e($qtyText($roles)) ?></p><?php endif; ?>
                <?php if ($alat): ?><p class="scope"><b>Peralatan:</b> <?= e($qtyText($alat)) ?></p><?php endif; ?>
              </td>
              <td class="c num"><?= (int)$qty ?></td>
              <td class="r num"><?= e(inv_rp($price)) ?></td>
              <td class="r num item"><?= e(inv_rp($price * $qty)) ?></td>
            </tr>
          <?php endforeach; ?>
          <tr class="rows-empty"><td></td><td></td><td></td><td></td></tr>
        </tbody>
      </table>

      <!-- Ringkasan -->
      <div class="sum">
        <dl>
          <div><dt>Subtotal</dt><dd><?= e(inv_rp($revenue)) ?></dd></div>
          <div><dt>Pajak</dt><dd><?= e(inv_rp(0)) ?></dd></div>
          <div class="sep"><dt>Total Invoice</dt><dd><?= e(inv_rp($revenue)) ?></dd></div>
          <div><dt>Dikurangi Total Dibayar</dt><dd><?= e(inv_rp($lunas ? $revenue : $dp)) ?></dd></div>
          <div class="due"><dt>Sisa Tagihan</dt><dd><?= e(inv_rp($sisa)) ?></dd></div>
        </dl>
      </div>
      <p class="words">Terbilang: <?= e(terbilang_rp($lunas ? $revenue : $sisa)) ?></p>

      <!-- Keterangan -->
      <div class="notes">
        <h3>Pekerjaan</h3>
        <p><?= e($pekerjaan) ?></p>

        <div class="block">
          <p>Kami menerima pembayaran melalui: <strong><?= e(implode(' / ', $metodeDiterima)) ?></strong><?= $payLabel !== '' ? ' · dipilih: <strong>' . e($payLabel) . '</strong>' : '' ?></p>
          <?php if ($rekening): ?>
            <h3 style="margin-top:3mm">Detail Rekening:</h3>
            <ul class="bank">
              <?php foreach ($rekening as $line): ?><li><?= e($line) ?></li><?php endforeach; ?>
            </ul>
          <?php endif; ?>
        </div>

        <p class="statement">Pekerjaan di atas telah dilaksanakan sesuai kesepakatan.</p>
      </div>

      <!-- Tanda tangan -->
      <div class="signs">
        <div class="sign">
          <div class="sign__space"></div>
          <p class="sign__line sign__name"><?= e($c['name'] ?? '') ?: '&nbsp;' ?></p>
          <p class="sign__sub">Tanda Tangan Klien</p>
        </div>
        <div class="sign sign--right">
          <p class="sign__sub">Hormat kami,</p>
          <div class="sign__space" style="height:11mm"></div>
          <p class="sign__line sign__name"><?= e($user['name'] ?? 'Visual Production') ?></p>
          <p class="sign__sub">Visual Production</p>
        </div>
      </div>
    </div>

    <!-- Footer -->
    <footer class="foot">
      <svg class="foot__band" viewBox="0 0 210 14" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="0,4 92,4 101,10 210,10 210,14 0,14" fill="#0A0A0A"/>
        <polygon points="0,0.6 90,0.6 99,6.6 210,6.6 210,8.6 98,8.6 89,2.6 0,2.6" fill="#9E9E9E"/>
      </svg>
      <div class="foot__bar">
        <ul class="foot__contact">
          <?php if ($waTampil !== ''): ?>
            <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 1-13.2 7.9L3 21l1.1-4.8A9 9 0 1 1 21 12z"/></svg><span class="num"><?= e($waTampil) ?></span></li>
          <?php endif; ?>
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg><span>Cantumkan <b class="num"><?= e($tx['invoice_no']) ?></b> saat membayar</span></li>
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg><span>Terima kasih atas kepercayaannya</span></li>
        </ul>
        <div class="foot__brand">
          <strong>VISUAL PRODUCTION</strong>
          <span>Jasa Produksi Visual · Live Streaming</span>
        </div>
      </div>
    </footer>
  </main>
<?php if ($autoPrint): ?>
  <script>
    // Tunggu font selesai dimuat supaya PDF tidak memakai font cadangan
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () { setTimeout(function () { window.print(); }, 150); });
  </script>
<?php endif; ?>
</body>
</html>
