<?php
/**
 * API Web Push — mendaftarkan HP / browser crew supaya notifikasi masuk walau HP terkunci (includes/webpush.php).
 *   GET                                   → { key }  kunci publik VAPID untuk pushManager.subscribe()
 *   POST {endpoint, keys: {p256dh, auth}} → simpan / pindahkan perangkat ke akun yang login
 *   POST {tes: true}                      → kirim notifikasi percobaan ke semua perangkat akun ini
 *   DELETE {endpoint}                     → lepas perangkat (dipanggil saat keluar)
 * Front-end: assets/js/notif.js · service worker: sw.js
 */
declare(strict_types=1);
define('API_REQUEST', true);
// Warning / deprecated PHP jangan ikut tercetak di depan JSON (iPhone lalu gagal membaca kunci) → ke log saja
ini_set('display_errors', '0');
ini_set('log_errors', '1');
ob_start();
define('MH_AREA', 'karyawan,magang');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/webpush.php';

$uid = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    if ($method === 'GET') json_response(['ok' => true, 'key' => push_vapid()['public']]);

    $in = read_json();
    // Laporan dari notif.js: HP gagal didaftarkan (mis. iPhone menolak subscribe) → dicatat di log Vercel untuk diagnosis
    if ($method === 'POST' && isset($in['gagal'])) {
        error_log('[push] subscribe gagal user ' . $uid . ': ' . mb_substr(preg_replace('/[\r\n]+/', ' ', (string)$in['gagal']), 0, 300)
            . ' | ' . mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 160));
        json_response(['ok' => true]);
    }
    if ($method === 'POST' && !empty($in['tes'])) {
        $h = push_kirim_user($uid, ['title' => 'Tes notifikasi ✓', 'body' => 'Notifikasi HP sudah aktif. Kamu tetap dapat kabar walau HP terkunci.',
            'url' => user_area($user) === 'magang' ? 'magang/beranda.php' : 'karyawan/beranda.php', 'tag' => 'mh-tes-' . time()]);
        json_response(['ok' => true] + $h);
    }

    $endpoint = trim((string)($in['endpoint'] ?? ''));
    if ($endpoint === '' || strlen($endpoint) > 1000 || !push_host_ok($endpoint)) json_error('Perangkat tidak dikenali.', 422);

    if ($method === 'POST') {
        $p256dh = (string)($in['keys']['p256dh'] ?? '');
        $auth = (string)($in['keys']['auth'] ?? '');
        if (strlen(b64u_dec($p256dh)) !== 65 || strlen(b64u_dec($auth)) < 16) json_error('Kunci perangkat tidak valid.', 422);
        // Satu perangkat = satu akun: HP yang dipakai login akun lain pindah ke akun tersebut
        db()->prepare("INSERT INTO push_langganan (user_id, endpoint, p256dh, auth, ua) VALUES (?, ?, ?, ?, ?)
                       ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, ua = EXCLUDED.ua")
            ->execute([$uid, $endpoint, $p256dh, $auth, mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200)]);
        json_response(['ok' => true]);
    }

    if ($method === 'DELETE') {
        db()->prepare('DELETE FROM push_langganan WHERE endpoint = ? AND user_id = ?')->execute([$endpoint, $uid]);
        json_response(['ok' => true]);
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[push] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
} catch (Throwable $e) {   // mis. openssl gagal membuat kunci → tetap JSON, penyebab ke log
    error_log('[push] ' . get_class($e) . ': ' . $e->getMessage());
    json_error('Notifikasi HP sedang bermasalah.', 500);
}
