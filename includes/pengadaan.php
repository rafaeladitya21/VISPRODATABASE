<?php
/**
 * Pengadaan barang (tabel pengadaan, migrasi 29). Dipakai api/pengadaan.php, pengadaan.php (Admin),
 * karyawan/pengadaan.php (pengajuan milik sendiri) dan Dashboard ("menunggu persetujuan").
 *
 * Alur status:
 *   diajukan ──► disetujui ──► dibeli ──► diterima      (diterima: opsional menambah stok Inventaris)
 *       │            │
 *       ├► ditolak   └► dibatalkan
 *       └► dibatalkan
 *   ditolak / dibatalkan bisa dibuka lagi oleh Admin (→ diajukan).
 * Admin memutuskan semua langkah. Pemohon (karyawan) hanya bisa mengubah / membatalkan pengajuannya
 * sendiri selama masih "diajukan".
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';

const PGD_STATUS = [
    'diajukan'   => 'Diajukan',
    'disetujui'  => 'Disetujui',
    'dibeli'     => 'Sudah dibeli',
    'diterima'   => 'Diterima',
    'ditolak'    => 'Ditolak',
    'dibatalkan' => 'Dibatalkan',
];
/** Status yang boleh dituju dari tiap status (oleh Admin) */
const PGD_ALUR = [
    'diajukan'   => ['disetujui', 'ditolak', 'dibatalkan'],
    'disetujui'  => ['dibeli', 'dibatalkan', 'diajukan'],
    'dibeli'     => ['diterima'],
    'diterima'   => [],
    'ditolak'    => ['diajukan'],
    'dibatalkan' => ['diajukan'],
];
const PGD_PRIORITAS = ['rendah' => 'Rendah', 'normal' => 'Normal', 'mendesak' => 'Mendesak'];
/** Kategori pengadaan: kategori alat Inventaris + kebutuhan non-alat */
const PGD_KATEGORI = [
    'Kamera', 'Lensa', 'Stabilizer', 'Audio', 'Lighting', 'Tripod', 'Live & Switcher', 'Wireless & Intercom',
    'Kabel', 'Drone', 'Penyimpanan & Memori', 'Baterai & Charger', 'Komputer & Software',
    'Perlengkapan Kantor', 'Habis Pakai', 'Perawatan & Servis', 'Lainnya',
];
const PGD_SATUAN = ['unit', 'pcs', 'set', 'pack', 'roll', 'meter', 'box', 'lisensi', 'bulan'];

/** Boleh berpindah dari $dari ke $ke? */
function pgd_boleh(string $dari, string $ke): bool
{
    return in_array($ke, PGD_ALUR[$dari] ?? [], true);
}

/** Perkiraan total = jumlah × harga satuan (null kalau harga belum diisi) */
function pgd_total_perkiraan(int $jumlah, ?int $harga): ?int
{
    return $harga === null ? null : $jumlah * $harga;
}

/**
 * Validasi isian pengajuan (dipakai saat tambah & ubah). Mengembalikan [data, null] atau [null, pesan error].
 * Angka rupiah boleh berupa "1.250.000" / 1250000.
 */
function pgd_validasi(array $in): array
{
    $nama = trim(preg_replace('/\s+/u', ' ', (string)($in['nama_barang'] ?? '')));
    if ($nama === '') return [null, 'Nama barang wajib diisi.'];
    if (mb_strlen($nama) > 150) return [null, 'Nama barang maksimal 150 karakter.'];

    $kat = trim((string)($in['kategori'] ?? 'Lainnya')) ?: 'Lainnya';
    if (mb_strlen($kat) > 60) return [null, 'Kategori maksimal 60 karakter.'];

    $jumlah = filter_var($in['jumlah'] ?? 1, FILTER_VALIDATE_INT);
    if ($jumlah === false || $jumlah < 1 || $jumlah > 100000) return [null, 'Jumlah harus angka 1 – 100.000.'];

    $satuan = trim((string)($in['satuan'] ?? 'unit')) ?: 'unit';
    if (mb_strlen($satuan) > 20) return [null, 'Satuan maksimal 20 karakter.'];

    $harga = pgd_rupiah($in['harga_perkiraan'] ?? null);
    if ($harga === false) return [null, 'Perkiraan harga tidak valid.'];

    $link = pgd_link($in['link_referensi'] ?? null);
    if ($link === false) return [null, 'Link pembelian tidak dikenali. Tempel link produknya (mis. dari tombol Bagikan di Shopee / Tokopedia).'];

    $perlu = trim(str_replace("\r\n", "\n", (string)($in['keperluan'] ?? '')));
    if ($perlu === '') return [null, 'Tulis untuk apa barang ini dibutuhkan.'];
    if (mb_strlen($perlu) > 2000) return [null, 'Keperluan maksimal 2.000 karakter.'];

    $prio = (string)($in['prioritas'] ?? 'normal');
    if (!isset(PGD_PRIORITAS[$prio])) return [null, 'Prioritas tidak dikenal.'];

    $butuh = trim((string)($in['butuh_tanggal'] ?? ''));
    if ($butuh !== '' && !pgd_tanggal_ok($butuh)) return [null, 'Tanggal dibutuhkan tidak valid.'];

    $tx = $in['transaction_id'] ?? null;
    $tx = ($tx === null || $tx === '') ? null : filter_var($tx, FILTER_VALIDATE_INT);
    if ($tx === false) return [null, 'Event tidak valid.'];

    return [[
        'nama_barang' => $nama, 'kategori' => $kat, 'jumlah' => $jumlah, 'satuan' => $satuan,
        'harga_perkiraan' => $harga, 'link_referensi' => $link ?: null, 'keperluan' => $perlu,
        'prioritas' => $prio, 'butuh_tanggal' => $butuh ?: null, 'transaction_id' => $tx,
    ], null];
}

