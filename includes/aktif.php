<?php
/**
 * Waktu aktif Admin per hari (tabel admin_aktif, migrasi 28).
 * Halaman Admin mengirim heartbeat (assets/js/aktif.js → api/aktif.php) tiap AKTIF_PING_DETIK detik selama tab terlihat
 * dan ada gerakan/ketikan dalam AKTIF_DIAM_MENIT menit terakhir. Server yang menghitung: detik bertambah sebesar jarak
 * ke heartbeat sebelumnya bila jaraknya ≤ AKTIF_JEDA_DETIK; lebih dari itu = sesi baru (tidak ditambah).
 * Jadi beberapa tab terbuka tidak menghitung dobel, dan angka tidak bisa digelembungkan dari browser.
 * Dipakai: Dashboard (kartu "Admin aktif hari ini") & Pengaturan → tab "Log Aktif Admin".
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';

const AKTIF_PING_DETIK = 30;
const AKTIF_JEDA_DETIK = 75;
const AKTIF_DIAM_MENIT = 3;
const AKTIF_LOG_HARI = 365;
const AKTIF_LOG_TAMPIL = 300;

/** Catat heartbeat Admin → baris hari ini {detik, sesi, mulai, terakhir} */
function aktif_ping(int $userId): array
{
    $pdo = db();
    $st = $pdo->prepare("INSERT INTO admin_aktif (user_id, tanggal) VALUES (?, CURRENT_DATE)
        ON CONFLICT (user_id, tanggal) DO UPDATE SET
          detik = admin_aktif.detik + CASE WHEN LOCALTIMESTAMP(0) - admin_aktif.terakhir <= make_interval(secs => ?)
                                           THEN EXTRACT(EPOCH FROM LOCALTIMESTAMP(0) - admin_aktif.terakhir)::int ELSE 0 END,
          sesi  = admin_aktif.sesi + CASE WHEN LOCALTIMESTAMP(0) - admin_aktif.terakhir > make_interval(secs => ?) THEN 1 ELSE 0 END,
          terakhir = LOCALTIMESTAMP(0)
        RETURNING detik, sesi, mulai, terakhir");
    $st->execute([$userId, AKTIF_JEDA_DETIK, AKTIF_JEDA_DETIK]);
    $r = $st->fetch();
    if (random_int(1, 200) === 1) {   // sesekali buang catatan lama
        $pdo->prepare('DELETE FROM admin_aktif WHERE tanggal < CURRENT_DATE - ?::int')->execute([AKTIF_LOG_HARI]);
    }
    return ['detik' => (int)$r['detik'], 'sesi' => (int)$r['sesi'], 'mulai' => $r['mulai'], 'terakhir' => $r['terakhir']];
}

/** Semua Admin aktif (akun) + waktu aktif hari ini (0 bila belum membuka aplikasi). online = heartbeat ≤ jeda */
/**
 * Kartu Dashboard "Admin aktif hari ini" hanya menampilkan akun ini (2026-12-19, permintaan Super Admin):
 * Rafael Aditya Wijaya (25) & Muhammad Irfani Aziz (30). Akun lama (Irfani Aziz @visualproduction.id, Rafael Aditya W)
 * dan Pak Burhan tidak ditampilkan. Log lengkap di Pengaturan → Log Aktif Admin tidak terpengaruh.
 */
const AKTIF_KARTU_IDS = [25, 30];

function aktif_hari_ini(): array
{
    $rows = db()->query("SELECT u.id, u.name, u.foto, COALESCE(a.detik, 0) AS detik, COALESCE(a.sesi, 0) AS sesi,
                                a.mulai, a.terakhir,
                                COALESCE(EXTRACT(EPOCH FROM LOCALTIMESTAMP(0) - a.terakhir)::int, 999999) AS lalu,
                                CURRENT_DATE::text AS today
                         FROM users u LEFT JOIN admin_aktif a ON a.user_id = u.id AND a.tanggal = CURRENT_DATE
                         WHERE u.role = 'admin' AND u.aktif = 1 AND u.id IN (" . implode(', ', AKTIF_KARTU_IDS) . ")
                         ORDER BY COALESCE(a.detik, 0) DESC, u.name")->fetchAll();
    $hm = fn($ts) => $ts === null ? null : substr((string)$ts, 11, 5);
    return [
        'today' => $rows[0]['today'] ?? null, 'jeda' => AKTIF_JEDA_DETIK,
        'items' => array_map(fn($r) => [
            'id' => (int)$r['id'], 'name' => $r['name'], 'foto' => $r['foto'],
            'detik' => (int)$r['detik'], 'sesi' => (int)$r['sesi'],
            'mulai' => $hm($r['mulai']), 'terakhir' => $hm($r['terakhir']),
            'lalu' => (int)$r['lalu'], 'online' => (int)$r['lalu'] <= AKTIF_JEDA_DETIK,
        ], $rows),
    ];
}

/** Log per hari per Admin, terbaru di atas. $userId 0 = semua */
function aktif_log(int $userId = 0, int $limit = AKTIF_LOG_TAMPIL): array
{
    $st = db()->prepare('SELECT a.tanggal, a.detik, a.sesi, a.mulai, a.terakhir, u.id AS user_id, u.name
                         FROM admin_aktif a JOIN users u ON u.id = a.user_id
                         WHERE (?::int = 0 OR a.user_id = ?::int)
                         ORDER BY a.tanggal DESC, a.detik DESC LIMIT ?');
    $st->execute([$userId, $userId, $limit]);
    return $st->fetchAll();
}

/** Total detik per Admin dalam N hari terakhir (termasuk hari ini) → [user_id => detik] */
function aktif_total(int $hari): array
{
    $st = db()->prepare('SELECT user_id, SUM(detik) AS s FROM admin_aktif WHERE tanggal > CURRENT_DATE - ?::int GROUP BY user_id');
    $st->execute([$hari]);
    return array_map('intval', array_column($st->fetchAll(), 's', 'user_id'));
}

/** 3725 → "1 jam 2 mnt 5 dtk" (selalu ada menit & detik) */
function aktif_durasi(int $s): string
{
    $j = intdiv($s, 3600); $m = intdiv($s % 3600, 60); $d = $s % 60;
    return ($j ? $j . ' jam ' : '') . $m . ' mnt ' . $d . ' dtk';
}
