<?php
/**
 * API Tugas pasca-event (includes/tugas.php)
 * ADMIN
 *   GET  [?status=aktif|semua|selesai&pic_id=&transaction_id=]  → {items, hitung, pics, today}
 *   GET  ?tx=kata                                               → cari transaksi (invoice, event, klien) untuk form
 *   POST {transaction_id?, judul, pic_id?, deadline, catatan?, link_hasil?, status?}  → tambah satu tugas
 *   POST {template: true, transaction_id, pic_id?, layanan?: []}  → tambah tugas standar (umum + layanan terpilih; kosong = semua) dari tanggal event
 *   POST {batch: true, transaction_id?, pic_id?, catatan?, tugas: [{judul, deadline}]}  → jadwalkan beberapa tugas sekaligus (1 notifikasi)
 *   PUT  {id, ...sama dengan POST}                               → ubah
 *   DELETE ?id=                                                  → hapus
 *   GET  ?layanan=1                                             → layanan & tugas standar (Pengaturan)
 *   PUT  {layanan_set: [{key, label, tugas: [{judul, hari}]}]}   → simpan layanan & tugas standar
 *   GET  ?reminder=1                                            → pratinjau pengingat hari ini (tidak mengirim)
 *   POST {reminder: true}                                       → kirim notifikasi pengingat sekarang (sama dengan cron pagi)
 *   POST {klien_kirim: ID}                                       → kirim hasil ke klien (includes/tugas-klien.php) → + klien: {kode, wa, …}
 *   POST {klien_link: ID transaksi, baru?: true}                 → link klien event ini; baru = ganti kode (link lama mati)
 *   GET  ?riwayat=ID                                             → jawaban klien untuk satu tugas
 * KARYAWAN / INTERN (hanya tugas dengan pic_id = dirinya)
 *   GET                                                         → {items, hitung}
 *   PUT  {id, status, link_hasil?}                               → ubah status / link hasil
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,karyawan,magang');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/tugas.php';
require_once __DIR__ . '/../includes/notif.php';
require_once __DIR__ . '/../includes/tugas-klien.php';
require_once __DIR__ . '/../includes/fonnte.php';

$admin = user_area($user) === 'admin';
$uid = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'];

/** Data form (admin) → kolom tabel */
function tugas_input(array $in): array
{
    $judul = trim(preg_replace('/\s+/u', ' ', (string)($in['judul'] ?? '')));
    if ($judul === '' || mb_strlen($judul) > 120) json_error('Isi nama tugas (maks. 120 karakter).', 422);
    $deadline = tugas_date($in['deadline'] ?? null);
    if (!$deadline) json_error('Isi tanggal deadline.', 422);
    $status = (string)($in['status'] ?? 'belum');
    if (!isset(TUGAS_STATUS[$status])) json_error('Status tidak dikenal.', 422);
    $catatan = trim((string)($in['catatan'] ?? ''));
    if (mb_strlen($catatan) > 1000) json_error('Catatan maksimal 1000 karakter.', 422);
    $link = tugas_link($in['link_hasil'] ?? '');
    if ($link === false) json_error('Link hasil harus diawali http:// atau https://', 422);
    $tx = null;
    if (!empty($in['transaction_id'])) {
        $st = db()->prepare('SELECT id FROM transactions WHERE id = ?');
        $st->execute([(int)$in['transaction_id']]);
        $tx = $st->fetchColumn();
        if ($tx === false) json_error('Transaksi tidak ditemukan.', 422);
        $tx = (int)$tx;
    }
    return ['transaction_id' => $tx, 'judul' => $judul, 'pic_id' => tugas_pic($in['pic_id'] ?? null), 'deadline' => $deadline,
            'status' => $status, 'catatan' => $catatan === '' ? null : $catatan, 'link_hasil' => $link === '' ? null : $link];
}

