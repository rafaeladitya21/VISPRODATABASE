<?php
/**
 * API Mapping Sekolah (Admin dengan fitur "mapping"; token CSRF untuk semua request selain GET).
 *   GET ?tahun=2027 → {tahun, target, sekolah: [...]}
 *   PUT {id, tahun, tahap, kontak_nama, kontak_wa, catatan, telp, wa, ig} → simpan, balasan {sekolah: baris terbaru}
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/mapping.php';

/** Nomor telepon / WA → angka diawali 0; kosong → null */
function mapping_nomor(mixed $v, string $label): ?string
{
    $n = preg_replace('/\D/', '', is_string($v) ? $v : '');
    if ($n === '') return null;
    if (str_starts_with($n, '62')) $n = '0' . substr($n, 2);
    if (!preg_match('/^0\d{7,14}$/', $n)) json_error("$label belum benar. Contoh: 081234567890.", 422);
    return $n;
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    $in = $method === 'PUT' ? read_json() : $_GET;
    $tahun = (int)($in['tahun'] ?? 0) ?: mapping_tahun(date('Y-m-d'));
    if ($tahun < 2027 || $tahun > 2100) json_error('Angkatan tidak dikenal.', 422);

    if ($method === 'GET') {
        mapping_isi_awal();
        json_response(['ok' => true, 'tahun' => $tahun, 'target' => MAPPING_TARGET, 'sekolah' => mapping_daftar($tahun)]);
    }
    if ($method === 'PUT') {
        $id = (int)($in['id'] ?? 0);
        $lama = $id > 0 ? (mapping_daftar($tahun, $id)[0] ?? null) : null;
        if (!$lama) json_error('Sekolah tidak ditemukan.', 404);
        $tahap = $in['tahap'] ?? '';
        if (!is_string($tahap) || !isset(MAPPING_TAHAP[$tahap])) json_error('Pilih tahapnya dulu.', 422);
        $teks = fn(string $k) => trim(is_string($in[$k] ?? null) ? $in[$k] : '');
        $nama = $teks('kontak_nama');
        $catatan = $teks('catatan');
        if (mb_strlen($nama) > 120) json_error('Nama kontak maksimal 120 huruf.', 422);
        if (mb_strlen($catatan) > 2000) json_error('Catatan maksimal 2.000 huruf.', 422);
        $kwa = mapping_nomor($in['kontak_wa'] ?? '', 'Nomor WA kontak');
        $telp = mapping_nomor($in['telp'] ?? '', 'Telepon sekolah');
        $wa = mapping_nomor($in['wa'] ?? '', 'WA sekolah');
        // Boleh ditempel sebagai tautan atau @akun
        $ig = strtolower(preg_replace('~^(https?://)?(www\.)?instagram\.com/|^@|[/?].*$~i', '', preg_replace('~^(https?://)?(www\.)?instagram\.com/~i', '', $teks('ig'))));
        if ($ig !== '' && !preg_match('/^[a-z0-9_.]{2,30}$/', $ig)) json_error('Nama akun Instagram belum benar. Contoh: sman1malang.', 422);
        $ig = $ig === '' ? null : $ig;

        $pdo = db();
        $pdo->beginTransaction();
        // Akun yang baru diisi orang = sudah dicek orangnya
        $pdo->prepare('UPDATE sekolah SET telp = ?, wa = ?, ig = ?, ig_pasti = ? WHERE id = ?')
            ->execute([$telp, $wa, $ig, ($ig !== $lama['ig'] ? $ig !== null : $lama['ig_pasti']) ? 't' : 'f', $id]);
        $pdo->prepare('INSERT INTO sekolah_progres (sekolah_id, tahun, tahap, kontak_nama, kontak_wa, catatan, user_id, diubah)
                       VALUES (?, ?, ?, ?, ?, ?, ?, LOCALTIMESTAMP(0))
                       ON CONFLICT (sekolah_id, tahun) DO UPDATE SET tahap = EXCLUDED.tahap, kontak_nama = EXCLUDED.kontak_nama,
                           kontak_wa = EXCLUDED.kontak_wa, catatan = EXCLUDED.catatan, user_id = EXCLUDED.user_id, diubah = EXCLUDED.diubah')
            ->execute([$id, $tahun, $tahap, $nama === '' ? null : $nama, $kwa, $catatan === '' ? null : $catatan, (int)$user['id']]);
        $pdo->commit();
        json_response(['ok' => true, 'sekolah' => mapping_daftar($tahun, $id)[0]]);
    }
    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    if (db()->inTransaction()) db()->rollBack();
    error_log('[mapping] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
