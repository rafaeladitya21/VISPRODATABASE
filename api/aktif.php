<?php
/**
 * Waktu aktif Admin (includes/aktif.php) — ADMIN
 *   POST            → heartbeat dari assets/js/aktif.js; balas baris hari ini {detik, sesi, mulai, terakhir}
 *   GET             → semua Admin + waktu aktif hari ini (kartu Dashboard "Admin aktif hari ini")
 * Mode DEV_NO_LOGIN (login otomatis lokal) tidak dicatat: itu bukan Admin sungguhan yang sedang bekerja.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/aktif.php';

try {
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        if (dev_no_login()) json_response(['ok' => true, 'dicatat' => false]);
        json_response(['ok' => true, 'dicatat' => true] + aktif_ping((int)$user['id']));
    }
    if ($_SERVER['REQUEST_METHOD'] === 'GET') json_response(['ok' => true] + aktif_hari_ini());
    json_error('Metode tidak didukung.', 405);
} catch (PDOException $e) {
    error_log('[aktif] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
