<?php
/** Plotting Kamera Live Cam (lihat saja) untuk operator kamera — anak magang. ?id=<transaksi> */
declare(strict_types=1);
define('MH_AREA', 'magang');
require __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/karyawan.php';
require __DIR__ . '/../includes/layout.php';
require __DIR__ . '/../includes/plot-view.php';

plot_page($user, 'm-jadwal', 'magang/jadwal');
