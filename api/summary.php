<?php
/**
 * GET api/summary.php?year=2026
 * KPI, komposisi operasional, revenue & laba per bulan, jumlah data, transaksi terbaru.
 * Transaksi berstatus "Batal" tidak dihitung. Angka keuangan hanya dari buku kas aktif (transaksi sesudah tutup buku,
 * lihat kas_buku_tx_sql) — sesudah tutup buku Dashboard mulai lagi dari Rp 0.
 * Bulan dikelompokkan berdasarkan tanggal event; bila tanggal event kosong, dipakai tanggal dibuat.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/tx.php';
require_once __DIR__ . '/../includes/schedule.php';
require_once __DIR__ . '/../includes/inventory.php';
require_once __DIR__ . '/../includes/leads.php';
require_once __DIR__ . '/../includes/kas.php';
require_once __DIR__ . '/../includes/dashboard.php';

$year = (int)($_GET['year'] ?? date('Y'));
if ($year < 2000 || $year > 2100) $year = (int)date('Y');

const EVENT_DATE_SQL = 'COALESCE(event_date, created_at::date)';

try {
    $pdo = db();
    $BK = kas_buku_tx_sql('created_at');     // buku aktif
    $BKt = kas_buku_tx_sql('t.created_at');

    // KPI keseluruhan
    $k = $pdo->query("SELECT
            COALESCE(SUM(revenue), 0)           AS revenue,
            COALESCE(SUM(total_operational), 0) AS operational,
            COALESCE(SUM(net_profit), 0)        AS net_profit,
            COALESCE(SUM(dp), 0)                AS dp,
            COALESCE(SUM(GREATEST(revenue - dp, 0)), 0) AS sisa,
            COALESCE(SUM(total_transport), 0)   AS transport,
            COALESCE(SUM(total_crew), 0)        AS crew,
            COALESCE(SUM(total_equipment), 0)   AS equipment
        FROM transactions WHERE status <> 'Batal' AND $BK")->fetch();
    $kpi = array_map('intval', $k);

    // Per bulan pada tahun terpilih
    $st = $pdo->prepare("SELECT EXTRACT(MONTH FROM " . EVENT_DATE_SQL . ")::int AS m, COUNT(*) AS n,
            SUM(revenue) AS revenue, SUM(total_operational) AS operational, SUM(net_profit) AS profit
        FROM transactions WHERE status <> 'Batal' AND $BK AND EXTRACT(YEAR FROM " . EVENT_DATE_SQL . ")::int = ?::int
        GROUP BY m");
    $st->execute([$year]);
    $months = [];
    for ($m = 1; $m <= 12; $m++) $months[$m] = ['month' => $m, 'count' => 0, 'revenue' => 0, 'operational' => 0, 'profit' => 0];
    foreach ($st as $r) {
        $months[(int)$r['m']] = [
            'month' => (int)$r['m'], 'count' => (int)$r['n'],
            'revenue' => (int)$r['revenue'], 'operational' => (int)$r['operational'], 'profit' => (int)$r['profit'],
        ];
    }

    // Tahun yang punya data (+ tahun berjalan)
    $years = $pdo->query("SELECT DISTINCT EXTRACT(YEAR FROM " . EVENT_DATE_SQL . ")::int FROM transactions WHERE status <> 'Batal' AND $BK")->fetchAll(PDO::FETCH_COLUMN);
    $years = array_map('intval', $years);
    $years[] = (int)date('Y');
    $years[] = $year;
    $years = array_values(array_unique($years));
    rsort($years);

    // Rasio operasional per transaksi (tahun terpilih) — kartu "Rasio Operasional": batas 30% & 40% dari revenue
    $st = $pdo->prepare("SELECT t.id, t.invoice_no, t.event_name, t.status, COALESCE(t.event_date, t.created_at::date) AS tgl, c.name AS client,
            t.revenue, t.dp, t.total_operational, t.total_transport, t.total_crew, t.total_equipment
        FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
        WHERE t.status <> 'Batal' AND $BKt AND t.revenue > 0 AND EXTRACT(YEAR FROM COALESCE(t.event_date, t.created_at::date)) = ?
        ORDER BY t.total_operational::numeric / t.revenue DESC, t.id");
    $st->execute([$year]);
    $opTx = array_map(fn($r) => [
        'invoice_no' => $r['invoice_no'], 'event' => $r['event_name'] ?: $r['client'] ?: $r['invoice_no'], 'client' => $r['client'],
        'status' => $r['status'], 'tanggal' => $r['tgl'], 'month' => (int)substr($r['tgl'], 5, 2),
        'revenue' => (int)$r['revenue'], 'operational' => (int)$r['total_operational'],
        'dp' => (int)$r['dp'], 'transport' => (int)$r['total_transport'], 'crew' => (int)$r['total_crew'], 'equipment' => (int)$r['total_equipment'],   // pop-up kartu Operasional
        'pct' => round((int)$r['total_operational'] * 100 / (int)$r['revenue'], 1),
    ], $st->fetchAll());
    // Target laba bersih tahunan (tahun terpilih & tahun depan) + realisasi per bulan kedua tahun itu
    // Target disimpan di pengaturan: key target_laba_<tahun>, nilai rupiah ('' = belum diatur) — diubah lewat api/optarget.php
    $opYears = [$year, $year + 1];
    $st = $pdo->prepare('SELECT key, value FROM pengaturan WHERE key IN (?, ?)');
    $st->execute(['target_laba_' . $year, 'target_laba_' . ($year + 1)]);
    $tg = [];
    foreach ($st as $r) $tg[$r['key']] = $r['value'];
    // Aktual = tanggal event ≤ hari ini (zona DB Asia/Jakarta); sesudahnya = proyeksi (event terjadwal, biaya
    // operasional biasanya belum lengkap → laba membengkak) — tidak ikut kumulatif / pencapaian target.
    $today = (string)$pdo->query('SELECT current_date::text')->fetchColumn();
    $st = $pdo->prepare("SELECT EXTRACT(YEAR FROM " . EVENT_DATE_SQL . ")::int AS y, EXTRACT(MONTH FROM " . EVENT_DATE_SQL . ")::int AS m,
            (" . EVENT_DATE_SQL . " > current_date) AS proj,
            COUNT(*) AS n, SUM(revenue) AS revenue, SUM(total_operational) AS operational, SUM(net_profit) AS profit
        FROM transactions WHERE status <> 'Batal' AND $BK AND EXTRACT(YEAR FROM " . EVENT_DATE_SQL . ")::int IN (?::int, ?::int)
        GROUP BY y, m, proj");
    $st->execute($opYears);
    $opM = [];
    foreach ($st as $r) {
        $opM[(int)$r['y']][(int)$r['m']][$r['proj'] ? 'proj' : 'act'] = [(int)$r['n'], (int)$r['revenue'], (int)$r['operational'], (int)$r['profit']];
    }
    $opTarget = [];
    foreach ($opYears as $y) {
        $v = $tg['target_laba_' . $y] ?? '';
        $ms = [];
        for ($m = 1; $m <= 12; $m++) {
            [$n, $rev, $ops, $pro] = $opM[$y][$m]['act'] ?? [0, 0, 0, 0];
            [$pn, $prev, $pops, $ppro] = $opM[$y][$m]['proj'] ?? [0, 0, 0, 0];
            $ms[] = ['month' => $m, 'count' => $n, 'revenue' => $rev, 'operational' => $ops, 'profit' => $pro,
                     'proj_count' => $pn, 'proj_revenue' => $prev, 'proj_operational' => $pops, 'proj_profit' => $ppro];
        }
        $opTarget[] = ['year' => $y, 'target' => $v === '' ? null : (int)$v, 'today' => $today, 'months' => $ms];
    }
    // Jumlah data
    $counts = [
        'customers'    => (int)$pdo->query('SELECT COUNT(*) FROM customers')->fetchColumn(),
        'equipment'    => (int)$pdo->query('SELECT COUNT(*) FROM equipment')->fetchColumn(),
        'transactions' => (int)$pdo->query('SELECT COUNT(*) FROM transactions')->fetchColumn(),
    ];

    // 5 transaksi terbaru
    $recent = array_map('tx_list_row', $pdo->query(TX_LIST_SQL . ' ORDER BY t.created_at DESC, t.id DESC LIMIT 5')->fetchAll());

    json_response([
        'ok'     => true,
        'year'   => $year,
        'years'  => $years,
        'kpi'    => $kpi,
        'months' => array_values($months),
        'op_tx'  => $opTx,   // rasio operasional per transaksi (revenue > 0), urut % tertinggi
        'op_target' => $opTarget, // target laba bersih tahunan (tahun ini & depan) + realisasi per bulan
        'counts' => $counts,
        'recent' => $recent,
        'upcoming' => sched_upcoming(3, 7), // kartu "Jadwal Minggu Ini"
        'inventory' => inv_totals(),        // kartu "Inventaris"
        'kas'       => (function () {       // kartu "Kas" (Laporan Keuangan); gagal → kartu kosong, Ringkasan tetap tampil
            try { return kas_ringkasan(); }
            catch (PDOException $e) { error_log('[summary] kas: ' . $e->getMessage()); return null; }
        })(),
        // Blok atas Dashboard (includes/dashboard.php); gagal → blok kosong, sisa halaman tetap tampil
        'perhatian' => (function () {
            try { return dash_perhatian(); }
            catch (PDOException $e) { error_log('[summary] perhatian: ' . $e->getMessage()); return null; }
        })(),
        'magang'    => (function () {
            try { return dash_magang(); }
            catch (PDOException $e) { error_log('[summary] magang: ' . $e->getMessage()); return null; }
        })(),
        'leads'     => lead_stats() + [     // kartu "Leads": 3 lead HOT terbaru yang belum ditolak
            'hot' => array_map('lead_row', $pdo->query(LEAD_SQL . " WHERE l.category = 'HOT' AND l.stage <> 'REFUSING'
                        ORDER BY (l.lead_date IS NULL), l.lead_date DESC, l.id DESC LIMIT 3")->fetchAll()),
        ],
    ]);
} catch (PDOException $e) {
    error_log('[summary] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
