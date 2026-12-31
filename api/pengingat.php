<?php
/**
 * API Pengingat pribadi (Admin; hanya milik akun yang login; token CSRF untuk semua selain GET).
 *   GET                              → {items}
 *   POST {isi, tanggal, jam}         → simpan baru
 *   PUT  {id, isi, tanggal, jam}     → ubah (yang sudah dikirim jadi aktif lagi)
 *   DELETE ?id=                      → hapus
 * Semua balasan berisi {items} terbaru. Waktu selalu WIB.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pengingat.php';

$uid = (int)$user['id'];
try {
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'POST' || $method === 'PUT') {
        $in = read_json();
        $teks = fn(string $k) => is_string($in[$k] ?? null) ? trim(preg_replace('/\s+/u', ' ', $in[$k]) ?? '') : '';
        $isi = $teks('isi');
        if ($isi === '') json_error('Tulis dulu mau diingatkan apa.', 422);
        if (mb_strlen($isi) > 200) json_error('Isinya maksimal 200 huruf.', 422);
        $waktu = DateTime::createFromFormat('!Y-m-d H:i', $teks('tanggal') . ' ' . $teks('jam'));
        if (!$waktu || $waktu->format('Y-m-d H:i') !== $teks('tanggal') . ' ' . $teks('jam')) json_error('Isi tanggal dan jamnya dulu.', 422);
        if ($waktu <= new DateTime()) json_error('Jamnya sudah lewat. Pilih jam lain ya.', 422);
        if ($waktu > new DateTime('+2 years')) json_error('Tanggalnya terlalu jauh, maksimal 2 tahun lagi.', 422);
        $w = $waktu->format('Y-m-d H:i:s');
        if ($method === 'POST') {
            $st = db()->prepare('SELECT COUNT(*) FROM pengingat WHERE user_id = ? AND dikirim_at IS NULL');
            $st->execute([$uid]);
            if ((int)$st->fetchColumn() >= 200) json_error('Pengingatnya sudah 200. Hapus yang tidak dipakai dulu.', 422);
            db()->prepare('INSERT INTO pengingat (user_id, isi, waktu) VALUES (?, ?, ?)')->execute([$uid, $isi, $w]);
        } else {
            $st = db()->prepare('UPDATE pengingat SET isi = ?, waktu = ?, dikirim_at = NULL WHERE id = ? AND user_id = ?');
            $st->execute([$isi, $w, (int)($in['id'] ?? 0), $uid]);
            if (!$st->rowCount()) json_error('Pengingat tidak ditemukan.', 404);
        }
    } elseif ($method === 'DELETE') {
        $st = db()->prepare('DELETE FROM pengingat WHERE id = ? AND user_id = ?');
        $st->execute([(int)($_GET['id'] ?? 0), $uid]);
        if (!$st->rowCount()) json_error('Pengingat tidak ditemukan.', 404);
    } elseif ($method !== 'GET') {
        json_error('Metode tidak diizinkan.', 405);
    }
    json_response(['ok' => true, 'items' => pengingat_daftar($uid)]);
} catch (PDOException $e) {
    error_log('[pengingat] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
