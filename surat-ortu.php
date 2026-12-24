<?php
/**
 * Cetak Surat Izin Orang Tua untuk crew Intern — F4 portrait, otomatis membuka dialog cetak.
 *   surat-ortu.php?inv=INV-2026-0011&crew=2   → crew urutan ke-2 di section 5 (harus akun Intern)
 *   &noprint=1                                 → jangan panggil window.print() otomatis
 * Isi: pemberitahuan tugas event (tanggal, jam, lokasi) + kolom persetujuan & tanda tangan orang tua/wali.
 */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require_once __DIR__ . '/includes/tx.php';

function so_jam(?string $hm): string { return $hm ? str_replace(':', '.', substr($hm, 0, 5)) . ' WIB' : ''; }
function so_filled(?string $s): bool { return $s !== null && trim($s) !== ''; }

function so_fail(int $code, string $msg): never
{
    http_response_code($code);
    echo '<!doctype html><meta charset="utf-8"><title>Surat Orang Tua</title>'
       . '<p style="font:15px/1.5 sans-serif;padding:32px">' . e($msg) . '</p>';
    exit;
}

$inv    = (string)($_GET['inv'] ?? '');
$crewNo = (int)($_GET['crew'] ?? 0);
try {
    $id = $inv !== '' ? tx_id_by_invoice($inv) : null;
    $tx = $id ? tx_full($id) : null;
    if (!$tx) so_fail(404, 'Invoice tidak ditemukan.');
    $person = $tx['crew'][$crewNo - 1] ?? null;
    if (!$person) so_fail(404, 'Crew tidak ditemukan. Simpan transaksi lalu coba lagi.');
    if (($person['user_tipe'] ?? '') !== 'intern' || !$person['user_id']) {
        so_fail(422, 'Surat orang tua hanya untuk crew yang tertaut ke akun Intern.');
    }
    $st = db()->prepare("SELECT u.name, u.kelas, COALESCE(NULLIF(u.sekolah, ''), g.sekolah) AS sekolah
                         FROM users u LEFT JOIN users g ON g.id = u.guru_id WHERE u.id = ?");
    $st->execute([$person['user_id']]);
    $siswa = $st->fetch() ?: ['name' => $person['name'], 'kelas' => null, 'sekolah' => null];
} catch (PDOException $e) {
    error_log('[surat-ortu] ' . $e->getMessage());
    so_fail(500, 'Gagal mengakses database.');
}

$autoPrint = empty($_GET['noprint']);
$noSurat   = 'SIO-' . $tx['invoice_no'] . '-' . str_pad((string)$crewNo, 2, '0', STR_PAD_LEFT);

// Rincian tugas: [label, isi HTML]; field kosong tidak ditampilkan
$rinci = [];
if (so_filled($tx['event_name']))   $rinci[] = ['Nama Kegiatan', e($tx['event_name'])];
if (so_filled($person['role']))     $rinci[] = ['Tugas', e($person['role'])];
$rinci[] = ['Hari / Tanggal', '<strong>' . e(tgl_id($tx['event_date'] ?: null)) . '</strong>'];
if (so_filled($tx['standby_time'])) $rinci[] = ['Jam Kumpul', '<strong class="num">' . e(so_jam($tx['standby_time'])) . '</strong>'];
if (so_filled($tx['load_in_time'])) $rinci[] = ['Jam Loading In', '<strong class="num">' . e(so_jam($tx['load_in_time'])) . '</strong>'];
$rinci[] = ['Perkiraan Selesai', '<span class="blank"></span> WIB'];
if (so_filled($tx['location']))     $rinci[] = ['Lokasi', e($tx['location'])];
if (so_filled($tx['pic']) || so_filled($tx['whatsapp'])) {
    $rinci[] = ['Penanggung Jawab', implode(' · ', array_filter([
        so_filled($tx['pic']) ? e($tx['pic']) : '',
        so_filled($tx['whatsapp']) ? 'WA <span class="num">' . e($tx['whatsapp']) . '</span>' : '',
    ]))];
}
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title><?= e($noSurat) ?></title>
  <link rel="preload" href="assets/fonts/Satoshi-Bold.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
  <style>
    @font-face { font-family: 'Satoshi'; src: url('assets/fonts/Satoshi-Bold.woff2') format('woff2'); font-weight: 700; font-display: block; }
    /* Kertas F4 / Folio 215 × 330 mm, margin 0 → header/URL browser tidak ikut tercetak */
    @page { size: 215mm 330mm; margin: 0; }
    :root { --ink: #0A0A0A; --text-2: #404040; --muted: #6B6B6B; --line: #D4D4D4; --line-2: #EEEEEE; --soft: #F5F5F5; color-scheme: light; }
    * { box-sizing: border-box; }
    html, body { margin: 0; }
    body {
      font-family: 'Plus Jakarta Sans', sans-serif; font-size: 10.5pt; line-height: 1.6;
      color: var(--ink); background: #E5E5E5;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    p { margin: 0 0 8px; }
    .muted { color: var(--muted); }
    .num { font-variant-numeric: tabular-nums; }

    .toolbar {
      position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: center; gap: 12px;
      padding: 12px 16px; background: var(--ink); color: #D4D4D4; font-size: 13px;
    }
    .toolbar button {
      height: 40px; padding: 0 18px; border: 0; border-radius: 8px;
      font: 600 14px 'Plus Jakarta Sans', sans-serif; color: var(--ink); background: #fff; cursor: pointer;
    }
    .toolbar button:hover { background: #EEEEEE; }

    /* Satu .sheet = tepat satu lembar F4 (2 lembar: surat + pernyataan orang tua) */
    .sheet {
      position: relative; overflow: hidden; display: flex; flex-direction: column;
      width: 215mm; height: 330mm; margin: 24px auto; padding: 16mm 22mm 20mm;
      background: #fff; box-shadow: 0 8px 32px rgba(0,0,0,.12);
      break-after: page; page-break-after: always;
    }
    .sheet:last-of-type { break-after: auto; page-break-after: auto; }
    .page-no { margin-top: auto; padding-top: 10px; text-align: center; font-size: 8pt; color: var(--muted); }
    .body { font-size: 11pt; line-height: 1.75; }
    .body p { margin-bottom: 12px; }
    .intro { margin: 4px 0 12px; }
    .box-info { margin: 6px 0 16px; padding: 10px 14px; border: 1px solid var(--line); border-left: 4px solid var(--ink); border-radius: 4px; background: rgba(245,245,245,.7); }
    .box-info .kv { margin: 0; }
    .sec-label { margin: 14px 0 6px !important; font-size: 8.5pt; font-weight: 800; letter-spacing: .08em; color: var(--muted); }
    .points { margin: 0 0 14px; padding-left: 20px; }
    .points li { margin: 4px 0; }
    .sheet > *:not(.wm):not(.band) { position: relative; z-index: 1; }
    .wm { position: absolute; left: 50%; top: 50%; width: 125mm; transform: translate(-50%, -50%); filter: invert(1); opacity: .045; pointer-events: none; z-index: 0; }
    .band { position: absolute; left: 0; display: block; width: 100%; pointer-events: none; z-index: 0; }
    .band--top { top: 0; height: 7mm; }
    .band--bot { bottom: 0; height: 8mm; }

    .kop { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-bottom: 8px;
           border-bottom: 2px solid var(--ink); box-shadow: 0 3px 0 -2px #fff, 0 4px 0 -2px var(--ink); }
    .kop__logo { height: 20px; width: auto; filter: invert(1); }
    .kop__meta { text-align: right; font-size: 8.5pt; line-height: 1.45; color: var(--text-2); }
    .kop__meta strong { display: block; font-size: 9.5pt; color: var(--ink); font-variant-numeric: tabular-nums; }

    .title { margin: 22px 0 22px; text-align: center; }
    h1 { margin: 0; font-size: 14pt; font-weight: 800; letter-spacing: .04em; }
    .title p { margin: 0; font-size: 8.5pt; color: var(--muted); }

    .kv { display: grid; grid-template-columns: 42mm 1fr; gap: 3px 12px; margin: 0 0 10px; }
    .kv dt { color: var(--muted); }
    .kv dt::after { content: ":"; float: right; color: var(--muted); }
    .kv dd { margin: 0; font-weight: 500; overflow-wrap: anywhere; }
    .kv strong { font-weight: 700; }
    .blank { display: inline-block; width: 28mm; height: 1em; border-bottom: 1px solid var(--ink); vertical-align: -2px; margin-right: 4px; }

    /* Lembar 2: isian orang tua — garis isi tegas & rata */
    .fill { display: grid; grid-template-columns: 46mm 1fr; gap: 0 12px; margin: 0 0 8px; }
    .fill dt { padding-top: 12px; color: var(--text-2); }
    .fill dt::after { content: ":"; float: right; }
    .fill dd { margin: 0; height: 9mm; border-bottom: 1px solid var(--ink); }
    .opts { display: flex; justify-content: center; gap: 40px; margin: 12px 0 16px; padding: 12px; border: 1px solid var(--line); border-radius: 4px; }
    .opts span { font-size: 11pt; }
    .box { display: inline-block; width: 16px; height: 16px; margin-right: 8px; border: 1.5px solid var(--ink); border-radius: 2px; vertical-align: -3px; }

    .signs { display: flex; justify-content: space-between; gap: 24px; margin-top: 18px; break-inside: avoid; }
    .sign { width: 66mm; text-align: center; }
    .sign__label { margin: 0; font-size: 10pt; line-height: 1.5; }
    .sign__space { height: 26mm; }
    .sign__line { border-top: 1px solid var(--ink); padding-top: 3px; }
    .sign__name { margin: 0; font-weight: 700; min-height: 1.5em; }
    .sign__sub { margin: 0; font-size: 8.5pt; color: var(--muted); }

    @media screen and (max-width: 840px) {
      .sheet { width: auto; height: auto; margin: 16px; padding: 24px 20px 40px; }
      .kv, .fill { grid-template-columns: 120px 1fr; }
      .signs { flex-direction: column; align-items: center; }
    }
    @media print {
      html, body { background: #fff !important; }
      .toolbar { display: none !important; }
      .sheet { width: 215mm; height: 330mm; margin: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><?= e($noSurat) ?></span>
    <button type="button" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>

<?php
  // Kop + pita dipakai di kedua lembar
  $kop = function () use ($noSurat) { ?>
    <img class="wm" src="<?= asset('assets/img/logo/logo-mark.png') ?>" alt="" aria-hidden="true">
    <svg class="band band--top" viewBox="0 0 215 7" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="0,0 215,0 215,2.2 140,2.2 133,5.6 0,5.6" fill="#0A0A0A"/>
      <polygon points="0,5.6 133,5.6 140,2.2 215,2.2 215,3.4 140.6,3.4 133.6,7 0,7" fill="#9E9E9E"/>
    </svg>
    <svg class="band band--bot" viewBox="0 0 215 8" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="0,4.6 74.4,4.6 81.4,0.8 215,0.8 215,2 82,2 75,5.8 0,5.8" fill="#9E9E9E"/>
      <polygon points="0,8 0,5.8 75,5.8 82,2 215,2 215,8" fill="#0A0A0A"/>
    </svg>
    <header class="kop">
      <img class="kop__logo" src="<?= asset('assets/img/logo/logo.png') ?>" alt="Visual Production">
      <div class="kop__meta">
        No. Surat<strong><?= e($noSurat) ?></strong>
        Terbit: <?= e(tgl_id(date('Y-m-d'), false)) ?>
      </div>
    </header>
  <?php };
?>
  <!-- Lembar 1: surat pemberitahuan dari perusahaan -->
  <main class="sheet">
    <?php $kop(); ?>
    <div class="title">
      <h1>SURAT PEMBERITAHUAN KEGIATAN</h1>
      <p>Peserta Magang (PKL) · Visual Production</p>
    </div>

    <div class="body">
      <p class="intro">Kepada Yth.<br>Bapak/Ibu Orang Tua/Wali dari <strong><?= e($siswa['name']) ?></strong><br>di tempat</p>
      <p>Dengan hormat,</p>
      <p>Bersama surat ini kami memberitahukan bahwa putra/putri Bapak/Ibu yang sedang melaksanakan magang (PKL) di
         <strong>Visual Production</strong>:</p>
      <div class="box-info">
        <dl class="kv">
          <dt>Nama</dt><dd><strong><?= e($siswa['name']) ?></strong></dd>
          <?php if (so_filled($siswa['sekolah'])): ?><dt>Asal Sekolah</dt><dd><?= e($siswa['sekolah']) ?></dd><?php endif; ?>
          <?php if (so_filled($siswa['kelas'])): ?><dt>Kelas / Jurusan</dt><dd><?= e($siswa['kelas']) ?></dd><?php endif; ?>
        </dl>
      </div>
      <p>akan ikut bertugas sebagai crew pada kegiatan berikut:</p>
      <div class="box-info">
        <dl class="kv">
          <?php foreach ($rinci as [$label, $html]): ?>
            <dt><?= e($label) ?></dt><dd><?= $html ?></dd>
          <?php endforeach; ?>
        </dl>
      </div>
      <p>Selama kegiatan, peserta magang berada di bawah pengawasan penanggung jawab dari Visual Production.
         Waktu selesai dapat berubah mengikuti jalannya acara. Untuk itu kami memohon izin Bapak/Ibu dengan mengisi dan
         menandatangani <strong>Surat Pernyataan (lembar 2)</strong>, lalu menyerahkannya kembali kepada kami sebelum hari kegiatan.</p>
      <p>Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.</p>
    </div>

    <div class="signs">
      <div></div>
      <div class="sign">
        <p class="sign__label">Hormat kami,<br>Penanggung Jawab</p>
        <div class="sign__space"></div>
        <div class="sign__line">
          <p class="sign__name"><?= so_filled($tx['pic']) ? e($tx['pic']) : '&nbsp;' ?></p>
          <p class="sign__sub">Visual Production</p>
        </div>
      </div>
    </div>
    <p class="page-no">Lembar 1 dari 2</p>
  </main>

  <!-- Lembar 2: pernyataan & izin orang tua / wali -->
  <main class="sheet">
    <?php $kop(); ?>
    <div class="title">
      <h1>SURAT PERNYATAAN IZIN ORANG TUA / WALI</h1>
      <p>Diisi oleh orang tua / wali, diserahkan kembali sebelum hari kegiatan</p>
    </div>

    <div class="body">
      <p>Saya yang bertanda tangan di bawah ini:</p>
      <dl class="fill">
        <dt>Nama Orang Tua/Wali</dt><dd></dd>
        <dt>Hubungan</dt><dd></dd>
        <dt>Alamat</dt><dd></dd>
        <dt>No. HP / WhatsApp</dt><dd></dd>
      </dl>

      <p class="sec-label">ORANG TUA / WALI DARI</p>
      <div class="box-info">
        <dl class="kv">
          <dt>Nama Siswa</dt><dd><strong><?= e($siswa['name']) ?></strong></dd>
          <?php if (so_filled($siswa['sekolah'])): ?><dt>Asal Sekolah</dt><dd><?= e($siswa['sekolah']) ?></dd><?php endif; ?>
          <?php if (so_filled($tx['event_name'])): ?><dt>Kegiatan</dt><dd><?= e($tx['event_name']) ?></dd><?php endif; ?>
          <dt>Hari / Tanggal</dt><dd><strong><?= e(tgl_id($tx['event_date'] ?: null)) ?></strong></dd>
          <?php if (so_filled($tx['location'])): ?><dt>Lokasi</dt><dd><?= e($tx['location']) ?></dd><?php endif; ?>
        </dl>
      </div>

      <p>dengan ini menyatakan <strong>(beri tanda ✓ pada salah satu)</strong>:</p>
      <div class="opts">
        <span><span class="box" aria-hidden="true"></span><strong>MENGIZINKAN</strong></span>
        <span><span class="box" aria-hidden="true"></span><strong>TIDAK MENGIZINKAN</strong></span>
      </div>
      <p>anak saya mengikuti kegiatan tersebut. Apabila mengizinkan, saya memahami bahwa:</p>
      <ol class="points">
        <li>Anak saya bertugas di bawah pengawasan penanggung jawab dari Visual Production.</li>
        <li>Waktu selesai kegiatan dapat berubah mengikuti jalannya acara.</li>
        <li>Anak saya wajib mematuhi arahan penanggung jawab dan tata tertib di lokasi kegiatan.</li>
      </ol>
      <p>Demikian surat pernyataan ini saya buat dengan sadar dan tanpa paksaan dari pihak mana pun.</p>
    </div>

    <div class="signs">
      <div class="sign">
        <p class="sign__label">&nbsp;<br>Mengetahui, Penanggung Jawab</p>
        <div class="sign__space"></div>
        <div class="sign__line">
          <p class="sign__name"><?= so_filled($tx['pic']) ? e($tx['pic']) : '&nbsp;' ?></p>
          <p class="sign__sub">Visual Production</p>
        </div>
      </div>
      <div class="sign">
        <p class="sign__label">……………………, …………………… <?= e(date('Y')) ?><br>Orang Tua / Wali</p>
        <div class="sign__space"></div>
        <div class="sign__line">
          <p class="sign__name">&nbsp;</p>
          <p class="sign__sub">Nama jelas &amp; tanda tangan</p>
        </div>
      </div>
    </div>
    <p class="page-no">Lembar 2 dari 2</p>
  </main>

<?php if ($autoPrint): ?>
  <script>
    window.addEventListener('load', function () {
      var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      ready.then(function () { setTimeout(function () { window.print(); }, 250); });
    });
  </script>
<?php endif; ?>
</body>
</html>
