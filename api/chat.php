<?php
/**
 * Chat grup tim — tombol chat di pojok kanan bawah (assets/js/chat.js). Admin, karyawan (in-house & freelance), magang.
 *   GET  ?aksi=status                 → {unread, last}            (panel tertutup: lencana belum dibaca)
 *   GET  ?aksi=awal                   → 60 pesan terakhir + batas belum dibaca + jumlah anggota
 *   GET  ?before=ID                   → 40 pesan sebelum ID (gulir ke atas)
 *   GET  ?since=ID&ts=..&baca=ID      → pesan baru (id > since), pesan yang dihapus sejak ts, siapa yang mengetik;
 *                                       baca = pesan terakhir yang sudah terlihat (lencana)
 *   GET  ?aksi=info&id=ID            → Info pesan sendiri: {dibaca: [{nama, foto}], belum: [{nama, foto}]}
 *   POST {isi, cid}                   → kirim pesan (cid = id sementara dari browser)
 *   POST ?aksi=hapus {id}             → hapus pesan sendiri (Super Admin: pesan siapa pun) → "Pesan ini dihapus"
 *   POST ?aksi=ketik                  → tanda "sedang mengetik…" (berlaku 4 detik)
 * Setiap GET mencatat "online" (chat_baca.online_at, ditulis paling sering 30 detik sekali); online = membuka aplikasi
 * dalam 70 detik terakhir (tab di belakang berhenti bertanya → keluar dari hitungan online).
 * Tanpa WebSocket (PHP di Vercel): browser menanyakan pesan baru tiap ±1,5 detik selama panel chat terbuka.
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,karyawan,magang');
require_once __DIR__ . '/../includes/auth-check.php';

const CHAT_MAX = 2000;

/** Kolom pesan untuk JSON (dipakai di beberapa query) */
const CHAT_KOLOM = "p.id, p.user_id AS uid, u.name AS nama, u.foto, CASE WHEN p.dihapus_at IS NULL THEN p.isi ELSE '' END AS isi,
                    to_char(p.created_at, 'YYYY-MM-DD\"T\"HH24:MI') AS t, (p.dihapus_at IS NOT NULL) AS hapus";

/** Tandai user sedang online — hanya menulis bila catatan terakhir sudah lewat 30 detik */
function chat_online_ping(PDO $pdo, int $uid): void
{
    $pdo->prepare("INSERT INTO chat_baca (user_id, online_at) VALUES (?, LOCALTIMESTAMP(0))
                   ON CONFLICT (user_id) DO UPDATE SET online_at = EXCLUDED.online_at
                   WHERE chat_baca.online_at IS NULL OR chat_baca.online_at < LOCALTIMESTAMP(0) - INTERVAL '30 seconds'")->execute([$uid]);
}

/** SQL: nama anggota yang online (JSON array) */
const CHAT_ONLINE_SQL = "COALESCE((SELECT json_agg(u.name::text ORDER BY u.name) FROM chat_baca b JOIN users u ON u.id = b.user_id
                          WHERE b.online_at > LOCALTIMESTAMP(0) - INTERVAL '70 seconds' AND u.aktif = 1), '[]'::json)";

/** SQL (1 parameter: id saya): id pesan terakhir yang dibaca tiap anggota LAIN yang aktif → centang di pesan sendiri */
const CHAT_DIBACA_SQL = "COALESCE((SELECT json_agg(b.last_id) FROM chat_baca b JOIN users u ON u.id = b.user_id
                          WHERE u.aktif = 1 AND NOT (u.role = 'karyawan' AND u.tipe = 'guru') AND u.id <> ? AND b.last_id > 0), '[]'::json)";

function chat_rows(array $rows): array
{
    return array_map(static fn(array $r): array => [
        'id' => (int)$r['id'], 'uid' => (int)$r['uid'], 'nama' => (string)$r['nama'], 'foto' => $r['foto'] ?? null,
        'isi' => (string)$r['isi'], 't' => (string)$r['t'], 'hapus' => (bool)$r['hapus'],
    ], $rows);
}

