<?php
/**
 * API Slip Gaji — ADMIN
 *   GET ?status=diajukan|disetujui|dibayar|dikembalikan|semua [&periode=YYYY-MM]  → daftar slip
 *        (tiap baris membawa tipe = tipe_snapshot slip; filter In-house/Freelance dilakukan di halaman)
 *        + ringkasan: laporan bulan (periode filter, default bulan berjalan) = SEMUA slip per karyawan
 *   GET ?id=12                                         → detail slip (rincian + ringkasan + slip lain bulan itu)
 *   POST {action:'approve', id}                        → diajukan → disetujui
 *   POST {action:'return',  id, catatan}               → diajukan/disetujui → draft (+ catatan untuk karyawan)
 *   POST {action:'pay',     id, tanggal_transfer}      → disetujui → dibayar
 *   DELETE ?id=12 {pin}                                → hapus slip (status apa pun), wajib kode sandi
 *   GET ?rekap=2026                                    → rekap tahunan: per karyawan × bulan (semua slip, termasuk draft)
 *   GET ?rekap=2026&csv=rekap|detail|transfer          → unduh CSV (Excel, pemisah ;)
 *        rekap    = tabel karyawan × Jan–Des + dibayar / belum dibayar
 *        detail   = satu baris per slip setahun (kode, status, fee, gaji pokok, sub total, tgl transfer, rekening)
 *        transfer = slip Disetujui yang belum dibayar (semua periode) + bank & nomor rekening → daftar transfer

 * Draft yang belum pernah diajukan tidak tampil.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/slip.php';
require_once __DIR__ . '/../includes/pin.php';

const PAYROLL_FILTERS = [
    'diajukan'     => "s.status = 'diajukan'",
    'disetujui'    => "s.status = 'disetujui'",
    'dibayar'      => "s.status = 'dibayar'",
    'dikembalikan' => "s.status = 'draft' AND s.diajukan_at IS NOT NULL",
    'semua'        => "(s.status <> 'draft' OR s.diajukan_at IS NOT NULL)",
];

function payroll_list(string $filter, ?string $periode): array
{
    $where = PAYROLL_FILTERS[$filter];
    $args = [];
    if ($periode) { $where .= ' AND s.periode = ?'; $args[] = $periode; }
    $st = db()->prepare("SELECT s.id, s.periode, s.nomor, s.status, s.total_fee, s.sub_total, s.gaji_pokok_snapshot, s.tipe_snapshot,
            s.diajukan_at, s.tanggal_transfer, s.catatan_admin, u.name, u.jabatan, u.bank, u.no_rekening, u.atas_nama,
            (SELECT COUNT(*) FROM slip_item si WHERE si.slip_id = s.id) AS n,
            (SELECT COALESCE(SUM(hari), 0) FROM slip_item si WHERE si.slip_id = s.id AND si.satuan_snapshot = 'hari') AS hari
        FROM slip s JOIN users u ON u.id = s.user_id
        WHERE $where ORDER BY s.periode DESC, s.diajukan_at DESC NULLS LAST, u.name, s.nomor LIMIT 500");
    $st->execute($args);
    return array_map(fn($r) => [
        'id' => (int)$r['id'], 'periode' => $r['periode'], 'periode_label' => periode_label($r['periode']),
        'nomor' => (int)$r['nomor'], 'kode' => slip_kode($r, (string)$r['name']),
        'status' => $r['status'], 'status_label' => SLIP_STATUS[$r['status']],
        'returned' => $r['status'] === 'draft',
        'name' => $r['name'], 'jabatan' => $r['jabatan'], 'tipe' => $r['tipe_snapshot'],
        'jumlah_pekerjaan' => (int)$r['n'], 'jumlah_hari' => (int)$r['hari'],
        'total_fee' => (int)$r['total_fee'], 'gaji_pokok' => (int)$r['gaji_pokok_snapshot'], 'sub_total' => (int)$r['sub_total'],
        'diajukan_at' => $r['diajukan_at'], 'tanggal_transfer' => $r['tanggal_transfer'], 'catatan_admin' => $r['catatan_admin'],
        'rekening' => payroll_rekening($r),
    ], $st->fetchAll());
}

/** Rekening tujuan transfer dari data akun → {bank, no, atas_nama} atau null bila nomor kosong */
function payroll_rekening(array $u): ?array
{
    $no = trim((string)($u['no_rekening'] ?? ''));
    if ($no === '') return null;
    return ['bank' => trim((string)($u['bank'] ?? '')), 'no' => $no, 'atas_nama' => trim((string)($u['atas_nama'] ?? ''))];
}

