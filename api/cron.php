<?php
/**
 * Tugas terjadwal — dipanggil Vercel Cron (vercel.json → "crons") tiap pagi 07.00 WIB (00.00 UTC).
 *   GET /api/cron → pengingat tugas lewat notifikasi web: H-2, H-1, hari H, tiap hari selama terlambat (includes/tugas.php → tugas_reminder_run)
 *                   + pengingat job ±12 jam sebelum mulai (includes/notif.php → notif_job_run; juga menumpang api/notif.php).
 *   Boleh dipanggil layanan cron luar (mis. tiap 15 menit) dengan header Authorization: Bearer <CRON_SECRET>.
 *
 *   GET /api/cron?hanya=pengingat → hanya kirim pengingat pribadi yang sudah jamnya (ringan; dipanggil tiap menit oleh
 *                   database Supabase, lihat tools/pengingat-supabase.sql).
 *
 * Pengaman: bila env CRON_SECRET diisi (disarankan), request wajib membawa "Authorization: Bearer <CRON_SECRET>"
 * — Vercel mengirim header ini otomatis. Tanpa CRON_SECRET hanya user-agent "vercel-cron/…" yang diterima.
 * Aman dipanggil berkali-kali: tiap tugas hanya diingatkan sekali per hari.
 */
declare(strict_types=1);
require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/tugas.php';
require_once __DIR__ . '/../includes/notif.php';
require_once __DIR__ . '/../includes/pengingat.php';

$secret = (string)(getenv('CRON_SECRET') ?: '');
$auth = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
$ok = $secret !== ''
    ? hash_equals('Bearer ' . $secret, $auth)
    : str_starts_with((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 'vercel-cron/');
if (!$ok) json_error('Akses ditolak.', 403);

try {
    if (($_GET['hanya'] ?? '') === 'pengingat') json_response(['ok' => true, 'pengingat' => pengingat_kirim(db())]);
    $hasil = tugas_reminder_run(true);
    $hasil['job_12jam'] = notif_job_run(db());   // job yang mulai dalam 12 jam ke depan
    $hasil['pengingat'] = pengingat_kirim(db());
    error_log('[cron] pengingat tugas ' . json_encode($hasil, JSON_UNESCAPED_UNICODE));
    json_response(['ok' => true] + $hasil);
} catch (Throwable $e) {
    error_log('[cron] ' . $e->getMessage());
    json_error('Gagal menjalankan pengingat.', 500);
}
