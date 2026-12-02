<?php
/**
 * API KPI crew freelance — ADMIN (includes/kpi-freelance.php)
 *   GET ?hari=90                    → {ringkasan: {user_id: {skor, grade, job, dinilai}}, hari, bobot, label}
 *   GET ?user_id=5&hari=90          → {detail: {skor, grade, komponen, jobs[], tugas_telat[]}, …}
 *   PUT {user_id, transaction_id, kualitas?, sikap?, tepat_waktu? (koreksi nilai datang), catatan?, hari?}
 *                                   → simpan nilai satu job (1–5; semua kosong = hapus), balas detail terbaru
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/kpi-freelance.php';

$uid = (int)$user['id'];

function kf_crew(int $id): array
{
    $st = db()->prepare("SELECT id, name, tipe FROM users WHERE id = ? AND role = 'karyawan'");
    $st->execute([$id]);
    $u = $st->fetch();
    if (!$u || !in_array($u['tipe'], KF_TIPE, true)) json_error('KPI hanya untuk akun freelance.', 404);
    return $u;
}

$meta = ['bobot' => KF_BOBOT, 'label' => KF_LABEL, 'otomatis' => KF_OTOMATIS, 'nilai_label' => KF_NILAI_LABEL, 'pilihan_hari' => KF_HARI];

try {
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') {
        $hari = kf_hari($_GET['hari'] ?? null);
        if (isset($_GET['user_id'])) {
            $u = kf_crew((int)$_GET['user_id']);
            json_response(['ok' => true, 'hari' => $hari, 'user' => ['id' => (int)$u['id'], 'name' => $u['name']],
                           'detail' => kf_detail((int)$u['id'], $hari)] + $meta);
        }
        json_response(['ok' => true, 'hari' => $hari, 'ringkasan' => kf_ringkasan($hari)] + $meta);
    }

    if ($method === 'PUT') {
        $in = read_json();
        $u = kf_crew((int)($in['user_id'] ?? 0));
        $txId = (int)($in['transaction_id'] ?? 0);
        $ikut = db()->prepare('SELECT 1 FROM transaction_crew WHERE user_id = ? AND transaction_id = ? LIMIT 1');
        $ikut->execute([$u['id'], $txId]);
        if (!$ikut->fetchColumn()) json_error('Crew ini tidak tercatat di job tersebut.', 422);

        $v = [];
        foreach (KF_NILAI as $k) {
            $n = kf_nilai_input($in[$k] ?? null);
            if ($n === false) json_error('Nilai ' . KF_NILAI_LABEL[$k] . ' harus 1–5.', 422);
            $v[$k] = $n;
        }
        $catatan = trim(str_replace("\r\n", "\n", (string)($in['catatan'] ?? '')));
        if (mb_strlen($catatan) > 1000) json_error('Catatan maksimal 1.000 karakter.', 422);

        kf_simpan((int)$u['id'], $txId, $v, $catatan, $uid);
        log_activity($uid, 'nilai_crew', 'transactions', $txId, ['user_id' => (int)$u['id']] + $v + ['catatan' => $catatan]);
        $hari = kf_hari($in['hari'] ?? null);
        json_response(['ok' => true, 'hari' => $hari, 'user' => ['id' => (int)$u['id'], 'name' => $u['name']],
                       'detail' => kf_detail((int)$u['id'], $hari)] + $meta);
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[kpifreelance] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
