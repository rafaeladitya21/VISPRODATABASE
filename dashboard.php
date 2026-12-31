<?php
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';
require_once __DIR__ . '/includes/lokasi.php';

// Banner: kantor aktif yang titik lokasinya belum diatur (anak magang belum bisa absen di sana)
try { $lokasiKosong = lokasi_belum_diatur(); } catch (PDOException $e) { $lokasiKosong = []; }

layout_start('Dashboard', 'ringkasan');
?>
<?php foreach ($lokasiKosong as $k): ?>
  <div class="notice fbu" role="status">
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
    <span>Titik lokasi <strong><?= e($k['nama']) ?></strong> belum diatur. <a class="notice__link" href="pengaturan.php?tab=lokasi">Atur sekarang</a></span>
  </div>
<?php endforeach; ?>
<header class="page-head fbu">
  <div>
    <h1 class="page-head__title">Dashboard</h1>
  </div>
  <div class="page-head__actions">
    <a class="btn btn--primary" href="transaksi.php?new=1">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      Event Baru
    </a>
  </div>
</header>

<div id="dash-error" hidden></div>

<!-- Dashboard = "hari ini saya harus ngapain" (data: api/dashboard.php, sekali muat). Angka & grafik lengkap ada di Laporan. -->
<!-- Keuangan: kartu sama dengan Laporan (Runway kas · Saldo Kas · Uang Masuk · Uang Keluar, data api/kas.php).
     Nominal disembunyikan setiap halaman dibuka; tombol mata di samping Saldo Kas (ala m-banking) untuk menampilkan (khusus Dashboard). -->
<?php if (fitur_on($user, 'laporan')): ?>
<section class="dg-uang fbu" aria-labelledby="dg-title">
  <div class="dg-uang__head">
    <h2 class="card__title" id="dg-title">Keuangan</h2>
    <a class="card__link" href="laporan.php">Lihat laporan</a>
  </div>
  <div class="lk-top">
    <section class="kpis kpis--3" id="dg-kpis" aria-label="Ringkasan keuangan"></section>
    <section class="card lk-rw" id="dg-rw" aria-label="Runway kas"></section>
  </div>
</section>
<?php endif; ?>

<!-- Baris 1: Agenda hari ini & besok + Admin aktif (sama lebar, tinggi mengikuti isi) -->
<div class="dash-focus dash-focus--even dash-focus--top">
  <section class="card fbu" aria-labelledby="ag-title">
    <div class="card__head" style="margin-bottom:0">
      <h2 class="card__title" id="ag-title">Agenda hari ini &amp; besok</h2>
      <a class="card__link" href="jadwal.php">Lihat jadwal</a>
    </div>
    <div class="ag" id="ag-list" aria-live="polite"><p class="upc__empty">Memuat…</p></div>
  </section>
  <!-- Waktu aktif Admin hari ini (api/aktif.php; heartbeat assets/js/aktif.js) — log lengkap di Pengaturan → Log Aktif Admin -->
  <section class="card fbu" aria-labelledby="aa-title">
    <div class="card__head" style="margin-bottom:0">
      <h2 class="card__title" id="aa-title">Admin aktif hari ini</h2>
      <a class="card__link" href="pengaturan.php?tab=log-aktif">Log</a>
    </div>
    <ul class="mh-list" id="aa-list"><li class="upc__empty">Memuat…</li></ul>
    <!-- Timer waktu aktif Admin yang sedang login (titik merah berkedip = sedang dihitung) -->
    <div class="aa-timer" id="aa-timer" hidden>
      <span class="aa-timer__rec" aria-hidden="true"></span>
      <span class="aa-timer__lbl" id="aa-timer-lbl">Waktu aktif Anda hari ini</span>
      <strong class="aa-timer__val num" id="aa-timer-val" role="timer" aria-live="off">00:00:00</strong>
    </div>
  </section>
</div>

<!-- Baris 2: kiri = Perlu perhatian + Menunggu persetujuan (bertumpuk); kanan = KPI anak magang (tanpa fitur Intern:
     Perlu perhatian & Menunggu persetujuan berdampingan seperti semula). Semua terlihat tanpa menggulir jauh. -->
<?php // Kartu KPI hanya ada selama ada akun anak magang yang aktif (batch selesai & nonaktif → hilang)
$kpiMagang = fitur_on($user, 'intern')
    && (bool)db()->query("SELECT EXISTS (SELECT 1 FROM users WHERE role = 'karyawan' AND tipe = 'intern' AND aktif = 1)")->fetchColumn(); ?>
<div class="dash-focus dash-focus--even">
  <?php if ($kpiMagang): ?><div class="dash-stack"><?php endif; ?>
  <section class="card fbu" aria-labelledby="pf-title">
    <div class="card__head" style="margin-bottom:0">
      <h2 class="card__title" id="pf-title">Perlu perhatian</h2>
      <span class="pf-date" id="pf-date"></span>
    </div>
    <ul class="pf-list" id="pf-list" aria-live="polite"><li class="upc__empty">Memuat…</li></ul>
  </section>
  <section class="card fbu" aria-labelledby="ap-title">
    <div class="card__head" style="margin-bottom:0">
      <h2 class="card__title" id="ap-title">Menunggu persetujuan</h2>
    </div>
    <ul class="pf-list" id="ap-list" aria-live="polite"><li class="upc__empty">Memuat…</li></ul>
  </section>
  <?php if ($kpiMagang): ?></div>
  <!-- KPI anak magang per bulan (api/dashboard.php?kpi_magang=YYYY-MM; dashboard.js renderKpiMagang).
       Skor = 40% kehadiran + 30% tepat waktu + 30% jurnal; rincian harian & grafik ada di Intern → Absensi. -->
  <section class="card km fbu" aria-labelledby="km-title">
    <div class="card__head km__head">
      <div>
        <h2 class="card__title" id="km-title">KPI anak magang</h2>
        <p class="km__rata" id="km-rata" aria-live="polite"></p>
      </div>
      <div class="km__tools">
        <label class="year-select"><span class="sr-only">Bulan KPI</span><input class="input" type="month" id="km-bulan"></label>
        <a class="card__link" href="intern.php#absensi">Absensi</a>
      </div>
    </div>
    <div class="km__body" id="km-body" aria-live="polite"><p class="upc__empty">Memuat…</p></div>
    <p class="km__note">Skor = 40% kehadiran + 30% tepat waktu + 30% jurnal pada hari wajib masuk (izin &amp; sakit tidak wajib).</p>
  </section>
  <?php endif; ?>
</div>

<?php layout_end(['dashboard.js'], ['me' => ['id' => (int)$user['id']]]); ?>
