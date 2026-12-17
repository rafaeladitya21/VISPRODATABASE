<?php
/**
 * Web Push tanpa library (openssl + curl) — notifikasi tetap masuk saat HP terkunci / browser ditutup.
 *   - Kunci VAPID (P-256) dibuat otomatis sekali lalu disimpan di tabel pengaturan (kunci 'vapid_keys',
 *     tidak ikut api/settings.php karena tidak ada di SETTING_KEYS) → tidak perlu env Vercel.
 *   - Isi pesan dienkripsi sesuai RFC 8291 (aes128gcm) + header VAPID (RFC 8292, JWT ES256).
 *   - push_antre() dipanggil saat notifikasi dibuat (includes/notif.php); semua dikirim di akhir request
 *     (register_shutdown_function) dan hanya notifikasi yang benar-benar tersimpan (transaksi tidak batal).
 *   - Langganan yang ditolak layanan push (404 / 410 = HP sudah mencabut izin) dihapus otomatis.
 * Perangkat: Android/desktop Chrome, Edge, Firefox langsung; iPhone (iOS 16.4+) hanya bila aplikasi
 * dipasang lewat Safari › Bagikan › Tambah ke Layar Utama (aturan Apple).
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';

const PUSH_TTL = 345600;   // 4 hari: HP mati / tanpa sinyal → notifikasi menunggu di layanan push selama ini
const PUSH_SUB = 'https://app.visualproduction.id';
/** Hanya layanan push resmi (mencegah server dipakai mengirim request ke alamat sembarang) */
const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];