/**
 * Ringkasan / laporan bulanan per karyawan: menjumlahkan SEMUA slip di bulan itu
 * (dibayar + masih berjalan), bukan hanya slip pertama. Draft yang belum pernah diajukan ikut "berjalan".
 */
function payroll_ringkasan(string $periode): array
{
    $st = db()->prepare("SELECT u.id, u.name, u.jabatan, u.tipe, COUNT(*) AS n,
            COALESCE(SUM(s.sub_total) FILTER (WHERE s.status = 'dibayar'), 0)  AS dibayar,
            COALESCE(SUM(s.sub_total) FILTER (WHERE s.status <> 'dibayar'), 0) AS berjalan,
            COALESCE(SUM(s.sub_total), 0) AS total,
            string_agg('#' || s.nomor || ' ' || s.status, ', ' ORDER BY s.nomor) AS daftar,
            json_agg(json_build_object('id', s.id, 'nomor', s.nomor, 'status', s.status, 'diajukan', s.diajukan_at IS NOT NULL,
                                       'sub_total', s.sub_total) ORDER BY s.nomor) AS slip_list
        FROM slip s JOIN users u ON u.id = s.user_id
        WHERE s.periode = ? GROUP BY u.id ORDER BY u.name");
    $st->execute([$periode]);
    $rows = array_map(fn($r) => [
        'user_id' => (int)$r['id'], 'name' => $r['name'], 'jabatan' => $r['jabatan'], 'tipe' => $r['tipe'],
        'slips' => (int)$r['n'], 'dibayar' => (int)$r['dibayar'], 'berjalan' => (int)$r['berjalan'], 'total' => (int)$r['total'],
        'daftar' => $r['daftar'],
        // Tiap slip bisa dibuka dari laporan (termasuk draft yang belum diajukan — tidak tampil di daftar atas)
        'slip_list' => array_map(fn($x) => $x + ['status_label' => $x['status'] === 'draft'
                ? ($x['diajukan'] ? 'Dikembalikan' : 'Draft (belum diajukan)') : SLIP_STATUS[$x['status']]],
            json_decode((string)$r['slip_list'], true) ?: []),
    ], $st->fetchAll());
    return [
        'periode' => $periode, 'periode_label' => periode_label($periode), 'items' => $rows,
        'total' => array_sum(array_column($rows, 'total')), 'dibayar' => array_sum(array_column($rows, 'dibayar')),
        'berjalan' => array_sum(array_column($rows, 'berjalan')),
    ];
}

function payroll_counts(): array
{
    $out = [];
    foreach (PAYROLL_FILTERS as $k => $where) {
        $out[$k] = (int)db()->query("SELECT COUNT(*) FROM slip s WHERE $where")->fetchColumn();
    }
    return $out;
}

function payroll_detail(int $id): array
{
    $slip = slip_row_by_id($id);
    if (!$slip) json_error('Slip tidak ditemukan.', 404);
    $k = karyawan_row((int)$slip['user_id']);
    if (!$k) json_error('Karyawan tidak ditemukan.', 404);
    $p = slip_payload($k, $slip['periode'], $slip);
    unset($p['quick']);
    $r = db()->prepare('SELECT bank, no_rekening, atas_nama FROM users WHERE id = ?');
    $r->execute([(int)$k['id']]);
    $p['rekening'] = payroll_rekening($r->fetch() ?: []);   // ditampilkan di bawah slip untuk transfer
    return payroll_cek_jadwal($p, (int)$k['id']);
}

/**
 * Bahan cek Admin: tiap rincian diberi 'jadwal' (job transaksi yang ditautkan + tugas orang ini di crew,
 * crew=false bila ia tidak tercatat sebagai crew job itu; null = baris diketik manual), plus 'jadwal_bulan' =
 * semua job jadwal orang ini di periode slip (Confirmed/Selesai) dan di slip mana job itu sudah diklaim.
 */
function payroll_cek_jadwal(array $p, int $userId): array
{
    $ids = array_values(array_unique(array_filter(array_column($p['items'], 'transaction_id'))));
    $tx = [];
    if ($ids) {
        $st = db()->prepare('SELECT t.id, t.invoice_no, t.event_date, t.event_name, t.status,
                (SELECT string_agg(DISTINCT NULLIF(btrim(tc.role::text), \'\'), \', \') FROM transaction_crew tc
                  WHERE tc.transaction_id = t.id AND tc.user_id = ?) AS tugas,
                EXISTS (SELECT 1 FROM transaction_crew tc WHERE tc.transaction_id = t.id AND tc.user_id = ?) AS crew
            FROM transactions t WHERE t.id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
        $st->execute([$userId, $userId, ...$ids]);
        foreach ($st as $r) {
            $tx[(int)$r['id']] = ['id' => (int)$r['id'], 'invoice_no' => $r['invoice_no'], 'tanggal' => $r['event_date'],
                                  'event' => $r['event_name'], 'status' => $r['status'], 'tugas' => $r['tugas'], 'crew' => (bool)$r['crew']];
        }
    }
    foreach ($p['items'] as &$it) {
        $tid = $it['transaction_id'];
        $it['jadwal'] = $tid === null ? null : ($tx[$tid] ?? ['id' => $tid, 'invoice_no' => null, 'hilang' => true, 'crew' => false]);
    }
    unset($it);

    $recorded = slip_recorded_jobs($userId);
    $p['jadwal_bulan'] = array_map(fn($j) => [
        'id' => $j['id'], 'invoice_no' => $j['invoice_no'], 'tanggal' => $j['date'], 'event' => $j['event'],
        'client' => $j['client'], 'tugas' => $j['tugas'], 'status' => $j['status'],
        'slip' => $recorded[$j['id']] ?? null,   // {slip_id, periode, nomor} atau null = belum diklaim
    ], kw_jobs($userId, $p['periode_from'], $p['periode_to']));
    return $p;
}

/** Rekap tahunan per karyawan: total per bulan (semua slip), dibayar & belum dibayar */
function payroll_rekap(int $tahun): array
{
    $st = db()->prepare("SELECT u.id, u.name, u.tipe, u.jabatan, u.role_kerja, s.periode, COUNT(*) AS n,
            COALESCE(SUM(s.sub_total), 0) AS total,
            COALESCE(SUM(s.sub_total) FILTER (WHERE s.status = 'dibayar'), 0) AS dibayar
        FROM slip s JOIN users u ON u.id = s.user_id
        WHERE s.periode LIKE ? GROUP BY u.id, s.periode ORDER BY u.name, s.periode");
    $st->execute([$tahun . '-%']);
    $per = [];
    foreach ($st as $r) {
        $id = (int)$r['id'];
        $per[$id] ??= ['user_id' => $id, 'name' => $r['name'], 'tipe' => $r['tipe'], 'peran' => $r['role_kerja'] ?: $r['jabatan'],
                       'bulan' => array_fill(1, 12, 0), 'slips' => 0, 'total' => 0, 'dibayar' => 0];
        $b = (int)substr($r['periode'], 5, 2);
        $per[$id]['bulan'][$b] += (int)$r['total'];
        $per[$id]['slips'] += (int)$r['n'];
        $per[$id]['total'] += (int)$r['total'];
        $per[$id]['dibayar'] += (int)$r['dibayar'];
    }
    $rows = array_values(array_map(fn($x) => $x + ['belum' => $x['total'] - $x['dibayar'], 'bulan_list' => array_values($x['bulan'])], $per));
    foreach ($rows as &$r) unset($r['bulan']);
    unset($r);
    $perBulan = array_fill(0, 12, 0);
    foreach ($rows as $r) foreach ($r['bulan_list'] as $i => $v) $perBulan[$i] += $v;
    return ['tahun' => $tahun, 'items' => $rows, 'per_bulan' => $perBulan,
            'total' => array_sum(array_column($rows, 'total')), 'dibayar' => array_sum(array_column($rows, 'dibayar')),
            'belum' => array_sum(array_column($rows, 'belum')), 'slips' => array_sum(array_column($rows, 'slips'))];
}

/** Unduh CSV (Excel Indonesia: pemisah titik koma, UTF-8 dengan BOM) */
function payroll_csv(int $tahun, string $jenis): never
{
    $nama = ['rekap' => "rekap-gaji-$tahun", 'detail' => "detail-slip-$tahun", 'transfer' => 'daftar-transfer-' . date('Y-m-d')][$jenis];
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $nama . '.csv"');
    header('Cache-Control: no-store');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    $csv = fn(array $row) => fputcsv($out, $row, ';');
    if ($jenis === 'rekap') {
        $d = payroll_rekap($tahun);
        $csv(["Rekap gaji $tahun (semua slip, termasuk yang belum dibayar)"]);
        $csv(array_merge(['Nama', 'Tipe', 'Role / jabatan'], ID_BULAN, ['Total', 'Sudah dibayar', 'Belum dibayar', 'Jumlah slip']));
        foreach ($d['items'] as $r) $csv(array_merge([$r['name'], tipe_label($r['tipe']), $r['peran'] ?? ''], $r['bulan_list'],
                                                     [$r['total'], $r['dibayar'], $r['belum'], $r['slips']]));
        $csv(array_merge(['TOTAL', '', ''], $d['per_bulan'], [$d['total'], $d['dibayar'], $d['belum'], $d['slips']]));
    } else {
        $where = $jenis === 'detail' ? "s.periode LIKE ? AND (s.status <> 'draft' OR s.diajukan_at IS NOT NULL OR s.sub_total > 0)" : "s.status = 'disetujui'";
        $st = db()->prepare("SELECT s.*, u.name, u.bank, u.no_rekening, u.atas_nama,
                (SELECT COUNT(*) FROM slip_item si WHERE si.slip_id = s.id) AS n
            FROM slip s JOIN users u ON u.id = s.user_id WHERE $where ORDER BY s.periode, u.name, s.nomor");
        $st->execute($jenis === 'detail' ? [$tahun . '-%'] : []);
        $csv($jenis === 'detail' ? ["Detail slip gaji $tahun"] : ['Daftar transfer: slip Disetujui yang belum dibayar · ' . date('d-m-Y')]);
        $csv(['Kode slip', 'Nama', 'Tipe', 'Periode', 'Status', 'Pekerjaan', 'Total fee', 'Gaji pokok', 'Sub total',
               'Tanggal transfer', 'Bank', 'No. rekening', 'Atas nama']);
        $jumlah = 0;
        foreach ($st as $r) {
            $jumlah += (int)$r['sub_total'];
            $csv([slip_kode($r, (string)$r['name']), $r['name'], tipe_label($r['tipe_snapshot']), periode_label($r['periode']),
                  $r['status'] === 'draft' ? ($r['diajukan_at'] ? 'Dikembalikan' : 'Draft') : SLIP_STATUS[$r['status']],
                  (int)$r['n'], (int)$r['total_fee'], (int)$r['gaji_pokok_snapshot'], (int)$r['sub_total'],
                  $r['tanggal_transfer'] ?? '', $r['bank'] ?? '',
                  $r['no_rekening'] !== null ? '="' . $r['no_rekening'] . '"' : '',   // teks: nol di depan tidak hilang di Excel
                  $r['atas_nama'] ?? '']);
        }
        $csv(['TOTAL', '', '', '', '', '', '', '', $jumlah]);
    }
    fclose($out);
    exit;
}

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['rekap'])) {
        $tahun = (int)$_GET['rekap'];
        if ($tahun < 2000 || $tahun > 2100) $tahun = (int)date('Y');
        $jenis = (string)($_GET['csv'] ?? '');
        if (in_array($jenis, ['rekap', 'detail', 'transfer'], true)) payroll_csv($tahun, $jenis);
        json_response(['ok' => true, 'rekap' => payroll_rekap($tahun)]);
    }
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if (isset($_GET['id'])) json_response(['ok' => true, 'slip' => payroll_detail((int)$_GET['id'])]);
        $filter = array_key_exists($_GET['status'] ?? '', PAYROLL_FILTERS) ? $_GET['status'] : 'diajukan';
        $periode = periode_ok($_GET['periode'] ?? null) ? $_GET['periode'] : null;
        json_response(['ok' => true, 'items' => payroll_list($filter, $periode), 'counts' => payroll_counts(),
                       'ringkasan' => payroll_ringkasan($periode ?? periode_now())]);
    }

    // Hapus slip (status apa pun, termasuk Dibayar) — wajib kode sandi yang sama dengan hapus customer.
    // Rincian ikut terhapus (CASCADE). Nomor slip lain di bulan itu tidak diubah.
    if ($_SERVER['REQUEST_METHOD'] === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        $slip = slip_row_by_id($id);
        if (!$slip) json_error('Slip tidak ditemukan.', 404);
        require_pin('delete_slip', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
        $k = karyawan_row((int)$slip['user_id']);
        $kode = slip_kode($slip, (string)($k['name'] ?? ''));
        db()->prepare('DELETE FROM slip WHERE id = ?')->execute([$id]);
        error_log("[payroll] slip $kode (id $id, " . $slip['status'] . ', ' . $slip['sub_total'] . ") dihapus oleh user {$user['id']}");
        json_response(['ok' => true, 'deleted' => $kode, 'counts' => payroll_counts()]);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_error('Metode tidak diizinkan.', 405);

    $in = read_json();
    $id = (int)($in['id'] ?? 0);
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $slip = slip_row_by_id($id, true);
        if (!$slip) json_error('Slip tidak ditemukan.', 404);

        switch ((string)($in['action'] ?? '')) {
            case 'approve':
                if ($slip['status'] !== 'diajukan') json_error('Hanya slip berstatus Diajukan yang bisa disetujui.', 409);
                $pdo->prepare("UPDATE slip SET status = 'disetujui', disetujui_at = LOCALTIMESTAMP(0) WHERE id = ?")->execute([$id]);
                break;

            case 'return':
                if (!in_array($slip['status'], ['diajukan', 'disetujui'], true)) json_error('Slip ini tidak bisa dikembalikan.', 409);
                $note = trim((string)($in['catatan'] ?? ''));
                if ($note === '' || mb_strlen($note) > 1000) json_error('Tulis catatan untuk karyawan (maks. 1000 karakter).', 422);
                $pdo->prepare("UPDATE slip SET status = 'draft', disetujui_at = NULL, catatan_admin = ? WHERE id = ?")->execute([$note, $id]);
                slip_sync($id);
                break;

            case 'pay':
                if ($slip['status'] !== 'disetujui') json_error('Setujui slip dulu sebelum menandai dibayar.', 409);
                $tgl = (string)($in['tanggal_transfer'] ?? '');
                if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $tgl, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
                    json_error('Isi tanggal transfer.', 422);
                }
                $pdo->prepare("UPDATE slip SET status = 'dibayar', dibayar_at = LOCALTIMESTAMP(0), tanggal_transfer = ? WHERE id = ?")->execute([$tgl, $id]);
                break;

            default:
                json_error('Aksi tidak dikenal.', 400);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    json_response(['ok' => true, 'slip' => payroll_detail($id), 'counts' => payroll_counts()]);
} catch (PDOException $e) {
    error_log('[payroll] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
