<?php
/**
 * API notifikasi crew (karyawan in-house / freelance & magang) — hanya notifikasi milik akun yang login.
 *   GET                 → { items (20 terbaru), unread, last_id }
 *   GET ?since=<id>     → sama, plus 'baru' = notifikasi dengan id > since (dipakai untuk bunyi "ting" & pop-up)
 *   POST ?aksi=baca {ids?: int[]} → tandai dibaca (tanpa ids = semua) → { unread }
 * Dibuat oleh tx_save() saat akun diplot ke event (includes/notif.php). Front-end: assets/js/notif.js.
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,karyawan,magang');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/notif.php';

$uid = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    $unread = function () use ($uid): int {
        $st = db()->prepare('SELECT COUNT(*) FROM notifikasi WHERE user_id = ? AND dibaca_at IS NULL');
        $st->execute([$uid]);
        return (int)$st->fetchColumn();
    };

    if ($method === 'GET') {
        // Pengingat job 12 jam menumpang polling lonceng (cron Vercel Hobby hanya sekali sehari) — maks. 5 menit sekali
        try { if (notif_job_giliran(db())) notif_job_run(db()); } catch (Throwable $e) { error_log('[job_ingat] ' . $e->getMessage()); }
        $st = db()->prepare('SELECT * FROM notifikasi WHERE user_id = ? ORDER BY id DESC LIMIT 20');
        $st->execute([$uid]);
        $items = array_map('notif_row', $st->fetchAll());
        $since = isset($_GET['since']) && is_numeric($_GET['since']) ? (int)$_GET['since'] : null;
        json_response([
            'ok' => true, 'items' => $items, 'unread' => $unread(),
            'last_id' => $items ? $items[0]['id'] : 0,
            'baru' => $since === null ? [] : array_values(array_filter($items, fn($n) => $n['id'] > $since && !$n['dibaca'])),
        ]);
    }

    if ($method === 'POST' && ($_GET['aksi'] ?? '') === 'baca') {
        $in = read_json();
        $ids = array_values(array_filter(array_map('intval', (array)($in['ids'] ?? [])), fn($v) => $v > 0));
        if ($ids) {
            $st = db()->prepare('UPDATE notifikasi SET dibaca_at = LOCALTIMESTAMP(0) WHERE user_id = ? AND dibaca_at IS NULL
                                 AND id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
            $st->execute(array_merge([$uid], array_slice($ids, 0, 200)));
        } else {
            db()->prepare('UPDATE notifikasi SET dibaca_at = LOCALTIMESTAMP(0) WHERE user_id = ? AND dibaca_at IS NULL')->execute([$uid]);
        }
        json_response(['ok' => true, 'unread' => $unread()]);
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[notif] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
