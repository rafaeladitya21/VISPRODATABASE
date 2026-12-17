<?php
/**
 * Tugas pasca-event (tabel tugas, migrasi 27): pekerjaan sesudah hari H — editing highlight / teaser / full doc,
 * kirim file ke klien, dll. Satu tugas = satu PIC (akun crew) + deadline + status.
 *
 * Status: belum → proses → review → selesai. Terlambat = belum selesai dan deadline < hari ini.
 * Admin mengatur semua tugas (tugas.php); karyawan / intern hanya melihat tugas miliknya dan mengubah
 * status + link hasil (beranda & Jadwal Saya). Pengingat WhatsApp: includes/tugas.php → tugas_reminder_run().
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/karyawan.php';

const TUGAS_STATUS = ['belum' => 'Belum mulai', 'proses' => 'Dikerjakan', 'review' => 'Review', 'selesai' => 'Selesai'];

/**
 * Potongan SET untuk UPDATE status: revisi +1 bila tugas yang sedang "review" dikembalikan ke "proses" / "belum"
 * (di UPDATE, kolom status di sisi kanan masih nilai lama). Satu parameter: status baru.
 */
const TUGAS_REVISI_SQL = "revisi = revisi + CASE WHEN status = 'review' AND ? IN ('proses', 'belum') THEN 1 ELSE 0 END";

/**
 * Tugas standar sesudah event, dikelompokkan per LAYANAN: kunci => [label, [[judul, deadline = H + hari], ...]].
 * 'umum' selalu ikut. Di form "Tugas baru" (Jadwal › Tugas) admin memilih layanan event → saran & tombol
 * "Buat tugas standar" hanya memakai umum + layanan terpilih.
 * Ini hanya BAWAAN: begitu Admin menyimpan di Pengaturan › Umum › "Layanan & Tugas Standar", data di tabel
 * pengaturan (kunci 'tugas_layanan') yang dipakai — lihat tugas_layanan().
 */
const TUGAS_LAYANAN = [
    'umum'      => ['Umum', [['Masukkan Drive + Kirim ke Irfani', 1], ['Kirim File ke Klien', 7]]],
    'livecam'   => ['Live Cam', [['Backup Rekaman Live Cam', 1]]],
    'foto'      => ['Dokumentasi Foto', [['Seleksi & Edit Foto', 3]]],
    'video'     => ['Dokumentasi Video', [['Edit Teaser', 2], ['Edit Highlight', 3], ['Edit Full Documentation', 7]]],
    'streaming' => ['Live Streaming', [['Upload Rekaman Streaming', 1]]],
];

/**
 * Layanan & tugas standar yang berlaku: dari Pengaturan (tabel pengaturan, kunci 'tugas_layanan', JSON)
 * bila sudah pernah disimpan lewat Pengaturan › Umum, selain itu bawaan TUGAS_LAYANAN. 'umum' selalu ada & pertama.
 * Format sama dengan TUGAS_LAYANAN: kunci => [label, [[judul, hari], ...]].
 */
function tugas_layanan(): array
{
    static $cache = null;
    if ($cache !== null) return $cache;
    $raw = setting('tugas_layanan');
    $data = $raw !== '' ? json_decode($raw, true) : null;
    $cache = is_array($data) ? tugas_layanan_clean($data, false) : TUGAS_LAYANAN;
    return $cache;
}

/**
 * Rapikan & validasi data layanan dari form Pengaturan: [{key, label, tugas: [{judul, hari}]}] atau format TUGAS_LAYANAN.
 * $strict = true → kesalahan dikirim sebagai json_error (dipakai saat menyimpan).
 */
