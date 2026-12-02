<?php
/**
 * Tugas terjadwal — dipanggil Vercel Cron (vercel.json → "crons") tiap pagi 07.00 WIB (00.00 UTC).
 *   GET /api/cron → kirim pengingat WhatsApp tugas: H-1, hari H, terlambat (includes/tugas.php → tugas_reminder_run).
 *
 * Pengaman: bila env CRON_SECRET diisi (disarankan), request wajib membawa "Authorization: Bearer <CRON_SECRET>"
 * — Vercel mengirim header ini otomatis. Tanpa CRON_SECRET hanya user-agent "vercel-cron/…" yang diterima.
 * Aman dipanggil berkali-kali: tiap tugas per jenis per hari hanya diingatkan sekali (tabel tugas_reminder).
 */
declare(strict_types=1);
require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/tugas.php';

$secret = (string)(getenv('CRON_SECRET') ?: '');
$auth = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
$ok = $secret !== ''
    ? hash_equals('Bearer ' . $secret, $auth)
    : str_starts_with((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 'vercel-cron/');
if (!$ok) json_error('Akses ditolak.', 403);

try {
    $hasil = tugas_reminder_run(true);
    error_log('[cron] pengingat tugas ' . json_encode($hasil, JSON_UNESCAPED_UNICODE));
    json_response(['ok' => true] + $hasil);
} catch (Throwable $e) {
    error_log('[cron] ' . $e->getMessage());
    json_error('Gagal menjalankan pengingat.', 500);
}
