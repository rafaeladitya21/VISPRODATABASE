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
    <span>Titik lokasi <strong><?= e($k['nama']) ?></strong> belum diatur. <a class="notice__link" href="pengaturan.php#lokasi">Atur sekarang</a></span>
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

<!-- Dashboard dikosongkan 2026-12-19 (akan disusun ulang dari awal): tinggal Perlu perhatian (dipangkas) + Admin aktif -->
<div class="dash-focus">
  <section class="card fbu" aria-labelledby="pf-title">
    <div class="card__head" style="margin-bottom:0">
      <h2 class="card__title" id="pf-title">Perlu perhatian</h2>
      <span class="pf-date" id="pf-date"></span>
    </div>
    <ul class="pf-list" id="pf-list" aria-live="polite"><li class="upc__empty">Memuat…</li></ul>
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
<?php layout_end(['dashboard.js'], ['me' => ['id' => (int)$user['id']]]); ?>
