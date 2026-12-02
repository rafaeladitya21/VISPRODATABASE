<?php
/**
 * POST api/auth.php — login.
 * Body: form-data / JSON { email, password, remember }
 * Admin → dashboard.php, karyawan → karyawan/beranda, anak magang (intern) → magang/beranda.
 */
declare(strict_types=1);
require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/loginlog.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_error('Metode tidak diizinkan.', 405);

$input    = str_contains($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') ? read_json() : $_POST;
$email    = trim((string)($input['email'] ?? ''));
$password = (string)($input['password'] ?? '');
$remember = !empty($input['remember']);

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
    if ($email !== '') loginlog_catat(null, $email, 'format');
    json_error('Email atau kata sandi salah.', 401);
}

try {
    $stmt = db()->prepare('SELECT id, name, email, password_hash, password_enc, must_change_password, role, jabatan, tipe, divisi, aktif
                           FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $row = $stmt->fetch();
} catch (PDOException $e) {
    error_log('[auth] ' . $e->getMessage());
    json_error('Tidak dapat terhubung ke database.', 500);
}

if (!$row || !password_verify($password, $row['password_hash'])) {
    loginlog_catat($row ? (int)$row['id'] : null, $email, $row ? 'sandi_salah' : 'tidak_ada');
    json_error('Email atau kata sandi salah.', 401);
}
if (!(int)$row['aktif']) {
    loginlog_catat((int)$row['id'], $email, 'nonaktif');
    json_error('Akun ini sudah dinonaktifkan. Hubungi Admin.', 403);
}

// Akun lama yang sandinya belum tersimpan → catat sekarang (lihat includes/sandi.php).
// Karyawan: dilihat Admin di Akun Karyawan. Admin: dilihat Super Admin di Pengaturan › Akses Admin.
if ($row['password_enc'] === null) {
    try {
        require_once __DIR__ . '/../includes/sandi.php';
        sandi_simpan((int)$row['id'], $password, 'login');
    } catch (Throwable $e) {
        error_log('[auth] simpan sandi: ' . $e->getMessage());   // tidak boleh menggagalkan login
    }
}

// Perbarui hash bila algoritma default PHP berubah
if (password_needs_rehash($row['password_hash'], PASSWORD_DEFAULT)) {
    db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
        ->execute([password_hash($password, PASSWORD_DEFAULT), $row['id']]);
}

login_session($row, $remember);
loginlog_catat((int)$row['id'], (string)$row['email'], 'ok');

json_response(['ok' => true, 'redirect' => home_path($_SESSION['user'])]);
