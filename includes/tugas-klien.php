<?php
/**
 * Persetujuan & revisi KLIEN untuk hasil tugas pasca-event (migrasi 62; hasil.php, api/hasil.php, tab Tugas & Deadline).
 *
 * Alur: crew mengumpulkan hasil (status review) → Admin mengecek → "Kirim ke klien" (klien_status = menunggu) →
 *   klien Setujui     → tugas selesai (klien_status = setuju)
 *   klien Minta revisi → tugas kembali Dikerjakan, revisi +1, catatan = pesan klien, deadline = hari ini + KLIEN_REVISI_HARI
 *                        (klien_status = revisi); hasil barunya dicek Admin lagi sebelum dikirim ulang.
 * Satu kode link per event (tugas_klien_link). Klien hanya melihat tugas yang pernah dikirim kepadanya (klien_kirim_at terisi),
 * dan link hasil hanya tampil saat menunggu jawabannya atau sudah selesai. Semua jawaban dicatat di tugas_klien_respon.
 */
declare(strict_types=1);
require_once __DIR__ . '/tugas.php';
require_once __DIR__ . '/notif.php';

const KLIEN_REVISI_HARI = 2;

/** Event pemilik kode link, atau null */
function klien_event(string $k): ?array
{
    if (!preg_match('/^[a-f0-9]{32}$/', $k)) return null;
    $st = db()->prepare('SELECT t.id, t.event_name, t.invoice_no, t.event_date, c.name AS client
                         FROM tugas_klien_link l JOIN transactions t ON t.id = l.transaction_id
                         LEFT JOIN customers c ON c.id = t.customer_id WHERE l.kode = ?');
    $st->execute([$k]);
    return $st->fetch() ?: null;
}

/** Data halaman klien (tanpa nama crew, catatan internal, atau harga) */
function klien_halaman(string $k): ?array
{
    $ev = klien_event($k);
    if (!$ev) return null;
    $st = db()->prepare("SELECT id, judul, status, klien_status, klien_kirim_at, link_hasil,
                                (SELECT r.pesan FROM tugas_klien_respon r WHERE r.tugas_id = g.id AND r.aksi = 'revisi' ORDER BY r.id DESC LIMIT 1) AS pesan
                         FROM tugas g WHERE transaction_id = ? AND klien_kirim_at IS NOT NULL ORDER BY id");
    $st->execute([$ev['id']]);
    return [
        'event' => trim((string)$ev['event_name']) ?: (string)$ev['invoice_no'], 'client' => $ev['client'],
        'tanggal' => $ev['event_date'] ? tgl_id((string)$ev['event_date']) : null,
        'items' => array_map(function ($r) {
            $tahap = $r['status'] === 'selesai' ? 'selesai' : ($r['status'] === 'review' && $r['klien_status'] === 'menunggu' ? 'menunggu' : 'proses');
            return ['id' => (int)$r['id'], 'judul' => $r['judul'], 'tahap' => $tahap,
                    'versi' => $r['klien_kirim_at'], 'link' => $tahap === 'proses' ? null : $r['link_hasil'],
                    'pesan' => $tahap === 'proses' && $r['klien_status'] === 'revisi' ? $r['pesan'] : null];
        }, $st->fetchAll()),
    ];
}

/** Kode link event ini; dibuat bila belum ada, diganti bila $baru (link lama langsung mati) */
function klien_kode(int $txId, bool $baru = false): string
{
    $st = db()->prepare('INSERT INTO tugas_klien_link (transaction_id, kode) VALUES (?, ?)
                         ON CONFLICT (transaction_id) DO UPDATE SET kode = CASE WHEN ?::int = 1 THEN EXCLUDED.kode ELSE tugas_klien_link.kode END
                         RETURNING kode');
    $st->execute([$txId, bin2hex(random_bytes(16)), $baru ? 1 : 0]);
    return (string)$st->fetchColumn();
}

/** Admin: tandai hasil dikirim ke klien */
function klien_kirim(array $t): void
{
    if (!$t['transaction_id']) json_error('Tugas tanpa event tidak bisa dikirim ke klien.', 422);
    if (!$t['link_hasil']) json_error('Isi link hasil dulu sebelum dikirim ke klien.', 422);
    $st = db()->prepare("UPDATE tugas SET klien_status = 'menunggu', klien_kirim_at = LOCALTIMESTAMP(3), updated_at = LOCALTIMESTAMP(0)
                         WHERE id = ? AND status = 'review'");
    $st->execute([$t['id']]);
    if (!$st->rowCount()) json_error('Hanya hasil yang sudah dikumpulkan yang bisa dikirim ke klien.', 409);
}

/** Klien menjawab. $versi = klien_kirim_at yang ia lihat: hasil yang sudah diganti / dijawab tidak ikut disetujui. */
function klien_jawab(string $k, int $id, string $versi, string $aksi, string $nama, string $pesan): void
{
    $ev = klien_event($k);
    if (!$ev) json_error('Link tidak berlaku. Minta link terbaru ke Admin Visual Production.', 404);
    $pdo = db();
    $pdo->beginTransaction();
    $st = $pdo->prepare("SELECT id, link_hasil, klien_kirim_at FROM tugas WHERE id = ? AND transaction_id = ? AND status = 'review' AND klien_status = 'menunggu' FOR UPDATE");
    $st->execute([$id, $ev['id']]);
    $r = $st->fetch();
    if (!$r || $r['klien_kirim_at'] !== $versi) {
        $pdo->rollBack();
        json_error('Hasil ini sudah dijawab atau sudah diperbarui. Muat ulang halaman.', 409);
    }
    if ($aksi === 'setuju') {
        $pdo->prepare("UPDATE tugas SET status = 'selesai', klien_status = 'setuju', selesai_at = LOCALTIMESTAMP(0), updated_at = LOCALTIMESTAMP(0) WHERE id = ?")->execute([$id]);
    } else {
        $pdo->prepare("UPDATE tugas SET status = 'proses', klien_status = 'revisi', revisi = revisi + 1, catatan = ?,
                         deadline = CURRENT_DATE + ?::int, selesai_at = NULL, updated_at = LOCALTIMESTAMP(0) WHERE id = ?")->execute([$pesan, KLIEN_REVISI_HARI, $id]);
    }
    $pdo->prepare('INSERT INTO tugas_klien_respon (tugas_id, aksi, nama, pesan, link_hasil) VALUES (?, ?, ?, ?, ?)')
        ->execute([$id, $aksi, $nama, $pesan === '' ? null : $pesan, $r['link_hasil']]);
    $pdo->commit();

    // Notifikasi crew + salinan Admin; tugas tanpa crew aktif → Admin tetap dikabari
    $t = tugas_get($id);
    $evNama = notif_event($t);
    if ($aksi === 'setuju') {
        $judul = '✅ Disetujui klien: ' . $t['judul'];
        $isi = ($evNama !== '' ? $evNama . ' · ' : '') . $nama . ' menyetujui hasilnya. Mantap, terima kasih!';
    } else {
        $judul = '✏️ Revisi dari klien: ' . $t['judul'];
        $isi = ($evNama !== '' ? $evNama . ' · ' : '') . 'kumpulkan paling lambat ' . notif_tgl((string)$t['deadline']) . '. ' . $nama . ': "' . $pesan . '"';
    }
    if (!notif_tugas($pdo, $t['pic_id'], 'tugas', $judul, $isi, $id)) notif_admin($pdo, 'tugas', $judul, $isi, 'jadwal.php?tab=tugas', $id);
}

/** Riwayat jawaban klien untuk satu tugas (Admin) */
function klien_riwayat(int $tugasId): array
{
    $st = db()->prepare('SELECT aksi, nama, pesan, link_hasil, created_at FROM tugas_klien_respon WHERE tugas_id = ? ORDER BY id DESC');
    $st->execute([$tugasId]);
    return $st->fetchAll();
}
