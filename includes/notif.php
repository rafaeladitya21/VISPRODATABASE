<?php
/**
 * Notifikasi in-app untuk crew (tabel notifikasi, migrasi 56).
 *   - notif_plot(): dipanggil tx_save() — akun crew yang BARU diplot ke sebuah event (belum ada di crew sebelumnya)
 *     mendapat satu notifikasi. Transaksi Batal tidak memicu notifikasi.
 *   - Dibaca di lonceng topbar karyawan / magang (assets/js/notif.js ↔ api/notif.php), dengan bunyi "ting".
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/karyawan.php';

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
    $ins = $pdo->prepare('INSERT INTO notifikasi (user_id, jenis, judul, isi, link, ref_id) VALUES (?, ?, ?, ?, ?, ?)');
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
        $n++;
    }
    return $n;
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
