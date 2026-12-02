<?php
/**
 * API Check-in crew di lokasi event — KARYAWAN (hanya milik sendiri; includes/checkin.php)
 *   GET                                         → {items: job hari ini + status check-in}
 *   POST {transaction_id, lat, lng, akurasi}    → check-in dengan JAM SERVER (lokasi dicek di server)
 * Body tidak boleh membawa jam. Penolakan lokasi → 422 {ok:false, message, lokasi:{kode, …}}
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'karyawan');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/checkin.php';

$uid = (int)$user['id'];
try {
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') json_response(['ok' => true, 'items' => checkin_jobs_hari_ini($uid), 'radius' => CHECKIN_RADIUS_M]);
    if ($method !== 'POST') json_error('Check-in tidak bisa diubah atau dihapus. Hubungi Admin.', 403);

    $in = read_json();
    foreach (['jam', 'waktu', 'telat_menit', 'tanggal'] as $k) {
        if (array_key_exists($k, $in)) json_error('Jam check-in diambil dari server dan tidak bisa dikirim.', 403);
    }
    try {
        $job = checkin_catat($uid, (int)($in['transaction_id'] ?? 0), $in['lat'] ?? null, $in['lng'] ?? null, $in['akurasi'] ?? null);
    } catch (AbsenLokasiException $e) {
        json_response(['ok' => false, 'message' => $e->getMessage(), 'lokasi' => $e->info], 422);
    } catch (DomainException $e) {
        json_error($e->getMessage(), 409);
    }
    json_response(['ok' => true, 'job' => $job, 'items' => checkin_jobs_hari_ini($uid)]);
} catch (PDOException $e) {
    error_log('[checkin] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