/** "1.250.000" / "Rp 1.250.000" / 1250000 → 1250000 · kosong → null · salah → false */
function pgd_rupiah(mixed $v): int|false|null
{
    if ($v === null || $v === '') return null;
    if (is_int($v)) return $v >= 0 ? $v : false;
    $s = preg_replace('/^rp\.?\s*/i', '', trim((string)$v));
    $s = str_replace(['.', ' '], '', $s);
    if ($s === '') return null;
    if (!preg_match('/^\d{1,15}$/', $s)) return false;
    return (int)$s;
}

/**
 * Link pembelian dari teks tempelan: hasil "Bagikan" Shopee / Tokopedia biasanya berupa kalimat + link,
 * kadang tanpa https:// ("shopee.co.id/…"). Ambil link pertama, lengkapi https://, buang tanda baca di ujung.
 * kosong → null · tidak ada link → false
 */
function pgd_link(mixed $v): string|false|null
{
    $s = trim((string)($v ?? ''));
    if ($s === '') return null;
    if (preg_match('#https?://[^\s<>"]+#i', $s, $m)) $url = $m[0];
    elseif (preg_match('#(?<![@\w.-])((?:[a-z0-9-]+\.)+[a-z]{2,}(?:/[^\s<>"]*)?)#i', $s, $m)) $url = 'https://' . $m[1];
    else return false;
    $url = rtrim($url, ".,;:!?)]}'");
    return strlen($url) <= 500 && filter_var($url, FILTER_VALIDATE_URL) ? $url : false;
}

function pgd_tanggal_ok(string $s): bool
{
    return (bool)preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $s, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
}

/* ---------------------------------------------------------------- Database */

const PGD_SELECT = "SELECT p.*, u.name AS pemohon, d.name AS pemutus, t.invoice_no, t.event_name,
        i.name AS inventaris_nama
    FROM pengadaan p
    LEFT JOIN users u ON u.id = p.diajukan_oleh
    LEFT JOIN users d ON d.id = p.diputuskan_oleh
    LEFT JOIN transactions t ON t.id = p.transaction_id
    LEFT JOIN inventory_items i ON i.id = p.inventory_item_id";

function pgd_row(array $r): array
{
    $jumlah = (int)$r['jumlah'];
    $harga = $r['harga_perkiraan'] === null ? null : (int)$r['harga_perkiraan'];
    return [
        'id' => (int)$r['id'], 'nama_barang' => $r['nama_barang'], 'kategori' => $r['kategori'],
        'jumlah' => $jumlah, 'satuan' => $r['satuan'], 'harga_perkiraan' => $harga,
        'total_perkiraan' => pgd_total_perkiraan($jumlah, $harga),
        'link_referensi' => $r['link_referensi'], 'keperluan' => $r['keperluan'], 'prioritas' => $r['prioritas'],
        'butuh_tanggal' => $r['butuh_tanggal'],
        'transaction_id' => $r['transaction_id'] === null ? null : (int)$r['transaction_id'],
        'invoice_no' => $r['invoice_no'], 'event_name' => $r['event_name'],
        'status' => $r['status'], 'status_label' => PGD_STATUS[$r['status']] ?? $r['status'],
        'diajukan_oleh' => $r['diajukan_oleh'] === null ? null : (int)$r['diajukan_oleh'], 'pemohon' => $r['pemohon'],
        'pemutus' => $r['pemutus'], 'diputuskan_at' => $r['diputuskan_at'], 'catatan_admin' => $r['catatan_admin'],
        'harga_realisasi' => $r['harga_realisasi'] === null ? null : (int)$r['harga_realisasi'],
        'tanggal_beli' => $r['tanggal_beli'], 'toko' => $r['toko'], 'nota_url' => $r['nota_url'],
        'inventory_item_id' => $r['inventory_item_id'] === null ? null : (int)$r['inventory_item_id'],
        'inventaris_nama' => $r['inventaris_nama'], 'diterima_at' => $r['diterima_at'],
        'created_at' => $r['created_at'], 'updated_at' => $r['updated_at'],
    ];
}

