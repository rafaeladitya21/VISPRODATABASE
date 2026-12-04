<?php
/**
 * Masuk dengan Google (OAuth 2.0 / OpenID Connect, alur authorization code).
 *   GET api/google.php            → arahkan ke halaman pilih akun Google
 *   GET api/google.php?code=…     → kembali dari Google: tukar code, cek id_token, login bila email TERDAFTAR & aktif
 * Tidak membuat akun baru: email Google harus sama dengan email akun di Management Hub.
 *
 * Aktif bila environment GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET diisi (Vercel → Settings → Environment Variables).
 * Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application),
 * Authorized redirect URI: https://<domain>/api/google.php
 */
declare(strict_types=1);
require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/loginlog.php';

function google_cfg(): ?array
{
    // trim: spasi / baris baru yang ikut tertempel di Vercel membuat Google menolak (invalid_client)
    $id = trim((string)(getenv('GOOGLE_CLIENT_ID') ?: ''));
    $secret = trim((string)(getenv('GOOGLE_CLIENT_SECRET') ?: ''));
    return $id !== '' && $secret !== '' ? ['id' => $id, 'secret' => $secret] : null;
}

/** Root aplikasi relatif ke host: '/' di Vercel, '/management-hub/' di XAMPP */
function google_base(): string
{
    $dir = rtrim(str_replace('\\', '/', dirname(dirname((string)$_SERVER['SCRIPT_NAME']))), '/');
    return $dir . '/';
}

function google_redirect_uri(): string
{
    $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    return ($https ? 'https' : 'http') . '://' . $_SERVER['HTTP_HOST'] . google_base() . 'api/google.php';
}

function google_fail(string $msg): never
{
    header('Location: ' . google_base() . 'login.php?err=' . rawurlencode($msg));
    exit;
}

/** HTTP sederhana (curl bila ada, selain itu stream) → [status, body] */
function google_http(string $url, ?array $post = null): array
{
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15]);
        if ($post !== null) { curl_setopt($ch, CURLOPT_POST, true); curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($post)); }
        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        return [$status, $body === false ? '' : (string)$body];
    }
    $opts = ['http' => ['timeout' => 15, 'ignore_errors' => true]];
    if ($post !== null) {
        $opts['http'] += ['method' => 'POST', 'header' => 'Content-Type: application/x-www-form-urlencoded', 'content' => http_build_query($post)];
    }
    $body = @file_get_contents($url, false, stream_context_create($opts));
    $status = isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m) ? (int)$m[1] : 0;
    return [$status, $body === false ? '' : $body];
}

$cfg = google_cfg();
if (!$cfg) google_fail('Masuk dengan Google belum diaktifkan (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET kosong). Hubungi Admin.');
start_session(true);

if (isset($_GET['error'])) google_fail('Masuk dengan Google dibatalkan.');

// 1) Mulai: ke halaman pilih akun Google
if (!isset($_GET['code'])) {
    $state = bin2hex(random_bytes(16));
    $_SESSION['google_state'] = $state;
    header('Location: https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
        'client_id' => $cfg['id'], 'redirect_uri' => google_redirect_uri(), 'response_type' => 'code',
        'scope' => 'openid email', 'state' => $state, 'prompt' => 'select_account',
    ]));
    exit;
}

// 2) Kembali dari Google
$state = (string)($_GET['state'] ?? '');
$expected = (string)($_SESSION['google_state'] ?? '');
unset($_SESSION['google_state']);
if ($expected === '' || !hash_equals($expected, $state)) google_fail('Sesi masuk Google kedaluwarsa. Coba lagi.');

[$status, $body] = google_http('https://oauth2.googleapis.com/token', [
    'code' => (string)$_GET['code'], 'client_id' => $cfg['id'], 'client_secret' => $cfg['secret'],
    'redirect_uri' => google_redirect_uri(), 'grant_type' => 'authorization_code',
]);
$tok = json_decode($body, true);
if ($status !== 200 || empty($tok['id_token'])) {
    error_log('[google] token ' . $status . ' ' . substr($body, 0, 300));
    // Kode error Google (mis. invalid_client = Client Secret salah) ikut ditampilkan agar mudah dilacak
    $kode = is_array($tok) ? preg_replace('/[^a-z_]/', '', (string)($tok['error'] ?? '')) : '';
    google_fail('Gagal masuk dengan Google (' . ($kode !== '' ? $kode : 'HTTP ' . $status) . '). Coba lagi atau hubungi Admin.');
}

// id_token diverifikasi oleh Google sendiri (tokeninfo), lalu cek audiens, penerbit, email terverifikasi
[$status, $body] = google_http('https://oauth2.googleapis.com/tokeninfo?id_token=' . rawurlencode($tok['id_token']));
$info = json_decode($body, true);
if ($status !== 200 || !is_array($info) || ($info['aud'] ?? '') !== $cfg['id']
    || !in_array($info['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true)
    || (string)($info['email_verified'] ?? '') !== 'true' || (int)($info['exp'] ?? 0) < time()) {
    error_log('[google] tokeninfo ' . $status . ' ' . substr($body, 0, 300));
    google_fail('Akun Google tidak dapat diverifikasi.');
}
$email = mb_strtolower(trim((string)$info['email']));

try {
    $st = db()->prepare('SELECT id, name, email, must_change_password, role, jabatan, tipe, divisi, aktif FROM users WHERE lower(email) = ? LIMIT 1');
    $st->execute([$email]);
    $row = $st->fetch();
} catch (PDOException $e) {
    error_log('[google] ' . $e->getMessage());
    google_fail('Tidak dapat terhubung ke database.');
}
if (!$row) {
    loginlog_catat(null, $email, 'tidak_ada', 'google');
    google_fail("Email Google $email belum terdaftar di Management Hub. Hubungi Admin.");
}
if (!(int)$row['aktif']) {
    loginlog_catat((int)$row['id'], $email, 'nonaktif', 'google');
    google_fail('Akun ini sudah dinonaktifkan. Hubungi Admin.');
}

login_session($row, true);
loginlog_catat((int)$row['id'], (string)$row['email'], 'ok', 'google');
header('Location: ' . google_base() . home_path($_SESSION['user']));
exit;
