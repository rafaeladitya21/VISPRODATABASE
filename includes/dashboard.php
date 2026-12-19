<?php
/**
 * Blok atas halaman Dashboard (api/summary.php → 'perhatian' & 'magang'):
 *   dash_perhatian() — hal yang perlu ditindak: tugas terlambat / deadline hari ini, piutang event yang sudah lewat,
 *                      jurnal magang belum dilihat (leads Hold, alat rusak & nota kas diambil dari data kartu lain)
 *   dash_magang()    — status anak magang hari ini: absen & jurnal
 * Tanggal "hari ini" = CURRENT_DATE database (Asia/Jakarta).
 */
declare(strict_types=1);
require_once __DIR__ . '/magang.php';
require_once __DIR__ . '/kas.php';        // dash_uang()
require_once __DIR__ . '/schedule.php';   // agenda hari ini & besok (api/dashboard.php)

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
    ];
}

const TUGAS_SELECT_DASH = "SELECT g.judul, g.deadline, p.name AS pic_name, t.event_name, t.invoice_no
    FROM tugas g LEFT JOIN users p ON p.id = g.pic_id LEFT JOIN transactions t ON t.id = g.transaction_id";

function dash_magang(): array
{
    $today = server_now()['tanggal'];

    $out = [];
    foreach (interns_all(true) as $in) {
        if (!in_periode($in, $today)) continue;
        $rows = absen_rows($in, $today, $today, $today);
        $hari = null;
        foreach ($rows as $r) if ($r['tanggal'] === $today) { $hari = $r; break; }
        $jset = jurnal_dates((int)$in['id'], $today, $today);
        $out[] = [
            'id' => $in['id'], 'name' => $in['name'], 'divisi' => $in['divisi'], 'jam_kerja' => $in['jam_masuk'],
            // status: belum | hadir | terlambat | izin | sakit | alpa | job ; null = bukan hari kerja & tanpa catatan
            'status' => $hari ? $hari['kategori'] : null,
            'jam_masuk' => $hari['jam_masuk'] ?? null, 'jam_pulang' => $hari['jam_pulang'] ?? null,
            'jurnal' => isset($jset[$today]),
        ];
    }
    return ['today' => $today, 'workday' => is_workday($today), 'items' => $out];
}

/**
 * Event 7 hari ke depan (hari ini s.d. +6) yang belum lunas: tagih DP / pelunasan sebelum acara.
 * Melengkapi 'piutang' di dash_perhatian() yang baru menghitung event yang sudah lewat.
 */
function dash_tagih(): array
{
    $r = db()->query("SELECT COUNT(*) AS n, COALESCE(SUM(revenue - dp), 0) AS sisa FROM transactions
                      WHERE status <> 'Batal' AND revenue > dp AND event_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 6")->fetch();
    return ['n' => (int)$r['n'], 'sisa' => (int)$r['sisa']];
}

/**
 * Kotak "Menunggu persetujuan": hal yang menunggu tindakan Admin.
 *   slip   — slip gaji berstatus Diajukan (halaman Slip Gaji)
 *   tugas  — hasil tugas yang dikumpulkan crew (status review, Jadwal → Tugas)
 *   daftar — pendaftar baru dari form pendaftaran yang belum diaktifkan (Akun Karyawan)
 * Tiap jenis: jumlah + maks. 4 baris terbaru.
 */
function dash_approval(): array
{
    $pdo = db();
    $slip = $pdo->query("SELECT s.id, u.name, s.periode, s.sub_total, s.diajukan_at FROM slip s JOIN users u ON u.id = s.user_id
                         WHERE s.status = 'diajukan' ORDER BY s.diajukan_at DESC NULLS LAST, s.id DESC")->fetchAll();
    $tugas = $pdo->query("SELECT g.id, g.judul, g.deadline, p.name AS pic, COALESCE(NULLIF(t.event_name, ''), t.invoice_no) AS event
                          FROM tugas g LEFT JOIN users p ON p.id = g.pic_id LEFT JOIN transactions t ON t.id = g.transaction_id
                          WHERE g.status = 'review' AND (t.id IS NULL OR t.status <> 'Batal')
                          ORDER BY g.deadline, g.id")->fetchAll();
    $daftar = $pdo->query("SELECT id, name, tipe, daftar_at FROM users
                           WHERE role = 'karyawan' AND aktif = 0 AND daftar_at IS NOT NULL ORDER BY daftar_at DESC")->fetchAll();
    return [
        'slip' => ['n' => count($slip), 'items' => array_map(fn($r) => [
            'name' => $r['name'], 'periode' => $r['periode'], 'total' => (int)$r['sub_total'],
        ], array_slice($slip, 0, 4))],
        'tugas' => ['n' => count($tugas), 'items' => array_map(fn($r) => [
            'judul' => $r['judul'], 'pic' => $r['pic'], 'event' => $r['event'], 'deadline' => $r['deadline'],
        ], array_slice($tugas, 0, 4))],
        'daftar' => ['n' => count($daftar), 'items' => array_map(fn($r) => [
            'name' => $r['name'], 'tipe' => $r['tipe'], 'at' => substr((string)$r['daftar_at'], 0, 10),
        ], array_slice($daftar, 0, 4))],
    ];
}

/** Kartu "Uang": saldo kas & arus bulan ini (buku kas aktif) + total sisa piutang semua event bukan Batal yang belum lunas */
function dash_uang(): array
{
    $kas = kas_ringkasan();
    $piutang = (int)db()->query("SELECT COALESCE(SUM(GREATEST(revenue - dp, 0)), 0) FROM transactions
                                 WHERE status <> 'Batal'")->fetchColumn();
    return ['saldo' => $kas['saldo'], 'masuk' => $kas['masuk_bulan'], 'keluar' => $kas['keluar_bulan'], 'piutang' => $piutang];
}

/** Event terdekat sesudah besok (maks. 30 hari) — ditampilkan bila agenda hari ini & besok kosong */
function dash_berikutnya(): ?array
{
    $r = db()->query("SELECT t.event_date, t.event_name, t.location, c.name AS customer FROM transactions t
                      LEFT JOIN customers c ON c.id = t.customer_id
                      WHERE t.status <> 'Batal' AND t.event_date BETWEEN CURRENT_DATE + 2 AND CURRENT_DATE + 30
                      ORDER BY t.event_date, t.load_in_time NULLS LAST, t.id LIMIT 1")->fetch();
    return $r ? ['tanggal' => $r['event_date'], 'nama' => $r['event_name'] ?: ($r['customer'] ?: 'Event belum diberi nama'),
                 'lokasi' => $r['location']] : null;
}
