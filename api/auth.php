<?php
/**
 * POST api/auth.php — login email & kata sandi: DIMATIKAN.
 * Percobaannya dicatat di Log Login (email saja, kata sandinya tidak disimpan).
 * Masuk sekarang hanya lewat Google (api/google.php): email Google harus sama dengan email akun.
 */
declare(strict_types=1);
require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/loginlog.php';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $in = json_decode((string)file_get_contents('php://input', false, null, 0, 4096), true);
    $email = is_array($in) ? ($in['email'] ?? '') : ($_POST['email'] ?? '');
    $email = is_string($email) ? mb_scrub(trim($email)) : '';
    $id = null;
    try {
        $st = db()->prepare('SELECT id FROM users WHERE lower(email) = ? LIMIT 1');
        $st->execute([mb_strtolower($email)]);
        $id = (int)$st->fetchColumn() ?: null;
    } catch (Throwable $e) {
        error_log('[auth] ' . $e->getMessage());
    }
    loginlog_catat($id, $email, 'jalur_sandi');
}

json_error('Masuk dengan email & kata sandi sudah dinonaktifkan. Gunakan tombol "Masuk dengan Google".', 410);
