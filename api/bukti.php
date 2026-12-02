<?php
/**
 * Bukti transfer slip gaji (tabel slip_bukti, migrasi 33)
 *   GET    ?slip=ID                               → file bukti (Admin, atau karyawan pemilik slip)
 *   POST   {slip_id, file: dataURL, nama, wa?}    → ADMIN: pasang / ganti bukti untuk slip berstatus Dibayar.
 *                                                    wa = true → kabari karyawan lewat WhatsApp (Fonnte)
 *   POST   {slip_id, wa: true, kirim_ulang: true} → ADMIN: kirim ulang notifikasi WA
 *   DELETE ?slip=ID                               → ADMIN: hapus bukti
 * File: JPG / PNG / WebP / PDF, maks. BUKTI_MAX_BYTES (gambar besar diperkecil di browser).
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,karyawan');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/slip.php';
require_once __DIR__ . '/../includes/fonnte.php';

const BUKTI_MAX_BYTES = 2 * 1024 * 1024;
const BUKTI_MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'application/pdf' => 'pdf'];

$uid = (int)$user['id'];
$admin = user_area($user) === 'admin';

/** Isi file asli harus cocok dengan jenis yang diklaim (bukan sekadar label dataURL) */
function bukti_mime_asli(string $bin): ?string
{
    if (str_starts_with($bin, "\xFF\xD8\xFF")) return 'image/jpeg';
    if (str_starts_with($bin, "\x89PNG\r\n\x1A\n")) return 'image/png';
    if (str_starts_with($bin, 'RIFF') && substr($bin, 8, 4) === 'WEBP') return 'image/webp';
    if (str_starts_with($bin, '%PDF-')) return 'application/pdf';
    return null;
}

/** Pesan WA ke karyawan: slip sudah ditransfer + bukti bisa dilihat di aplikasi */
function bukti_kabari(array $slip): array
{
    $st = db()->prepare('SELECT name, whatsapp, bank, no_rekening FROM users WHERE id = ?');
    $st->execute([(int)$slip['user_id']]);
    $u = $st->fetch();
    if (!$u || trim((string)$u['whatsapp']) === '') return ['ok' => false, 'reason' => 'Nomor WhatsApp karyawan belum diisi.'];
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    $base = ($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? '') . rtrim(str_replace('\\', '/', dirname(dirname((string)$_SERVER['SCRIPT_NAME']))), '/') . '/';
    $rek = trim(trim((string)$u['bank']) . ' ' . trim((string)$u['no_rekening']));
    $pesan = 'Halo ' . first_name((string)$u['name']) . ",\n\n"
        . 'Pembayaran Slip Gaji #' . $slip['nomor'] . ' (' . periode_label($slip['periode']) . ') sebesar *' . rupiah((int)$slip['sub_total']) . '* '
        . 'sudah ditransfer' . ($slip['tanggal_transfer'] ? ' pada ' . tgl_id($slip['tanggal_transfer'], false) : '')
        . ($rek !== '' ? ' ke rekening ' . $rek : '') . ".\n\n"
        . "Bukti transfer bisa dilihat di aplikasi:\n" . $base . 'karyawan/slip?periode=' . $slip['periode'] . '&nomor=' . $slip['nomor'] . "\n\nTerima kasih!";
    return fonnte_send((string)$u['whatsapp'], $pesan);
}

try {
    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'GET') {
        $id = (int)($_GET['slip'] ?? 0);
        $st = db()->prepare('SELECT b.mime, b.nama, b.data, s.user_id FROM slip_bukti b JOIN slip s ON s.id = b.slip_id WHERE b.slip_id = ?');
        $st->execute([$id]);
        $r = $st->fetch();
        if (!$r || (!$admin && (int)$r['user_id'] !== $uid)) json_error('Bukti transfer tidak ditemukan.', 404);
        $bin = base64_decode((string)$r['data']);
        $nama = preg_replace('/[^\w.\- ]+/u', '_', (string)$r['nama']);
        header('Content-Type: ' . $r['mime']);
        header('Content-Length: ' . strlen($bin));
        header('Content-Disposition: inline; filename="' . $nama . '"');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: private, max-age=31536000, immutable');   // URL berversi (?v=)
        echo $bin;
        exit;
    }

    if (!$admin) json_error('Akses ditolak.', 403);
    $in = $method === 'DELETE' ? [] : read_json();
    $id = (int)($method === 'DELETE' ? ($_GET['slip'] ?? 0) : ($in['slip_id'] ?? 0));
    $slip = slip_row_by_id($id);
    if (!$slip) json_error('Slip tidak ditemukan.', 404);

    if ($method === 'DELETE') {
        db()->prepare('DELETE FROM slip_bukti WHERE slip_id = ?')->execute([$id]);
        log_activity($uid, 'hapus_bukti_transfer', 'slip', $id, null);
        json_response(['ok' => true, 'bukti' => null]);
    }
    if ($method !== 'POST') json_error('Metode tidak diizinkan.', 405);
    if ($slip['status'] !== 'dibayar') json_error('Tandai slip Dibayar dulu, baru kirim bukti transfer.', 409);

    $wa = null;
    if (empty($in['kirim_ulang'])) {
        if (!preg_match('#^data:([a-z/+.-]+);base64,(.+)$#s', (string)($in['file'] ?? ''), $m)) json_error('Pilih file bukti transfer (foto atau PDF).', 422);
        $bin = base64_decode($m[2], true);
        if ($bin === false || $bin === '') json_error('File tidak terbaca.', 422);
        if (strlen($bin) > BUKTI_MAX_BYTES) json_error('File terlalu besar (maks. 2 MB). Untuk PDF, kecilkan dulu / kirim tangkapan layar.', 422);
        $mime = bukti_mime_asli($bin);
        if (!$mime || !isset(BUKTI_MIME[$mime])) json_error('Format harus JPG, PNG, WebP, atau PDF.', 422);
        $nama = trim(preg_replace('/\s+/u', ' ', (string)($in['nama'] ?? ''))) ?: 'bukti-transfer';
        $nama = mb_substr(preg_replace('/\.[a-z0-9]{2,4}$/i', '', $nama), 0, 120) . '.' . BUKTI_MIME[$mime];
        db()->prepare('INSERT INTO slip_bukti (slip_id, mime, nama, ukuran, data, diunggah_oleh) VALUES (?, ?, ?, ?, ?, ?)
                       ON CONFLICT (slip_id) DO UPDATE SET mime = EXCLUDED.mime, nama = EXCLUDED.nama, ukuran = EXCLUDED.ukuran,
                         data = EXCLUDED.data, diunggah_oleh = EXCLUDED.diunggah_oleh, created_at = LOCALTIMESTAMP(0)')
            ->execute([$id, $mime, $nama, strlen($bin), base64_encode($bin), $uid]);
        log_activity($uid, 'bukti_transfer', 'slip', $id, ['nama' => $nama, 'ukuran' => strlen($bin)]);
    } elseif (!slip_bukti_info($id)) {
        json_error('Belum ada bukti transfer untuk slip ini.', 409);
    }
    if (!empty($in['wa'])) {
        $wa = bukti_kabari($slip);
        log_activity($uid, 'bukti_transfer_wa', 'slip', $id, $wa);
    }
    json_response(['ok' => true, 'bukti' => slip_bukti_info($id), 'wa' => $wa]);
} catch (PDOException $e) {
    error_log('[bukti] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
