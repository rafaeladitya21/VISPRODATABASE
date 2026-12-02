<?php
/** Plotting Kamera Live Cam (lihat saja) untuk operator kamera — karyawan in-house & freelance. ?id=<transaksi> */
declare(strict_types=1);
define('MH_AREA', 'karyawan');
require __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/karyawan.php';
require __DIR__ . '/../includes/layout.php';
require __DIR__ . '/../includes/plot-view.php';

plot_page($user, 'k-jadwal', 'karyawan/jadwal');