function b64u_enc(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function b64u_dec(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }

function push_host_ok(string $endpoint): bool
{
    $u = parse_url($endpoint);
    if (($u['scheme'] ?? '') !== 'https' || empty($u['host'])) return false;
    $h = strtolower($u['host']);
    if (in_array($h, PUSH_HOSTS, true)) return true;
    foreach (['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'] as $suf) if (str_ends_with($h, $suf)) return true;
    return false;
}

/**
 * Opsi openssl. openssl_pkey_new() butuh file openssl.cnf yang bisa dibaca — di XAMPP letaknya di extras/ssl,
 * di Vercel (vercel-php) file itu TIDAK ada sehingga pembuatan kunci gagal. Bila tidak ditemukan, dibuat
 * openssl.cnf minimal di folder sementara (/tmp) dan dipakai.
 */
function push_ssl_cfg(): array
{
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $cfg = ['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1'];
    $php = dirname(PHP_BINARY);
    $cari = [getenv('OPENSSL_CONF') ?: ''];
    if (PHP_OS_FAMILY === 'Windows') {
        array_push($cari, $php . '/extras/ssl/openssl.cnf', dirname($php) . '/php/extras/ssl/openssl.cnf', dirname($php) . '/apache/conf/openssl.cnf', 'C:/xampp/php/extras/ssl/openssl.cnf');
    }
    foreach ($cari as $p) {
        if ($p !== '' && is_readable($p)) { $cfg['config'] = $p; return $cfg; }
    }
    if (PHP_OS_FAMILY !== 'Windows') {
        $p = rtrim(sys_get_temp_dir(), '/') . '/mh-openssl.cnf';
        if (!is_readable($p)) @file_put_contents($p, "HOME = .\n[ req ]\ndistinguished_name = req_dn\n[ req_dn ]\n");
        if (is_readable($p)) $cfg['config'] = $p;
    }
    return $cfg;
}

function push_pkey_new(): OpenSSLAsymmetricKey
{
    $k = openssl_pkey_new(push_ssl_cfg());
    $err = [];
    while (($m = openssl_error_string()) !== false) $err[] = $m;   // kosongkan antrean galat openssl
    if (!$k) {
        // Cadangan tanpa openssl.cnf: kunci dari 32 byte acak (lihat push_pkey_rand)
        $k = push_pkey_rand()[0];
        while (($m = openssl_error_string()) !== false) $err[] = $m;
    }
    if (!$k) throw new RuntimeException('Gagal membuat kunci EC (openssl): ' . implode(' ; ', array_slice($err, 0, 4)));
    return $k;
}

/**
 * Kunci P-256 tanpa openssl_pkey_new (yang butuh openssl.cnf): skalar privat 32 byte acak dibungkus
 * sebagai DER SEC1 "EC PRIVATE KEY" → dimuat openssl (titik publik dihitung otomatis saat dimuat).
 * @return array{0: OpenSSLAsymmetricKey|false, 1: string} [kunci, PEM]
 */
function push_pkey_rand(): array
{
    $der = hex2bin('30310201010420') . random_bytes(32) . hex2bin('a00a06082a8648ce3d030107');
    $pem = "-----BEGIN EC PRIVATE KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END EC PRIVATE KEY-----\n";
    $k = openssl_pkey_get_private($pem);
    if ($k) {
        $det = openssl_pkey_get_details($k);
        if (strlen($det['ec']['x'] ?? '') === 0 || strlen($det['ec']['y'] ?? '') === 0) $k = false;
    }
    return [$k, $pem];
}

/** ['public' => base64url titik publik 65 byte, 'pem' => kunci privat PEM] — dibuat sekali */
function push_vapid(): array
{
    static $k = null;
    if ($k !== null) return $k;
    $raw = setting('vapid_keys');
    $d = $raw !== '' ? json_decode($raw, true) : null;
    if (!is_array($d) || empty($d['public']) || empty($d['pem'])) {
        // PEM dibuat sendiri (push_pkey_rand) → tidak perlu openssl_pkey_export yang juga butuh openssl.cnf
        [$key, $pem] = push_pkey_rand();
        if (!$key) {
            $key = push_pkey_new();
            if (!openssl_pkey_export($key, $pem, null, push_ssl_cfg())) throw new RuntimeException('Gagal menyimpan kunci VAPID (openssl)');
        }
        $d = ['public' => b64u_enc(push_ec_raw(openssl_pkey_get_details($key))), 'pem' => $pem];
        // ON CONFLICT DO NOTHING: dua request bersamaan → yang pertama menang, lalu dibaca ulang
        db()->prepare("INSERT INTO pengaturan (key, value, updated_at) VALUES ('vapid_keys', ?, TIMESTAMP '2000-01-01') ON CONFLICT (key) DO NOTHING")
            ->execute([json_encode($d)]);
        $d = json_decode(setting('vapid_keys'), true) ?: $d;
    }
    return $k = $d;
}

/** Titik publik EC tanpa kompresi: 0x04 || X || Y (masing-masing 32 byte) */
function push_ec_raw(array $det): string
{
    return "\x04" . str_pad($det['ec']['x'], 32, "\0", STR_PAD_LEFT) . str_pad($det['ec']['y'], 32, "\0", STR_PAD_LEFT);
}

/** Titik publik mentah 65 byte → PEM (SubjectPublicKeyInfo P-256) */
function push_pub_pem(string $raw): string
{
    $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $raw;
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
}

/** Tanda tangan DER ECDSA → r||s 64 byte (format JWT ES256) */
function push_der2raw(string $der): string
{
    $o = 2;
    if ((ord($der[1]) & 0x80) !== 0) $o += ord($der[1]) & 0x7f;
    $out = '';
    for ($i = 0; $i < 2; $i++) {
        $len = ord($der[$o + 1]);
        $v = ltrim(substr($der, $o + 2, $len), "\0");
        $out .= str_pad($v, 32, "\0", STR_PAD_LEFT);
        $o += 2 + $len;
    }
    return $out;
}

function push_vapid_header(string $endpoint): string
{
    $k = push_vapid();
    $u = parse_url($endpoint);
    $data = b64u_enc(json_encode(['typ' => 'JWT', 'alg' => 'ES256'])) . '.'
          . b64u_enc(json_encode(['aud' => $u['scheme'] . '://' . $u['host'], 'exp' => time() + 43200, 'sub' => PUSH_SUB]));
    openssl_sign($data, $sig, $k['pem'], OPENSSL_ALGO_SHA256);
    return 'vapid t=' . $data . '.' . b64u_enc(push_der2raw($sig)) . ', k=' . $k['public'];
}

/** Enkripsi RFC 8291 (aes128gcm). null bila kunci perangkat tidak valid */
function push_encrypt(string $payload, string $p256dh, string $auth): ?string
{
    $uaPub = b64u_dec($p256dh);
    $secret = b64u_dec($auth);
    if (strlen($uaPub) !== 65 || $uaPub[0] !== "\x04" || strlen($secret) < 16) return null;
    $eph = push_pkey_new();
    $asPub = push_ec_raw(openssl_pkey_get_details($eph));
    $peer = openssl_pkey_get_public(push_pub_pem($uaPub));
    if (!$peer) return null;
    $shared = openssl_pkey_derive($peer, $eph, 32);
    if ($shared === false) return null;
    $salt = random_bytes(16);
    $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\0" . $uaPub . $asPub, $secret);
    $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);
    $ct = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
    if ($ct === false) return null;
    return $salt . pack('N', 4096) . chr(65) . $asPub . $ct . $tag;
}

