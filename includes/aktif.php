<?php
/**
 * Waktu aktif Admin per hari (tabel admin_aktif, migrasi 28).
 * Halaman Admin mengirim heartbeat (assets/js/aktif.js → api/aktif.php) tiap AKTIF_PING_DETIK detik selama tab terlihat
 * dan ada gerakan/ketikan dalam AKTIF_DIAM_MENIT menit terakhir. Server yang menghitung: detik bertambah sebesar jarak
 * ke heartbeat sebelumnya bila jaraknya ≤ AKTIF_JEDA_DETIK; lebih dari itu = sesi baru (tidak ditambah).
 * Jadi beberapa tab terbuka tidak menghitung dobel, dan angka tidak bisa digelembungkan dari browser.
 * Dipakai: Dashboard (kartu "Admin aktif hari ini").
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';

const AKTIF_PING_DETIK = 30;
const AKTIF_JEDA_DETIK = 75;
const AKTIF_DIAM_MENIT = 3;
const AKTIF_LOG_HARI = 365;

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
 * dan Pak Burhan tidak ditampilkan.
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
