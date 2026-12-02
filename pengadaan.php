<?php
/** Pengadaan Barang — Admin: semua pengajuan, setujui / tolak / dibeli / diterima (→ Inventaris). Logika: includes/pengadaan.php */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
require __DIR__ . '/includes/layout.php';

layout_start('Pengadaan Barang', 'pengadaan');
$pgdAdmin = true;
require __DIR__ . '/includes/pengadaan-view.php';
layout_end(['pengadaan.js']);
