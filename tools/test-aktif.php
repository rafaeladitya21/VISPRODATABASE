<?php
/**
 * Uji waktu aktif Admin (includes/aktif.php).
 *   C:\xampp\php\php.exe tools\test-aktif.php          → aturan murni (tanpa database)
 *   C:\xampp\php\php.exe tools\test-aktif.php --db     → + uji heartbeat di database, selalu di-ROLLBACK
 * Catatan: --db menjalankan migrasi yang belum terpasang (mis. 28 admin_aktif) — sama seperti saat deploy.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/../includes/aktif.php';

$fails = 0;
function check(string $label, mixed $got, mixed $want): void
{
    global $fails;
    $ok = $got === $want;
    if (!$ok) $fails++;
    printf("%s %s%s\n", $ok ? '[OK]  ' : '[GAGAL]', $label, $ok ? '' : '  → dapat ' . var_export($got, true) . ', harus ' . var_export($want, true));
}

echo "Format durasi\n";
check('0 detik', aktif_durasi(0), '0 mnt 0 dtk');
check('59 detik', aktif_durasi(59), '0 mnt 59 dtk');
check('1 jam 2 menit 5 detik', aktif_durasi(3725), '1 jam 2 mnt 5 dtk');
check('Jeda sesi lebih besar dari interval ping', AKTIF_JEDA_DETIK > AKTIF_PING_DETIK * 2, true);

if (in_array('--db', $argv, true)) {
    echo "\nHeartbeat (database, di-ROLLBACK)\n";
    $pdo = db();
    $uid = AKTIF_KARTU_IDS[0];   // admin yang tampil di kartu Dashboard
    $pdo->beginTransaction();
    try {
        // Dalam satu transaksi LOCALTIMESTAMP tetap → jarak antar-ping disimulasikan dengan memundurkan 'terakhir'
        $pdo->prepare('DELETE FROM admin_aktif WHERE user_id = ? AND tanggal = CURRENT_DATE')->execute([$uid]);
        $lalu7 = aktif_total(7)[$uid] ?? 0;   // riwayat 6 hari sebelumnya (akun aktif sungguhan punya riwayat)
        $a = aktif_ping($uid);
        check('Ping pertama hari ini → 0 detik, 1 sesi', [$a['detik'], $a['sesi']], [0, 1]);
        $mundur = $pdo->prepare("UPDATE admin_aktif SET terakhir = terakhir - make_interval(secs => ?) WHERE user_id = ? AND tanggal = CURRENT_DATE");
        $mundur->execute([30, $uid]);
        $a = aktif_ping($uid);
        check('Ping 30 dtk kemudian → +30 detik', [$a['detik'], $a['sesi']], [30, 1]);
        $mundur->execute([75, $uid]);
        check('Jeda 75 dtk (batas) masih dihitung', aktif_ping($uid)['detik'], 105);
        $mundur->execute([600, $uid]);
        $a = aktif_ping($uid);
        check('Jeda 10 menit (diam / tab ditutup) → tidak ditambah, sesi baru', [$a['detik'], $a['sesi']], [105, 2]);
        check('Ping beruntun tanpa jeda (tab lain) → tidak dobel', aktif_ping($uid)['detik'], 105);
        $h = aktif_hari_ini();
        $me = array_values(array_filter($h['items'], fn($i) => $i['id'] === $uid))[0] ?? null;
        check('Dashboard: Admin ini online dengan 105 detik', [$me['online'] ?? null, $me['detik'] ?? null], [true, 105]);
        check('Log: baris hari ini tercatat', (int)(aktif_log($uid, 1)[0]['detik'] ?? -1), 105);
        check('Total 7 hari', (aktif_total(7)[$uid] ?? 0) - $lalu7, 105);
    } finally {
        $pdo->rollBack();
        echo "  (ROLLBACK — tidak ada data uji yang tersimpan)\n";
    }
}

echo $fails ? "\n$fails pengujian GAGAL\n" : "\nSemua pengujian lulus\n";
exit($fails ? 1 : 0);
