<?php
/**
 * Beranda karyawan: sapaan, job berikutnya, angka bulan ini, job mendatang,
 * pendapatan 6 bulan, dan info dari Admin. Semua data milik user yang login.
 */
declare(strict_types=1);
define('MH_AREA', 'karyawan');
require __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/slip.php';
require_once __DIR__ . '/../includes/magang.php';   // jurnal harian
require __DIR__ . '/../includes/layout.php';

$me = karyawan_row((int)$user['id']);
$today = date('Y-m-d');
$now = periode_now();
[$monthFrom, $monthTo] = periode_bounds($now);

try {
    // Sumber sama dengan Jadwal Saya (jadwal_saya): Draft ikut, ditandai "Draft / belum pasti"
    $jobs = jadwal_saya($me['id'], true);
    $slipNow = slip_month($me, $now);   // semua slip bulan ini (dibayar + berjalan)
    $prevPeriode = periode_shift($now, -1);
    $prevSlips = slips_of($me['id'], $prevPeriode);
    // Status bulan lalu = slip yang belum dibayar bila ada, selain itu slip terakhir
    $slipPrev = slip_open_of($prevSlips) ?? ($prevSlips ? end($prevSlips) : null);
    $prevTotal = array_sum(array_map(fn($s) => (int)$s['sub_total'], $prevSlips));
    $history = slip_history($me['id'], periode_shift($now, -5), $now);
    $pesan = trim(setting('pesan_semangat'));
    $hariIni = server_now()['tanggal'];
    $jurnalBuka = jurnal_tutup_karyawan($hariIni) === null;   // mulai 1 Januari 2027, Rabu libur
    $jurnal = $jurnalBuka ? jurnal_get($me['id'], $hariIni) : null;

} catch (PDOException $e) {
    error_log('[beranda] ' . $e->getMessage());
    http_response_code(500);
    exit('Gagal mengakses database.');
}

$upcoming = array_values(array_filter($jobs, fn($j) => in_array($j['state'], ['hari_ini', 'mendatang'], true)));
$next = job_berikutnya($jobs);
$later = array_slice($upcoming, 1, 4);
$monthJobs = array_filter($jobs, fn($j) => $j['periode'] === $now);
$doneCount = count(array_filter($monthJobs, fn($j) => $j['state'] === 'selesai'));
$todoCount = count($monthJobs) - $doneCount;

// Grafik 6 bulan: total semua slip per bulan; bulan berjalan = estimasi
$bars = [];
for ($i = 5; $i >= 0; $i--) {
    $p = periode_shift($now, -$i);
    $v = $p === $now ? $slipNow['sub_total'] : ($history[$p]['sub_total'] ?? 0);
    $bars[] = ['p' => $p, 'v' => $v, 'est' => $p === $now];
}
$max = max(1, ...array_column($bars, 'v'));

function juta(int $n): string
{
    if ($n === 0) return '0';
    if ($n >= 1000000) return rtrim(rtrim(number_format($n / 1000000, 1, ',', '.'), '0'), ',') . ' jt';
    return number_format($n / 1000, 0, ',', '.') . ' rb';
}
function time_dot(?string $hm): string { return $hm ? str_replace(':', '.', $hm) : '—'; }

$natal = tema_natal($user);   // tema musiman per akun (includes/tema.php)

layout_start('Beranda', 'k-beranda');
?>
<header class="kb-hello fbu">
  <p class="kb-hello__date"><?= e(tgl_id($today)) ?></p>
  <h1 class="page-head__title"><?= e(($natal ? 'Selamat Natal' : sapaan((int)date('G'))) . ', ' . first_name($me['name'])) ?></h1>
  <?php if ($pesan !== ''): ?><p class="kb-hello__quote"><?= e($pesan) ?></p><?php endif; ?>
  <?php if ($natal): ?>
  <button type="button" class="nl-kado" id="nl-kado"><i class="ri-gift-2-line" aria-hidden="true"></i>Buka kado</button>
  <p class="nl-pesan" id="nl-pesan" tabindex="-1" hidden>Semoga Natalmu hangat dan penuh sukacita bersama keluarga. Salam dari Visual Production.</p>
  <?php endif; ?>
</header>

<!-- Check-in di lokasi event (hanya muncul di hari event) — assets/js/k-checkin.js · api/checkin.php -->
<section class="kc fbu" id="kc" aria-labelledby="kc-title" hidden></section>

<!-- Tugas post-pro (deadline dari Admin, dikawal sampai disetujui) — paling atas supaya tidak terlewat · assets/js/k-tugas.js -->
<section class="card fbu kt-card" id="kt-card" aria-labelledby="kt-title" hidden>
  <div class="card__head"><h2 class="card__title" id="kt-title">Tugas saya</h2><span class="card__sub" id="kt-sub"></span></div>
  <ul class="kt-list" id="kt-list"></ul>
</section>

