<?php
/**
 * Halaman lama "Tugas & Deadline" — kini tab di halaman Jadwal. Link / bookmark lama dialihkan ke
 * jadwal.php?tab=tugas (parameter lain ikut). Isi: includes/jadwal-tab-tugas.php.
 */
declare(strict_types=1);
$q = $_GET;
unset($q['__route']);
header('Location: jadwal.php?' . http_build_query(['tab' => 'tugas'] + $q), true, 301);
exit;
