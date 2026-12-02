<?php
/**
 * Target laba bersih tahunan (blok "Target Laba Bersih Tahunan" di Ringkasan) — ADMIN
 *   PUT {year: 2026, target: 75000000} → simpan target laba bersih (rupiah) untuk tahun itu
 *   PUT {year: 2026, target: null}     → hapus target
 * Disimpan di tabel pengaturan, key target_laba_<tahun>.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'PUT') json_error('Metode tidak diizinkan.', 405);
    $in = read_json();
    $year = (int)($in['year'] ?? 0);
    if ($year < 2000 || $year > 2100) json_error('Tahun tidak valid.', 422);

    $raw = $in['target'] ?? null;
    $val = '';
    if ($raw !== null && $raw !== '') {
        $raw = preg_replace('/\D+/', '', (string)$raw);   // "75.000.000" / "Rp 75.000.000" → 75000000
        $t = (int)$raw;
        if ($raw === '' || $t <= 0) json_error('Target laba harus berupa nominal rupiah lebih dari 0.', 422);
        if ($t > 1000000000000) json_error('Target laba terlalu besar.', 422);
        $val = (string)$t;
    }

    db()->prepare('INSERT INTO pengaturan (key, value, updated_at, updated_by) VALUES (?, ?, LOCALTIMESTAMP(0), ?)
                   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by')
        ->execute(['target_laba_' . $year, $val, $user['id']]);

    json_response(['ok' => true, 'year' => $year, 'target' => $val === '' ? null : (int)$val]);
} catch (PDOException $e) {
    error_log('[optarget] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
