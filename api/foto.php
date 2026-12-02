<?php
/**
 * Foto profil — semua akun yang login
 *   GET  ?id=<user>&v=<versi>   → gambar (URL berversi → cache panjang aman)
 *   POST {foto: dataURL}        → pasang / ganti foto profil SENDIRI (JPG/PNG/WebP, ≤ 600 KB; diperkecil di browser)
 *   POST {hapus: true}          → hapus foto profil sendiri (kembali ke inisial)
 * Disimpan di tabel user_foto; users.foto berisi URL berversi.
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,karyawan,magang,guru');
require_once __DIR__ . '/../includes/auth-check.php';

const FOTO_MAX_BYTES = 600 * 1024;

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $id = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
        if (!$id) json_error('Foto tidak ditemukan.', 404);
        $st = db()->prepare('SELECT mime, data FROM user_foto WHERE user_id = ?');
        $st->execute([$id]);
        $r = $st->fetch();
        if (!$r) json_error('Foto tidak ditemukan.', 404);
        $bin = base64_decode((string)$r['data']);
        header('Content-Type: ' . $r['mime']);
        header('Content-Length: ' . strlen($bin));
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: private, max-age=31536000, immutable');
        echo $bin;
        exit;
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_error('Metode tidak diizinkan.', 405);
    $in = read_json();
    $uid = (int)$user['id'];
    $pdo = db();

    if (!empty($in['hapus'])) {
        $pdo->prepare('DELETE FROM user_foto WHERE user_id = ?')->execute([$uid]);
        $pdo->prepare('UPDATE users SET foto = NULL WHERE id = ?')->execute([$uid]);
        json_response(['ok' => true, 'foto' => null]);
    }

    $data = (string)($in['foto'] ?? '');
    if (!preg_match('#^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$#', $data, $m)) {
        json_error('Pilih gambar JPG, PNG, atau WebP.', 422);
    }
    $bin = base64_decode($m[2], true);
    if ($bin === false || strlen($bin) > FOTO_MAX_BYTES) json_error('Ukuran foto maksimal 600 KB.', 422);
    $info = @getimagesizefromstring($bin);
    if (!$info || $info['mime'] !== $m[1] || $info[0] < 32 || $info[1] < 32 || $info[0] > 2048 || $info[1] > 2048) {
        json_error('File bukan gambar yang valid.', 422);
    }
    $b64 = base64_encode($bin);
    $pdo->prepare('INSERT INTO user_foto (user_id, mime, data) VALUES (?, ?, ?)
                   ON CONFLICT (user_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = LOCALTIMESTAMP(0)')
        ->execute([$uid, $m[1], $b64]);
    $url = 'api/foto.php?id=' . $uid . '&v=' . substr(md5($b64), 0, 10);
    $pdo->prepare('UPDATE users SET foto = ? WHERE id = ?')->execute([$url, $uid]);
    json_response(['ok' => true, 'foto' => $url]);
} catch (PDOException $e) {
    error_log('[foto] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