/** Data untuk membagikan link klien satu event */
function klien_bagikan(int $txId, bool $baru = false): array
{
    $st = db()->prepare('SELECT t.event_name, t.invoice_no, c.name, c.whatsapp FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id WHERE t.id = ?');
    $st->execute([$txId]);
    $r = $st->fetch();
    if (!$r) json_error('Event tidak ditemukan.', 404);
    return ['transaction_id' => $txId, 'kode' => klien_kode($txId, $baru), 'event' => trim((string)$r['event_name']) ?: $r['invoice_no'],
            'client' => $r['name'], 'wa' => fonnte_nomor((string)$r['whatsapp'])];
}

function tugas_response(bool $admin, int $uid, int $code = 200, array $plus = []): never
{
    $f = $admin ? ['status' => $_GET['status'] ?? 'aktif', 'pic_id' => $_GET['pic_id'] ?? null, 'transaction_id' => $_GET['transaction_id'] ?? null]
                : ['status' => 'aktif', 'pic_id' => $uid];
    if (!in_array($f['status'], ['aktif', 'semua', 'selesai'], true)) $f['status'] = 'aktif';
    $items = tugas_list($f);
    $out = ['ok' => true, 'items' => $items, 'hitung' => tugas_hitung($items), 'today' => tugas_today()];
    if ($admin) {
        $out['pics'] = array_map(fn($a) => ['id' => $a['id'], 'name' => $a['name'], 'tipe' => $a['tipe']], crew_accounts());
        $out['template'] = array_map(fn($t) => ['judul' => $t[0], 'hari' => $t[1], 'layanan' => $t[2], 'label' => $t[3]], tugas_template());
        $out['layanan'] = [];
        foreach (tugas_layanan() as $key => [$label]) if ($key !== 'umum') $out['layanan'][] = ['key' => $key, 'label' => $label];
    }
    json_response($out + $plus, $code);
}

