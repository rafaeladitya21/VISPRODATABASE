<?php
/**
 * KPI crew freelance — dinilai OTOMATIS oleh sistem, nilai Admin hanya pelengkap.
 * Dipakai api/kpifreelance.php → Akun Karyawan (kartu, peringkat, rincian).
 *
 * Skor 0–100 dalam satu periode (default 90 hari terakhir), 5 komponen:
 *   datang    30  OTOMATIS — check-in GPS di venue (includes/checkin.php) dibanding jam standby/load-in:
 *                 tepat 100 · telat ≤15 mnt 80 · ≤30 60 · ≤60 30 · >60 0 · tidak check-in 0.
 *                 Bintang "Koreksi datang" dari Admin (mis. GPS bermasalah) menggantikan nilai job itu.
 *   tugas     25  OTOMATIS — % tugas selesai paling lambat di hari deadline (lewat deadline & belum selesai = telat)
 *   revisi    15  OTOMATIS — tugas selesai: 0 revisi 100 · 1 → 75 · 2 → 50 · 3 → 25 · ≥4 → 0
 *                 (revisi = berapa kali dikembalikan dari Review, kolom tugas.revisi)
 *   kualitas  20  opsional — bintang 1–5 dari Admin per job (nilai ÷ 5 × 100)
 *   sikap     10  opsional — bintang 1–5 dari Admin per job
 * Komponen tanpa data tidak dihitung; bobotnya dibagi ke komponen lain. Data otomatis (check-in, revisi) baru
 * dihitung untuk event / tugas sejak KF_OTOMATIS_SEJAK supaya job lama tidak dianggap "tidak check-in".
 * Grade sama dengan KPI magang: A ≥ 90 · B ≥ 80 · C ≥ 70 · D.
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/checkin.php';

const KF_BOBOT = ['datang' => 30, 'tugas' => 25, 'revisi' => 15, 'kualitas' => 20, 'sikap' => 10];
const KF_LABEL = [
    'datang'   => 'Datang tepat waktu (check-in)',
    'tugas'    => 'Tugas selesai tepat deadline',
    'revisi'   => 'Hasil minim revisi',
    'kualitas' => 'Kualitas hasil (nilai Admin)',
    'sikap'    => 'Sikap & kerja sama (nilai Admin)',
];
const KF_OTOMATIS = ['datang', 'tugas', 'revisi'];
/** Kolom bintang Admin di crew_nilai (tepat_waktu = koreksi nilai datang) */
const KF_NILAI = ['kualitas', 'sikap', 'tepat_waktu'];
const KF_NILAI_LABEL = ['kualitas' => 'Kualitas hasil', 'sikap' => 'Sikap & kerja sama', 'tepat_waktu' => 'Koreksi nilai datang'];
const KF_OTOMATIS_SEJAK = '2026-11-24';   // hari fitur check-in & revisi dipasang
const KF_HARI = [30, 90, 180, 365];
const KF_HARI_DEFAULT = 90;
const KF_TIPE = ['freelance'];

/* ---------------------------------------------------------------- Aturan murni */

/** Nilai 0–100 satu tugas dari jumlah revisi */
function kf_revisi_skor(int $revisi): int
{
    return max(0, 100 - 25 * $revisi);
}

/**
 * Nilai datang satu job → ['pct' => ?int, 'sumber' => 'admin'|'checkin'|'tidak_checkin'|'tanpa_jam'|'belum'|'sebelum_fitur']
 * $j: tanggal, hari_ini (Y-m-d), tepat_waktu (bintang Admin|null), checkin (bool), telat (?int)
 */
function kf_datang(array $j): array
{
    if (($j['tepat_waktu'] ?? null) !== null) return ['pct' => (int)$j['tepat_waktu'] * 20, 'sumber' => 'admin'];
    if (!empty($j['checkin'])) {
        return $j['telat'] === null ? ['pct' => null, 'sumber' => 'tanpa_jam'] : ['pct' => checkin_skor((int)$j['telat']), 'sumber' => 'checkin'];
    }
    if ($j['tanggal'] < KF_OTOMATIS_SEJAK) return ['pct' => null, 'sumber' => 'sebelum_fitur'];
    if ($j['tanggal'] >= $j['hari_ini']) return ['pct' => null, 'sumber' => 'belum'];   // hari ini masih bisa check-in
    return ['pct' => 0, 'sumber' => 'tidak_checkin'];
}

