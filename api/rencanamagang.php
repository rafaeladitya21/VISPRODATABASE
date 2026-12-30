<?php
/**
 * API Planning anak magang (intern_rencana, intern_selesai, intern_fokus)
 *   ADMIN  GET  ?batch=2[&minggu=YYYY-MM-DD]                 → satu minggu: hari (tanpa Rabu), tugas, tujuan minggu, anak magang & status tiap anak
 *          PUT  {batch, tanggal, jenis, judul, penjelasan}   → simpan satu tugas / tujuan minggu (judul kosong = hapus)
 *          PUT  {batch, user_id, fokus}                      → pilih fokus (bakat) satu anak; kosong = belum ditentuin
 *   MAGANG POST {id, selesai}                                → centang tugas milik sendiri (hari ini / sebelumnya)
 *   status: selesai · telat (dicentang lewat harinya) · bolong (hari sudah lewat, belum dicentang) · izin / sakit (dari absen) · belum (hari ini)
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,magang');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/magang.php';

function rc_tanggal(mixed $v): ?string
{
    return is_string($v) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $v : null;
}

function rc_minggu(int $batch, ?string $minggu): array
{
    $today = server_now()['tanggal'];
    $st = db()->prepare("SELECT MIN(tanggal) FROM intern_rencana WHERE batch = ? AND jenis = 'hari'");
    $st->execute([$batch]);
    $awal = $st->fetchColumn() ?: null;
    $sen = date('Y-m-d', strtotime('monday this week', strtotime(max($awal ?? $today, $minggu ?? $today))));
    $min = date('Y-m-d', strtotime($sen . ' +6 days'));
    $st = db()->prepare('SELECT id, tanggal, jenis, judul, penjelasan FROM intern_rencana WHERE batch = ? AND tanggal BETWEEN ? AND ?');
    $st->execute([$batch, $sen, $min]);
    $tujuan = null;
    $tugas = [];
    foreach ($st as $r) if ($r['jenis'] === 'minggu') $tujuan = $r; else $tugas[$r['tanggal']] = $r;

    $orang = rencana_orang($batch);
    $st = db()->prepare('SELECT s.rencana_id, s.user_id, s.selesai_at::date AS tgl FROM intern_selesai s JOIN intern_rencana r ON r.id = s.rencana_id
                         WHERE r.batch = ? AND r.tanggal BETWEEN ? AND ?');
    $st->execute([$batch, $sen, $min]);
    $beres = [];
    foreach ($st as $r) $beres[$r['rencana_id']][$r['user_id']] = $r['tgl'];
    $st = db()->prepare("SELECT user_id, tanggal, status_hari FROM absensi WHERE tanggal BETWEEN ? AND ? AND status_hari IN ('izin', 'sakit')");
    $st->execute([$sen, $min]);
    $absen = [];
    foreach ($st as $r) $absen[$r['tanggal']][$r['user_id']] = $r['status_hari'];
    $status = [];
    foreach ($tugas as $tgl => $t) foreach ($orang as $o) {
        $b = $beres[$t['id']][$o['id']] ?? null;
        $status[$tgl . '|' . $o['id']] = match (true) {
            $b !== null => $b > $tgl ? 'telat' : 'selesai',
            isset($absen[$tgl][$o['id']]) => $absen[$tgl][$o['id']],
            $tgl > $today || ($o['mulai'] && $tgl < $o['mulai']) => null,
            default => $tgl === $today ? 'belum' : 'bolong',
        };
    }
    return ['ok' => true, 'ada' => $awal !== null, 'today' => $today, 'senin' => $sen, 'hari' => workdays(max($sen, $awal ?? $sen), $min),
            'prev' => $awal && $sen > $awal ? date('Y-m-d', strtotime($sen . ' -1 day')) : null, 'next' => date('Y-m-d', strtotime($min . ' +1 day')),
            'tujuan' => $tujuan, 'tugas' => (object)$tugas, 'orang' => $orang, 'status' => (object)$status, 'fokus' => INTERN_FOKUS];
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    if (user_area($user) === 'magang') {
        if ($method !== 'POST') json_error('Metode tidak diizinkan.', 405);
        $in = read_json();
        $uid = (int)$user['id'];
        $st = db()->prepare("SELECT r.id FROM intern_rencana r JOIN users u ON u.batch = r.batch
                             WHERE r.id = ? AND u.id = ? AND r.jenis = 'hari' AND r.tanggal <= CURRENT_DATE AND r.tanggal >= u.magang_mulai");
        $st->execute([(int)($in['id'] ?? 0), $uid]);
        $id = $st->fetchColumn();
        if (!$id) json_error('Tugas tidak ditemukan.', 404);
        db()->prepare(!empty($in['selesai']) ? 'INSERT INTO intern_selesai (rencana_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING'
            : 'DELETE FROM intern_selesai WHERE rencana_id = ? AND user_id = ?')->execute([$id, $uid]);
        json_response(['ok' => true]);
    }

    if ($method === 'GET') json_response(rc_minggu((int)($_GET['batch'] ?? 0), rc_tanggal($_GET['minggu'] ?? null)));
    if ($method !== 'PUT') json_error('Metode tidak diizinkan.', 405);
    $in = read_json();
    $batch = (int)($in['batch'] ?? 0);
    if ($batch < 1) json_error('Pilih batch dulu.', 422);

    if (array_key_exists('fokus', $in)) {
        $uid = (int)($in['user_id'] ?? 0);
        $fokus = (string)$in['fokus'];
        if (!in_array($uid, array_column(rencana_orang($batch), 'id'), true)) json_error('Anak magang tidak ditemukan di batch ini.', 404);
        if ($fokus === '') db()->prepare('DELETE FROM intern_fokus WHERE user_id = ?')->execute([$uid]);
        elseif (!isset(INTERN_FOKUS[$fokus])) json_error('Fokus tidak dikenal.', 422);
        else db()->prepare('INSERT INTO intern_fokus (user_id, fokus) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET fokus = EXCLUDED.fokus')->execute([$uid, $fokus]);
        json_response(['ok' => true]);
    }

    $tgl = rc_tanggal($in['tanggal'] ?? null);
    $jenis = (string)($in['jenis'] ?? '');
    if (!$tgl || !in_array($jenis, ['minggu', 'hari'], true) || ($jenis === 'minggu' ? date('N', strtotime($tgl)) !== '1' : !is_workday($tgl))) {
        json_error('Tanggal tidak valid (Rabu libur).', 422);
    }
    $judul = trim((string)($in['judul'] ?? ''));
    $penjelasan = trim(str_replace("\r", '', (string)($in['penjelasan'] ?? '')));
    if (mb_strlen($judul) > 150 || mb_strlen($penjelasan) > 2000) json_error('Isian terlalu panjang.', 422);
    if ($judul === '') {
        if ($penjelasan !== '') json_error('Judul wajib diisi.', 422);
        db()->prepare('DELETE FROM intern_rencana WHERE batch = ? AND tanggal = ? AND jenis = ?')->execute([$batch, $tgl, $jenis]);
    } else {
        db()->prepare('INSERT INTO intern_rencana (batch, tanggal, jenis, judul, penjelasan) VALUES (?, ?, ?, ?, ?)
                       ON CONFLICT (batch, tanggal, jenis) DO UPDATE SET judul = EXCLUDED.judul, penjelasan = EXCLUDED.penjelasan')
            ->execute([$batch, $tgl, $jenis, $judul, $penjelasan]);
    }
    json_response(['ok' => true]);
} catch (PDOException $e) {
    error_log('[rencanamagang] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
