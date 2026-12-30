<?php
/**
 * Tugas pasca-event (tabel tugas, migrasi 27): pekerjaan sesudah hari H — editing highlight / teaser / full doc,
 * kirim file ke klien, dll. Satu tugas = satu PIC (akun crew) + deadline + status.
 *
 * Status: belum → proses → review → selesai. Terlambat = belum selesai dan deadline < hari ini.
 * Admin mengatur semua tugas (tugas.php); karyawan / intern hanya melihat tugas miliknya dan mengubah
 * status + link hasil (beranda & Jadwal Saya). Pengingat (notifikasi web): includes/tugas.php → tugas_reminder_run().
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

const TUGAS_SELECT = "SELECT g.id, g.transaction_id, g.judul, g.pic_id, g.deadline, g.status, g.catatan, g.link_hasil, g.revisi, g.klien_status,
        g.selesai_at, g.created_at, g.updated_at, p.name AS pic_name, p.tipe AS pic_tipe, p.whatsapp AS pic_wa,
        t.invoice_no, t.event_name, t.event_date, t.status AS tx_status, c.name AS client
    FROM tugas g
    LEFT JOIN users p ON p.id = g.pic_id
    LEFT JOIN transactions t ON t.id = g.transaction_id
    LEFT JOIN customers c ON c.id = t.customer_id";

/** Label status termasuk tahap klien (dipakai juga di Timeline Crew) */
function tugas_status_label(array $r): string
{
    if ($r['status'] === 'review' && $r['klien_status'] === 'menunggu') return 'Menunggu klien';
    if (in_array($r['status'], ['belum', 'proses'], true) && $r['klien_status'] === 'revisi') return 'Revisi klien';
    return TUGAS_STATUS[$r['status']] ?? $r['status'];
}

function tugas_row(array $r, string $today): array
{
    $sisa = (int)((strtotime($r['deadline']) - strtotime($today)) / 86400);
    return [
        'id' => (int)$r['id'], 'judul' => $r['judul'], 'deadline' => $r['deadline'], 'sisa_hari' => $sisa,
        'status' => $r['status'], 'status_label' => tugas_status_label($r), 'klien_status' => $r['klien_status'],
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
 * Pengingat tugas lewat NOTIFIKASI WEB (lonceng + ting + pop-up browser di akun crew) — tanpa WhatsApp.
 * Dijalankan terjadwal tiap pagi (api/cron.php, Vercel Cron) dan bisa dipicu Admin ("Ingatkan crew sekarang").
 *   H-2 · deadline besok · deadline hari ini · TERLAMBAT (SETIAP HARI sampai hasilnya dikumpulkan — tanpa batas)
 * Status Review (sudah dikumpulkan, menunggu Admin) tidak diingatkan. Tiap tugas paling banyak 1 notifikasi
 * pengingat per hari (notif_tugas $sekaliSehari), jadi aman dipanggil berkali-kali.
 * --------------------------------------------------------------------------------------------------- */
function tugas_reminder_run(bool $kirim = true): array
{
    require_once __DIR__ . '/notif.php';
    $pdo = db();
    $today = tugas_today();
    $st = $pdo->prepare(TUGAS_SELECT . " WHERE g.status NOT IN ('selesai', 'review') AND g.pic_id IS NOT NULL
                          AND g.deadline <= (CAST(? AS date) + 2)
                          AND (t.id IS NULL OR t.status <> 'Batal')
                        ORDER BY g.pic_id, g.deadline, g.id");
    $st->execute([$today]);
    $hasil = ['tanggal' => $today, 'tugas' => 0, 'notif' => 0, 'crew' => []];
    $telat = $hariIni = [];   // "Edit HL (Budi)" untuk ringkasan Admin
    foreach ($st as $r) {
        $t = tugas_row($r, $today);
        $s = $t['sisa_hari'];
        // Makin dekat deadline makin keras nadanya; terlambat → diulang SETIAP HARI sampai hasil dikumpulkan
        $ev = notif_event($t);
        $ev = $ev !== '' ? $ev . ' · ' : '';
        $tgl = notif_tgl((string)$t['deadline']);
        if ($s >= 2) {
            $judul = '⏳ 2 hari lagi: ' . $t['judul'];
            $isi = $ev . 'deadline ' . $tgl . '. Sudah sampai mana? Kejar dari sekarang biar nggak mepet.';
        } elseif ($s === 1) {
            $judul = '⏰ Besok deadline: ' . $t['judul'];
            $isi = $ev . $tgl . '. Usahakan beres hari ini, lalu kumpulkan link-nya di aplikasi.';
        } elseif ($s === 0) {
            $judul = '🔴 Hari ini terakhir: ' . $t['judul'];
            $isi = $ev . 'kumpulkan link hasil sebelum jam 23.59 ya.';
        } else {
            $judul = '🚨 TERLAMBAT ' . abs($s) . ' hari: ' . $t['judul'];
            $isi = $ev . 'deadline ' . $tgl . ' sudah lewat. Tolong kumpulkan hari ini — pengingat ini muncul tiap hari sampai beres.';
        }
        $hasil['tugas']++;
        $hasil['crew'][$t['pic_id']] = $r['pic_name'];
        if ($s < 0) $telat[] = $t['judul'] . ' (' . $r['pic_name'] . ', telat ' . abs($s) . ' hr)';
        elseif ($s === 0) $hariIni[] = $t['judul'] . ' (' . $r['pic_name'] . ')';
        if ($kirim && notif_tugas($pdo, $t['pic_id'], 'tugas_ingat', $judul, $isi, $t['id'], true)) {
            $hasil['notif']++;
        }
    }
    $hasil['crew'] = array_values($hasil['crew']);
    // Ringkasan untuk Admin: tugas terlambat & deadline hari ini — sekali sehari
    if ($kirim && ($telat || $hariIni)) {
        $sudah = $pdo->query("SELECT 1 FROM notifikasi n JOIN users u ON u.id = n.user_id WHERE u.role = 'admin' AND n.jenis = 'tugas_ingat' AND n.ref_id IS NULL AND n.created_at >= CURRENT_DATE LIMIT 1")->fetchColumn();
        if (!$sudah) {
            $judul = $telat ? '🚨 ' . count($telat) . ' tugas terlambat' . ($hariIni ? ' · ' . count($hariIni) . ' deadline hari ini' : '') : '🔴 ' . count($hariIni) . ' tugas deadline hari ini';
            notif_admin($pdo, 'tugas_ingat', $judul, implode(', ', array_slice(array_merge($telat, $hariIni), 0, 8)) . '. Crew sudah diingatkan otomatis.', 'jadwal.php?tab=tugas');
        }
    }
    return $hasil;
}
