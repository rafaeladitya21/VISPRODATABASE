<?php
/**
 * Notifikasi in-app untuk crew (tabel notifikasi, migrasi 56).
 *   - notif_plot(): dipanggil tx_save() — akun crew yang BARU diplot ke sebuah event (belum ada di crew sebelumnya)
 *     mendapat satu notifikasi. Transaksi Batal tidak memicu notifikasi.
 *   - Dibaca di lonceng topbar karyawan / magang (assets/js/notif.js ↔ api/notif.php), dengan bunyi "ting".
 *   - Tiap notifikasi juga dikirim sebagai Web Push (includes/webpush.php) → masuk walau HP terkunci / browser ditutup.
 *   - Admin & Super Admin ikut mendapat salinannya (notif_admin): crew diplot, tugas diberikan / diubah / disetujui,
 *     crew mulai & mengumpulkan hasil, slip gaji diajukan (api/myslip.php), dan ringkasan harian tugas terlambat.
 *     Admin yang melakukan aksinya sendiri dilewati.
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/karyawan.php';
require_once __DIR__ . '/webpush.php';

/** Tautan notifikasi plot: halaman Jadwal Saya sesuai area akun (karyawan / magang); Admin → halaman Jadwal */
function notif_jadwal_link(string $tipe): string
{
    if ($tipe === 'admin') return 'jadwal.php';
    return ($tipe === 'intern' ? 'magang' : 'karyawan') . '/jadwal.php';
}

/**
 * @param array<int, string|null> $baru user_id → role/posisi di crew, hanya akun yang baru diplot
 */
function notif_plot(PDO $pdo, int $txId, array $baru): int
{
    if (!$baru) return 0;
    $st = $pdo->prepare('SELECT event_name, event_date, location, status FROM transactions WHERE id = ?');
    $st->execute([$txId]);
    $t = $st->fetch();
    if (!$t || $t['status'] === 'Batal') return 0;

    $in = implode(',', array_map('intval', array_keys($baru)));
    $tipe = $nama = [];
    foreach ($pdo->query("SELECT id, CASE WHEN role = 'admin' THEN 'admin' ELSE tipe END AS tipe, name FROM users WHERE id IN ($in) AND aktif = 1") as $r) {
        $tipe[(int)$r['id']] = $r['tipe'] === 'admin' ? 'admin' : normal_tipe($r['tipe']);
        $nama[(int)$r['id']] = (string)$r['name'];
    }

    $event = trim((string)$t['event_name']) ?: 'event baru';
    $ins = $pdo->prepare('INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id');
    $n = 0;
    $diplot = [];   // untuk salinan Admin: "Budi (Take video), Sari (Drone)"
    foreach ($baru as $uid => $role) {
        if (!isset($tipe[$uid]) || $tipe[$uid] === 'guru') continue;
        $diplot[] = $nama[$uid] . ($role ? ' (' . $role . ')' : '');
        if ($uid === notif_aktor()) continue;   // Admin memplot dirinya sendiri: sudah tahu
        $isi = implode(' · ', array_filter([
            $t['event_date'] ? tgl_id((string)$t['event_date']) : 'Tanggal menyusul',
            $t['location'] ? (string)$t['location'] : null,
            $role ? 'sebagai ' . $role : null,
        ]));
        $ins->execute([$uid, 'plot', mb_substr('Kamu diplot di ' . $event, 0, 200), mb_substr($isi, 0, 500),
                       notif_jadwal_link($tipe[$uid]), $txId]);
        push_antre((int)$ins->fetchColumn());
        $n++;
    }
    if ($diplot) {
        notif_admin($pdo, 'plot', '👥 ' . count($diplot) . ' crew diplot · ' . $event,
            implode(', ', $diplot) . ' · ' . ($t['event_date'] ? notif_tgl((string)$t['event_date']) : 'tanggal menyusul'), 'jadwal.php', $txId, array_keys($tipe));
    }
    return $n;
}

/**
 * Notifikasi tugas post-pro untuk PIC (jenis 'tugas' = penugasan/perubahan, 'tugas_ingat' = pengingat harian).
 * Tautan: kartu "Tugas saya" di Beranda sesuai area. Akun nonaktif / guru / admin dilewati.
 * $sekaliSehari = true → tidak dibuat bila hari ini sudah ada notifikasi jenis yang sama untuk tugas ini (anti dobel cron).
 */
