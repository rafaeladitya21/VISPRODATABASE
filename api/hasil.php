<?php
/**
 * API jawaban klien — PUBLIK (tanpa login), dijaga kode link per event (includes/tugas-klien.php).
 *   POST {k, id, versi, aksi: setuju|revisi, nama, pesan?} → {items} terbaru
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/db.php';
ob_start();
require_once __DIR__ . '/../includes/tugas-klien.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') json_error('Metode tidak diizinkan.', 405);
try {
    $in = read_json();
    $s = fn(string $key) => is_string($in[$key] ?? null) ? trim($in[$key]) : '';
    $k = $s('k');
    $aksi = $s('aksi');
    $nama = preg_replace('/\s+/u', ' ', $s('nama'));
    $pesan = $aksi === 'revisi' ? $s('pesan') : '';
    if (!in_array($aksi, ['setuju', 'revisi'], true)) json_error('Pilihan tidak dikenal.', 422);
    if ($nama === '' || mb_strlen($nama) > 80) json_error('Isi nama Anda (maks. 80 karakter).', 422);
    if ($aksi === 'revisi' && $pesan === '') json_error('Tulis bagian yang perlu direvisi.', 422);
    if (mb_strlen($pesan) > 1000) json_error('Catatan revisi maksimal 1000 karakter.', 422);
    klien_jawab($k, (int)($in['id'] ?? 0), $s('versi'), $aksi, $nama, $pesan);
    json_response(['ok' => true, 'items' => klien_halaman($k)['items'] ?? []]);
} catch (PDOException $e) {
    if (db()->inTransaction()) db()->rollBack();
    error_log('[hasil] ' . $e->getMessage());
    json_error('Terjadi gangguan. Coba lagi sebentar.', 500);
}