try {
    if ($method === 'GET') {
        if ($admin && isset($_GET['reminder'])) json_response(['ok' => true] + tugas_reminder_run(false));
        if ($admin && isset($_GET['riwayat'])) json_response(['ok' => true, 'riwayat' => klien_riwayat((int)$_GET['riwayat'])]);
        if ($admin && isset($_GET['layanan'])) json_response(['ok' => true, 'layanan' => tugas_layanan_list()]);
        if ($admin && isset($_GET['tx'])) {
            $q = trim((string)$_GET['tx']);
            $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $q) . '%';
            // Event yang sudah punya tugas disembunyikan (supaya tidak dijadwalkan dobel); &semua=1 menampilkannya juga
            $semua = ($_GET['semua'] ?? '') === '1' ? 1 : 0;
            // Tugas = pekerjaan sesudah hari H → hanya event yang sudah lewat / hari ini (event mendatang disembunyikan)
            $where = "t.status <> 'Batal' AND (t.event_date IS NULL OR t.event_date <= CURRENT_DATE) AND (? = '' OR t.invoice_no ILIKE ? OR t.event_name ILIKE ? OR c.name ILIKE ?)";
            $st = db()->prepare("SELECT t.id, t.invoice_no, t.event_name, t.event_date, t.status, c.name AS client,
                    (SELECT COUNT(*) FROM tugas g WHERE g.transaction_id = t.id) AS tugas
                FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
                WHERE $where AND (? = 1 OR NOT EXISTS (SELECT 1 FROM tugas g WHERE g.transaction_id = t.id))
                ORDER BY t.event_date DESC NULLS LAST, t.id DESC LIMIT 20");
            $st->execute([$q, $like, $like, $like, $semua]);
            $rows = $st->fetchAll();
            $hidden = 0;
            if (!$semua) {
                $st = db()->prepare("SELECT COUNT(*) FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
                    WHERE $where AND EXISTS (SELECT 1 FROM tugas g WHERE g.transaction_id = t.id)");
                $st->execute([$q, $like, $like, $like]);
                $hidden = (int)$st->fetchColumn();
            }
            json_response(['ok' => true, 'hidden' => $hidden, 'items' => array_map(fn($r) => [
                'id' => (int)$r['id'], 'invoice_no' => $r['invoice_no'], 'event' => $r['event_name'], 'event_date' => $r['event_date'],
                'status' => $r['status'], 'client' => $r['client'], 'tugas' => (int)$r['tugas'],
            ], $rows)]);
        }
        tugas_response($admin, $uid);
    }

    $in = read_json();

    if (!$admin) {
        // Karyawan / intern: hanya status & link hasil tugas miliknya
        if ($method !== 'PUT') json_error('Akses ditolak.', 403);
        $id = (int)($in['id'] ?? 0);
        $t = tugas_get($id);
        if (!$t || $t['pic_id'] !== $uid) json_error('Tugas tidak ditemukan.', 404);
        if ($t['status'] === 'selesai') json_error('Tugas ini sudah disetujui Admin — tidak bisa diubah lagi.', 409);
        $status = (string)($in['status'] ?? $t['status']);
        // Selesai hanya lewat persetujuan Admin; karyawan: Belum mulai / Dikerjakan / Review (kumpulkan hasil)
        if ($status === 'selesai') json_error('Tugas ditandai Selesai oleh Admin setelah hasilnya dicek. Kumpulkan link hasil dulu.', 422);
        if (!in_array($status, ['belum', 'proses', 'review'], true)) json_error('Status tidak dikenal.', 422);
        $link = array_key_exists('link_hasil', $in) ? tugas_link($in['link_hasil']) : ($t['link_hasil'] ?? '');
        if ($link === false) json_error('Link hasil harus diawali http:// atau https://', 422);
        if ($status === 'review' && $link === '') json_error('Tempel link hasil dulu sebelum dikumpulkan.', 422);
        // Hasil sudah di klien lalu diganti / ditarik crew → keluar dari klien, dicek Admin lagi
        if ($t['klien_status'] === 'menunggu' && ($status !== 'review' || $link !== (string)$t['link_hasil'])) {
            db()->prepare("UPDATE tugas SET klien_status = NULL WHERE id = ? AND klien_status = 'menunggu'")->execute([$id]);
            if ($status === 'review') notif_admin(db(), 'tugas', '🔄 Link hasil diganti: ' . $t['judul'], ($t['pic'] ?: 'Crew') . ' mengganti link yang sudah dikirim ke klien. Cek lalu kirim ulang.', 'jadwal.php?tab=tugas', $id);
        }
        db()->prepare("UPDATE tugas SET status = ?, link_hasil = ?, updated_at = LOCALTIMESTAMP(0), " . TUGAS_REVISI_SQL . ",
                         selesai_at = CASE WHEN ? = 'selesai' THEN COALESCE(selesai_at, LOCALTIMESTAMP(0)) ELSE NULL END WHERE id = ?")
            ->execute([$status, $link === '' ? null : $link, $status, $status, $id]);
        log_activity($uid, 'tugas_status', 'tugas', $id, ['status' => $status]);
        // Kabari Admin: crew mulai mengerjakan / mengumpulkan hasil
        if ($status !== $t['status'] && in_array($status, ['proses', 'review'], true)) {
            $ev = notif_event($t);
            if ($status === 'review') {
                notif_admin(db(), 'tugas', '📥 Hasil masuk: ' . $t['judul'], ($t['pic'] ?: 'Crew') . ' mengumpulkan hasil' . ($ev !== '' ? ' · ' . $ev : '') . '. Cek & setujui sekarang.', 'jadwal.php?tab=tugas', $id);
            } else {
                notif_admin(db(), 'tugas', '▶️ Mulai dikerjakan: ' . $t['judul'], ($t['pic'] ?: 'Crew') . ($ev !== '' ? ' · ' . $ev : '') . ' · deadline ' . notif_tgl((string)$t['deadline']) . ' (' . notif_sisa((string)$t['deadline']) . ').', 'jadwal.php?tab=tugas', $id);
            }
        }
        tugas_response(false, $uid);
    }

    // Pengaturan › Layanan & Tugas Standar: simpan seluruh daftar
    if ($method === 'PUT' && isset($in['layanan_set'])) {
        if (!is_array($in['layanan_set'])) json_error('Data layanan tidak valid.', 422);
        $lay = tugas_layanan_clean($in['layanan_set']);
        tugas_layanan_save($lay, $uid);
        log_activity($uid, 'tugas_layanan', 'pengaturan', null, ['layanan' => count($lay)]);
        json_response(['ok' => true, 'layanan' => array_map(fn($k, $v) => ['key' => $k, 'label' => $v[0],
            'tugas' => array_map(fn($t) => ['judul' => $t[0], 'hari' => $t[1]], $v[1])], array_keys($lay), $lay)]);
    }

    if ($method === 'POST' && !empty($in['reminder'])) {
        $h = tugas_reminder_run(true);
        log_activity($uid, 'tugas_pengingat', 'tugas', null, ['notif' => $h['notif'], 'tugas' => $h['tugas']]);
        json_response(['ok' => true] + $h);
    }

    if ($method === 'POST' && !empty($in['klien_kirim'])) {
        $t = tugas_get((int)$in['klien_kirim']);
        if (!$t) json_error('Tugas tidak ditemukan.', 404);
        klien_kirim($t);
        log_activity($uid, 'tugas_klien_kirim', 'tugas', $t['id'], ['link' => $t['link_hasil']]);
        tugas_response(true, $uid, 200, ['klien' => klien_bagikan($t['transaction_id'])]);
    }
    if ($method === 'POST' && !empty($in['klien_link'])) {
        $baru = !empty($in['baru']);
        $kl = klien_bagikan((int)$in['klien_link'], $baru);
        if ($baru) log_activity($uid, 'tugas_klien_link_baru', 'transactions', $kl['transaction_id']);
        json_response(['ok' => true, 'klien' => $kl]);
    }

    // Jadwalkan post-pro: beberapa tugas sekaligus untuk satu event + satu crew (1 notifikasi saja)
    if ($method === 'POST' && !empty($in['batch'])) {
        $list = is_array($in['tugas'] ?? null) ? array_slice($in['tugas'], 0, 40) : [];
        if (!$list) json_error('Pilih minimal satu tugas.', 422);
        $rows = [];
        foreach ($list as $x) {
            if (!is_array($x)) continue;
            $rows[] = tugas_input(['transaction_id' => $in['transaction_id'] ?? null, 'pic_id' => $in['pic_id'] ?? null,
                'judul' => $x['judul'] ?? '', 'deadline' => $x['deadline'] ?? null, 'catatan' => $in['catatan'] ?? '', 'status' => 'belum']);
        }
        if (!$rows) json_error('Pilih minimal satu tugas.', 422);
        $sudah = [];
        if ($rows[0]['transaction_id'] !== null) {
            $ada = db()->prepare('SELECT lower(judul::text) FROM tugas WHERE transaction_id = ?');
            $ada->execute([$rows[0]['transaction_id']]);
            $sudah = array_flip($ada->fetchAll(PDO::FETCH_COLUMN));
        }
        $pdo = db();
        $pdo->beginTransaction();
        $ins = $pdo->prepare("INSERT INTO tugas (transaction_id, judul, pic_id, deadline, status, catatan, dibuat_oleh) VALUES (?, ?, ?, ?, 'belum', ?, ?) RETURNING id");
        $baru = [];
        foreach ($rows as $d) {
            $k = mb_strtolower($d['judul']);
            if (isset($sudah[$k])) continue;   // tidak dobel di event yang sama
            $sudah[$k] = true;
            $ins->execute([$d['transaction_id'], $d['judul'], $d['pic_id'], $d['deadline'], $d['catatan'], $uid]);
            $baru[] = ['id' => (int)$ins->fetchColumn(), 'judul' => $d['judul'], 'deadline' => $d['deadline']];
        }
        $pdo->commit();
        if (!$baru) json_error('Semua tugas itu sudah ada di event ini.', 409);
        $pic = $rows[0]['pic_id'];
        if ($pic) {
            usort($baru, fn($a, $b) => strcmp($a['deadline'], $b['deadline']) ?: $a['id'] <=> $b['id']);
            $ev = null;
            if ($rows[0]['transaction_id'] !== null) {
                $st = db()->prepare('SELECT event_name FROM transactions WHERE id = ?');
                $st->execute([$rows[0]['transaction_id']]);
                $ev = $st->fetchColumn() ?: null;
            }
            $dl1 = (string)$baru[0]['deadline'];
            if (count($baru) === 1) {
                notif_tugas(db(), $pic, 'tugas', '📌 Tugas baru: ' . $baru[0]['judul'],
                    notif_tugas_isi(['event' => $ev, 'deadline' => $dl1]), $baru[0]['id']);
            } else {
                notif_tugas(db(), $pic, 'tugas', '📌 ' . count($baru) . ' tugas baru' . ($ev ? ' · ' . $ev : ''),
                    implode(', ', array_map(fn($r) => $r['judul'], $baru)) . '. Yang pertama deadline ' . notif_tgl($dl1) . ' (' . notif_sisa($dl1) . ').', $baru[0]['id']);
            }
        }
        log_activity($uid, 'tugas_jadwal', 'tugas', $baru[0]['id'], ['jumlah' => count($baru), 'pic_id' => $pic]);
        tugas_response(true, $uid, 201);
    }

    if ($method === 'POST' && !empty($in['template'])) {
        $txId = (int)($in['transaction_id'] ?? 0);
        $st = db()->prepare('SELECT id, event_date, event_name FROM transactions WHERE id = ?');
        $st->execute([$txId]);
        $tx = $st->fetch();
        if (!$tx) json_error('Pilih transaksi dulu.', 422);
        if (!$tx['event_date']) json_error('Transaksi ini belum punya tanggal event — isi tugas satu per satu.', 422);
        $pic = tugas_pic($in['pic_id'] ?? null);
        $ada = db()->prepare('SELECT lower(judul::text) FROM tugas WHERE transaction_id = ?');
        $ada->execute([$txId]);
        $sudah = array_flip($ada->fetchAll(PDO::FETCH_COLUMN));
        $ins = db()->prepare("INSERT INTO tugas (transaction_id, judul, pic_id, deadline, dibuat_oleh) VALUES (?, ?, ?, CAST(? AS date) + CAST(? AS integer), ?)");
        $n = 0;
        // Layanan terpilih (selain umum); kosong = semua tugas standar
        $lay = array_values(array_filter((array)($in['layanan'] ?? []), fn($k) => is_string($k) && $k !== 'umum' && isset(tugas_layanan()[$k])));
        foreach (tugas_template($lay ?: null) as [$judul, $hari]) {
            if (isset($sudah[mb_strtolower($judul)])) continue;   // tidak dobel
            $ins->execute([$txId, $judul, $pic, $tx['event_date'], $hari, $uid]);
            $n++;
        }
        if ($n === 0) json_error('Semua tugas standar sudah ada di transaksi ini.', 409);
        if ($pic) {
            $st = db()->prepare('SELECT id, judul, deadline FROM tugas WHERE transaction_id = ? AND pic_id = ? AND status <> \'selesai\' ORDER BY deadline, id');
            $st->execute([$txId, $pic]);
            $rows = $st->fetchAll();
            if ($rows) notif_tugas(db(), $pic, 'tugas', '📌 ' . $n . ' tugas baru · ' . ($tx['event_name'] ?: 'event'),
                implode(', ', array_map(fn($r) => $r['judul'], $rows)) . '. Yang pertama deadline ' . notif_tgl((string)$rows[0]['deadline'])
                . ' (' . notif_sisa((string)$rows[0]['deadline']) . ').', (int)$rows[0]['id']);
        }
        tugas_response(true, $uid, 201);
    }

    if ($method === 'POST') {
        $d = tugas_input($in);
        if ($d['transaction_id'] !== null) {   // tugas yang sama untuk event yang sama → dobel
            $st = db()->prepare('SELECT 1 FROM tugas WHERE transaction_id = ? AND lower(judul::text) = ?');
            $st->execute([$d['transaction_id'], mb_strtolower($d['judul'])]);
            if ($st->fetchColumn()) json_error('Tugas "' . $d['judul'] . '" untuk event ini sudah ada — kumpulkan hasilnya di tugas yang sudah ada.', 409);
        }
        $st = db()->prepare("INSERT INTO tugas (transaction_id, judul, pic_id, deadline, status, catatan, link_hasil, dibuat_oleh, selesai_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'selesai' THEN LOCALTIMESTAMP(0) END) RETURNING id");
        $st->execute([$d['transaction_id'], $d['judul'], $d['pic_id'], $d['deadline'], $d['status'], $d['catatan'], $d['link_hasil'], $uid, $d['status']]);
        $baru = tugas_get((int)$st->fetchColumn());
        if ($baru && $baru['pic_id'] && $baru['status'] !== 'selesai') notif_tugas(db(), $baru['pic_id'], 'tugas', '📌 Tugas baru: ' . $baru['judul'], notif_tugas_isi($baru), $baru['id']);
        tugas_response(true, $uid, 201);
    }

    if ($method === 'PUT') {
        $id = (int)($in['id'] ?? 0);
        $lama = tugas_get($id);
        if (!$lama) json_error('Tugas tidak ditemukan.', 404);
        $d = tugas_input($in);
        db()->prepare("UPDATE tugas SET transaction_id = ?, judul = ?, pic_id = ?, deadline = ?, status = ?, catatan = ?, link_hasil = ?,
                         updated_at = LOCALTIMESTAMP(0), " . TUGAS_REVISI_SQL . ",
                         klien_status = CASE WHEN klien_status = 'menunggu' AND ? <> 'review' THEN NULL ELSE klien_status END,
                         selesai_at = CASE WHEN ? = 'selesai' THEN COALESCE(selesai_at, LOCALTIMESTAMP(0)) ELSE NULL END
                       WHERE id = ?")
            ->execute([$d['transaction_id'], $d['judul'], $d['pic_id'], $d['deadline'], $d['status'], $d['catatan'], $d['link_hasil'], $d['status'], $d['status'], $d['status'], $id]);
        $baru = tugas_get($id);
        if ($baru && $baru['pic_id']) {
            $isi = notif_tugas_isi($baru);
            if ($baru['pic_id'] !== $lama['pic_id'] && $baru['status'] !== 'selesai') {
                notif_tugas(db(), $baru['pic_id'], 'tugas', '📌 Tugas baru: ' . $baru['judul'], $isi, $id);
            } elseif ($baru['status'] === 'selesai' && $lama['status'] !== 'selesai') {
                notif_tugas(db(), $baru['pic_id'], 'tugas', '✅ Disetujui: ' . $baru['judul'], 'Mantap, hasilmu sudah diterima Admin. Terima kasih!', $id);
            } elseif ($lama['status'] === 'review' && in_array($baru['status'], ['belum', 'proses'], true)) {
                notif_tugas(db(), $baru['pic_id'], 'tugas', '✏️ Perlu revisi: ' . $baru['judul'], ($baru['catatan'] ? '"' . $baru['catatan'] . '" — ' : '')
                    . 'kumpulkan lagi paling lambat ' . notif_tgl((string)$baru['deadline']) . ' (' . notif_sisa((string)$baru['deadline']) . ').', $id);
            } elseif ($baru['deadline'] !== $lama['deadline'] && $baru['status'] !== 'selesai') {
                notif_tugas(db(), $baru['pic_id'], 'tugas', '📅 Deadline baru: ' . $baru['judul'], 'Sekarang ' . notif_tgl((string)$baru['deadline']) . ' (' . notif_sisa((string)$baru['deadline']) . ')'
                    . (notif_event($baru) !== '' ? ' · ' . notif_event($baru) : '') . '.', $id);
            }
        }
        tugas_response(true, $uid);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        $t = tugas_get($id);
        if (!$t) json_error('Tugas tidak ditemukan.', 404);
        db()->prepare('DELETE FROM tugas WHERE id = ?')->execute([$id]);
        log_activity($uid, 'tugas_hapus', 'tugas', $id, ['judul' => $t['judul'], 'deadline' => $t['deadline']]);
        tugas_response(true, $uid);
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[tugas] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
