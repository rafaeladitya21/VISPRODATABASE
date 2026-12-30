<?php
/**
 * Beranda & Absen — anak magang. Absen masuk/pulang lewat api/absen.php (jam server + lokasi GPS
 * yang dicek server terhadap kantor terdekat; intern tidak memilih kantor).
 * Semua data milik user yang login.
 */
declare(strict_types=1);
define('MH_AREA', 'magang');
require __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/magang.php';
require __DIR__ . '/../includes/layout.php';

$me = intern_row((int)$user['id']);
try {
    $now = server_now();
    $today = $now['tanggal'];
    $absen = absen_map($me['id'], $today, $today)[$today] ?? null;
    $blocked = absen_blocked($me, $today);
    $sum = magang_summary($me, $today);
    $riwayatAll = $me['mulai'] ? absen_rows($me, $me['mulai'], $today, $today) : [];
    $jurnalToday = jurnal_get($me['id'], $today);
    $rencana = rencana_saya($me['id'], $today);   // Planning dari Admin (intern.php#rencana)
    $radius = radius_intern();
    $nextJob = job_berikutnya(jadwal_saya($me['id'], false));   // sumber sama dengan Jadwal Saya
    $pesan = trim(setting('pesan_semangat_intern')) ?: trim(setting('pesan_semangat'));
} catch (PDOException $e) {
    error_log('[magang/beranda] ' . $e->getMessage());
    http_response_code(500);
    exit('Gagal mengakses database.');
}

$masuk = $absen['jam_masuk'] ?? null;
$pulang = $absen['jam_pulang'] ?? null;
$ditandai = $absen && $masuk === null;   // izin / sakit / alpa oleh Admin
[$badge, $badgeCls] = match (true) {
    $ditandai => [$absen['status_label'], 'badge--light'],
    $pulang !== null => ['Selesai hari ini', 'badge--light'],
    $masuk !== null => ['Sedang bekerja', 'badge--light is-live'],
    default => ['Belum absen', 'badge--ghost'],
};
$dot = fn(?string $hm) => $hm ? str_replace(':', '.', $hm) : '—';
$p = $sum['progress'];
$R = 52; $C = 2 * M_PI * $R;   // lingkaran progres

/** "Di Kantor 1 · 40 m" + badge Lokasi sesuai (kotak absen) */
function loc_line(?array $l): string
{
    if (!$l) return '';
    return '<span class="mg-loc">' . MH_PIN . ' Di ' . e($l['nama']) . ' · ' . e($l['jarak_label'])
        . ' <span class="badge badge--light mg-loc__ok">Lokasi sesuai</span></span>';
}

/** Riwayat absen untuk MH.absenHistory (daftar di m-beranda.js) */
function riwayat_js(array $r): array
{
    return ['tanggal' => $r['tanggal'], 'jam_masuk' => $r['jam_masuk'], 'jam_pulang' => $r['jam_pulang'],
            'status_hari' => $r['status_hari'], 'status_label' => $r['status_label'], 'dikoreksi' => $r['dikoreksi'],
            'lokasi_masuk' => $r['masuk_lokasi']['nama'] ?? null, 'lokasi_pulang' => $r['pulang_lokasi']['nama'] ?? null];
}

layout_start('Beranda & Absen', 'm-beranda');
?>
<header class="kb-hello fbu">
  <p class="kb-hello__date"><?= e(tgl_id($today)) ?></p>
  <h1 class="page-head__title"><?= e(sapaan((int)substr($now['jam'], 0, 2)) . ', ' . first_name($me['name'])) ?></h1>
  <?php if ($pesan !== ''): ?><p class="kb-hello__quote"><?= e($pesan) ?></p><?php endif; ?>
</header>

