<?php
/**
 * Halaman lama "Timeline Crew" — kini tab di halaman Jadwal. Link / bookmark lama dialihkan ke
 * jadwal.php?tab=timeline (from / days ikut). Isi: includes/jadwal-tab-timeline.php.
 */
declare(strict_types=1);
$q = $_GET;
unset($q['__route']);
header('Location: jadwal.php?' . http_build_query(['tab' => 'timeline'] + $q), true, 301);
exit;