function notif_tugas(PDO $pdo, ?int $uid, string $jenis, string $judul, ?string $isi, ?int $tugasId, bool $sekaliSehari = false): bool
{
    if (!$uid) return false;
    $st = $pdo->prepare("SELECT tipe, name FROM users WHERE id = ? AND role = 'karyawan' AND aktif = 1");
    $st->execute([$uid]);
    $u = $st->fetch();
    if (!$u || normal_tipe((string)$u['tipe']) === 'guru') return false;
    $tipe = (string)$u['tipe'];
    if ($sekaliSehari && $tugasId) {
        $cek = $pdo->prepare('SELECT 1 FROM notifikasi WHERE user_id = ? AND jenis = ? AND ref_id = ? AND created_at >= CURRENT_DATE');
        $cek->execute([$uid, $jenis, $tugasId]);
        if ($cek->fetchColumn()) return false;
    }
    $link = (normal_tipe((string)$tipe) === 'intern' ? 'magang' : 'karyawan') . '/beranda.php#kt-card';
    $ins = $pdo->prepare('INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id');
    $ins->execute([$uid, $jenis, mb_substr($judul, 0, 200), $isi === null ? null : mb_substr($isi, 0, 500), $link, $tugasId]);
    push_antre((int)$ins->fetchColumn());
    // Salinan untuk Admin (pengingat harian per tugas tidak disalin — Admin dapat ringkasannya, lihat tugas_reminder_run)
    if ($jenis !== 'tugas_ingat') {
        notif_admin($pdo, 'tugas', $judul, 'Untuk ' . $u['name'] . ($isi ? ' · ' . $isi : ''), 'jadwal.php?tab=tugas', $tugasId);
    }
    return true;
}

/** id akun Admin yang sedang melakukan aksi (dilewati saat mengirim salinan ke Admin) */
function notif_aktor(): int
{
    $u = $GLOBALS['user'] ?? null;
    return is_array($u) && ($u['role'] ?? '') === 'admin' ? (int)$u['id'] : 0;
}

/**
 * Notifikasi untuk SEMUA Admin & Super Admin yang aktif (lonceng + Web Push), kecuali Admin yang melakukan aksinya.
 * @param int[] $kecuali akun yang tidak perlu salinan (mis. Admin yang ikut diplot, sudah dapat notifikasinya sendiri)
 * @return int jumlah notifikasi dibuat
 */
function notif_admin(PDO $pdo, string $jenis, string $judul, ?string $isi, string $link, ?int $ref = null, array $kecuali = []): int
{
    $st = $pdo->prepare("SELECT id FROM users WHERE role = 'admin' AND aktif = 1 AND id <> ?");
    $st->execute([notif_aktor()]);
    $ins = $pdo->prepare('INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id');
    $n = 0;
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $aid) {
        if (in_array((int)$aid, $kecuali, true)) continue;
        $ins->execute([(int)$aid, $jenis, mb_substr($judul, 0, 200), $isi === null ? null : mb_substr($isi, 0, 500), mb_substr($link, 0, 300), $ref]);
        push_antre((int)$ins->fetchColumn());
        $n++;
    }
    return $n;
}

/** Sisa hari ke deadline menurut tanggal database (bisa negatif = terlambat) */
function notif_sisa_hari(string $deadline): int
{
    static $today = null;
    $today ??= (string)db()->query('SELECT CURRENT_DATE')->fetchColumn();
    return (int)round((strtotime($deadline) - strtotime($today)) / 86400);
}

/** Hitung mundur singkat: "3 hari lagi" · "besok" · "hari ini" · "telat 2 hari" */
function notif_sisa(string $deadline): string
{
    $s = notif_sisa_hari($deadline);
    if ($s > 1) return $s . ' hari lagi';
    if ($s === 1) return 'besok';
    if ($s === 0) return 'hari ini';
    return 'telat ' . abs($s) . ' hari';
}

/** Tanggal pendek untuk layar kunci HP: "Jumat, 19 Des" (tahun hanya bila beda tahun) */
function notif_tgl(string $ymd): string
{
    $ts = strtotime($ymd);
    if (!$ts) return '—';
    return ID_HARI[(int)date('w', $ts)] . ', ' . date('j', $ts) . ' ' . mb_substr(ID_BULAN[(int)date('n', $ts) - 1], 0, 3)
        . (date('Y', $ts) !== date('Y') ? ' ' . date('Y', $ts) : '');
}

/** Nama event tugas ('' bila tugas lepas) */
function notif_event(array $t): string
{
    return trim((string)($t['event'] ?? $t['event_name'] ?? ''));
}

/** Isi notifikasi tugas: "Wedding Rina · deadline Jumat, 19 Des (3 hari lagi). <ajakan>" */
function notif_tugas_isi(array $t, string $ajakan = 'Yuk dicicil dari sekarang biar nggak mepet.'): string
{
    $ev = notif_event($t);
    $dl = (string)$t['deadline'];
    return ($ev !== '' ? $ev . ' · ' : '') . 'deadline ' . notif_tgl($dl) . ' (' . notif_sisa($dl) . ').' . ($ajakan !== '' ? ' ' . $ajakan : '');
}

/** Baris notifikasi → JSON */
function notif_row(array $r): array
{
    return [
        'id' => (int)$r['id'], 'jenis' => (string)$r['jenis'], 'judul' => (string)$r['judul'],
        'isi' => $r['isi'], 'link' => $r['link'], 'at' => (string)$r['created_at'],
        'dibaca' => $r['dibaca_at'] !== null,
    ];
}