<div class="mg-top">
  <!-- Absen hari ini -->
  <section class="kb-next mg-absen fbu" aria-labelledby="mg-absen-title">
    <div class="kb-next__head">
      <p class="kb-next__label" id="mg-absen-title">Absen hari ini</p>
      <span class="badge mg-badge <?= $badgeCls ?>"><?= e($badge) ?></span>
    </div>
    <p class="mg-clock num" id="mg-clock" aria-live="off" data-epoch="<?= $now['epoch'] ?>"><?= e($now['jam']) ?></p>
    <p class="mg-hours">Jam kerja <?= e($dot($me['jam_masuk'])) ?> – <?= e($dot($me['jam_pulang'])) ?> WIB</p>

    <?php if ($blocked && !$absen): ?>
      <p class="mg-blocked"><?= e($blocked) ?></p>
    <?php endif; ?>

    <div class="mg-boxes">
      <div class="mg-box<?= $masuk ? ' is-locked' : '' ?>">
        <span class="mg-box__label">Masuk</span>
        <?php if ($masuk): ?>
          <?= loc_line($absen['masuk_lokasi']) ?>
          <strong class="mg-box__time num"><?= e($dot($masuk)) ?></strong>
          <span class="mg-box__meta"><?= MH_LOCK ?> Terkunci · <b><?= e(ABSEN_MASUK[$absen['status_masuk']] ?? '') ?></b></span>
        <?php elseif ($ditandai): ?>
          <strong class="mg-box__time"><?= e($absen['status_label']) ?></strong>
          <span class="mg-box__meta"><?= MH_LOCK ?> Ditandai Admin</span>
        <?php else: ?>
          <button class="btn btn--light mg-btn" type="button" data-absen="masuk"<?= $blocked ? ' disabled' : '' ?>>
            <span class="spinner spinner--dark btn__spinner" aria-hidden="true"></span><span data-label>Absen masuk sekarang</span>
          </button>
        <?php endif; ?>
      </div>
      <div class="mg-box<?= $pulang ? ' is-locked' : '' ?>">
        <span class="mg-box__label">Pulang</span>
        <?php if ($pulang): ?>
          <?= loc_line($absen['pulang_lokasi']) ?>
          <strong class="mg-box__time num"><?= e($dot($pulang)) ?></strong>
          <span class="mg-box__meta"><?= MH_LOCK ?> Terkunci · <b><?= e(ABSEN_PULANG[$absen['status_pulang']] ?? '') ?></b></span>
        <?php elseif ($ditandai): ?>
          <strong class="mg-box__time">—</strong>
          <span class="mg-box__meta"><?= MH_LOCK ?> Ditandai Admin</span>
        <?php else: ?>
          <button class="btn btn--ghost-dark mg-btn" type="button" data-absen="pulang"<?= !$masuk || $blocked ? ' disabled' : '' ?>
                  <?= !$masuk ? 'title="Absen masuk dulu"' : '' ?>>
            <span class="spinner btn__spinner" aria-hidden="true"></span><span data-label>Absen pulang</span>
          </button>
        <?php endif; ?>
      </div>
    </div>
    <div id="mg-absen-error" aria-live="polite" hidden></div>
    <p class="mg-note">Absen hanya bisa dilakukan di kantor (radius <?= $radius ?> m) — atau di lokasi event pada hari kamu bertugas, bila Admin sudah mengisi titiknya — lokasi diambil saat kamu menekan tombol, jam dari server, dan tidak bisa diubah. Salah absen atau izin? Hubungi Admin.</p>
  </section>

  <!-- Perjalanan magang -->
  <section class="card mg-trip fbu" aria-labelledby="mg-trip-title">
    <h2 class="card__title" id="mg-trip-title">Perjalanan magangmu</h2>
    <div class="mg-ring">
      <svg viewBox="0 0 120 120" class="mg-ring__svg" role="img" aria-label="<?= $p['persen'] ?> persen periode magang">
        <circle cx="60" cy="60" r="<?= $R ?>" class="mg-ring__track"/>
        <circle cx="60" cy="60" r="<?= $R ?>" class="mg-ring__bar"
                stroke-dasharray="<?= round($C, 2) ?>" stroke-dashoffset="<?= round($C * (1 - $p['persen'] / 100), 2) ?>"/>
      </svg>
      <div class="mg-ring__txt"><strong class="num"><?= $p['persen'] ?>%</strong></div>
      <div class="mg-ring__info">
        <?php if ($p['status'] === 'belum'): ?>
          <p class="mg-ring__big">Belum dimulai</p>
          <p class="card__sub">Mulai <?= e($me['mulai'] ? tgl_id($me['mulai'], false) : '—') ?></p>
        <?php else: ?>
          <p class="mg-ring__big num">Hari ke-<?= $p['hari_ke'] ?> dari <?= $p['total'] ?></p>
          <p class="card__sub"><?= $p['status'] === 'selesai' ? 'Periode magang selesai' : 'Tinggal ' . $p['sisa'] . ' hari lagi' ?></p>
        <?php endif; ?>
        <p class="card__sub"><?= e(($me['mulai'] ? tgl_id($me['mulai'], false) : '—') . ' – ' . ($me['selesai'] ? tgl_id($me['selesai'], false) : '—')) ?></p>
      </div>
    </div>
    <div class="mg-stats">
      <div><strong class="num"><?= $sum['hadir_bulan'] ?></strong><span>Hari hadir bulan ini</span></div>
      <div><strong class="num"><?= $sum['jurnal_total'] ?></strong><span>Jurnal terkumpul</span></div>
      <div><strong class="num"><?= $sum['streak'] ?></strong><span>Hari beruntun</span></div>
    </div>
  </section>
