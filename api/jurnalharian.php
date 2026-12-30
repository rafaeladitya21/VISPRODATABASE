<?php
/**
 * API Jurnal Harian — ADMIN, hanya baca (halaman jurnal-harian.php)
 *   GET [?minggu=YYYY-MM-DD] → satu minggu (Sen–Min tanpa Rabu, mulai JURNAL_HARIAN_MULAI):
 *       {today, hari: [tanggal], prev, next, orang: [{id, name, tipe, ket}], kotak: {"uid|tanggal": {jurnal | status}}}
 *   status: izin / sakit (dari absen intern) · belum = in-house & intern yang belum mengisi (freelance tidak wajib tiap hari)
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/magang.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Metode tidak diizinkan.', 405);
try {
    $today = server_now()['tanggal'];
    $akhir = max($today, JURNAL_HARIAN_MULAI);
    $q = (string)($_GET['minggu'] ?? '');
    $d = preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $q, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $q : $akhir;
    $d = min(max($d, JURNAL_HARIAN_MULAI), $akhir);
    $sen = date('Y-m-d', strtotime('monday this week', strtotime($d)));
    $min = date('Y-m-d', strtotime($sen . ' +6 days'));
    $hari = workdays(max($sen, JURNAL_HARIAN_MULAI), $min);

    $st = db()->prepare("SELECT id, name, tipe, jabatan, divisi, magang_mulai, magang_selesai, created_at::date AS dibuat FROM users
                         WHERE role = 'karyawan' AND tipe <> 'guru'
                           AND ((aktif = 1 AND (tipe <> 'intern' OR (magang_mulai <= ? AND magang_selesai >= ?)))
                                OR EXISTS (SELECT 1 FROM jurnal j WHERE j.user_id = users.id AND j.tanggal BETWEEN ? AND ?))
                         ORDER BY CASE tipe WHEN 'inhouse' THEN 1 WHEN 'intern' THEN 2 ELSE 3 END, name");
    $st->execute([$min, $hari[0], $hari[0], $min]);
    $rows = $st->fetchAll();

    $kotak = [];
    foreach ($rows as $r) {
        if ($r['tipe'] === 'freelance') continue;
        foreach ($hari as $h) {
            $wajib = $r['tipe'] === 'intern' ? $h >= $r['magang_mulai'] && $h <= $r['magang_selesai'] : $h >= $r['dibuat'];
            if ($h <= $today && $wajib) $kotak[$r['id'] . '|' . $h] = ['status' => 'belum'];
        }
    }
    $st = db()->prepare("SELECT user_id, tanggal, status_hari FROM absensi WHERE tanggal BETWEEN ? AND ? AND status_hari IN ('izin', 'sakit')");
    $st->execute([$hari[0], $min]);
    foreach ($st as $a) $kotak[$a['user_id'] . '|' . $a['tanggal']] = ['status' => $a['status_hari']];
    $st = db()->prepare('SELECT * FROM jurnal WHERE tanggal BETWEEN ? AND ?');
    $st->execute([$hari[0], $min]);
    foreach ($st->fetchAll() as $j) $kotak[$j['user_id'] . '|' . $j['tanggal']] = ['jurnal' => jurnal_format($j, false)];

    json_response([
        'ok' => true, 'today' => $today, 'hari' => $hari,
        'prev' => $hari[0] > JURNAL_HARIAN_MULAI ? date('Y-m-d', strtotime($sen . ' -1 day')) : null,
        'next' => $min < $akhir ? date('Y-m-d', strtotime($min . ' +1 day')) : null,
        'orang' => array_map(fn($r) => ['id' => (int)$r['id'], 'name' => $r['name'], 'tipe' => $r['tipe'],
                                        'ket' => $r['tipe'] === 'intern' ? $r['divisi'] : $r['jabatan']], $rows),
        'kotak' => (object)$kotak,
    ]);
} catch (PDOException $e) {
    error_log('[jurnalharian] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
