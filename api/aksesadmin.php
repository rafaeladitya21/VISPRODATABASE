<?php
/**
 * API Akses Admin — HANYA Super Admin (includes/fitur.php)
 *   GET                                  → {admins: [{id, name, email, aktif, fitur_off: [...]}], fitur: {key: label}}
 *   PUT {user_id, fitur_off: [key, ...]} → simpan fitur yang dimatikan untuk Admin itu (bukan Super Admin)
 *   PUT {user_id, password}              → ganti kata sandi Admin itu (min. 8 karakter), salinannya bisa dilihat lagi
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/sandi.php';

if (!is_super_admin($user)) json_error('Hanya Super Admin yang bisa mengatur akses Admin.', 403);

function akses_admins(): array
{
    $rows = db()->query("SELECT id, name, email, aktif, fitur_off FROM users
                         WHERE role = 'admin' AND NOT super_admin AND aktif = 1 ORDER BY name")->fetchAll();
    return array_map(fn($r) => [
        'id'        => (int)$r['id'],
        'name'      => (string)$r['name'],
        'email'     => (string)$r['email'],
        'aktif'     => (bool)$r['aktif'],
        'fitur_off' => fitur_off_parse($r['fitur_off']),
    ], $rows);
}

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        json_response(['ok' => true, 'admins' => akses_admins(),
                       'fitur' => array_map(fn($f) => $f[0], FITUR_ADMIN)]);
    }

    if ($_SERVER['REQUEST_METHOD'] === 'PUT') {
        $in = read_json();
        $id = (int)($in['user_id'] ?? 0);

        if (array_key_exists('password', $in)) {
            $pass = (string)$in['password'];
            if (strlen($pass) < 8 || strlen($pass) > 72) json_error('Kata sandi minimal 8 karakter.', 422);
            $st = db()->prepare("UPDATE users SET password_hash = ?, must_change_password = 0
                                 WHERE id = ? AND role = 'admin' AND NOT super_admin");
            $st->execute([password_hash($pass, PASSWORD_DEFAULT), $id]);
            if ($st->rowCount() !== 1) json_error('Akun Admin tidak ditemukan.', 404);
            sandi_simpan($id, $pass, 'diganti', (int)$user['id']);
            log_activity((int)$user['id'], 'ganti_sandi_admin', 'users', $id);
            json_response(['ok' => true, 'sandi' => $pass]);
        }

        $off = fitur_off_parse(is_array($in['fitur_off'] ?? null) ? $in['fitur_off'] : []);
        $st = db()->prepare("UPDATE users SET fitur_off = ?::jsonb WHERE id = ? AND role = 'admin' AND NOT super_admin");
        $st->execute([json_encode($off), $id]);
        if ($st->rowCount() !== 1) json_error('Akun Admin tidak ditemukan.', 404);
        log_activity((int)$user['id'], 'ubah_akses_admin', 'users', $id, ['fitur_off' => $off]);
        json_response(['ok' => true, 'admins' => akses_admins()]);
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[aksesadmin] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