function tugas_layanan_clean(array $in, bool $strict = true): array
{
    $fail = function (string $m) use ($strict) { if ($strict) json_error($m, 422); };
    $out = [];
    foreach (array_slice($in, 0, 15, true) as $k => $v) {
        // Terima dua bentuk: daftar objek (dari form) atau map kunci => [label, tugas]
        $key   = is_array($v) && isset($v['key']) ? (string)$v['key'] : (string)$k;
        $label = is_array($v) && isset($v['label']) ? (string)$v['label'] : (string)($v[0] ?? '');
        $items = is_array($v) && isset($v['tugas']) ? (array)$v['tugas'] : (array)($v[1] ?? []);
        $key = strtolower(trim($key));
        $label = trim(preg_replace('/\s+/u', ' ', $label));
        if (!preg_match('/^[a-z0-9_-]{1,30}$/', $key)) { $fail('Kode layanan tidak valid.'); continue; }
        if ($label === '' || mb_strlen($label) > 40) { $fail('Nama layanan wajib diisi (maks. 40 karakter).'); continue; }
        if (isset($out[$key])) { $fail("Layanan \"$label\" dobel."); continue; }
        $tugas = []; $seen = [];
        foreach (array_slice($items, 0, 20) as $t) {
            $judul = trim(preg_replace('/\s+/u', ' ', (string)($t['judul'] ?? $t[0] ?? '')));
            if ($judul === '') continue;                                    // baris kosong dilewati
            if (mb_strlen($judul) > 120) { $fail('Nama tugas maksimal 120 karakter.'); continue; }
            if (isset($seen[mb_strtolower($judul)])) continue;
            $seen[mb_strtolower($judul)] = true;
            $hari = (int)($t['hari'] ?? $t[1] ?? 0);
            if ($hari < 0 || $hari > 90) { $fail("Deadline \"$judul\" harus H+0 sampai H+90."); continue; }
            $tugas[] = [$judul, $hari];
        }
        $out[$key] = [$label, $tugas];
    }
    // 'umum' wajib ada & di urutan pertama
    $umum = $out['umum'] ?? ['Umum', []];
    unset($out['umum']);
    return ['umum' => $umum] + $out;
}