function kf_rata(array $v): ?float
{
    $v = array_values(array_filter($v, fn($x) => $x !== null));
    return $v ? round(array_sum($v) / count($v), 1) : null;
}

/**
 * Komponen KPI.
 *   $jobs:   [['datang_pct' => ?int, 'kualitas' => ?1-5, 'sikap' => ?1-5], …]
 *   $tugas:  ['tepat' => n, 'basis' => n]
 *   $revisi: [jumlah revisi per tugas selesai, …]
 */
function kf_komponen(array $jobs, array $tugas, array $revisi): array
{
    $datang = array_values(array_filter(array_column($jobs, 'datang_pct'), fn($x) => $x !== null));
    $out = ['datang' => ['pct' => kf_rata($datang), 'n' => count($datang),
                         'tepat' => count(array_filter($datang, fn($x) => $x === 100))]];
    $basis = (int)($tugas['basis'] ?? 0);
    $out['tugas'] = ['pct' => $basis > 0 ? round((int)$tugas['tepat'] * 100 / $basis, 1) : null, 'n' => $basis, 'tepat' => (int)($tugas['tepat'] ?? 0)];
    $out['revisi'] = ['pct' => kf_rata(array_map('kf_revisi_skor', $revisi)), 'n' => count($revisi),
                      'total' => array_sum($revisi)];
    foreach (['kualitas', 'sikap'] as $k) {
        $v = array_values(array_filter(array_column($jobs, $k), fn($x) => $x !== null));
        $avg = $v ? array_sum($v) / count($v) : null;
        $out[$k] = ['pct' => $avg === null ? null : round($avg / 5 * 100, 1), 'n' => count($v), 'avg' => $avg === null ? null : round($avg, 2)];
    }
    foreach ($out as $k => &$c) $c['ket'] = kf_ket($k, $c);
    return $out;
}

/** Keterangan singkat komponen untuk tampilan */
function kf_ket(string $k, array $c): string
{
    if ($c['pct'] === null) {
        return match ($k) {
            'datang' => 'belum ada check-in',
            'tugas', 'revisi' => 'belum ada tugas',
            default => 'belum dinilai Admin',
        };
    }
    return match ($k) {
        'datang' => $c['tepat'] . ' dari ' . $c['n'] . ' job tepat waktu',
        'tugas'  => $c['tepat'] . ' dari ' . $c['n'] . ' tugas tepat deadline',
        'revisi' => $c['total'] . ' revisi dari ' . $c['n'] . ' tugas selesai',
        default  => str_replace('.', ',', (string)$c['avg']) . '/5 dari ' . $c['n'] . ' job',
    };
}

/** Skor tertimbang 0–100; null kalau tidak ada komponen yang punya data */
function kf_skor(array $komponen): ?float
{
    $sum = $w = 0;
    foreach (KF_BOBOT as $k => $b) {
        $p = $komponen[$k]['pct'] ?? null;
        if ($p === null) continue;
        $sum += $p * $b;
        $w += $b;
    }
    return $w > 0 ? round($sum / $w, 1) : null;
}

function kf_grade(?float $skor): ?string
{
    if ($skor === null) return null;
    return $skor >= 90 ? 'A' : ($skor >= 80 ? 'B' : ($skor >= 70 ? 'C' : 'D'));
}

/** Nilai 1–5 dari input (kosong → null, di luar 1–5 → false) */
function kf_nilai_input(mixed $v): int|false|null
{
    if ($v === null || $v === '') return null;
    $n = filter_var($v, FILTER_VALIDATE_INT);
    return $n !== false && $n >= 1 && $n <= 5 ? $n : false;
}

function kf_hari(mixed $v): int
{
    $n = (int)$v;
    return in_array($n, KF_HARI, true) ? $n : KF_HARI_DEFAULT;
}

function kf_int(mixed $v): ?int { return $v === null ? null : (int)$v; }

/* ---------------------------------------------------------------- Database */

/**
 * Job (event ≤ hari ini, bukan Batal) dalam $hari terakhir per crew freelance, lengkap dengan check-in & nilai Admin.
 * $userId null = semua freelance.
 */
