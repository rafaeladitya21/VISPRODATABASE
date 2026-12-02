<?php
/**
 * Blok atas halaman Dashboard (api/summary.php → 'perhatian' & 'magang'):
 *   dash_perhatian() — hal yang perlu ditindak: tugas terlambat / deadline hari ini, piutang event yang sudah lewat,
 *                      jurnal magang belum dilihat, pengajuan barang menunggu persetujuan (leads Hold, alat rusak & nota kas diambil dari data kartu lain)
 *   dash_magang()    — status anak magang hari ini: absen, jurnal, skor KPI absensi bulan berjalan
 * Tanggal "hari ini" = CURRENT_DATE database (Asia/Jakarta).
 */
declare(strict_types=1);
require_once __DIR__ . '/magang.php';
require_once __DIR__ . '/pengadaan.php';

function dash_perhatian(): array
{
    $pdo = db();
    // Tugas aktif (bukan event Batal): terlambat & deadline hari ini, + 3 yang paling lama terlambat
    $n = $pdo->query("SELECT COUNT(*) FILTER (WHERE g.deadline < CURRENT_DATE) AS telat,
                             COUNT(*) FILTER (WHERE g.deadline = CURRENT_DATE) AS hari_ini
                      FROM tugas g LEFT JOIN transactions t ON t.id = g.transaction_id
                      WHERE g.status <> 'selesai' AND (t.id IS NULL OR t.status <> 'Batal')")->fetch();
    $telat = array_map(fn($r) => [
        'judul' => $r['judul'], 'pic' => $r['pic_name'], 'deadline' => $r['deadline'],
        'event' => $r['event_name'] ?: $r['invoice_no'],
    ], $pdo->query(TUGAS_SELECT_DASH . " WHERE g.status <> 'selesai' AND g.deadline < CURRENT_DATE
                                         AND (t.id IS NULL OR t.status <> 'Batal')
                                       ORDER BY g.deadline, g.id LIMIT 3")->fetchAll());

    // Piutang: event sudah lewat (tanggal event < hari ini) tapi uang masuk < revenue
    $E = 'COALESCE(t.event_date, t.created_at::date)';
    $p = $pdo->query("SELECT COUNT(*) AS n, COALESCE(SUM(t.revenue - t.dp), 0) AS sisa FROM transactions t
                      WHERE t.status <> 'Batal' AND t.revenue > t.dp AND $E < CURRENT_DATE")->fetch();
    $piutang = array_map(fn($r) => [
        'invoice_no' => $r['invoice_no'], 'event' => $r['event_name'] ?: $r['client'] ?: $r['invoice_no'],
        'client' => $r['client'], 'tanggal' => $r['tgl'], 'sisa' => (int)$r['sisa'], 'termin' => $r['termin_status'],
    ], $pdo->query("SELECT t.invoice_no, t.event_name, t.termin_status, c.name AS client, $E AS tgl, t.revenue - t.dp AS sisa
                    FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
                    WHERE t.status <> 'Batal' AND t.revenue > t.dp AND $E < CURRENT_DATE
                    ORDER BY t.revenue - t.dp DESC, t.id LIMIT 3")->fetchAll());

    $unseen = (int)$pdo->query("SELECT COUNT(*) FROM jurnal j JOIN users u ON u.id = j.user_id
                                WHERE u.tipe = 'intern' AND j.dilihat_at IS NULL AND j.tanggal > CURRENT_DATE - 7")->fetchColumn();   // 7 hari terakhir saja (jurnal lama/impor tidak dihitung)
    return [
        'tugas' => ['telat' => (int)$n['telat'], 'hari_ini' => (int)$n['hari_ini'], 'items' => $telat],
        'piutang' => ['n' => (int)$p['n'], 'sisa' => (int)$p['sisa'], 'items' => $piutang],
        'jurnal_belum_dilihat' => $unseen,
        'pengadaan' => pgd_menunggu(),   // pengajuan barang menunggu persetujuan Admin
    ];
}

const TUGAS_SELECT_DASH = "SELECT g.judul, g.deadline, p.name AS pic_name, t.event_name, t.invoice_no
    FROM tugas g LEFT JOIN users p ON p.id = g.pic_id LEFT JOIN transactions t ON t.id = g.transaction_id";

function dash_magang(): array
{
    $today = server_now()['tanggal'];
    $bulanFrom = substr($today, 0, 7) . '-01';
    $out = [];
    foreach (interns_all(true) as $in) {
        if (!in_periode($in, $today)) continue;
        $rows = absen_rows($in, $bulanFrom, $today, $today);
        $hari = null;
        foreach ($rows as $r) if ($r['tanggal'] === $today) { $hari = $r; break; }
        $jset = jurnal_dates((int)$in['id'], $bulanFrom, $today);
        $k = kpi_komponen($rows, $jset, $in['jam_masuk'], (string)($in['dibuat'] ?? ''));
        $skor = kpi_skor($k);
        $out[] = [
            'id' => $in['id'], 'name' => $in['name'], 'divisi' => $in['divisi'], 'jam_kerja' => $in['jam_masuk'],
            // status: belum | hadir | terlambat | izin | sakit | alpa | job ; null = bukan hari kerja & tanpa catatan
            'status' => $hari ? $hari['kategori'] : null,
            'jam_masuk' => $hari['jam_masuk'] ?? null, 'jam_pulang' => $hari['jam_pulang'] ?? null,
            'jurnal' => isset($jset[$today]),
            'skor' => $skor, 'grade' => kpi_grade($skor),
        ];
    }
    return ['today' => $today, 'workday' => is_workday($today), 'items' => $out];
}
