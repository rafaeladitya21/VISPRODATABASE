<?php
/**
 * Check-in crew di lokasi event (tabel crew_checkin, migrasi 31) — dasar KPI "Datang tepat waktu".
 *
 *   - Hanya di HARI event, untuk job yang mencantumkan akun ini sebagai crew (transaction_crew.user_id).
 *   - Jam = jam SERVER. Browser hanya mengirim lat, lng, akurasi GPS.
 *   - Event punya titik koordinat → harus dalam CHECKIN_RADIUS_M dari titik itu; di luar → ditolak.
 *     Event tanpa koordinat → check-in tetap diterima (jarak tidak diverifikasi, jarak_m = null).
 *   - Telat dihitung terhadap jam standby (atau load-in bila standby kosong). Datang lebih awal = 0 menit.
 *   - Satu check-in per crew per job (yang pertama yang dipakai).
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/lokasi.php';

const CHECKIN_RADIUS_M = 300;      // venue event lebih luas dari kantor
const CHECKIN_AKURASI_MAKS = 100;  // GPS di dalam gedung acara sering kurang presisi

/** Menit telat dari jam check-in "HH:MM[:SS]" terhadap acuan "HH:MM[:SS]" (lebih awal → 0) */
function checkin_telat(string $jam, string $acuan): int
{
    $m = fn(string $t) => (int)substr($t, 0, 2) * 60 + (int)substr($t, 3, 2);
    return max(0, $m($jam) - $m($acuan));
}

/** Nilai KPI (0–100) dari menit telat: ≤0 → 100 · ≤15 → 80 · ≤30 → 60 · ≤60 → 30 · >60 → 0 */
function checkin_skor(int $telat): int
{
    return $telat <= 0 ? 100 : ($telat <= 15 ? 80 : ($telat <= 30 ? 60 : ($telat <= 60 ? 30 : 0)));
}

/** Acuan jam datang dari job: standby, kalau kosong load-in → ['standby'|'load_in', 'HH:MM:SS'] atau [null, null] */
function checkin_acuan(?string $standby, ?string $loadIn): array
{
    if ($standby) return ['standby', $standby];
    if ($loadIn) return ['load_in', $loadIn];
    return [null, null];
}

/** Job hari ini milik crew ini + status check-in-nya */
function checkin_jobs_hari_ini(int $userId): array
{
    $st = db()->prepare("SELECT t.id, t.invoice_no, t.event_name, t.location, t.standby_time, t.load_in_time,
            t.event_lat, t.event_lng, t.status,
            ci.waktu, ci.jarak_m, ci.telat_menit, ci.acuan
        FROM transactions t
        JOIN (SELECT DISTINCT transaction_id FROM transaction_crew WHERE user_id = ?) tc ON tc.transaction_id = t.id
        LEFT JOIN crew_checkin ci ON ci.transaction_id = t.id AND ci.user_id = ?
        WHERE t.status <> 'Batal' AND t.event_date = CURRENT_DATE
        ORDER BY t.standby_time NULLS LAST, t.load_in_time NULLS LAST, t.id");
    $st->execute([$userId, $userId]);
    return array_map(function ($r) {
        [$acuan, $jam] = checkin_acuan($r['standby_time'], $r['load_in_time']);
        return [
            'transaction_id' => (int)$r['id'], 'invoice_no' => $r['invoice_no'],
            'event' => trim((string)$r['event_name']) !== '' ? $r['event_name'] : $r['invoice_no'],
            'location' => $r['location'], 'draft' => $r['status'] === 'Draft',
            'acuan' => $acuan, 'acuan_jam' => $jam ? substr($jam, 0, 5) : null,
            'titik' => $r['event_lat'] !== null && $r['event_lng'] !== null,
            'checkin' => $r['waktu'] === null ? null : [
                'jam' => substr($r['waktu'], 11, 5), 'telat' => $r['telat_menit'] === null ? null : (int)$r['telat_menit'],
                'jarak' => $r['jarak_m'] === null ? null : (int)$r['jarak_m'],
            ],
        ];
    }, $st->fetchAll());
}

/**
 * Catat check-in. Melempar AbsenLokasiException (lokasi / akurasi) atau DomainException (bukan job hari ini).
 * Sudah check-in → baris lama dikembalikan apa adanya.
 */
function checkin_catat(int $userId, int $txId, mixed $lat, mixed $lng, mixed $akurasi): array
{
    $pdo = db();
    $job = null;
    foreach (checkin_jobs_hari_ini($userId) as $j) if ($j['transaction_id'] === $txId) $job = $j;
    if (!$job) throw new DomainException('Check-in hanya bisa di hari event, untuk job yang mencantumkan Anda sebagai crew.');
    if ($job['checkin']) return $job;

    $lat = num_or_null($lat); $lng = num_or_null($lng); $acc = num_or_null($akurasi);
    if ($lat === null || $lng === null || !koordinat_ok($lat, $lng)) throw new AbsenLokasiException('Lokasi GPS tidak terbaca. Aktifkan lokasi lalu coba lagi.', ['kode' => 'gps']);
    $acc ??= 9999.0;
    if ($acc > CHECKIN_AKURASI_MAKS) {
        throw new AbsenLokasiException('Sinyal GPS kurang akurat (±' . (int)round($acc) . ' m). Aktifkan lokasi presisi, lalu coba lagi.', ['kode' => 'akurasi_rendah']);
    }

    $jarak = null;
    if ($job['titik']) {
        $t = $pdo->prepare('SELECT event_lat, event_lng FROM transactions WHERE id = ?');
        $t->execute([$txId]);
        $p = $t->fetch();
        $jarak = (int)round(haversine_m($lat, $lng, (float)$p['event_lat'], (float)$p['event_lng']));
        if ($jarak > CHECKIN_RADIUS_M) {
            throw new AbsenLokasiException('Anda berada ' . jarak_label($jarak) . ' dari lokasi event. Check-in hanya bisa dalam radius '
                . CHECKIN_RADIUS_M . ' m dari venue.', ['kode' => 'ditolak', 'jarak' => $jarak]);
        }
    }

    $now = (string)$pdo->query('SELECT LOCALTIMESTAMP(0)')->fetchColumn();
    $telat = $job['acuan_jam'] ? checkin_telat(substr($now, 11, 5), $job['acuan_jam']) : null;
    $pdo->prepare('INSERT INTO crew_checkin (user_id, transaction_id, waktu, lat, lng, akurasi_m, jarak_m, acuan, acuan_jam, telat_menit)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, transaction_id) DO NOTHING')
        ->execute([$userId, $txId, $now, $lat, $lng, (int)round($acc), $jarak, $job['acuan'],
                   $job['acuan_jam'] ? $job['acuan_jam'] . ':00' : null, $telat]);
    $pdo->prepare('UPDATE users SET setuju_lokasi_at = COALESCE(setuju_lokasi_at, LOCALTIMESTAMP(0)) WHERE id = ?')->execute([$userId]);
    log_activity($userId, 'checkin_event', 'transactions', $txId, ['jarak_m' => $jarak, 'telat_menit' => $telat]);
    foreach (checkin_jobs_hari_ini($userId) as $j) if ($j['transaction_id'] === $txId) return $j;
    return $job;
}
