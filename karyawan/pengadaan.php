<?php
/** Pengajuan Barang — karyawan: ajukan barang & pantau statusnya (hanya milik sendiri). API: api/pengadaan.php */
declare(strict_types=1);
define('MH_AREA', 'karyawan');
require __DIR__ . '/../includes/auth-check.php';
require __DIR__ . '/../includes/layout.php';

layout_start('Pengajuan Barang', 'k-pengadaan');
$pgdAdmin = false;
require __DIR__ . '/../includes/pengadaan-view.php';
layout_end(['pengadaan.js']);