function kf_job_rows(int $hari, ?int $userId = null): array
{
    $tipe = "'" . implode("','", KF_TIPE) . "'";
    $st = db()->prepare("SELECT tc.user_id, t.id, t.invoice_no, t.event_name, t.event_date, c.name AS client,
            string_agg(DISTINCT NULLIF(btrim(tc.role::text), ''), ', ') AS peran,
            n.kualitas, n.tepat_waktu, n.sikap, n.catatan, d.name AS penilai,
            ci.waktu AS ci_waktu, ci.telat_menit, ci.jarak_m, ci.acuan, ci.acuan_jam,
            CURRENT_DATE AS hari_ini
        FROM transaction_crew tc
        JOIN users u ON u.id = tc.user_id AND u.tipe IN ($tipe)
        JOIN transactions t ON t.id = tc.transaction_id
        LEFT JOIN customers c ON c.id = t.customer_id
        LEFT JOIN crew_nilai n ON n.user_id = tc.user_id AND n.transaction_id = t.id
        LEFT JOIN users d ON d.id = n.dinilai_oleh
        LEFT JOIN crew_checkin ci ON ci.user_id = tc.user_id AND ci.transaction_id = t.id
        WHERE t.status <> 'Batal' AND t.event_date IS NOT NULL
          AND t.event_date <= CURRENT_DATE AND t.event_date > CURRENT_DATE - ?::int" . ($userId ? ' AND tc.user_id = ?' : '') . "
        GROUP BY tc.user_id, t.id, c.name, n.kualitas, n.tepat_waktu, n.sikap, n.catatan, d.name,
                 ci.waktu, ci.telat_menit, ci.jarak_m, ci.acuan, ci.acuan_jam
        ORDER BY t.event_date DESC, t.id DESC");
    $st->execute($userId ? [$hari, $userId] : [$hari]);
    $out = [];
    foreach ($st as $r) {
        $j = [
            'user_id' => (int)$r['user_id'], 'transaction_id' => (int)$r['id'], 'invoice_no' => $r['invoice_no'],
            'event' => trim((string)$r['event_name']) !== '' ? $r['event_name'] : $r['invoice_no'],
            'tanggal' => $r['event_date'], 'client' => $r['client'], 'peran' => $r['peran'],
            'kualitas' => kf_int($r['kualitas']), 'sikap' => kf_int($r['sikap']), 'tepat_waktu' => kf_int($r['tepat_waktu']),
            'catatan' => $r['catatan'], 'penilai' => $r['penilai'],
            'checkin' => $r['ci_waktu'] === null ? null : [
                'jam' => substr($r['ci_waktu'], 11, 5), 'telat' => kf_int($r['telat_menit']), 'jarak' => kf_int($r['jarak_m']),
                'acuan' => $r['acuan'], 'acuan_jam' => $r['acuan_jam'] ? substr($r['acuan_jam'], 0, 5) : null,
            ],
        ];
        $d = kf_datang(['tanggal' => $j['tanggal'], 'hari_ini' => $r['hari_ini'], 'tepat_waktu' => $j['tepat_waktu'],
                        'checkin' => $j['checkin'] !== null, 'telat' => $j['checkin']['telat'] ?? null]);
        $j['datang_pct'] = $d['pct'];
        $j['datang_sumber'] = $d['sumber'];
        $out[] = $j;
    }
    return $out;
}

/**
 * Tugas per crew dalam periode: [user_id => ['tepat' => n, 'basis' => n, 'revisi' => [n, …]]]
 *   tepat/basis: deadline dalam periode & sudah lewat/selesai · revisi: tugas selesai sejak KF_OTOMATIS_SEJAK
 */
function kf_tugas(int $hari, ?int $userId = null): array
{
    $st = db()->prepare("SELECT pic_id, status, deadline, selesai_at::date AS selesai, revisi
        FROM tugas
        WHERE pic_id IS NOT NULL AND deadline <= CURRENT_DATE AND deadline > CURRENT_DATE - ?::int
          AND (status = 'selesai' OR deadline < CURRENT_DATE)" . ($userId ? ' AND pic_id = ?' : ''));
    $st->execute($userId ? [$hari, $userId] : [$hari]);
    $out = [];
    foreach ($st as $r) {
        $u = (int)$r['pic_id'];
        $out[$u] ??= ['tepat' => 0, 'basis' => 0, 'revisi' => []];
        $out[$u]['basis']++;
        if ($r['status'] === 'selesai' && $r['selesai'] <= $r['deadline']) $out[$u]['tepat']++;
        if ($r['status'] === 'selesai' && $r['selesai'] >= KF_OTOMATIS_SEJAK) $out[$u]['revisi'][] = (int)$r['revisi'];
    }
    return $out;
}

/** KPI semua crew freelance (kartu & peringkat): [user_id => {name, aktif, skor, grade, job, checkin, dinilai}] */
function kf_ringkasan(int $hari): array
{
    $tipe = "'" . implode("','", KF_TIPE) . "'";
    // Semua freelance kecuali pendaftar form yang belum diaktifkan
    $users = db()->query("SELECT id, name, aktif FROM users WHERE role = 'karyawan' AND tipe IN ($tipe)
                          AND NOT (daftar_at IS NOT NULL AND aktif = 0) ORDER BY name")->fetchAll();
    if (!$users) return [];
    $jobs = [];
    foreach (kf_job_rows($hari) as $j) $jobs[$j['user_id']][] = $j;
    $tugas = kf_tugas($hari);
    $out = [];
    foreach ($users as $row) {
        $u = (int)$row['id'];
        $J = $jobs[$u] ?? [];
        $T = $tugas[$u] ?? ['tepat' => 0, 'basis' => 0, 'revisi' => []];
        $k = kf_komponen($J, $T, $T['revisi']);
        $skor = kf_skor($k);
        $out[$u] = [
            'name' => $row['name'], 'aktif' => (bool)$row['aktif'], 'skor' => $skor, 'grade' => kf_grade($skor),
            'job' => count($J),
            'checkin' => count(array_filter($J, fn($j) => $j['checkin'] !== null)),
            'tidak_checkin' => count(array_filter($J, fn($j) => $j['datang_sumber'] === 'tidak_checkin')),
            'dinilai' => count(array_filter($J, fn($j) => $j['kualitas'] !== null || $j['sikap'] !== null)),
        ];
    }
    return $out;
}

/** Detail KPI satu crew: komponen, skor, daftar job (check-in + nilai), tugas lewat deadline */
function kf_detail(int $userId, int $hari): array
{
    $jobs = kf_job_rows($hari, $userId);
    $T = kf_tugas($hari, $userId)[$userId] ?? ['tepat' => 0, 'basis' => 0, 'revisi' => []];
    $telat = db()->prepare("SELECT judul, deadline FROM tugas WHERE pic_id = ? AND status <> 'selesai' AND deadline < CURRENT_DATE
                            ORDER BY deadline LIMIT 5");
    $telat->execute([$userId]);
    $k = kf_komponen($jobs, $T, $T['revisi']);
    $skor = kf_skor($k);
    return [
        'hari' => $hari, 'skor' => $skor, 'grade' => kf_grade($skor), 'komponen' => $k,
        'jobs' => $jobs, 'tugas_telat' => $telat->fetchAll(),
        'dinilai' => count(array_filter($jobs, fn($j) => $j['kualitas'] !== null || $j['sikap'] !== null)),
    ];
}

/** Simpan / hapus nilai Admin satu job. Semua nilai & catatan kosong → baris dihapus. */
function kf_simpan(int $userId, int $txId, array $v, ?string $catatan, int $adminId): void
{
    $pdo = db();
    if ($v['kualitas'] === null && $v['tepat_waktu'] === null && $v['sikap'] === null && ($catatan ?? '') === '') {
        $pdo->prepare('DELETE FROM crew_nilai WHERE user_id = ? AND transaction_id = ?')->execute([$userId, $txId]);
        return;
    }
    $pdo->prepare('INSERT INTO crew_nilai (user_id, transaction_id, kualitas, tepat_waktu, sikap, catatan, dinilai_oleh)
                   VALUES (?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT (user_id, transaction_id) DO UPDATE SET kualitas = EXCLUDED.kualitas,
                     tepat_waktu = EXCLUDED.tepat_waktu, sikap = EXCLUDED.sikap, catatan = EXCLUDED.catatan,
                     dinilai_oleh = EXCLUDED.dinilai_oleh, updated_at = LOCALTIMESTAMP(0)')
        ->execute([$userId, $txId, $v['kualitas'], $v['tepat_waktu'], $v['sikap'], $catatan ?: null, $adminId]);
}
