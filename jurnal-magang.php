<?php
/** Jurnal Magang kini menjadi tab di halaman Intern (intern.php#jurnal). Alamat lama tetap berfungsi. */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
header('Location: intern.php#jurnal', true, 301);
exit;
