<?php
/**
 * API notifikasi crew (karyawan in-house / freelance & magang) — hanya notifikasi milik akun yang login.
 *   GET                 → { items (20 terbaru), unread, last_id }
 *   GET ?since=<id>     → sama, plus 'baru' = notifikasi dengan id > since (dipakai untuk bunyi "ting" & pop-up)
 *   POST ?aksi=baca {ids?: int[]} → tandai dibaca (tanpa ids = semua) → { unread }
 *   GET  ?aksi=penerima            → (Admin) daftar akun aktif yang bisa dikirimi pesan
 *   POST ?aksi=kirim {ke: int[], judul?, pesan} → (Admin) kirim pesan manual: lonceng + Web Push ke penerima → { terkirim }
 * Dibuat oleh tx_save() saat akun diplot ke event (includes/notif.php). Front-end: assets/js/notif.js.
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,karyawan,magang');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/notif.php';
require_once __DIR__ . '/../includes/pengingat.php';

$uid = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    $unread = function () use ($uid): int {
        $st = db()->prepare('SELECT COUNT(*) FROM notifikasi WHERE user_id = ? AND dibaca_at IS NULL');
        $st->execute([$uid]);
        return (int)$st->fetchColumn();
    };

    /* ---------- Kirim pesan manual (khusus Admin & Super Admin) ---------- */
    $aksi = (string)($_GET['aksi'] ?? '');
    if ($aksi === 'penerima' || $aksi === 'kirim') {
        if (($user['role'] ?? '') !== 'admin') json_error('Hanya Admin yang bisa mengirim pesan.', 403);
        // Penerima: Admin & karyawan aktif (in-house, freelance, magang); guru tidak memakai lonceng; diri sendiri dilewati
        $st = db()->prepare("SELECT id, name, role, tipe, EXISTS (SELECT 1 FROM push_langganan p WHERE p.user_id = users.id) AS hp FROM users
                              WHERE aktif = 1 AND id <> ? AND (role = 'admin' OR (role = 'karyawan' AND COALESCE(tipe, 'inhouse') <> 'guru'))
                              ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, name");
        $st->execute([$uid]);
        $orang = [];
        foreach ($st->fetchAll() as $r) {
            $area = user_area($r);
            $orang[(int)$r['id']] = [
                'id' => (int)$r['id'], 'name' => $r['name'], 'hp' => (bool)$r['hp'],   // hp = punya HP/browser terdaftar Web Push
                'grup' => $area === 'admin' ? 'Admin' : ($area === 'magang' ? 'Magang' : (normal_tipe($r['tipe']) === 'freelance' ? 'Freelance' : 'In-house')),
                'link' => $area === 'admin' ? 'dashboard.php' : ($area === 'magang' ? 'magang/beranda.php' : 'karyawan/beranda.php'),
            ];
        }
        if ($method === 'GET' && $aksi === 'penerima') {
            $urut = ['Admin' => 0, 'In-house' => 1, 'Freelance' => 2, 'Magang' => 3];
            $list = array_values(array_map(fn($o) => array_diff_key($o, ['link' => 1]), $orang));
            usort($list, fn($x, $y) => [$urut[$x['grup']], mb_strtolower($x['name'])] <=> [$urut[$y['grup']], mb_strtolower($y['name'])]);
            json_response(['ok' => true, 'items' => $list]);
        }
        if ($method === 'POST' && $aksi === 'kirim') {
            $in = read_json();
            $ke = array_values(array_unique(array_filter(array_map('intval', (array)($in['ke'] ?? [])), fn($v) => isset($orang[$v]))));
            $pesan = trim(preg_replace('/[ \t]+/u', ' ', (string)($in['pesan'] ?? '')));
            $judul = trim(preg_replace('/\s+/u', ' ', (string)($in['judul'] ?? '')));
            if (!$ke) json_error('Pilih minimal satu penerima.', 422);
            if (count($ke) > 100) json_error('Maksimal 100 penerima sekali kirim.', 422);
            if ($pesan === '') json_error('Tulis pesannya dulu.', 422);
            if (mb_strlen($pesan) > 500) json_error('Pesan maksimal 500 karakter.', 422);
            if (mb_strlen($judul) > 100) json_error('Judul maksimal 100 karakter.', 422);
            if ($judul === '') $judul = 'Pesan dari ' . explode(' ', trim((string)$user['name']))[0];
            $pdo = db();
            $ins = $pdo->prepare("INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, 'pesan', ?, ?, ?, ?) RETURNING id");
            $pdo->beginTransaction();
            $nid = [];
            foreach ($ke as $id) {
                $ins->execute([$id, $judul, $pesan, $orang[$id]['link'], $uid]);   // ref_id = pengirim
                $nid[$id] = (int)$ins->fetchColumn();
            }
            $pdo->commit();
            // Web Push dikirim LANGSUNG (bukan di akhir request) supaya pengirim tahu notifikasi HP benar-benar masuk ke siapa.
            // Penerima tanpa langganan push (izin notifikasi belum diaktifkan / iPhone belum Tambah ke Layar Utama) tetap dapat di lonceng.
            $hpOk = []; $tanpaHp = []; $gagal = [];
            foreach ($ke as $id) {
                try {
                    $h = push_kirim_user($id, ['title' => $judul, 'body' => $pesan, 'url' => $orang[$id]['link'],
                                                'tag' => 'mh-notif-' . $nid[$id], 'id' => $nid[$id], 'jenis' => 'pesan']);
                } catch (Throwable $e) {
                    error_log('[notif kirim] push ' . $id . ': ' . $e->getMessage());
                    $h = ['kirim' => -1, 'ok' => 0, 'hapus' => 0];
                }
                if ($h['ok'] > 0) $hpOk[] = $orang[$id]['name'];
                elseif ($h['kirim'] === 0 || ($h['kirim'] > 0 && $h['hapus'] === $h['kirim'])) $tanpaHp[] = $orang[$id]['name'];   // tak ada / langganan kedaluwarsa
                else $gagal[] = $orang[$id]['name'];
            }
            json_response(['ok' => true, 'terkirim' => count($ke), 'hp_ok' => $hpOk, 'tanpa_hp' => $tanpaHp, 'hp_gagal' => $gagal]);
        }
        json_error('Metode tidak diizinkan.', 405);
    }

    if ($method === 'GET') {
        // Pengingat job 12 jam menumpang polling lonceng (cron Vercel Hobby hanya sekali sehari) — maks. 5 menit sekali
        try { if (notif_job_giliran(db())) notif_job_run(db()); } catch (Throwable $e) { error_log('[job_ingat] ' . $e->getMessage()); }
        try { pengingat_kirim(db()); } catch (Throwable $e) { error_log('[pengingat] ' . $e->getMessage()); }   // pengingat pribadi yang sudah jamnya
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