/* ---------------------------------------------------------------------------------------------------
 * Pengingat JOB ±12 jam sebelum mulai (crew yang diplot + ringkasan untuk Admin).
 * Jam mulai = standby → load in → ready → running; event tanpa jam dianggap mulai 08.00.
 * Dijalankan berkali-kali: Vercel Cron pagi (api/cron.php) + menumpang polling lonceng (api/notif.php,
 * paling sering 5 menit sekali lewat notif_job_giliran). Tiap crew hanya sekali per job (jenis 'job_ingat').
 * --------------------------------------------------------------------------------------------------- */
const NOTIF_JOB_JAM = 12;

/** true bila sudah waktunya cek lagi (klaim atomik, maks. sekali per $menit) — mencegah dobel antar request */
function notif_job_giliran(PDO $pdo, int $menit = 5): bool
{
    $pdo->exec("INSERT INTO pengaturan (key, value, updated_at) VALUES ('job_ingat_cek', '', TIMESTAMP '2000-01-01') ON CONFLICT (key) DO NOTHING");
    $st = $pdo->prepare("UPDATE pengaturan SET updated_at = LOCALTIMESTAMP(0) WHERE key = 'job_ingat_cek'
                         AND updated_at < LOCALTIMESTAMP(0) - make_interval(mins => ?) RETURNING 1");
    $st->execute([$menit]);
    return (bool)$st->fetchColumn();
}

/** @return array{job:int, crew:int} */
function notif_job_run(PDO $pdo): array
{
    $hasil = ['job' => 0, 'crew' => 0];
    $st = $pdo->prepare("
        SELECT t.id, t.event_name, t.event_date, t.location, t.dress_code, t.standby_time, t.load_in_time,
               COALESCE(t.standby_time, t.load_in_time, t.ready_time, t.running_time) AS jam,
               FLOOR(EXTRACT(EPOCH FROM (t.event_date + COALESCE(t.standby_time, t.load_in_time, t.ready_time, t.running_time, TIME '08:00'))
                     - LOCALTIMESTAMP(0)) / 3600)::int AS sisa_jam
          FROM transactions t
         WHERE t.status <> 'Batal' AND t.event_date IS NOT NULL
           AND t.event_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 1
           AND t.event_date + COALESCE(t.standby_time, t.load_in_time, t.ready_time, t.running_time, TIME '08:00')
               BETWEEN LOCALTIMESTAMP(0) AND LOCALTIMESTAMP(0) + make_interval(hours => ?)");
    $st->execute([NOTIF_JOB_JAM]);
    $crewSt = $pdo->prepare("
        SELECT c.user_id, c.role, CASE WHEN u.role = 'admin' THEN 'admin' ELSE u.tipe END AS tipe, u.name FROM transaction_crew c JOIN users u ON u.id = c.user_id
         WHERE c.transaction_id = ? AND u.aktif = 1
           AND NOT EXISTS (SELECT 1 FROM notifikasi n WHERE n.user_id = c.user_id AND n.jenis = 'job_ingat' AND n.ref_id = c.transaction_id)
         ORDER BY c.sort_order, c.id");
    $ins = $pdo->prepare("INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, 'job_ingat', ?, ?, ?, ?) RETURNING id");
    foreach ($st->fetchAll() as $t) {
        $sisa = max(0, (int)$t['sisa_jam']);   // dihitung di database (zona waktu WIB), bukan jam PHP
        $kapan = $sisa >= 1 ? $sisa . ' jam lagi' : 'sebentar lagi';
        $event = trim((string)$t['event_name']) ?: 'event';
        $jamLabel = $t['standby_time'] ? 'standby ' : ($t['load_in_time'] ? 'load in ' : 'jam ');
        $jam = $t['jam'] ? $jamLabel . str_replace(':', '.', substr((string)$t['jam'], 0, 5)) : 'jam menyusul';
        $hari = notif_tgl((string)$t['event_date']);
        $crewSt->execute([(int)$t['id']]);
        $nama = $sudah = [];
        foreach ($crewSt->fetchAll() as $c) {
            $tipe = $c['tipe'] === 'admin' ? 'admin' : normal_tipe((string)$c['tipe']);
            if ($tipe === 'guru') continue;
            $isi = implode(' · ', array_filter([$hari, $jam, $t['location'] ? (string)$t['location'] : null,
                    $c['role'] ? 'kamu ' . $c['role'] : null, $t['dress_code'] ? 'dress code ' . $t['dress_code'] : null]))
                 . '. Siapkan alat & istirahat yang cukup ya.';
            $ins->execute([(int)$c['user_id'], mb_substr('⏰ Job ' . $kapan . ': ' . $event, 0, 200), mb_substr($isi, 0, 500),
                           notif_jadwal_link($tipe), (int)$t['id']]);
            push_antre((int)$ins->fetchColumn());
            $nama[] = (string)$c['name'];
            $sudah[] = (int)$c['user_id'];
            $hasil['crew']++;
        }
        if ($nama) {
            $hasil['job']++;
            notif_admin($pdo, 'job_ingat', '⏰ Job ' . $kapan . ': ' . $event,
                $hari . ' · ' . $jam . ' · ' . count($nama) . ' crew sudah diingatkan: ' . implode(', ', $nama) . '.', 'jadwal.php', (int)$t['id'], $sudah);
        }
    }
    return $hasil;
}
