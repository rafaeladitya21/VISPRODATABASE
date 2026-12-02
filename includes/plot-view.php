<?php
/**
 * Plotting Kamera Live Cam — LIHAT SAJA untuk crew (karyawan/plot & magang/plot, ?id=<transaksi>).
 * Hanya bisa dibuka operator kamera di plot itu: akun ini crew transaksinya (transaction_crew.user_id) DAN
 * namanya dipilih sebagai Operator salah satu kamera (plot_nama_saya / plot_cam_saya, includes/karyawan.php).
 * Tampilan sama dengan tab Plotting Kamera di Transaksi (assets/js/plot-kamera.js dengan data-readonly).
 */
declare(strict_types=1);

function plot_page(array $user, string $active, string $back): void
{
    $id = (int)($_GET['id'] ?? 0);
    try {
        $st = db()->prepare("SELECT t.id, t.invoice_no, t.event_name, t.event_date, t.location, t.plot_kamera
                             FROM transactions t
                             WHERE t.id = ? AND t.status <> 'Batal'
                               AND EXISTS (SELECT 1 FROM transaction_crew tc WHERE tc.transaction_id = t.id AND tc.user_id = ?)");
        $st->execute([$id, (int)$user['id']]);
        $tx = $st->fetch();
        $plot = $tx && $tx['plot_kamera'] !== null ? json_decode((string)$tx['plot_kamera'], true) : null;
        $mine = $plot ? plot_cam_saya($plot, plot_nama_saya((int)$user['id'], [$id])[$id] ?? []) : [];
    } catch (PDOException $e) {
        error_log('[plot-view] ' . $e->getMessage());
        http_response_code(500);
        exit('Gagal mengakses database.');
    }

    layout_start('Plotting Kamera', $active);
    if (!$mine) {
        http_response_code(404);
        ?>
<header class="page-head fbu"><div><h1 class="page-head__title">Plotting Kamera</h1></div></header>
<section class="card fbu"><p class="empty">Plotting kamera ini tidak tersedia untuk Anda — hanya operator kamera yang dipilih Admin yang bisa melihatnya.</p>
  <p><a class="btn btn--secondary" href="<?= e($back) ?>">Kembali ke Jadwal Saya</a></p></section>
<?php
        layout_end();
        return;
    }
    $event = trim((string)$tx['event_name']) !== '' ? $tx['event_name'] : $tx['invoice_no'];
    $tgl = $tx['event_date'] ? date('j', strtotime($tx['event_date'])) . ' ' . ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][(int)date('n', strtotime($tx['event_date'])) - 1] . ' ' . date('Y', strtotime($tx['event_date'])) : 'Tanggal belum ditentukan';
    ?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Plotting Kamera Live Cam</h1>
    <p class="page-head__sub"><?= e($event) ?> · <?= e($tgl) ?><?= $tx['location'] ? ' · ' . e($tx['location']) : '' ?></p>
  </div>
  <a class="btn btn--secondary" href="<?= e($back . '?id=' . $id) ?>">Kembali ke Jadwal</a>
</header>

<div class="pk-mine fbu" role="status">
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/></svg>
  <p>Anda bertugas sebagai operator <strong><?= e(implode(', ', $mine)) ?></strong>. Plot ini hanya bisa dilihat — perubahan diatur Admin.</p>
</div>

<section class="card plot-kamera fbu" id="plot-kamera" data-readonly data-me="<?= e(implode('|', $mine)) ?>">
  <div class="pk-head">
    <div>
      <h2 class="sec-title"><span class="sec-num">◎</span>Denah &amp; posisi kamera</h2>
      <p class="card__sub">Klik kamera untuk melihat detailnya.</p>
    </div>
    <div class="pk-tools"><span class="pk-count num" id="pk-count">0 kamera</span></div>
  </div>
  <div class="pk-body">
    <div class="pk-stagewrap">
    <div class="pk-canvas">
      <svg id="pk-svg" viewBox="0 0 1000 640" role="img" aria-label="Denah konser dengan posisi kamera">
        <defs id="pk-defs"></defs>
        <g id="pk-venue"></g>
        <g id="pk-cams"></g>
      </svg>
    </div>
    <div class="pk-legend" id="pk-legend" hidden></div>
    </div>
    <div class="pk-side">
      <aside class="pk-panel" id="pk-panel" aria-live="polite"></aside>
      <div class="pk-list" id="pk-list"></div>
    </div>
  </div>
</section>
<?php
    layout_end(['plot-kamera.js', 'plot-view.js'], ['plot' => $plot, 'mine' => $mine]);
}