try {
    $pdo = db();
    $me = (int)$user['id'];
    $aksi = (string)($_GET['aksi'] ?? '');

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        chat_online_ping($pdo, $me);
        if ($aksi === 'status') {
            $st = $pdo->prepare('SELECT
                (SELECT count(*) FROM chat_pesan p WHERE p.dihapus_at IS NULL AND p.user_id <> ?
                   AND p.id > COALESCE((SELECT last_id FROM chat_baca WHERE user_id = ?), 0)) AS unread,
                (SELECT COALESCE(max(id), 0) FROM chat_pesan) AS last');
            $st->execute([$me, $me]);
            $r = $st->fetch();
            json_response(['ok' => true, 'unread' => (int)$r['unread'], 'last' => (int)$r['last']]);
        }

        if ($aksi === 'awal') {
            $st = $pdo->prepare('SELECT * FROM (SELECT ' . CHAT_KOLOM . ' FROM chat_pesan p JOIN users u ON u.id = p.user_id
                                 ORDER BY p.id DESC LIMIT 60) x ORDER BY id');
            $st->execute();
            $items = chat_rows($st->fetchAll());
            $st = $pdo->prepare("SELECT COALESCE((SELECT last_id FROM chat_baca WHERE user_id = ?), 0) AS baca,
                (SELECT count(*) FROM users WHERE aktif = 1 AND NOT (role = 'karyawan' AND tipe = 'guru')) AS anggota,
                to_char(LOCALTIMESTAMP(3), 'YYYY-MM-DD HH24:MI:SS.MS') AS now, " . CHAT_ONLINE_SQL . " AS online, " . CHAT_DIBACA_SQL . " AS dibaca");
            $st->execute([$me, $me]);
            $r = $st->fetch();
            json_response(['ok' => true, 'me' => $me, 'items' => $items, 'baca' => (int)$r['baca'],
                'anggota' => (int)$r['anggota'], 'online' => json_decode((string)$r['online'], true) ?: [],
                'dibaca' => json_decode((string)$r['dibaca'], true) ?: [], 'now' => $r['now'], 'lagi' => count($items) === 60]);
        }

        if ($aksi === 'info') {
            $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
            $st = $pdo->prepare('SELECT 1 FROM chat_pesan WHERE id = ? AND user_id = ? AND dihapus_at IS NULL');
            $st->execute([$id ?: 0, $me]);
            if (!$st->fetchColumn()) json_error('Pesan tidak ditemukan.', 404);
            $st = $pdo->prepare("SELECT u.name AS nama, u.foto, (COALESCE(b.last_id, 0) >= ?) AS sudah
                                 FROM users u LEFT JOIN chat_baca b ON b.user_id = u.id
                                 WHERE u.aktif = 1 AND NOT (u.role = 'karyawan' AND u.tipe = 'guru') AND u.id <> ? ORDER BY u.name");
            $st->execute([$id, $me]);
            $hasil = ['dibaca' => [], 'belum' => []];
            foreach ($st->fetchAll() as $r) {
                $hasil[$r['sudah'] ? 'dibaca' : 'belum'][] = ['nama' => (string)$r['nama'], 'foto' => $r['foto'] ?? null];
            }
            json_response(['ok' => true] + $hasil);
        }

        $before = filter_var($_GET['before'] ?? null, FILTER_VALIDATE_INT);
        if ($before) {
            $st = $pdo->prepare('SELECT * FROM (SELECT ' . CHAT_KOLOM . ' FROM chat_pesan p JOIN users u ON u.id = p.user_id
                                 WHERE p.id < ? ORDER BY p.id DESC LIMIT 40) x ORDER BY id');
            $st->execute([$before]);
            $items = chat_rows($st->fetchAll());
            json_response(['ok' => true, 'items' => $items, 'lagi' => count($items) === 40]);
        }

        // Tanya pesan baru — satu query saja supaya cepat (dipanggil tiap ±1,5 detik selama panel terbuka)
        $since = max(0, (int)($_GET['since'] ?? 0));
        $ts = (string)($_GET['ts'] ?? '');
        if (!preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,3})?$/', $ts)) $ts = date('Y-m-d H:i:s');
        $baca = max(0, (int)($_GET['baca'] ?? 0));
        if ($baca) {
            $pdo->prepare('INSERT INTO chat_baca (user_id, last_id) VALUES (?, ?)
                           ON CONFLICT (user_id) DO UPDATE SET last_id = EXCLUDED.last_id WHERE chat_baca.last_id < EXCLUDED.last_id')
                ->execute([$me, $baca]);
        }
        $st = $pdo->prepare("SELECT json_build_object(
            'items', COALESCE((SELECT json_agg(x ORDER BY x.id) FROM (SELECT " . CHAT_KOLOM . " FROM chat_pesan p
                       JOIN users u ON u.id = p.user_id WHERE p.id > ? ORDER BY p.id LIMIT 100) x), '[]'::json),
            'hapus', COALESCE((SELECT json_agg(id) FROM chat_pesan WHERE dihapus_at >= ?::timestamp - INTERVAL '3 seconds'), '[]'::json),
            'ketik', COALESCE((SELECT json_agg(u.name::text) FROM chat_baca b JOIN users u ON u.id = b.user_id
                       WHERE b.ketik_at > LOCALTIMESTAMP(0) - INTERVAL '4 seconds' AND b.user_id <> ?), '[]'::json),
            'online', " . CHAT_ONLINE_SQL . ",
            'dibaca', " . CHAT_DIBACA_SQL . ",
            'now', to_char(LOCALTIMESTAMP(3), 'YYYY-MM-DD HH24:MI:SS.MS')) AS j");
        $st->execute([$since, $ts, $me, $me]);
        $j = json_decode((string)$st->fetchColumn(), true) ?: [];
        $items = array_map(static fn(array $r): array => [
            'id' => (int)$r['id'], 'uid' => (int)$r['uid'], 'nama' => (string)$r['nama'], 'foto' => $r['foto'] ?? null,
            'isi' => (string)$r['isi'], 't' => (string)$r['t'], 'hapus' => (bool)$r['hapus'],
        ], $j['items'] ?? []);
        json_response(['ok' => true, 'items' => $items, 'hapus' => array_map('intval', $j['hapus'] ?? []),
            'ketik' => $j['ketik'] ?? [], 'online' => $j['online'] ?? [], 'dibaca' => $j['dibaca'] ?? [], 'now' => $j['now'] ?? $ts]);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_error('Metode tidak diizinkan.', 405);
    $in = read_json();

    if ($aksi === 'ketik') {
        $pdo->prepare('INSERT INTO chat_baca (user_id, ketik_at) VALUES (?, LOCALTIMESTAMP(0))
                       ON CONFLICT (user_id) DO UPDATE SET ketik_at = EXCLUDED.ketik_at')->execute([$me]);
        json_response(['ok' => true]);
    }

    if ($aksi === 'hapus') {
        $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
        if (!$id) json_error('Pesan tidak ditemukan.', 404);
        $st = $pdo->prepare("UPDATE chat_pesan SET dihapus_at = LOCALTIMESTAMP(3), isi = ''
                             WHERE id = ? AND dihapus_at IS NULL AND (user_id = ? OR ?::boolean)");
        $st->execute([$id, $me, !empty($user['super']) ? 'true' : 'false']);
        if (!$st->rowCount()) json_error('Pesan tidak bisa dihapus.', 403);
        json_response(['ok' => true, 'id' => $id]);
    }

    // Kirim pesan
    $isi = trim(str_replace("\r\n", "\n", (string)($in['isi'] ?? '')));
    $isi = preg_replace("/\n{4,}/", "\n\n\n", $isi);
    if ($isi === '') json_error('Pesan kosong.', 422);
    if (mb_strlen($isi) > CHAT_MAX) json_error('Pesan terlalu panjang (maks. ' . CHAT_MAX . ' huruf).', 422);
    $st = $pdo->prepare("INSERT INTO chat_pesan (user_id, isi) VALUES (?, ?)
                         RETURNING id, to_char(created_at, 'YYYY-MM-DD\"T\"HH24:MI') AS t");
    $st->execute([$me, $isi]);
    $r = $st->fetch();
    $pdo->prepare('INSERT INTO chat_baca (user_id, last_id) VALUES (?, ?)
                   ON CONFLICT (user_id) DO UPDATE SET last_id = GREATEST(chat_baca.last_id, EXCLUDED.last_id), ketik_at = NULL')
        ->execute([$me, (int)$r['id']]);
    json_response(['ok' => true, 'cid' => (string)($in['cid'] ?? ''), 'item' => [
        'id' => (int)$r['id'], 'uid' => $me, 'nama' => (string)$user['name'], 'foto' => $user['foto'] ?? null, 'isi' => $isi, 't' => (string)$r['t'], 'hapus' => false,
    ]]);
} catch (PDOException $e) {
    error_log('[chat] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