<?php if ($jurnalBuka): ?>
<!-- Jurnal hari ini → sheet Admin (jurnal-harian.php) · assets/js/k-jurnal.js -->
<section class="card fbu kj" aria-labelledby="kj-title">
  <h2 class="card__title" id="kj-title">Jurnal hari ini</h2>
  <div id="kj-ada"<?= $jurnal ? '' : ' hidden' ?>>
    <ul class="kj-list" id="kj-list"><?php foreach ($jurnal['kegiatan'] ?? [] as $k): ?><li><?= e($k) ?></li><?php endforeach; ?></ul>
    <button class="btn btn--secondary" type="button" id="kj-ubah">Ubah</button>
  </div>
  <form class="kj-form" id="kj-form" novalidate autocomplete="off"<?= $jurnal ? ' hidden' : '' ?>>
    <div class="field">
      <label class="field__label" for="kj-keg"><?= $me['tipe'] === 'freelance' ? 'Kalau hari ini ada kerjaan, ngapain saja?' : 'Hari ini ngapain & bikin apa saja?' ?></label>
      <textarea class="input" id="kj-keg" name="kegiatan" rows="3" placeholder="Satu baris satu kegiatan, mis.&#10;Edit teaser wedding Rina&#10;Backup file live cam"><?= e(implode("\n", $jurnal['kegiatan'] ?? [])) ?></textarea>
    </div>
    <div class="kj-baris">
      <div class="field">
        <label class="field__label" for="kj-ket">Progres</label>
        <select class="input" id="kj-ket" name="keterangan"><?php foreach (JURNAL_KET as $key => $label): ?><option value="<?= $key ?>"<?= ($jurnal['keterangan'] ?? '') === $key ? ' selected' : '' ?>><?= e($label) ?></option><?php endforeach; ?></select>
      </div>
      <div class="field">
        <label class="field__label" for="kj-link">Link hasil <span class="dft-opsional">(opsional)</span></label>
        <input class="input" id="kj-link" name="links" inputmode="url" placeholder="https://drive.google.com/…" value="<?= e(implode(' ', array_column($jurnal['links'] ?? [], 'url'))) ?>">
      </div>
    </div>
    <div id="kj-error" hidden></div>
    <button class="btn btn--primary" type="submit" id="kj-save">Simpan jurnal</button>
  </form>
</section>
<?php endif; ?>

<div class="kb-top">
  <!-- Job berikutnya -->
  <section class="kb-next fbu" aria-labelledby="kb-next-title">
    <?php if ($next): ?>
      <div class="kb-next__head">
        <p class="kb-next__label" id="kb-next-title">Job berikutnya</p>
        <span class="badge kb-next__badge"><?= e(kw_countdown($next['date'], $today)) ?><?= $next['draft'] ? ' · Draft / belum pasti' : '' ?></span>
      </div>
      <h2 class="kb-next__event"><?= e($next['event']) ?></h2>
      <dl class="kb-next__facts">
        <div><dt>Tanggal</dt><dd><?= e(tgl_id($next['date'])) ?></dd></div>
        <div><dt>Lokasi</dt><dd><?= e($next['location'] ?: '—') ?></dd></div>
        <div><dt>Tugas</dt><dd><?= e($next['tugas'] ?: '—') ?></dd></div>
        <div><dt>Standby</dt><dd class="num"><?= e(time_dot($next['times']['standby'])) ?></dd></div>
        <div class="kb-fact--x"><dt>Acara mulai</dt><dd class="num"><?= e(time_dot($next['times']['running'])) ?></dd></div>
        <div class="kb-fact--x"><dt>Rekan tim</dt><dd><?= e($next['team'] ? implode(', ', array_column($next['team'], 'name')) : '—') ?></dd></div>
      </dl>
      <div class="kb-next__actions">
        <a class="btn btn--light" href="karyawan/jadwal?id=<?= $next['id'] ?>">Lihat detail job</a>
        <?php if ($next['maps_url']): ?>
        <a class="btn btn--ghost-dark" href="<?= e($next['maps_url']) ?>" target="_blank" rel="noopener">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
          Buka lokasi
        </a>
        <?php endif; ?>
      </div>
    <?php else: ?>
      <p class="kb-next__label" id="kb-next-title">Job berikutnya</p>
      <h2 class="kb-next__event">Belum ada job terjadwal</h2>
      <p class="kb-next__empty">Job baru akan muncul di sini setelah Admin mencantumkan Anda sebagai crew.</p>
      <div class="kb-next__actions"><a class="btn btn--light" href="karyawan/jadwal?tab=semua">Lihat semua jadwal</a></div>
    <?php endif; ?>
  </section>

  <!-- Angka -->
  <section class="kb-kpis" aria-label="Angka bulan ini">
    <article class="card kpi fbu">
      <p class="kpi__label">Job bulan ini</p>
      <p class="kpi__value num"><?= count($monthJobs) ?></p>
      <p class="kpi__sub num"><?= $doneCount ?> selesai · <?= $todoCount ?> mendatang</p>
    </article>
    <article class="card kpi fbu">
      <p class="kpi__label">Fee sejauh ini</p>
      <p class="kpi__value num"><?= e(rupiah($slipNow['total_fee'])) ?></p>
      <p class="kpi__sub num"><?= $slipNow['jumlah_pekerjaan'] ?> pekerjaan tercatat di slip</p>
    </article>
    <article class="card kpi kpi--dark fbu">
      <p class="kpi__label">Estimasi gaji bulan ini</p>
      <p class="kpi__value num"><?= e(rupiah($slipNow['sub_total'])) ?></p>
      <p class="kpi__sub"><?= $slipNow['tipe'] === 'freelance' ? 'dari fee per job' : e('fee + gaji pokok ' . rupiah($slipNow['gaji_pokok'])) ?></p>
    </article>
    <a class="card kpi kb-kpi-link fbu" href="karyawan/slip?periode=<?= e($prevPeriode) ?>">
      <p class="kpi__label">Slip <?= e(periode_label($prevPeriode)) ?></p>
      <p class="kpi__value"><?= e($slipPrev ? SLIP_STATUS[$slipPrev['status']] . (count($prevSlips) > 1 ? ' · ' . count($prevSlips) . ' slip' : '') : 'Belum ada') ?></p>
      <p class="kpi__sub num">
        <?php if ($slipPrev && $slipPrev['status'] === 'dibayar' && $slipPrev['tanggal_transfer']): ?>
          Ditransfer <?= e(tgl_id($slipPrev['tanggal_transfer'], false)) ?>
        <?php elseif ($slipPrev): ?>
          Total <?= e(rupiah($prevTotal)) ?>
        <?php else: ?>
          Tidak ada slip bulan lalu
        <?php endif; ?>
      </p>
    </a>
  </section>
