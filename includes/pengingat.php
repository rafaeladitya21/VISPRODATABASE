<?php
/**
 * Pengingat pribadi (tabel pengingat, migrasi 67). Halaman pengingat.php, API api/pengingat.php.
 * Dikirim lewat lonceng + Web Push oleh pengingat_kirim(), yang dipanggil dari:
 *   - api/notif.php : polling lonceng tiap 20 detik selama ada yang membuka web
 *   - api/cron.php  : ?hanya=pengingat tiap menit dari Supabase (tools/pengingat-supabase.sql), walau web tidak dibuka
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/webpush.php';

/** Kirim semua pengingat yang sudah jamnya. Aman dipanggil bersamaan: tiap baris hanya diambil satu request. */
function pengingat_kirim(PDO $pdo): int
{
    if (!$pdo->query('SELECT 1 FROM pengingat WHERE dikirim_at IS NULL AND waktu <= LOCALTIMESTAMP LIMIT 1')->fetchColumn()) return 0;
    // Tandai terkirim dan buat notifikasinya dalam satu perintah → tidak ada yang dobel atau hilang
    $ids = $pdo->query("
        WITH ambil AS (
            UPDATE pengingat p SET dikirim_at = LOCALTIMESTAMP(0)
             WHERE p.dikirim_at IS NULL AND p.waktu <= LOCALTIMESTAMP
            RETURNING p.id, p.user_id, p.isi, p.waktu)
        INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id)
        SELECT a.user_id, 'pengingat', a.isi, 'Kamu minta diingatkan jam ' || to_char(a.waktu, 'HH24.MI')
               || CASE WHEN a.waktu < LOCALTIMESTAMP - INTERVAL '1 hour' THEN ', ' || to_char(a.waktu, 'DD/MM/YYYY') || '. Maaf telat.' ELSE '.' END,
               'pengingat.php', a.id
          FROM ambil a JOIN users u ON u.id = a.user_id AND u.aktif = 1
        RETURNING id")->fetchAll(PDO::FETCH_COLUMN);
    foreach ($ids as $id) push_antre((int)$id);
    return count($ids);
}

/** Pengingat milik satu akun: semua yang belum, plus 20 terakhir yang sudah dikirim */
function pengingat_daftar(int $uid): array
{
    $kolom = "id, isi, to_char(waktu, 'YYYY-MM-DD') AS tanggal, to_char(waktu, 'HH24:MI') AS jam, dikirim_at IS NOT NULL AS sudah";
    $a = db()->prepare("SELECT $kolom FROM pengingat WHERE user_id = ? AND dikirim_at IS NULL ORDER BY waktu, id");
    $b = db()->prepare("SELECT $kolom FROM pengingat WHERE user_id = ? AND dikirim_at IS NOT NULL ORDER BY waktu DESC, id DESC LIMIT 20");
    $a->execute([$uid]);
    $b->execute([$uid]);
    return array_map(fn($r) => ['id' => (int)$r['id'], 'isi' => $r['isi'], 'tanggal' => $r['tanggal'], 'jam' => $r['jam'],
                                'sudah' => (bool)$r['sudah']], array_merge($a->fetchAll(), $b->fetchAll()));
}
