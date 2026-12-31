<?php
/**
 * API Timeline crew — ADMIN
 *   GET ?from=YYYY-MM-DD&days=7|14|31  → baris = akun crew aktif (admin, in-house, freelance, intern), kolom = tanggal
 *     events : job dari transaksi (transaction_crew.user_id, status selain Batal) per crew per tanggal
 *     tugas  : deadline tugas pasca-event (tugas.pic_id) di rentang itu
 *     tanpa_akun : jumlah baris crew yang diketik tanpa akun (tidak bisa ditaruh di baris mana pun)
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/tugas.php';

try {
    $from = tugas_date($_GET['from'] ?? null) ?? tugas_today();
    $days = (int)($_GET['days'] ?? 14);
    if (!in_array($days, [7, 14, 31], true)) $days = 14;
    $to = date('Y-m-d', strtotime($from . ' +' . ($days - 1) . ' days'));

    $crew = array_map(function ($r) {
        return ['id' => (int)$r['id'], 'name' => $r['name'], 'tipe' => $r['tipe'], 'peran' => $r['role_kerja'] ?: ($r['jabatan'] ?: $r['divisi']),
                'foto' => $r['foto']];
    }, db()->query("SELECT id, name, CASE WHEN role = 'admin' THEN 'admin' ELSE tipe END AS tipe, jabatan, divisi, role_kerja, foto FROM users
                    WHERE " . SQL_BISA_CREW . " AND aktif = 1
                    ORDER BY CASE WHEN role = 'admin' THEN 0 WHEN tipe = 'inhouse' THEN 1 WHEN tipe = 'freelance' THEN 2 ELSE 3 END, name")->fetchAll());

    $st = db()->prepare("SELECT DISTINCT ON (tc.user_id, t.id) tc.user_id, t.id, t.invoice_no, t.event_name, t.event_date, t.status,
            t.standby_time, t.load_in_time, t.load_out_time, t.location, tc.role, c.name AS client
        FROM transaction_crew tc
        JOIN transactions t ON t.id = tc.transaction_id
        LEFT JOIN customers c ON c.id = t.customer_id
        WHERE tc.user_id IS NOT NULL AND t.status <> 'Batal' AND t.event_date BETWEEN ? AND ?
        ORDER BY tc.user_id, t.id, tc.sort_order");
    $st->execute([$from, $to]);
    $events = array_map(fn($r) => [
        'user_id' => (int)$r['user_id'], 'tx_id' => (int)$r['id'], 'invoice_no' => $r['invoice_no'], 'event' => $r['event_name'],
        'date' => $r['event_date'], 'status' => $r['status'], 'role' => $r['role'], 'client' => $r['client'], 'location' => $r['location'],
        'mulai' => sched_hm_tl($r['standby_time'] ?: $r['load_in_time']), 'selesai' => sched_hm_tl($r['load_out_time']),
    ], $st->fetchAll());

    $tugas = array_values(array_filter(tugas_list(['status' => 'semua', 'from' => $from, 'to' => $to]), fn($t) => $t['pic_id'] !== null));
    $tugas = array_map(fn($t) => array_intersect_key($t, array_flip(['id', 'judul', 'deadline', 'status', 'status_label', 'kategori',
                                                                     'pic_id', 'event', 'invoice_no'])), $tugas);

    $st = db()->prepare("SELECT COUNT(*) FROM transaction_crew tc JOIN transactions t ON t.id = tc.transaction_id
                         WHERE tc.user_id IS NULL AND btrim(COALESCE(tc.name::text, '')) <> '' AND t.status <> 'Batal'
                           AND t.event_date BETWEEN ? AND ?");
    $st->execute([$from, $to]);

    json_response(['ok' => true, 'from' => $from, 'to' => $to, 'days' => $days, 'today' => tugas_today(),
                   'crew' => $crew, 'events' => $events, 'tugas' => $tugas, 'tanpa_akun' => (int)$st->fetchColumn()]);
} catch (PDOException $e) {
    error_log('[timeline] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}

function sched_hm_tl(?string $t): ?string { return $t ? substr($t, 0, 5) : null; }
