<?php
/** Mapping Sekolah dipindah ke Pengaturan → "Mapping Sekolah". URL lama (link & bookmark) diarahkan. */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
header('Location: ' . app_url('pengaturan.php?tab=mapping'), true, 302);
exit;
