<?php
/** Absensi kini menjadi tab di halaman Intern (intern.php#absensi). Alamat lama tetap berfungsi. */
declare(strict_types=1);
require __DIR__ . '/includes/auth-check.php';
header('Location: intern.php#absensi', true, 301);
exit;
