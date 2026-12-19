<?php
/**
 * GET api/dashboard.php — data Dashboard admin (dashboard.php ↔ assets/js/dashboard.js), satu permintaan:
 *   agenda    — event hari ini & besok (bukan Batal) + crew, posisi crew kosong, bentrok (includes/schedule.php)
 *   perhatian — tugas terlambat / deadline hari ini, event lewat belum lunas (dash_perhatian) + event 7 hari ke depan
 *               belum lunas (dash_tagih)
 *   approval  — slip gaji diajukan, hasil tugas dikumpulkan, pendaftar baru (dash_approval)
 *   uang      — saldo kas, masuk/keluar bulan ini, sisa piutang (dash_uang)
 * Tiap blok gagal sendiri-sendiri (null) supaya blok lain tetap tampil.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/dashboard.php';

/** Jalankan satu blok; error database → null + log */
function dash_blok(string $nama, callable $fn): mixed
{
    try { return $fn(); }
    catch (PDOException $e) { error_log('[dashboard] ' . $nama . ': ' . $e->getMessage()); return null; }
}

$today = (string)db()->query('SELECT CURRENT_DATE::text')->fetchColumn();
$besok = (string)db()->query('SELECT (CURRENT_DATE + 1)::text')->fetchColumn();

json_response([
    'ok'    => true,
    'today' => $today,
    'besok' => $besok,
    'agenda' => dash_blok('agenda', fn() => array_map(function (array $e) {
        $isi = array_values(array_filter($e['crew'], fn($c) => trim((string)$c['name']) !== ''));
        return [
            'id' => $e['id'], 'invoice_no' => $e['invoice_no'], 'tanggal' => $e['event_date'],
            'nama' => $e['event_name'] ?: ($e['customer_name'] ?: 'Event belum diberi nama'),
            'customer' => $e['customer_name'], 'lokasi' => $e['location'], 'status' => $e['status'],
            'standby' => $e['standby_time'], 'load_in' => $e['load_in_time'], 'running' => $e['running_time'],
            'crew' => array_map(fn($c) => ['name' => $c['name'], 'role' => $c['role']], $isi),
            'kosong' => count($e['crew']) - count($isi),   // posisi crew yang belum diisi nama
            'bentrok' => count($e['conflicts']),
        ];
    }, sched_with_conflicts(sched_load($today, $besok)))),
    'berikutnya' => dash_blok('berikutnya', 'dash_berikutnya'),   // untuk agenda kosong
    'perhatian' => dash_blok('perhatian', fn() => dash_perhatian() + ['tagih' => dash_tagih()]),
    'approval'  => dash_blok('approval', 'dash_approval'),
    'uang'      => dash_blok('uang', 'dash_uang'),
]);