</div>

<?php if ($rencana['hari_ini'] || $rencana['telat'] || $rencana['berikut']): $ri = $rencana['hari_ini']; ?>
<!-- Planning: tugas hari ini (api/rencanamagang.php · m-beranda.js) -->
<section class="card fbu rc-hari" aria-labelledby="rc-hari-title">
  <p class="card__sub">Tugas hari ini<?= $rencana['fokus'] ? ' · Fokusmu: ' . e($rencana['fokus']) : '' ?></p>
  <h2 class="card__title" id="rc-hari-title"><?= $ri ? e($ri['judul']) : 'Hari ini nggak ada tugas' ?></h2>
  <?php if ($ri): ?>
  <?php if ($ri['penjelasan'] !== ''): ?><p class="rc-penjelasan"><?= e($ri['penjelasan']) ?></p><?php endif; ?>
  <label class="check"><input type="checkbox" data-rencana="<?= (int)$ri['id'] ?>"<?= $ri['selesai_at'] ? ' checked' : '' ?>><span>Sudah selesai</span></label>
  <p class="card__sub">Centang di hari yang sama, kalau lewat dihitung telat. Sebelum pulang isi jurnal dan masukin link hasilnya.</p>
  <?php endif; ?>
  <?php if ($rencana['telat']): ?>
  <details class="rc-lain"><summary><?= count($rencana['telat']) ?> tugas sebelumnya belum selesai</summary>
    <?php foreach ($rencana['telat'] as $t): ?><label class="check"><input type="checkbox" data-rencana="<?= (int)$t['id'] ?>"><span><?= e(tgl_id($t['tanggal'], false) . ' · ' . $t['judul']) ?></span></label><?php endforeach; ?>
  </details>
  <?php endif; ?>
  <?php if ($rencana['berikut'] || $rencana['minggu']): ?>
  <details class="rc-lain"><summary>Minggu ini dan berikutnya</summary>
    <?php if ($rencana['minggu']): ?><p class="rc-penjelasan"><strong><?= e($rencana['minggu']['judul']) ?>.</strong> <?= e($rencana['minggu']['penjelasan']) ?></p><?php endif; ?>
    <ul><?php foreach ($rencana['berikut'] as $b): ?><li><strong><?= e(tgl_id($b['tanggal'])) ?></strong> · <?= e($b['judul']) ?></li><?php endforeach; ?></ul>
  </details>
  <?php endif; ?>
</section>
<?php endif; ?>

<?php if ($nextJob): ?>
<!-- Job berikutnya (dari Jadwal Saya; tanpa info honor). Disembunyikan bila tidak ada. -->
<section class="card fbu kt-card" id="kt-card" aria-labelledby="kt-title" hidden>
  <div class="card__head"><h2 class="card__title" id="kt-title">Tugas saya</h2><span class="card__sub" id="kt-sub"></span></div>
  <ul class="kt-list" id="kt-list"></ul>
</section>