function pgd_get(int $id): ?array
{
    $st = db()->prepare(PGD_SELECT . ' WHERE p.id = ?');
    $st->execute([$id]);
    $r = $st->fetch();
    return $r ? pgd_row($r) : null;
}

/** Daftar pengajuan. $userId = null → semua (Admin); angka → hanya milik user itu (karyawan). */
function pgd_list(?int $userId): array
{
    $sql = PGD_SELECT . ($userId === null ? '' : ' WHERE p.diajukan_oleh = ?')
         . " ORDER BY (p.status IN ('diajukan', 'disetujui', 'dibeli')) DESC,
                      (p.prioritas = 'mendesak') DESC, p.created_at DESC, p.id DESC LIMIT 1000";
    $st = db()->prepare($sql);
    $st->execute($userId === null ? [] : [$userId]);
    return array_map('pgd_row', $st->fetchAll());
}

/** Ringkasan untuk kartu atas halaman Admin */
function pgd_ringkasan(): array
{
    $r = db()->query("SELECT
            COUNT(*) FILTER (WHERE status = 'diajukan') AS menunggu,
            COUNT(*) FILTER (WHERE status = 'diajukan' AND prioritas = 'mendesak') AS mendesak,
            COUNT(*) FILTER (WHERE status = 'disetujui') AS akan_dibeli,
            COALESCE(SUM(jumlah * harga_perkiraan) FILTER (WHERE status = 'disetujui'), 0) AS anggaran_disetujui,
            COUNT(*) FILTER (WHERE status = 'dibeli') AS menunggu_diterima,
            COALESCE(SUM(harga_realisasi) FILTER (WHERE status IN ('dibeli', 'diterima')
                AND date_trunc('month', COALESCE(tanggal_beli, updated_at::date)) = date_trunc('month', CURRENT_DATE)), 0) AS belanja_bulan_ini
        FROM pengadaan")->fetch();
    return array_map('intval', $r);
}

/** Jumlah pengajuan yang menunggu keputusan Admin (Dashboard › Perlu perhatian) */
function pgd_menunggu(): array
{
    $r = db()->query("SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE prioritas = 'mendesak') AS mendesak
                      FROM pengadaan WHERE status = 'diajukan'")->fetch();
    return ['n' => (int)$r['n'], 'mendesak' => (int)$r['mendesak']];
}

/**
 * Barang diterima → tambah ke Inventaris. $mode: 'baru' (item baru; kalau nama sudah ada, stoknya ditambah)
 * atau id item yang sudah ada. Mengembalikan id item inventaris.
 */
function pgd_ke_inventaris(array $p, string|int $mode): int
{
    require_once __DIR__ . '/inventory.php';
    $pdo = db();
    $perUnit = ($p['harga_realisasi'] ?? 0) > 0 ? intdiv((int)$p['harga_realisasi'], max(1, $p['jumlah'])) : null;
    if ($mode !== 'baru') {
        $id = (int)$mode;
        $st = $pdo->prepare('UPDATE inventory_items SET qty = qty + ?, updated_at = NOW() WHERE id = ? RETURNING id');
        $st->execute([$p['jumlah'], $id]);
        if (!$st->fetchColumn()) throw new InvalidArgumentException('Item inventaris tidak ditemukan.');
        inv_sync_units($id);   // unit + kode label QR untuk barang yang baru masuk
        return $id;
    }
    $kat = in_array($p['kategori'], INV_CATEGORIES, true) ? $p['kategori'] : 'Lainnya';
    $st = $pdo->prepare('INSERT INTO inventory_items (name, category, qty, harga_beli, tanggal_beli, last_checked_at)
                         VALUES (?, ?, ?, ?, ?, NOW())
                         ON CONFLICT (name) DO UPDATE SET qty = inventory_items.qty + EXCLUDED.qty, updated_at = NOW()
                         RETURNING id');
    $st->execute([$p['nama_barang'], $kat, $p['jumlah'], $perUnit ?: null, $p['tanggal_beli']]);
    $id = (int)$st->fetchColumn();
    inv_sync_units($id);
    return $id;
}
