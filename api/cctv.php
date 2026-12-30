<?php
/**
 * API CCTV (Admin dengan fitur "cctv"; token CSRF untuk semua request selain GET). Setiap balasan = daftar lengkap terbaru.
 *   GET                               → {kamera: [{id, nama, lokasi, url, jenis}]}
 *   POST   {nama, lokasi, url, jenis} → tambah kamera
 *   PUT    {id, …sama}                → ubah kamera (url kosong = belum ditautkan)
 *   DELETE ?id=ID                     → hapus kamera
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';

const CCTV_JENIS = ['auto', 'hls', 'video', 'gambar', 'halaman'];

function cctv_all(): array
{
    $rows = db()->query('SELECT id, nama, lokasi, url, jenis FROM cctv_kamera ORDER BY id')->fetchAll();
    return ['ok' => true, 'kamera' => array_map(fn($r) => ['id' => (int)$r['id']] + $r, $rows)];
}

function cctv_input(array $in): array
{
    $teks = fn(string $k) => trim(preg_replace('/\s+/u', ' ', is_string($in[$k] ?? null) ? $in[$k] : ''));
    $nama = $teks('nama');
    $lokasi = $teks('lokasi');
    $url = $teks('url');
    $jenis = in_array($in['jenis'] ?? '', CCTV_JENIS, true) ? $in['jenis'] : 'auto';
    if ($nama === '') json_error('Nama kamera wajib diisi.', 422);
    if (mb_strlen($nama) > 80) json_error('Nama kamera maksimal 80 karakter.', 422);
    if (mb_strlen($lokasi) > 120) json_error('Lokasi maksimal 120 karakter.', 422);
    if ($url !== '') {
        if (preg_match('#^rtsps?://#i', $url)) {
            json_error('Alamat RTSP tidak bisa diputar langsung di browser. Pakai tautan HLS (.m3u8), YouTube Live, atau halaman web kamera.', 422);
        }
        if (mb_strlen($url) > 1000) json_error('Tautan maksimal 1000 karakter.', 422);
        $p = parse_url($url);
        if (!$p || !in_array(strtolower($p['scheme'] ?? ''), ['http', 'https'], true) || empty($p['host']) || preg_match('/[\s<>"]/', $url)) {
            json_error('Tautan harus diawali https:// atau http://.', 422);
        }
        if (isset($p['user']) || isset($p['pass'])) {
            json_error('Jangan menaruh username / password kamera di dalam tautan — browser memblokirnya.', 422);
        }
    }
    return [$nama, $lokasi === '' ? null : $lokasi, $url === '' ? null : $url, $jenis];
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') json_response(cctv_all());
    if ($method === 'POST') {
        db()->prepare('INSERT INTO cctv_kamera (nama, lokasi, url, jenis) VALUES (?, ?, ?, ?)')->execute(cctv_input(read_json()));
        json_response(cctv_all(), 201);
    }
    if ($method === 'PUT') {
        $in = read_json();
        $st = db()->prepare('UPDATE cctv_kamera SET nama = ?, lokasi = ?, url = ?, jenis = ? WHERE id = ?');
        $st->execute([...cctv_input($in), (int)($in['id'] ?? 0)]);
        if (!$st->rowCount()) json_error('Kamera tidak ditemukan.', 404);
        json_response(cctv_all());
    }
    if ($method === 'DELETE') {
        $st = db()->prepare('DELETE FROM cctv_kamera WHERE id = ?');
        $st->execute([(int)($_GET['id'] ?? 0)]);
        if (!$st->rowCount()) json_error('Kamera tidak ditemukan.', 404);
        json_response(cctv_all());
    }
    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[cctv] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
