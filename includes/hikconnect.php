<?php
/**
 * Keamanan / CCTV — kerangka integrasi Hik-Connect (Hikvision).
 * Dipakai api/security.php & Pengaturan → tab Keamanan (assets/js/keamanan.js).
 *
 * SUDAH ADA
 *  - Konfigurasi: alamat API, App Key, Secret Key (terenkripsi AES-256-GCM, tidak pernah dikirim ke browser), aktif/nonaktif.
 *    Disimpan di tabel pengaturan (kunci hik_*).
 *  - Daftar perangkat (security_devices) & log event (security_events) — migrasi 38.
 *
 * TINGGAL DISAMBUNGKAN (tandai: "SAMBUNGKAN DI SINI")
 *  - hik_token()        : minta access token ke Hik-Connect memakai App Key + Secret Key.
 *  - hik_sync_devices() : ambil daftar perangkat + status online → isi hik_device_id, status, last_seen.
 *  - hik_pull_events()  : ambil alarm / event terbaru → simpan ke security_events (hik_event_simpan()).
 *  Endpoint & format request mengikuti dokumentasi OpenAPI akun Hik-Connect yang dipakai
 *  (portal developer Hikvision → buat aplikasi → App Key & Secret Key).
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/sandi.php';

const HIK_JENIS = ['nvr' => 'NVR', 'dvr' => 'DVR', 'kamera' => 'Kamera IP', 'doorbell' => 'Doorbell / Intercom', 'alarm' => 'Panel alarm', 'lainnya' => 'Lainnya'];
const HIK_EVENT_LABEL = [
    'motion' => 'Gerakan terdeteksi', 'line_crossing' => 'Melewati garis', 'intrusion' => 'Penyusupan area',
    'offline' => 'Perangkat offline', 'online' => 'Perangkat online kembali', 'tamper' => 'Kamera ditutup / dirusak',
    'hdd_error' => 'Masalah hard disk', 'alarm' => 'Alarm',
];

/* ---------------- Konfigurasi (tabel pengaturan) ---------------- */

function hik_setting(string $key): ?string
{
    $st = db()->prepare('SELECT value FROM pengaturan WHERE key = ?');
    $st->execute([$key]);
    $v = $st->fetchColumn();
    return $v === false ? null : (string)$v;
}

