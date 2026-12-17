<?php
/**
 * Notifikasi in-app untuk crew (tabel notifikasi, migrasi 56).
 *   - notif_plot(): dipanggil tx_save() — akun crew yang BARU diplot ke sebuah event (belum ada di crew sebelumnya)
 *     mendapat satu notifikasi. Transaksi Batal tidak memicu notifikasi.
 *   - Dibaca di lonceng topbar karyawan / magang (assets/js/notif.js ↔ api/notif.php), dengan bunyi "ting".
 *   - Tiap notifikasi juga dikirim sebagai Web Push (includes/webpush.php) → masuk walau HP terkunci / browser ditutup.
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/karyawan.php';
require_once __DIR__ . '/webpush.php';

/** Tautan notifikasi plot: halaman Jadwal Saya sesuai area akun (karyawan / magang) */
function notif_jadwal_link(string $tipe): string
{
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
    $tipe = [];
    foreach ($pdo->query("SELECT id, tipe FROM users WHERE id IN ($in) AND role = 'karyawan' AND aktif = 1") as $r) {
        $tipe[(int)$r['id']] = normal_tipe($r['tipe']);
    }

    $event = trim((string)$t['event_name']) ?: 'event baru';
    $ins = $pdo->prepare('INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id');
    $n = 0;
    foreach ($baru as $uid => $role) {
        if (!isset($tipe[$uid]) || $tipe[$uid] === 'guru') continue;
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
    $st = $pdo->prepare("SELECT tipe FROM users WHERE id = ? AND role = 'karyawan' AND aktif = 1");
    $st->execute([$uid]);
    $tipe = $st->fetchColumn();
    if ($tipe === false || normal_tipe((string)$tipe) === 'guru') return false;
    if ($sekaliSehari && $tugasId) {
        $cek = $pdo->prepare('SELECT 1 FROM notifikasi WHERE user_id = ? AND jenis = ? AND ref_id = ? AND created_at >= CURRENT_DATE');
        $cek->execute([$uid, $jenis, $tugasId]);
        if ($cek->fetchColumn()) return false;
    }
    $link = (normal_tipe((string)$tipe) === 'intern' ? 'magang' : 'karyawan') . '/beranda.php#kt-card';
    $ins = $pdo->prepare('INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id');
    $ins->execute([$uid, $jenis, mb_substr($judul, 0, 200), $isi === null ? null : mb_substr($isi, 0, 500), $link, $tugasId]);
    push_antre((int)$ins->fetchColumn());
    return true;
}

/** Sisa hari ke deadline menurut tanggal database (bisa negatif = terlambat) */
function notif_sisa_hari(string $deadline): int
{
    static $today = null;
    $today ??= (string)db()->query('SELECT CURRENT_DATE')->fetchColumn();
    return (int)round((strtotime($deadline) - strtotime($today)) / 86400);
}

/** Hitung mundur gaya pengingat: "tinggal 3 hari lagi" · "BESOK" · "HARI INI" · "sudah telat 2 hari" */
function notif_sisa(string $deadline): string
{
    $s = notif_sisa_hari($deadline);
    if ($s > 1) return 'tinggal ' . $s . ' hari lagi';
    if ($s === 1) return 'BESOK';
    if ($s === 0) return 'HARI INI';
    return 'sudah telat ' . abs($s) . ' hari';
}

/** Isi notifikasi tugas: "Event · deadline Senin, 22 Desember 2026 (tinggal 3 hari lagi). <ajakan>" */
function notif_tugas_isi(array $t, string $ajakan = 'Mulai kerjakan sekarang supaya tidak telat.'): string
{
    $ev = trim((string)($t['event'] ?? $t['event_name'] ?? ''));
    $dl = (string)$t['deadline'];
    return implode(' · ', array_filter([$ev !== '' ? $ev : null, 'deadline ' . tgl_id($dl) . ' (' . notif_sisa($dl) . ')']))
        . ($ajakan !== '' ? '. ' . $ajakan : '');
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