<section class="card mg-job fbu" aria-labelledby="mg-job-title">
  <div class="mg-job__head">
    <p class="card__title" id="mg-job-title" style="margin:0">Job berikutnya</p>
    <span class="kj-item__badges">
      <?php if ($nextJob['draft']): ?><span class="badge badge--draft">Draft / belum pasti</span><?php endif; ?>
      <span class="badge<?= $nextJob['state'] === 'hari_ini' ? ' badge--solid' : '' ?>"><?= e(kw_countdown($nextJob['date'], $today)) ?></span>
    </span>
  </div>
  <h2 class="mg-job__event"><?= e($nextJob['event']) ?></h2>
  <dl class="mg-job__facts">
    <div><dt>Tanggal</dt><dd><?= e(tgl_id($nextJob['date'])) ?></dd></div>
    <div><dt>Role</dt><dd><?= e($nextJob['tugas'] ?: '—') ?></dd></div>
    <div><dt>Jam standby</dt><dd class="num"><?= e($dot($nextJob['times']['standby'])) ?></dd></div>
    <div><dt>Lokasi</dt><dd><?= e($nextJob['location'] ?: '—') ?></dd></div>
  </dl>
  <div><a class="btn btn--secondary" href="magang/jadwal?id=<?= $nextJob['id'] ?>">Lihat detail job</a></div>
</section>
<?php endif; ?>


<div class="mg-row">
  <!-- Riwayat absen -->
  <section class="card card--flush fbu" aria-labelledby="mg-hist-title">
    <div class="card__head card__head--pad">
      <div>
        <h2 class="card__title" id="mg-hist-title">Riwayat absen</h2>
        <p class="card__sub"><?= MH_LOCK ?> Hanya Admin yang bisa mengubah</p>
      </div>
    </div>
    <div class="ah-wrap" id="mg-hist"><p class="upc__empty" style="margin:0">Memuat…</p></div>
  </section>

  <div class="mg-side">
  <!-- Checklist -->
  <section class="card fbu" aria-labelledby="mg-todo-title">
    <h2 class="card__title" id="mg-todo-title">Jangan lupa hari ini</h2>
    <ul class="mg-todo">
      <li class="<?= $masuk || $ditandai ? 'is-done' : '' ?>"><i aria-hidden="true"></i>Absen masuk</li>
      <li class="<?= $jurnalToday ? 'is-done' : '' ?>"><i aria-hidden="true"></i>Isi jurnal harian</li>
      <li class="<?= $pulang || $ditandai ? 'is-done' : '' ?>"><i aria-hidden="true"></i>Absen pulang</li>
    </ul>
    <a class="btn btn--primary btn--block" href="magang/jurnal"><?= $jurnalToday ? 'Lihat jurnal hari ini' : 'Isi jurnal hari ini' ?></a>
  </section>

  </div>
</div>
<dialog class="modal" id="mg-consent" aria-labelledby="mg-consent-title">
  <div class="window__bar">
    <span class="window__dots" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="window__name">Lokasi untuk absen</span>
  </div>
  <div class="window__body adm-form">
    <h2 class="modal__title" id="mg-consent-title"><?= MH_PIN ?> Absen memakai lokasimu</h2>
    <p class="card__sub"><strong>Lokasi hanya diambil saat kamu menekan tombol absen, tidak dilacak terus-menerus.</strong></p>
    <p class="card__sub">Server mengecek jarakmu ke kantor terdekat. Absen hanya sah dalam radius <?= $radius ?> m dari kantor.
      Saat browser meminta izin lokasi, pilih <strong>Izinkan</strong>.</p>
    <div id="mg-consent-error" hidden></div>
    <div class="modal__actions">
      <button class="btn btn--secondary" type="button" data-close>Nanti</button>
      <button class="btn btn--primary" type="button" id="mg-consent-ok"><span class="spinner btn__spinner" aria-hidden="true"></span><span>Saya mengerti</span></button>
    </div>
  </div>
</dialog>
<?php layout_end(['m-beranda.js', 'k-tugas.js'], ['perlu_setuju' => $me['setuju_lokasi_at'] === null, 'riwayat' => array_map('riwayat_js', $riwayatAll)]); ?>
