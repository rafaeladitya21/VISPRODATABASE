<?php
/**
 * Log login — setiap percobaan masuk (email & sandi maupun Google), berhasil atau gagal.
 * Ditampilkan untuk Admin di Pengaturan → tab "Log Login". Disimpan LOGIN_LOG_HARI hari, lalu dibuang.
 * Pencatatan tidak boleh menggagalkan login: semua error hanya masuk error_log.
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';

const LOGIN_LOG_HARI = 180;
const LOGIN_LOG_TAMPIL = 300;
/** Percobaan gagal dari satu IP yang dicatat per jam; sisanya diabaikan supaya bot tidak bisa memenuhi database */
const LOGIN_LOG_MAKS_GAGAL = 30;

const LOGIN_LOG_ALASAN = [
    'ok'          => 'Berhasil',
    'sandi_salah' => 'Kata sandi salah',
    'tidak_ada'   => 'Email tidak terdaftar',
    'nonaktif'    => 'Akun nonaktif',
    'format'      => 'Isian tidak valid',
    'jalur_sandi' => 'Mencoba lewat kata sandi',   // login kata sandi sudah dimatikan → hampir pasti bot (api/auth.php)
];

function loginlog_ip(): string
{
    $ip = (string)($_SERVER['HTTP_X_REAL_IP'] ?? '');
    if ($ip === '') {
        $fwd = (string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '');
        $ip = $fwd !== '' ? trim(explode(',', $fwd)[0]) : (string)($_SERVER['REMOTE_ADDR'] ?? '');
    }
    return mb_substr($ip, 0, 64);
}

/**
 * Catat satu percobaan login.
 * $alasan: kunci LOGIN_LOG_ALASAN; $metode: 'sandi' | 'google'; $userId null bila email tidak dikenal.
 */
function loginlog_catat(?int $userId, string $email, string $alasan, string $metode = 'sandi'): void
{
    try {
        $pdo = db();
        if ($alasan !== 'ok') {
            $st = $pdo->prepare("SELECT COUNT(*) FROM login_log WHERE berhasil = 0 AND ip = ? AND created_at >= LOCALTIMESTAMP(0) - INTERVAL '1 hour'");
            $st->execute([loginlog_ip()]);
            if ((int)$st->fetchColumn() >= LOGIN_LOG_MAKS_GAGAL) return;
        }
        $pdo->prepare('INSERT INTO login_log (user_id, email, berhasil, alasan, metode, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$userId, mb_substr(mb_strtolower(trim($email)), 0, 150), $alasan === 'ok' ? 1 : 0,
                       $alasan, $metode, loginlog_ip(), mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 300)]);
        if (random_int(1, 50) === 1) {   // sesekali buang catatan lama
            $pdo->prepare('DELETE FROM login_log WHERE created_at < LOCALTIMESTAMP(0) - make_interval(days => ?)')
                ->execute([LOGIN_LOG_HARI]);
        }
    } catch (Throwable $e) {
        error_log('[loginlog] ' . $e->getMessage());
    }
}

/** Catatan terbaru semua orang (Pengaturan → Log Login) */
function loginlog_daftar(int $limit = LOGIN_LOG_TAMPIL): array
{
    $st = db()->prepare('SELECT l.id, l.user_id, l.email, l.berhasil, l.alasan, l.ip, l.user_agent, l.created_at, u.name, u.role, u.tipe
                         FROM login_log l LEFT JOIN users u ON u.id = l.user_id
                         ORDER BY l.created_at DESC, l.id DESC LIMIT ?');
    $st->execute([$limit]);
    return $st->fetchAll();
}

/** IP yang patut dicurigai: ≥ 5 kali ditolak dalam 24 jam memakai email yang bukan akun kita → [[ip, n], …] */
function loginlog_curiga(): array
{
    return db()->query("SELECT ip, COUNT(*) AS n FROM login_log
                        WHERE berhasil = 0 AND user_id IS NULL AND created_at >= LOCALTIMESTAMP(0) - INTERVAL '24 hours'
                        GROUP BY ip HAVING COUNT(*) >= 5 ORDER BY n DESC LIMIT 5")->fetchAll();
}

/** "Chrome · Android" dari user agent (ringkas, untuk tabel) */
function loginlog_perangkat(?string $ua): string
{
    $ua = (string)$ua;
    if ($ua === '') return '—';
    $browser = match (true) {
        str_contains($ua, 'Edg/')                                  => 'Edge',
        str_contains($ua, 'OPR/') || str_contains($ua, 'Opera')    => 'Opera',
        str_contains($ua, 'SamsungBrowser')                        => 'Samsung Internet',
        str_contains($ua, 'Firefox/') || str_contains($ua, 'FxiOS') => 'Firefox',
        str_contains($ua, 'CriOS') || str_contains($ua, 'Chrome/') => 'Chrome',
        str_contains($ua, 'Safari/')                               => 'Safari',
        default                                                    => 'Browser lain',
    };
    $os = match (true) {
        str_contains($ua, 'Android')                                => 'Android',
        str_contains($ua, 'iPhone') || str_contains($ua, 'iPad')    => 'iOS',
        str_contains($ua, 'Windows')                                => 'Windows',
        str_contains($ua, 'Mac OS X') || str_contains($ua, 'Macintosh') => 'macOS',
        str_contains($ua, 'Linux')                                  => 'Linux',
        default                                                     => '',
    };
    return $os !== '' ? "$browser · $os" : $browser;
}