/**
 * Kirim satu pesan ke semua perangkat akun. $msg: title, body, url (relatif terhadap akar aplikasi), tag.
 * @return array{kirim:int, ok:int, hapus:int}
 */
function push_kirim_user(int $uid, array $msg): array
{
    $hasil = ['kirim' => 0, 'ok' => 0, 'hapus' => 0];
    if (!function_exists('curl_multi_init')) return $hasil;
    $st = db()->prepare('SELECT id, endpoint, p256dh, auth FROM push_langganan WHERE user_id = ?');
    $st->execute([$uid]);
    $subs = $st->fetchAll();
    if (!$subs) return $hasil;
    $payload = json_encode($msg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $mh = curl_multi_init();
    $hs = [];
    foreach ($subs as $s) {
        if (!push_host_ok($s['endpoint'])) continue;
        $body = push_encrypt($payload, $s['p256dh'], $s['auth']);
        if ($body === null) continue;
        $ch = curl_init($s['endpoint']);
        curl_setopt_array($ch, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_HTTPHEADER => ['Content-Type: application/octet-stream', 'Content-Encoding: aes128gcm',
                'TTL: ' . PUSH_TTL, 'Urgency: high', 'Authorization: ' . push_vapid_header($s['endpoint'])],
        ]);
        curl_multi_add_handle($mh, $ch);
        $hs[] = [$ch, (int)$s['id']];
        $hasil['kirim']++;
    }
    do { $run = 0; curl_multi_exec($mh, $run); if ($run) curl_multi_select($mh, 1.0); } while ($run > 0);
    foreach ($hs as [$ch, $id]) {
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if ($code >= 200 && $code < 300) {
            $hasil['ok']++;
            db()->prepare('UPDATE push_langganan SET last_ok_at = LOCALTIMESTAMP(0) WHERE id = ?')->execute([$id]);
        } elseif ($code === 404 || $code === 410) {
            $hasil['hapus']++;
            db()->prepare('DELETE FROM push_langganan WHERE id = ?')->execute([$id]);
        } else {
            error_log('[webpush] ' . $code . ' ' . substr((string)curl_multi_getcontent($ch), 0, 200) . ' ' . curl_error($ch));
        }
        curl_multi_remove_handle($mh, $ch);
    }
    curl_multi_close($mh);
    return $hasil;
}

/** Antrekan notifikasi (id tabel notifikasi) untuk dikirim sebagai push di akhir request */
function push_antre(int $notifId): void
{
    static $antre = null;
    if ($antre === null) {
        $antre = new ArrayObject();
        register_shutdown_function(function () use ($antre) {
            if (!count($antre)) return;
            try { push_kirim_notif(array_values($antre->getArrayCopy())); }
            catch (Throwable $e) { error_log('[webpush] ' . $e->getMessage()); }
        });
    }
    $antre[] = $notifId;
}

/** Kirim push untuk notifikasi yang benar-benar tersimpan */
function push_kirim_notif(array $ids): void
{
    $ids = array_values(array_unique(array_map('intval', $ids)));
    if (!$ids) return;
    $pdo = db();
    if ($pdo->inTransaction()) return;   // request berhenti di tengah transaksi → tidak tersimpan
    $in = implode(',', $ids);
    foreach ($pdo->query("SELECT id, user_id, jenis, judul, isi, link FROM notifikasi WHERE id IN ($in) ORDER BY id") as $n) {
        push_kirim_user((int)$n['user_id'], ['title' => $n['judul'], 'body' => (string)$n['isi'], 'url' => (string)$n['link'],
            'tag' => 'mh-notif-' . $n['id'], 'id' => (int)$n['id'], 'jenis' => $n['jenis']]);
    }
}