/** Simpan layanan (sudah dirapikan) ke Pengaturan */
function tugas_layanan_save(array $layanan, int $userId): void
{
    db()->prepare('INSERT INTO pengaturan (key, value, updated_at, updated_by) VALUES (?, ?, LOCALTIMESTAMP(0), ?)
                   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by')
        ->execute(['tugas_layanan', json_encode($layanan, JSON_UNESCAPED_UNICODE), $userId]);
}

/** Layanan untuk form (JSON): [{key, label, tugas: [{judul, hari}]}] */
function tugas_layanan_list(): array
{
    $out = [];
    foreach (tugas_layanan() as $key => [$label, $items]) {
        $out[] = ['key' => $key, 'label' => $label, 'tugas' => array_map(fn($t) => ['judul' => $t[0], 'hari' => $t[1]], $items)];
    }
    return $out;
}

/**
 * Daftar tugas standar: [[judul, hari, kunci layanan, label layanan], ...] — urut per layanan, tanpa judul dobel.
 * $layanan = kunci terpilih (selain 'umum'); null / kosong = semua layanan.
 */
function tugas_template(?array $layanan = null): array
{
    $pilih = $layanan ? array_flip($layanan) : null;
    $out = []; $seen = [];
    foreach (tugas_layanan() as $key => [$label, $items]) {
        if ($pilih !== null && $key !== 'umum' && !isset($pilih[$key])) continue;
        foreach ($items as [$judul, $hari]) {
            $k = mb_strtolower($judul);
            if (isset($seen[$k])) continue;
            $seen[$k] = true;
            $out[] = [$judul, $hari, $key, $label];
        }
    }
    return $out;
}

/** Hari ini menurut jam server (Asia/Jakarta, sama dengan database) */
function tugas_today(): string
{
    return (string)db()->query('SELECT CURRENT_DATE')->fetchColumn();
}

/** Kategori untuk pengelompokan: telat / hari_ini / besok / minggu / nanti / selesai */
function tugas_kategori(array $t, string $today): string
{
    if ($t['status'] === 'selesai') return 'selesai';
    $d = (int)((strtotime($t['deadline']) - strtotime($today)) / 86400);
    return $d < 0 ? 'telat' : ($d === 0 ? 'hari_ini' : ($d === 1 ? 'besok' : ($d <= 7 ? 'minggu' : 'nanti')));
}

const TUGAS_SELECT = "SELECT g.id, g.transaction_id, g.judul, g.pic_id, g.deadline, g.status, g.catatan, g.link_hasil, g.revisi,
        g.selesai_at, g.created_at, g.updated_at, p.name AS pic_name, p.tipe AS pic_tipe, p.whatsapp AS pic_wa,
        t.invoice_no, t.event_name, t.event_date, t.status AS tx_status, c.name AS client
    FROM tugas g
    LEFT JOIN users p ON p.id = g.pic_id
    LEFT JOIN transactions t ON t.id = g.transaction_id
    LEFT JOIN customers c ON c.id = t.customer_id";

function tugas_row(array $r, string $today): array
{
    $sisa = (int)((strtotime($r['deadline']) - strtotime($today)) / 86400);
    return [
        'id' => (int)$r['id'], 'judul' => $r['judul'], 'deadline' => $r['deadline'], 'sisa_hari' => $sisa,
        'status' => $r['status'], 'status_label' => TUGAS_STATUS[$r['status']] ?? $r['status'],
        'kategori' => tugas_kategori($r, $today),
        'catatan' => $r['catatan'], 'link_hasil' => $r['link_hasil'], 'selesai_at' => $r['selesai_at'],
        'revisi' => (int)($r['revisi'] ?? 0),
        'pic_id' => $r['pic_id'] === null ? null : (int)$r['pic_id'], 'pic' => $r['pic_name'], 'pic_tipe' => $r['pic_tipe'],
        'pic_wa' => $r['pic_wa'] !== null && $r['pic_wa'] !== '',
        'transaction_id' => $r['transaction_id'] === null ? null : (int)$r['transaction_id'],
        'invoice_no' => $r['invoice_no'], 'event' => $r['event_name'], 'event_date' => $r['event_date'],
        'client' => $r['client'], 'tx_status' => $r['tx_status'],
    ];
}

/**
 * Daftar tugas. $f: status = aktif (belum selesai + selesai 14 hari terakhir) | semua | selesai,
 * pic_id (int), transaction_id (int), from/to (rentang deadline YYYY-MM-DD).
 */
function tugas_list(array $f = []): array
{
    $where = [];
    $args = [];
    $status = $f['status'] ?? 'aktif';
    if ($status === 'aktif') $where[] = "(g.status <> 'selesai' OR g.selesai_at > LOCALTIMESTAMP(0) - INTERVAL '14 days')";
    elseif ($status === 'selesai') $where[] = "g.status = 'selesai'";
    if (!empty($f['pic_id'])) { $where[] = 'g.pic_id = ?'; $args[] = (int)$f['pic_id']; }
    if (!empty($f['transaction_id'])) { $where[] = 'g.transaction_id = ?'; $args[] = (int)$f['transaction_id']; }
    if (!empty($f['from'])) { $where[] = 'g.deadline >= ?'; $args[] = $f['from']; }
    if (!empty($f['to'])) { $where[] = 'g.deadline <= ?'; $args[] = $f['to']; }
    $sql = TUGAS_SELECT . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
         . " ORDER BY (g.status = 'selesai'), g.deadline, g.id LIMIT 1000";
    $st = db()->prepare($sql);
    $st->execute($args);
    $today = tugas_today();
    return array_map(fn($r) => tugas_row($r, $today), $st->fetchAll());
}

function tugas_get(int $id): ?array
{
    $st = db()->prepare(TUGAS_SELECT . ' WHERE g.id = ?');
    $st->execute([$id]);
    $r = $st->fetch();
    return $r ? tugas_row($r, tugas_today()) : null;
}

/** Validasi tanggal YYYY-MM-DD → string atau null */
function tugas_date(mixed $v): ?string
{
    return is_string($v) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $v : null;
}

/** Link hasil (Google Drive, dll.): hanya http(s), maks. 500. '' = kosong; false = tidak valid */
function tugas_link(mixed $v): string|false
{
    $s = trim((string)$v);
    if ($s === '') return '';
    return strlen($s) <= 500 && preg_match('#^https?://[^\s<>"]+$#i', $s) ? $s : false;
}

/** PIC harus akun crew aktif (in-house, freelance, intern); null = belum ada PIC */
function tugas_pic(mixed $v): ?int
{
    if ($v === null || $v === '' || (int)$v <= 0) return null;
    $st = db()->prepare("SELECT id FROM users WHERE id = ? AND role = 'karyawan' AND tipe <> 'guru' AND aktif = 1");
    $st->execute([(int)$v]);
    $id = $st->fetchColumn();
    if ($id === false) json_error('Yang mengerjakan harus akun karyawan / intern yang aktif.', 422);
    return (int)$id;
}

/** Ringkasan jumlah per kategori (untuk badge & beranda) */
function tugas_hitung(array $rows): array
{
    $n = ['telat' => 0, 'hari_ini' => 0, 'besok' => 0, 'minggu' => 0, 'nanti' => 0, 'selesai' => 0, 'aktif' => 0];
    foreach ($rows as $t) {
        $n[$t['kategori']]++;
        if ($t['status'] !== 'selesai') $n['aktif']++;
    }
    return $n;
}

/* ---------------------------------------------------------------------------------------------------
 * Pengingat WhatsApp (Fonnte) — dijalankan terjadwal tiap pagi (api/cron.php, Vercel Cron).
 *   h1     : deadline besok
 *   hari_h : deadline hari ini
 *   telat  : sudah lewat deadline & belum selesai (dikirim SETIAP HARI sampai dikumpulkan — tanpa batas)
 *   + notifikasi lonceng/ting di akun crew (notif_tugas, jenis tugas_ingat). Status Review tidak diingatkan.
 * Satu pesan per PIC per jalan (semua tugasnya digabung); tiap tugas per jenis per hari hanya sekali
 * (tabel tugas_reminder), jadi cron yang terpanggil dua kali tidak mengirim dobel.
 * Tugas tanpa PIC / PIC tanpa No. WhatsApp dilewati (tetap terlihat di halaman Tugas).
 * --------------------------------------------------------------------------------------------------- */
function tugas_reminder_run(bool $kirim = true): array
{
    require_once __DIR__ . '/fonnte.php';
    $pdo = db();
    $today = tugas_today();
    // Dikawal sampai selesai: H-1, hari H, lalu SETIAP HARI selama terlambat (tanpa batas). Status Review = sudah
    // dikumpulkan, menunggu Admin → tidak diingatkan lagi.
    $st = $pdo->prepare(TUGAS_SELECT . " WHERE g.status NOT IN ('selesai', 'review') AND g.pic_id IS NOT NULL
                          AND g.deadline <= (CAST(? AS date) + 1)
                          AND (t.id IS NULL OR t.status <> 'Batal')
                        ORDER BY g.pic_id, g.deadline, g.id");
    $st->execute([$today]);
    $sudah = $pdo->prepare('SELECT 1 FROM tugas_reminder WHERE tugas_id = ? AND jenis = ? AND tanggal = ?');
    $perPic = [];
    foreach ($st as $r) {
        $t = tugas_row($r, $today);
        $jenis = $t['sisa_hari'] === 1 ? 'h1' : ($t['sisa_hari'] === 0 ? 'hari_h' : ($t['sisa_hari'] < 0 ? 'telat' : null));
        if ($jenis === null) continue;
        // Notifikasi lonceng + ting di akun crew (sekali per tugas per hari), walau No. WhatsApp kosong
        if ($kirim) {
            require_once __DIR__ . '/notif.php';
            $judulN = match ($jenis) { 'h1' => 'Deadline besok: ', 'hari_h' => 'Deadline HARI INI: ', default => 'TERLAMBAT ' . abs($t['sisa_hari']) . ' hari: ' } . $t['judul'];
            notif_tugas($pdo, $t['pic_id'], 'tugas_ingat', $judulN, notif_tugas_isi($t) . ' · kumpulkan link hasil di Beranda', $t['id'], true);
        }
        $sudah->execute([$t['id'], $jenis, $today]);
        if ($sudah->fetchColumn()) continue;
        $perPic[$t['pic_id']]['nama'] = $r['pic_name'];
        $perPic[$t['pic_id']]['wa'] = (string)$r['pic_wa'];
        $perPic[$t['pic_id']]['tugas'][] = $t + ['jenis' => $jenis];
    }

    $hasil = ['tanggal' => $today, 'pesan' => 0, 'tugas' => 0, 'gagal' => [], 'dilewati' => []];
    $catat = $pdo->prepare('INSERT INTO tugas_reminder (tugas_id, jenis, tanggal, berhasil, info) VALUES (?, ?, ?, ?, ?)
                            ON CONFLICT DO NOTHING');
    // Isi pesan beda tiap PIC (daftar tugasnya sendiri) → tidak bisa digabung jadi satu request massal.
    // Supaya tidak beruntun: tiap pesan dijadwalkan di Fonnte (schedule) dengan jarak acak 20–45 detik antar PIC,
    // plus jeda acak FONNTE_DELAY dari fonnte_send(). Tidak memakai sleep() → cron tetap cepat selesai.
    $jadwal = time() + 5;
    foreach ($perPic as $pid => $p) {
        if (trim($p['wa']) === '') { $hasil['dilewati'][] = $p['nama'] . ' (No. WhatsApp kosong)'; continue; }
        $pesan = tugas_reminder_pesan($p['nama'], $p['tugas']);
        if (!$kirim) { $hasil['pratinjau'][] = ['nama' => $p['nama'], 'pesan' => $pesan]; continue; }
        $res = fonnte_send($p['wa'], $pesan, ['schedule' => $jadwal]);
        $jadwal += random_int(20, 45);
        foreach ($p['tugas'] as $t) $catat->execute([$t['id'], $t['jenis'], $today, $res['ok'] ? 1 : 0, mb_substr($res['reason'], 0, 300)]);
        if ($res['ok']) { $hasil['pesan']++; $hasil['tugas'] += count($p['tugas']); }
        else $hasil['gagal'][] = $p['nama'] . ': ' . $res['reason'];
    }
    return $hasil;
}

/** Isi pesan WA untuk satu PIC */
function tugas_reminder_pesan(string $nama, array $tugas): string
{
    $baris = [];
    foreach ($tugas as $t) {
        $kapan = match ($t['jenis']) {
            'h1' => 'deadline *besok*',
            'hari_h' => 'deadline *hari ini*',
            default => '*terlambat ' . abs($t['sisa_hari']) . ' hari*',
        };
        $ev = trim(($t['event'] ?? '') . ($t['invoice_no'] ? ' (' . $t['invoice_no'] . ')' : ''));
        $baris[] = '• ' . $t['judul'] . ($ev !== '' ? ' — ' . $ev : '') . "\n  " . $kapan . ', ' . tgl_id($t['deadline'])
                 . ' · status: ' . TUGAS_STATUS[$t['status']];
    }
    return 'Halo ' . first_name($nama) . ", pengingat tugas dari Visual Production:\n\n" . implode("\n", $baris)
         . "\n\nUbah status tugas di Management Hub (Beranda) setelah dikerjakan. Terima kasih!";
}
