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

/** Bobot skor KPI anak magang (jumlah 100) — dipakai dash_kpi_magang() & ditampilkan di kartu Dashboard */
const KPI_MAGANG_BOBOT = ['kehadiran' => 40, 'tepat' => 30, 'jurnal' => 30];

/**
 * KPI anak magang satu bulan (kartu "KPI anak magang" di Dashboard; api/dashboard.php?kpi_magang=YYYY-MM).
 * Sumber sama dengan rekap/statistik Absensi: absen_rows() (alpa = hari kerja lewat tanpa catatan, Ngejob = hari job).
 *   Kehadiran   = (hadir + terlambat + ngejob) / (… + izin + sakit + alpa)
 *   Tepat waktu = hadir / (hadir + terlambat)   (hari job tidak dihitung: tidak absen kantor)
 *   Jurnal      = hari ber-jurnal / hari wajib (hadir + terlambat + ngejob + alpa; izin & sakit tidak wajib jurnal)
 *   Skor        = 40% kehadiran + 30% tepat waktu + 30% jurnal (komponen tanpa data dihitung 0)
 * Hanya intern yang punya hari terhitung di bulan itu (atau masih aktif). Urut skor tertinggi.
 */
function dash_kpi_magang(string $bulan): array
{
    $from = $bulan . '-01';
    $to = date('Y-m-t', strtotime($from));
    $today = server_now()['tanggal'];
    $pct = fn(int $a, int $b) => $b > 0 ? round($a * 100 / $b, 1) : null;
    $items = [];
    foreach (interns_all(false) as $in) {
        $c = array_fill_keys(array_keys(ABSEN_REKAP), 0);
        $hadirSet = [];
        foreach (absen_rows($in, $from, $to, $today) as $r) {
            if (!isset($c[$r['kategori']])) continue;   // 'belum' (hari ini belum absen) tidak dihitung
            $c[$r['kategori']]++;
            if (in_array($r['kategori'], ['hadir', 'terlambat', 'job', 'alpa'], true)) $hadirSet[$r['tanggal']] = true;
        }
        $hadir = $c['hadir'] + $c['terlambat'] + $c['job'];
        $basis = $hadir + $c['izin'] + $c['sakit'] + $c['alpa'];
        if (!$basis && !$in['aktif']) continue;
        // Jurnal dihitung pada hari wajib saja (bukan hari izin/sakit, bukan hari ini yang belum terhitung)
        $jurnal = count(array_intersect_key(jurnal_dates((int)$in['id'], $from, min($to, $today)), $hadirSet));
        $k = [
            'kehadiran' => $pct($hadir, $basis),
            'tepat'     => $pct($c['hadir'], $c['hadir'] + $c['terlambat']),
            'jurnal'    => $pct($jurnal, count($hadirSet)),
        ];
        $skor = null;
        if ($basis) {
            $skor = 0.0;
            foreach (KPI_MAGANG_BOBOT as $key => $w) $skor += ($k[$key] ?? 0) * $w / 100;
            $skor = (int)round($skor);
        }
        $items[] = ['id' => $in['id'], 'name' => $in['name'], 'divisi' => $in['divisi'], 'aktif' => (bool)$in['aktif'],
                    'skor' => $skor, 'hari' => $basis, 'wajib' => count($hadirSet), 'jurnal_n' => $jurnal] + $k + $c;
    }
    usort($items, fn($a, $b) => ($b['skor'] ?? -1) <=> ($a['skor'] ?? -1) ?: strcmp($a['name'], $b['name']));
    $dinilai = array_values(array_filter($items, fn($i) => $i['skor'] !== null));
    return [
        'bulan' => $bulan, 'bulan_label' => periode_label($bulan), 'bobot' => KPI_MAGANG_BOBOT,
        'rata' => $dinilai ? (int)round(array_sum(array_column($dinilai, 'skor')) / count($dinilai)) : null,
        'items' => $items,
    ];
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
                          WHERE g.status = 'review' AND g.klien_status IS DISTINCT FROM 'menunggu' AND (t.id IS NULL OR t.status <> 'Batal')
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
