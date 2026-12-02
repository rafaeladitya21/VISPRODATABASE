<?php
/**
 * Uji KPI crew freelance otomatis (includes/kpi-freelance.php, includes/checkin.php).
 *   C:\xampp\php\php.exe tools\test-kpi-freelance.php        → rumus (tanpa database)
 *   C:\xampp\php\php.exe tools\test-kpi-freelance.php --db   → + check-in, nilai & ringkasan di database, selalu di-ROLLBACK
 * Catatan: --db menjalankan migrasi yang belum terpasang (30 crew_nilai, 31 crew_checkin) — sama seperti saat deploy.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/../includes/kpi-freelance.php';

$fails = 0;
function check(string $label, mixed $got, mixed $want): void
{
    global $fails;
    $ok = $got === $want;
    if (!$ok) $fails++;
    printf("%s %s%s\n", $ok ? '[OK]  ' : '[GAGAL]', $label, $ok ? '' : '  → dapat ' . var_export($got, true) . ', harus ' . var_export($want, true));
}

echo "Check-in\n";
check('Datang 06.55, standby 07.00 → 0 menit', checkin_telat('06:55', '07:00:00'), 0);
check('Datang 07.12 → telat 12', checkin_telat('07:12:40', '07:00'), 12);
check('Skor tepat 100', checkin_skor(0), 100);
check('Telat 15 → 80', checkin_skor(15), 80);
check('Telat 16 → 60', checkin_skor(16), 60);
check('Telat 45 → 30', checkin_skor(45), 30);
check('Telat 90 → 0', checkin_skor(90), 0);
check('Acuan standby didahulukan', checkin_acuan('07:00:00', '06:00:00'), ['standby', '07:00:00']);
check('Tanpa standby → load-in', checkin_acuan(null, '06:00:00'), ['load_in', '06:00:00']);
check('Tanpa jam → null', checkin_acuan(null, null), [null, null]);

echo "\nNilai datang per job\n";
$base = ['tanggal' => '2026-12-01', 'hari_ini' => '2026-12-10', 'tepat_waktu' => null, 'checkin' => false, 'telat' => null];
check('Check-in tepat → 100', kf_datang(['checkin' => true, 'telat' => 0] + $base), ['pct' => 100, 'sumber' => 'checkin']);
check('Check-in telat 20 → 60', kf_datang(['checkin' => true, 'telat' => 20] + $base)['pct'], 60);
check('Tidak check-in (event sudah lewat) → 0', kf_datang($base), ['pct' => 0, 'sumber' => 'tidak_checkin']);
check('Koreksi Admin 4 bintang menggantikan → 80', kf_datang(['tepat_waktu' => 4] + $base), ['pct' => 80, 'sumber' => 'admin']);
check('Event hari ini belum check-in → belum dihitung', kf_datang(['tanggal' => '2026-12-10'] + $base)['pct'], null);
check('Event sebelum fitur → tidak dihitung', kf_datang(['tanggal' => '2026-11-01'] + $base)['sumber'], 'sebelum_fitur');
check('Check-in tanpa jam standby → tidak dihitung', kf_datang(['checkin' => true] + $base)['pct'], null);

echo "\nRevisi\n";
check('0 revisi → 100', kf_revisi_skor(0), 100);
check('1 revisi → 75', kf_revisi_skor(1), 75);
check('5 revisi → 0', kf_revisi_skor(5), 0);

echo "\nSkor\n";
check('Bobot total 100', array_sum(KF_BOBOT), 100);
$jobs = [
    ['datang_pct' => 100, 'kualitas' => null, 'sikap' => null],
    ['datang_pct' => 60, 'kualitas' => null, 'sikap' => null],
    ['datang_pct' => null, 'kualitas' => null, 'sikap' => null],
];
$k = kf_komponen($jobs, ['tepat' => 3, 'basis' => 4], [0, 1]);
check('Datang rata-rata (100+60)/2 = 80', [$k['datang']['pct'], $k['datang']['n'], $k['datang']['tepat']], [80.0, 2, 1]);
check('Tugas 3/4 = 75', $k['tugas']['pct'], 75.0);
check('Revisi (100+75)/2 = 87,5', $k['revisi']['pct'], 87.5);
check('Tanpa bintang Admin → kualitas & sikap kosong', [$k['kualitas']['pct'], $k['sikap']['pct']], [null, null]);
// Otomatis saja: (80×30 + 75×25 + 87,5×15) / 70 = 79,82 → 79,8
check('Skor otomatis tanpa nilai Admin', kf_skor($k), 79.8);
check('Grade C', kf_grade(kf_skor($k)), 'C');
check('Keterangan datang', $k['datang']['ket'], '1 dari 2 job tepat waktu');

$k2 = kf_komponen([['datang_pct' => 100, 'kualitas' => 5, 'sikap' => 4]], ['tepat' => 1, 'basis' => 1], [0]);
// (100×30 + 100×25 + 100×15 + 100×20 + 80×10) / 100 = 98
check('Dengan bintang Admin', kf_skor($k2), 98.0);
check('Tanpa data sama sekali → null', kf_skor(kf_komponen([], [], [])), null);

echo "\nInput\n";
check('"4" → 4', kf_nilai_input('4'), 4);
check('kosong → null', kf_nilai_input(''), null);
check('6 ditolak', kf_nilai_input(6), false);
check('periode asing → 90', kf_hari('7'), 90);

if (in_array('--db', $argv, true)) {
    echo "\nDatabase (di-ROLLBACK)\n";
    $pdo = db();
    $row = $pdo->query("SELECT tc.user_id, t.id FROM transaction_crew tc JOIN transactions t ON t.id = tc.transaction_id
                        JOIN users u ON u.id = tc.user_id AND u.tipe = 'freelance'
                        WHERE t.status <> 'Batal' AND t.event_date IS NOT NULL ORDER BY t.event_date DESC LIMIT 1")->fetch();
    if (!$row) { echo "  (lewati: belum ada freelance yang tercatat sebagai crew)\n"; }
    else {
        $uid = (int)$row['user_id']; $tx = (int)$row['id'];
        $admin = (int)$pdo->query("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")->fetchColumn();
        $pdo->beginTransaction();
        try {
            // Jadikan job ini event hari ini, standby 1 jam lalu, titik venue di Malang
            $pdo->prepare("UPDATE transactions SET event_date = CURRENT_DATE, standby_time = (LOCALTIME(0) - INTERVAL '1 hour')::time,
                             load_in_time = NULL, event_lat = -7.9666, event_lng = 112.6326 WHERE id = ?")->execute([$tx]);
            $pdo->prepare('DELETE FROM crew_checkin WHERE user_id = ? AND transaction_id = ?')->execute([$uid, $tx]);
            $ada = array_filter(checkin_jobs_hari_ini($uid), fn($j) => $j['transaction_id'] === $tx);
            check('Job muncul di daftar check-in hari ini', count($ada), 1);
            try { checkin_catat($uid, $tx, -7.9, 112.6, 10); check('Jauh dari venue ditolak', false, true); }
            catch (AbsenLokasiException $e) { check('Jauh dari venue ditolak', $e->info['kode'], 'ditolak'); }
            try { checkin_catat($uid, $tx, -7.9666, 112.6326, 500); check('Akurasi rendah ditolak', false, true); }
            catch (AbsenLokasiException $e) { check('Akurasi rendah ditolak', $e->info['kode'], 'akurasi_rendah'); }
            $j = checkin_catat($uid, $tx, -7.9667, 112.6327, 15);
            check('Check-in di venue tersimpan, telat ±60 menit', ($j['checkin']['telat'] ?? -1) >= 59 && ($j['checkin']['telat'] ?? 99) <= 61, true);
            check('Check-in kedua tidak mengubah jam', checkin_catat($uid, $tx, -7.9667, 112.6327, 15)['checkin']['jam'], $j['checkin']['jam']);
            $d = kf_detail($uid, 30);
            $job = array_values(array_filter($d['jobs'], fn($x) => $x['transaction_id'] === $tx))[0] ?? null;
            check('KPI: job hari ini memakai check-in (telat 60 → 30)', [$job['datang_sumber'] ?? null, $job['datang_pct'] ?? null], ['checkin', 30]);
            kf_simpan($uid, $tx, ['kualitas' => 5, 'sikap' => null, 'tepat_waktu' => 5], '', $admin);
            $job = array_values(array_filter(kf_detail($uid, 30)['jobs'], fn($x) => $x['transaction_id'] === $tx))[0] ?? null;
            check('Koreksi Admin menggantikan nilai datang → 100', [$job['datang_sumber'] ?? null, $job['datang_pct'] ?? null], ['admin', 100]);
            check('Ringkasan memuat crew ini', array_key_exists($uid, kf_ringkasan(30)), true);
        } finally {
            $pdo->rollBack();
            echo "  (ROLLBACK — tidak ada data uji yang tersimpan)\n";
        }
    }
}

echo $fails ? "\n$fails pengujian GAGAL\n" : "\nSemua pengujian lulus\n";
exit($fails ? 1 : 0);