function hik_setting_set(string $key, ?string $value, int $userId): void
{
    db()->prepare('INSERT INTO pengaturan (key, value, updated_at, updated_by) VALUES (?, ?, LOCALTIMESTAMP(0), ?)
                   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by')
        ->execute([$key, $value ?? '', $userId]);
}

/** Konfigurasi untuk server (secret terbuka) */
function hik_config(): array
{
    $secretEnc = hik_setting('hik_app_secret');
    return [
        'api_url'    => (string)hik_setting('hik_api_url'),
        'app_key'    => (string)hik_setting('hik_app_key'),
        'app_secret' => $secretEnc ? (string)sandi_decrypt($secretEnc) : '',
        'aktif'      => hik_setting('hik_aktif') === '1',
        'last_test'  => hik_setting('hik_last_test'),
    ];
}

/** Konfigurasi untuk browser: secret TIDAK dikirim, hanya penanda sudah tersimpan */
function hik_config_public(): array
{
    $c = hik_config();
    $last = $c['last_test'] ? json_decode($c['last_test'], true) : null;
    return [
        'api_url'      => $c['api_url'],
        'app_key'      => $c['app_key'],
        'secret_ada'   => $c['app_secret'] !== '',
        'aktif'        => $c['aktif'],
        'lengkap'      => $c['api_url'] !== '' && $c['app_key'] !== '' && $c['app_secret'] !== '',
        'tersambung'   => hik_tersambung(),
        'last_test'    => is_array($last) ? $last : null,
    ];
}

/* ---------------- Sambungan API — SAMBUNGKAN DI SINI ---------------- */

/** true setelah hik_token() benar-benar diimplementasikan */
function hik_tersambung(): bool
{
    return function_exists('hik_api_siap') && hik_api_siap();
}

/**
 * Minta access token Hik-Connect. Kembalikan ['ok' => bool, 'token' => ?string, 'reason' => string].
 * SAMBUNGKAN DI SINI: POST ke endpoint token di $c['api_url'] dengan App Key & Secret Key,
 * simpan token + waktu kedaluwarsa (mis. di pengaturan 'hik_token' terenkripsi) agar tidak minta ulang tiap request.
 */
function hik_token(): array
{
    $c = hik_config();
    if ($c['api_url'] === '' || $c['app_key'] === '' || $c['app_secret'] === '') {
        return ['ok' => false, 'token' => null, 'reason' => 'Alamat API, App Key, dan Secret Key belum lengkap.'];
    }
    return ['ok' => false, 'token' => null, 'reason' => 'Konfigurasi tersimpan. Sambungan API Hik-Connect belum dipasang (includes/hikconnect.php → hik_token).'];
}

/** Tes koneksi: cek konfigurasi + alamat API bisa dijangkau + token (bila sudah dipasang). Hasil disimpan. */
function hik_test(int $userId): array
{
    $c = hik_config();
    $r = ['ok' => false, 'tahap' => 'konfigurasi', 'pesan' => '', 'waktu' => date('Y-m-d H:i:s')];
    if ($c['api_url'] === '' || $c['app_key'] === '' || $c['app_secret'] === '') {
        $r['pesan'] = 'Isi alamat API, App Key, dan Secret Key dulu.';
    } else {
        // Jangkauan alamat API (HEAD, tanpa kredensial)
        $ch = curl_init($c['api_url']);
        curl_setopt_array($ch, [CURLOPT_NOBODY => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8,
                                CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_FOLLOWLOCATION => false]);
        curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($code === 0) {
            $r['tahap'] = 'jaringan';
            $r['pesan'] = 'Alamat API tidak bisa dijangkau' . ($err ? ': ' . $err : '.');
        } else {
            $t = hik_token();
            $r['tahap'] = 'token';
            $r['ok'] = $t['ok'];
            $r['pesan'] = $t['ok'] ? 'Tersambung ke Hik-Connect.' : 'Server terjangkau (HTTP ' . $code . '). ' . $t['reason'];
        }
    }
    hik_setting_set('hik_last_test', json_encode($r, JSON_UNESCAPED_UNICODE), $userId);
    return $r;
}

/** SAMBUNGKAN DI SINI: ambil daftar perangkat dari Hik-Connect, cocokkan lewat serial_no, isi hik_device_id / status / last_seen. */
function hik_sync_devices(): array
{
    $t = hik_token();
    if (!$t['ok']) return ['ok' => false, 'reason' => $t['reason']];
    return ['ok' => false, 'reason' => 'Sinkron perangkat belum dipasang (includes/hikconnect.php → hik_sync_devices).'];
}

/** SAMBUNGKAN DI SINI: ambil event/alarm terbaru dari Hik-Connect, simpan lewat hik_event_simpan(). */
function hik_pull_events(): array
{
    $t = hik_token();
    if (!$t['ok']) return ['ok' => false, 'reason' => $t['reason']];
    return ['ok' => false, 'reason' => 'Penarikan event belum dipasang (includes/hikconnect.php → hik_pull_events).'];
}

/** Simpan satu event (dipakai hik_pull_events / webhook nanti). $serial = nomor seri perangkat pengirim. */
function hik_event_simpan(?string $serial, ?int $channel, string $jenis, ?string $keterangan, string $waktu, ?array $raw = null): void
{
    $devId = null;
    if ($serial) {
        $st = db()->prepare('SELECT id FROM security_devices WHERE UPPER(serial_no) = UPPER(?)');
        $st->execute([$serial]);
        $devId = $st->fetchColumn() ?: null;
    }
    db()->prepare('INSERT INTO security_events (device_id, channel, jenis, keterangan, terjadi_at, raw) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$devId, $channel, mb_substr($jenis, 0, 40), $keterangan ? mb_substr($keterangan, 0, 255) : null, $waktu,
                   $raw ? json_encode($raw, JSON_UNESCAPED_UNICODE) : null]);
}

/* ---------------- Data untuk halaman ---------------- */

function hik_devices(): array
{
    $rows = db()->query('SELECT id, nama, serial_no, jenis, lokasi, channel, kode_verif IS NOT NULL AS ada_kode, catatan, aktif,
                                hik_device_id, status, last_seen, updated_at
                         FROM security_devices ORDER BY aktif DESC, nama')->fetchAll();
    return array_map(fn($r) => [
        'id' => (int)$r['id'], 'nama' => $r['nama'], 'serial_no' => $r['serial_no'], 'jenis' => $r['jenis'],
        'lokasi' => $r['lokasi'], 'channel' => (int)$r['channel'], 'ada_kode' => (bool)$r['ada_kode'], 'catatan' => $r['catatan'],
        'aktif' => (bool)$r['aktif'], 'tertaut' => $r['hik_device_id'] !== null, 'status' => $r['status'], 'last_seen' => $r['last_seen'],
    ], $rows);
}

function hik_events(int $limit = 50): array
{
    $st = db()->prepare('SELECT e.id, e.channel, e.jenis, e.keterangan, e.terjadi_at, e.dibaca, d.nama AS device, d.lokasi
                         FROM security_events e LEFT JOIN security_devices d ON d.id = e.device_id
                         ORDER BY e.terjadi_at DESC, e.id DESC LIMIT ?');
    $st->execute([$limit]);
    return array_map(fn($r) => [
        'id' => (int)$r['id'], 'channel' => $r['channel'] === null ? null : (int)$r['channel'],
        'jenis' => $r['jenis'], 'label' => HIK_EVENT_LABEL[$r['jenis']] ?? $r['jenis'], 'keterangan' => $r['keterangan'],
        'waktu' => $r['terjadi_at'], 'dibaca' => (bool)$r['dibaca'], 'device' => $r['device'], 'lokasi' => $r['lokasi'],
    ], $st->fetchAll());
}
