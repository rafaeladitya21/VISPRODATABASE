<?php
/**
 * API Jurnal — ANAK MAGANG & KARYAWAN IN-HOUSE (hanya jurnal milik sendiri; user_id dari session)
 *   GET  [?page=N]                                   → jurnal hari ini + penanda minggu + riwayat (5 per halaman)
 *   POST {kegiatan[], keterangan, cerita, links[]}   → simpan jurnal HARI INI (tanggal server, sampai 23.59)
 *        in-house: hanya POST → {jurnal} (kartu di Beranda, assets/js/k-jurnal.js)
 * Rabu libur & mulai JURNAL_HARIAN_MULAI: lihat jurnal_tutup() di includes/magang.php.
 * Tanggal dari browser diabaikan: jurnal hari sebelumnya tidak bisa dibuat / diubah. Tidak ada hapus.
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'magang,karyawan');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/magang.php';

$karyawan = user_area($user) === 'karyawan';
$me = $karyawan ? null : intern_row((int)$user['id']);
if (!$me && !$karyawan) json_error('Akun magang tidak ditemukan.', 403);

function jurnal_state(array $me, int $page): array
{
    $today = server_now()['tanggal'];
    return [
        'ok' => true,
        'today' => $today, 'today_label' => tgl_id($today),
        'can_edit' => jurnal_tutup($me, $today) === null, 'tutup' => jurnal_tutup($me, $today),
        'jurnal' => jurnal_get($me['id'], $today),
        'week' => jurnal_week($me, $today),
        'riwayat' => jurnal_page($me['id'], $page),
    ];
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET' && $karyawan) json_error('Metode tidak diizinkan.', 405);
    if ($method === 'GET') json_response(jurnal_state($me, (int)($_GET['page'] ?? 1)));
    if ($method !== 'POST') json_error('Jurnal tidak bisa dihapus.', 403);

    $in = read_json();
    if (isset($in['tanggal']) && $in['tanggal'] !== server_now()['tanggal']) {
        json_error('Jurnal hari sebelumnya sudah tidak bisa diubah.', 403);
    }
    try {
        $today = server_now()['tanggal'];
        $j = jurnal_save_today((int)$user['id'], $in, $karyawan ? jurnal_tutup_karyawan((string)$user['tipe'], $today) : jurnal_tutup($me, $today));
    } catch (DomainException $e) {
        json_error($e->getMessage(), 422);
    }
    json_response($karyawan ? ['ok' => true, 'jurnal' => $j] : jurnal_state($me, 1));
} catch (PDOException $e) {
    error_log('[jurnal] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