</div>

<?php if ($me['tipe'] === 'freelance'): ?>
<a class="kb-guide fbu" href="karyawan/slip#panduan">
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5zM9 7.5h7M9 11h5"/></svg>
  <span><strong>Cara mengajukan pembayaran</strong><small>Langkah dari job selesai sampai honor ditransfer</small></span>
  <svg class="icon kb-guide__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
</a>
<?php endif; ?>


<div class="kb-row">
  <section class="card fbu kb-up<?= $later ? "" : " is-empty" ?>" aria-labelledby="kb-up-title">
    <div class="card__head" style="margin-bottom:0">
      <h2 class="card__title" id="kb-up-title">Job mendatang</h2>
      <a class="card__link" href="karyawan/jadwal">Lihat jadwal</a>
    </div>
    <?php if ($later): ?>
    <ul class="upc">
      <?php foreach ($later as $j): $ts = strtotime($j['date']); ?>
      <li>
        <a class="upc__item is-solid" href="karyawan/jadwal?id=<?= $j['id'] ?>">
          <span class="upc__date"><span><?= e(mb_substr(ID_BULAN[(int)date('n', $ts) - 1], 0, 3)) ?></span><strong class="num"><?= date('j', $ts) ?></strong></span>
          <span class="upc__txt">
            <strong><?= e($j['event']) ?></strong>
            <small><?= e(implode(' · ', array_filter([ID_HARI[(int)date('w', $ts)], $j['location'], $j['tugas'], $j['draft'] ? 'Draft / belum pasti' : null]))) ?></small>
          </span>
          <span class="badge"><?= e(kw_countdown($j['date'], $today)) ?></span>
        </a>
      </li>
      <?php endforeach; ?>
    </ul>
    <?php else: ?>
    <p class="upc__empty"><?= $next ? 'Tidak ada job lain setelah job berikutnya.' : 'Belum ada job mendatang.' ?></p>
    <?php endif; ?>
  </section>

  <section class="card fbu kb-chartcard" aria-labelledby="kb-chart-title">
    <div class="card__head">
      <h2 class="card__title" id="kb-chart-title">Pendapatan 6 bulan</h2>
      <span class="card__sub">Sub total slip</span>
    </div>
    <div class="kb-chart" role="img" aria-label="<?= e(implode('; ', array_map(fn($b) => periode_label($b['p']) . ' ' . rupiah($b['v']) . ($b['est'] ? ' (estimasi)' : ''), $bars))) ?>">
      <?php foreach ($bars as $b): ?>
      <div class="kb-chart__col<?= $b['est'] ? ' is-est' : '' ?>">
        <span class="kb-chart__val num"><?= e(juta($b['v'])) ?></span>
        <span class="kb-chart__track"><i class="kb-chart__bar" style="height:<?= $b['v'] ? max(3, round($b['v'] / $max * 100)) : 0 ?>%"></i></span>
        <span class="kb-chart__mon"><?= e(mb_substr(ID_BULAN[(int)substr($b['p'], 5) - 1], 0, 3)) ?></span>
      </div>
      <?php endforeach; ?>
    </div>
    <ul class="legend legend--row kb-chart__legend">
      <li><i class="legend__dot legend__dot--1"></i>Slip</li>
      <li><i class="legend__dot kb-legend-est"></i>Bulan ini (estimasi)</li>
    </ul>
  </section>
</div>
<?php layout_end(['k-tugas.js', 'k-checkin.js', 'k-jurnal.js']); ?>
