<?php
/**
 * API Keamanan / CCTV — ADMIN (wajib login + token CSRF untuk selain GET). Lihat includes/hikconnect.php.
 *   GET                              → {config, devices, events, jenis}
 *   PUT  ?config {api_url, app_key, app_secret?, aktif}   → simpan konfigurasi Hik-Connect (secret kosong = tidak diubah)
 *   POST ?action=test                → tes koneksi
 *   POST ?action=sync                → sinkron perangkat + event dari Hik-Connect (setelah API disambungkan)
 *   POST {nama, serial_no, jenis, lokasi, channel, kode_verif?, catatan, aktif}  → tambah perangkat
 *   PUT  {id, …}                     → ubah perangkat (kode_verif kosong = tidak diubah)
 *   DELETE ?id= {pin}                → hapus perangkat (wajib kode sandi)
 *   POST ?action=read                → tandai semua event sudah dibaca
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pin.php';
require_once __DIR__ . '/../includes/hikconnect.php';

csrf_require();
if (($user['role'] ?? '') !== 'admin') json_error('Hanya Admin.', 403);

$method = $_SERVER['REQUEST_METHOD'];
$uid = (int)$user['id'];
$action = (string)($_GET['action'] ?? '');

function sec_all(): array
{
    return ['ok' => true, 'config' => hik_config_public(), 'devices' => hik_devices(), 'events' => hik_events(), 'jenis' => HIK_JENIS];
}

/** Validasi data perangkat */
function sec_device_input(array $in): array
{
    $clean = fn($k, $max) => mb_substr(trim(preg_replace('/\s+/u', ' ', (string)($in[$k] ?? ''))), 0, $max);
    $d = [
        'nama'      => $clean('nama', 80),
        'serial_no' => strtoupper(str_replace(' ', '', $clean('serial_no', 40))),
        'jenis'     => array_key_exists((string)($in['jenis'] ?? ''), HIK_JENIS) ? (string)$in['jenis'] : 'nvr',
        'lokasi'    => $clean('lokasi', 120) ?: null,
        'catatan'   => $clean('catatan', 255) ?: null,
        'aktif'     => !empty($in['aktif']),
    ];
    $ch = filter_var($in['channel'] ?? 1, FILTER_VALIDATE_INT);
    if ($d['nama'] === '') json_error('Nama perangkat wajib diisi.', 422);
    if ($d['serial_no'] === '') json_error('Nomor seri perangkat wajib diisi (ada di label NVR / kamera).', 422);
    if (!preg_match('/^[A-Z0-9\-_.]{4,40}$/', $d['serial_no'])) json_error('Nomor seri hanya huruf, angka, dan tanda - _ .', 422);
    if ($ch === false || $ch < 1 || $ch > 256) json_error('Jumlah channel 1–256.', 422);
    $d['channel'] = $ch;
    return $d;
}

try {
    $pdo = db();

    if ($method === 'GET') json_response(sec_all());

    /* ---------- Konfigurasi Hik-Connect ---------- */
    if ($method === 'PUT' && isset($_GET['config'])) {
        $in = read_json();
        $url = rtrim(trim((string)($in['api_url'] ?? '')), '/');
        $key = trim((string)($in['app_key'] ?? ''));
        $secret = trim((string)($in['app_secret'] ?? ''));
        if ($url !== '' && (!preg_match('#^https://[a-z0-9.-]+(:\d+)?(/[\w\-./]*)?$#i', $url) || mb_strlen($url) > 200)) {
            json_error('Alamat API harus diawali https:// (contoh https://domain-region-hik-connect).', 422);
        }
        if (mb_strlen($key) > 120) json_error('App Key terlalu panjang.', 422);
        if (mb_strlen($secret) > 200) json_error('Secret Key terlalu panjang.', 422);
        hik_setting_set('hik_api_url', $url, $uid);
        hik_setting_set('hik_app_key', $key, $uid);
        if ($secret !== '') hik_setting_set('hik_app_secret', sandi_encrypt($secret), $uid);
        if (!empty($in['hapus_secret'])) hik_setting_set('hik_app_secret', '', $uid);
        hik_setting_set('hik_aktif', !empty($in['aktif']) ? '1' : '0', $uid);
        error_log('[security] konfigurasi Hik-Connect diubah oleh user ' . $uid);
        json_response(sec_all());
    }

    /* ---------- Aksi ---------- */
    if ($method === 'POST' && $action === 'test') {
        $r = hik_test($uid);
        json_response(sec_all() + ['test' => $r]);
    }
    if ($method === 'POST' && $action === 'sync') {
        $a = hik_sync_devices();
        $b = $a['ok'] ? hik_pull_events() : $a;
        json_response(sec_all() + ['sync' => ['ok' => $a['ok'] && $b['ok'], 'pesan' => $a['ok'] ? ($b['reason'] ?? 'Sinkron selesai.') : $a['reason']]]);
    }
    if ($method === 'POST' && $action === 'read') {
        $pdo->exec('UPDATE security_events SET dibaca = TRUE WHERE NOT dibaca');
        json_response(sec_all());
    }

    /* ---------- Perangkat ---------- */
    if ($method === 'POST' && $action === '') {
        $in = read_json();
        $d = sec_device_input($in);
        $kode = trim((string)($in['kode_verif'] ?? ''));
        $pdo->prepare('INSERT INTO security_devices (nama, serial_no, jenis, lokasi, channel, kode_verif, catatan, aktif) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$d['nama'], $d['serial_no'], $d['jenis'], $d['lokasi'], $d['channel'], $kode === '' ? null : sandi_encrypt(mb_substr($kode, 0, 40)), $d['catatan'], $d['aktif'] ? 't' : 'f']);
        json_response(sec_all(), 201);
    }
    if ($method === 'PUT') {
        $in = read_json();
        $id = (int)($in['id'] ?? 0);
        $d = sec_device_input($in);
        $kode = trim((string)($in['kode_verif'] ?? ''));
        $st = $pdo->prepare('UPDATE security_devices SET nama = ?, serial_no = ?, jenis = ?, lokasi = ?, channel = ?, catatan = ?, aktif = ?' .
                            ($kode !== '' ? ', kode_verif = ?' : '') . (!empty($in['hapus_kode']) ? ', kode_verif = NULL' : '') . ' WHERE id = ?');
        $args = [$d['nama'], $d['serial_no'], $d['jenis'], $d['lokasi'], $d['channel'], $d['catatan'], $d['aktif'] ? 't' : 'f'];
        if ($kode !== '') $args[] = sandi_encrypt(mb_substr($kode, 0, 40));
        $args[] = $id;
        $st->execute($args);
        if (!$st->rowCount()) json_error('Perangkat tidak ditemukan.', 404);
        json_response(sec_all());
    }
    if ($method === 'DELETE') {
        require_pin('delete_cctv', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
        $st = $pdo->prepare('DELETE FROM security_devices WHERE id = ?');
        $st->execute([(int)($_GET['id'] ?? 0)]);
        if (!$st->rowCount()) json_error('Perangkat tidak ditemukan.', 404);
        json_response(sec_all());
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[security] ' . $e->getMessage());
    if (is_unique_violation($e)) json_error('Nomor seri ini sudah terdaftar.', 422);
    json_error('Gagal mengakses database.', 500);
}
