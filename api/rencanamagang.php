<?php
/**
 * API Content Plan anak magang (intern_kursi & intern_rencana)
 *   ADMIN  GET  ?batch=2[&minggu=YYYY-MM-DD]                     → satu minggu: hari (tanpa Rabu), 3 posisi, isi, tujuan minggu
 *          PUT  {batch, tanggal, slot, judul, langkah, target}   → simpan satu kotak (slot 0 = tujuan minggu; judul kosong = hapus)
 *          PUT  {batch, slot, user_id}                           → pilih anak magang untuk posisi itu (bertukar bila sudah punya posisi)
 *   MAGANG POST {id, selesai}                                    → centang kerjaan milik sendiri (hari ini / sebelumnya)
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
    $st = db()->prepare('SELECT MIN(tanggal) FILTER (WHERE slot > 0) AS awal, MAX(tanggal) AS akhir FROM intern_rencana WHERE batch = ?');
    $st->execute([$batch]);
    $r = $st->fetch();
    $awal = $r['awal'] ?? $today;
    $sen = date('Y-m-d', strtotime('monday this week', strtotime(max($awal, $minggu ?? $today))));
    $min = date('Y-m-d', strtotime($sen . ' +6 days'));
    $st = db()->prepare('SELECT id, tanggal, slot, judul, langkah, target, selesai_at FROM intern_rencana WHERE batch = ? AND tanggal BETWEEN ? AND ?');
    $st->execute([$batch, $sen, $min]);
    $isi = [];
    foreach ($st as $x) $isi[$x['slot'] . '|' . $x['tanggal']] = $x;
    return ['ok' => true, 'today' => $today, 'senin' => $sen, 'hari' => workdays(max($sen, $awal), $min),
            'prev' => $sen > $awal ? date('Y-m-d', strtotime($sen . ' -1 day')) : null, 'next' => date('Y-m-d', strtotime($min . ' +1 day')),
            'kursi' => array_values(rencana_kursi($batch)), 'orang' => rencana_orang($batch), 'isi' => (object)$isi];
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    if (user_area($user) === 'magang') {
        if ($method !== 'POST') json_error('Metode tidak diizinkan.', 405);
        $in = read_json();
        $p = rencana_posisi((int)$user['id']);
        if (!$p) json_error('Kamu belum punya posisi di Content Plan.', 403);
        $st = db()->prepare('UPDATE intern_rencana SET selesai_at = CASE WHEN ? = 1 THEN COALESCE(selesai_at, LOCALTIMESTAMP(0)) END
                             WHERE id = ? AND batch = ? AND slot = ? AND tanggal <= CURRENT_DATE');
        $st->execute([!empty($in['selesai']) ? 1 : 0, (int)($in['id'] ?? 0), $p['batch'], $p['slot']]);
        if (!$st->rowCount()) json_error('Kerjaan tidak ditemukan.', 404);
        json_response(['ok' => true]);
    }

    if ($method === 'GET') json_response(rc_minggu((int)($_GET['batch'] ?? 0), rc_tanggal($_GET['minggu'] ?? null)));
    if ($method !== 'PUT') json_error('Metode tidak diizinkan.', 405);
    $in = read_json();
    $batch = (int)($in['batch'] ?? 0);
    $slot = (int)($in['slot'] ?? -1);
    $kursi = rencana_kursi($batch);
    if (!$kursi || ($slot !== 0 && !isset($kursi[$slot]))) json_error('Posisi tidak ditemukan.', 404);

    if (array_key_exists('user_id', $in)) {
        $uid = (int)$in['user_id'];
        if (!isset($kursi[$slot]) || !in_array($uid, array_column(rencana_orang($batch), 'id'), true)) json_error('Anak magang tidak ditemukan di batch ini.', 422);
        foreach ($kursi as $s => $k) if ($k['user_id'] === $uid) $kursi[$s]['user_id'] = $kursi[$slot]['user_id'];
        $kursi[$slot]['user_id'] = $uid;
        db()->beginTransaction();
        $st = db()->prepare('UPDATE intern_kursi SET user_id = ? WHERE batch = ? AND slot = ?');
        foreach ($kursi as $s => $k) $st->execute([$k['user_id'], $batch, $s]);
        db()->commit();
        json_response(['ok' => true]);
    }

    $tgl = rc_tanggal($in['tanggal'] ?? null);
    if (!$tgl || ($slot === 0 ? date('N', strtotime($tgl)) !== '1' : !is_workday($tgl))) json_error('Tanggal tidak valid (Rabu libur).', 422);
    $judul = trim((string)($in['judul'] ?? ''));
    $langkah = implode("\n", array_filter(array_map('trim', explode("\n", str_replace("\r", '', (string)($in['langkah'] ?? '')))), fn($l) => $l !== ''));
    $target = trim((string)($in['target'] ?? ''));
    if (mb_strlen($judul) > 150 || mb_strlen($langkah) > 2000 || mb_strlen($target) > 300) json_error('Isian terlalu panjang.', 422);
    if ($judul === '') {
        if ($langkah !== '' || $target !== '') json_error('Judul wajib diisi.', 422);
        db()->prepare('DELETE FROM intern_rencana WHERE batch = ? AND tanggal = ? AND slot = ?')->execute([$batch, $tgl, $slot]);
    } else {
        db()->prepare('INSERT INTO intern_rencana (batch, tanggal, slot, judul, langkah, target) VALUES (?, ?, ?, ?, ?, ?)
                       ON CONFLICT (batch, tanggal, slot) DO UPDATE SET judul = EXCLUDED.judul, langkah = EXCLUDED.langkah, target = EXCLUDED.target')
            ->execute([$batch, $tgl, $slot, $judul, $langkah, $target]);
    }
    json_response(['ok' => true]);
} catch (PDOException $e) {
    if (db()->inTransaction()) db()->rollBack();
    error_log('[rencanamagang] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
