<?php
/**
 * Laporan Keuangan — buku kas (tabel kas, dibaca lewat view kas_laporan).
 * Kolom audit diisi trigger kas_audit() dari set_config('mh.user_id'); API tidak pernah mengirimnya.
 */
declare(strict_types=1);

const KAS_KATEGORI = [
    'masuk'  => ['DP Klien', 'Pelunasan Klien', 'Sewa Alat', 'Lain-lain'],
    'keluar' => ['Transport & Akomodasi', 'Gaji & Honor Crew', 'Sewa Alat', 'Konsumsi',
                 'Perlengkapan & Bahan', 'Operasional Kantor', 'Operasional', 'Jasa Manpower', 'Lain-lain'],
];
/** Kategori pengeluaran per folder project (Laporan › Keluar Masuk per Project) — semuanya juga ada di KAS_KATEGORI['keluar'] */
const KAS_KATEGORI_PROJECT = ['Operasional', 'Sewa Alat', 'Jasa Manpower', 'Lain-lain'];

const KAS_COLS = 'id, tanggal, jenis, kategori, nominal, keterangan, no_invoice, link_nota,
                  dicatat_oleh, dicatat_at, diubah_oleh, diubah_at, dicatat_nama, diubah_nama';

/**
 * Buku kas lengkap = catatan manual (kas_laporan) + baris OTOMATIS dari Transaksi (selain Batal):
 *   masuk  = revenue transaksi ("Revenue Transaksi")
 *   keluar = operasional per pos: transport, crew, sewa alat (+ sisa operasional lain bila ada)
 * SEMENTARA (sejak 29 Des 2026): operasional Production Plan TIDAK ditautkan ke buku kas, supaya tidak mengurangi saldo —
 *   uang keluar dicatat manual di Laporan. Hanya arsip buku 1 (v.01) yang tetap memuatnya, supaya saldo akhirnya tidak berubah.
 *   Menautkan lagi: hapus baris "AND (x.jenis = 'masuk' OR NOT EXISTS …)" di KAS_SEMUA_SQL.
 * Bertanggal tanggal event; tanpa tanggal event → tanggal dibuat (sama dengan pengelompokan bulan di Ringkasan).
 * Baris otomatis tidak disimpan di tabel kas — diubah lewat halaman Transaksi.
 * + Biaya tetap: satu pengeluaran per bulan dari biaya_tetap.mulai s/d selesai (maks. bulan berjalan),
 *   pada tanggal biaya_tetap.tanggal. Bulan depan baru muncul saat bulannya tiba.
 * + Buku (versi): "Tutup buku" membuat buku baru (kas_buku) yang mulai dari Rp 0. Catatan lama TIDAK dihapus —
 *   tiap baris masuk buku menurut kapan dibuat: catatan manual = dicatat_at, transaksi = created_at,
 *   biaya tetap = bulannya (bulan tutup buku masih buku lama). Buku 1 = v.01, dst. Lihat kas_buku_sql().
 * Kolom: id (teks), sumber ('manual'|'transaksi'|'tetap'), buku (int), tanggal, jenis, kategori, nominal, keterangan,
 *        no_invoice, link_nota, dicatat_nama, dicatat_at, diubah_nama, diubah_at, customer_id, customer_nama, vendor_nama,
 *        project_id (Keluar Masuk per project — hanya catatan manual; baris otomatis selalu NULL)
 */
const KAS_SEMUA_SQL = "(
    SELECT k.id::text AS id, 'manual' AS sumber,
           (1 + (SELECT COUNT(*) FROM kas_buku kb WHERE kb.mulai_at <= k.dicatat_at))::int AS buku,
           k.tanggal, k.jenis::text AS jenis, k.kategori::text AS kategori,
           k.nominal, k.keterangan::text AS keterangan, k.no_invoice::text AS no_invoice, k.link_nota,
           k.dicatat_nama::text AS dicatat_nama, k.dicatat_at, k.diubah_nama::text AS diubah_nama, k.diubah_at,
           k.customer_id, k.customer_nama::text AS customer_nama, k.vendor_nama::text AS vendor_nama, k.project_id
      FROM kas_laporan k
    UNION ALL
    SELECT 'tx-' || t.id || '-' || x.k, 'transaksi',
           (1 + (SELECT COUNT(*) FROM kas_buku kb WHERE kb.mulai_at <= t.created_at))::int,
           COALESCE(t.event_date, t.created_at::date), x.jenis, x.kategori,
           x.nominal, COALESCE(NULLIF(t.event_name::text, ''), c.name::text, t.invoice_no::text), t.invoice_no::text, NULL,
           NULL, t.created_at, NULL, NULL, t.customer_id, NULL::text, NULL::text, NULL::int
      FROM transactions t
      LEFT JOIN customers c ON c.id = t.customer_id
     CROSS JOIN LATERAL (VALUES
           ('in', 'masuk',  'Revenue Transaksi', t.revenue),
           ('tr', 'keluar', 'Transport & Akomodasi', t.total_transport),
           ('cr', 'keluar', 'Gaji & Honor Crew',     t.total_crew),
           ('eq', 'keluar', 'Sewa Alat',             t.total_equipment),
           ('ln', 'keluar', 'Lain-lain', t.total_operational - t.total_transport - t.total_crew - t.total_equipment)
         ) AS x(k, jenis, kategori, nominal)
     WHERE t.status <> 'Batal' AND x.nominal > 0
       AND (x.jenis = 'masuk' OR NOT EXISTS (SELECT 1 FROM kas_buku kb WHERE kb.mulai_at <= t.created_at))
    UNION ALL
    SELECT 'bt-' || b.id || '-' || to_char(m, 'YYYYMM'), 'tetap',
           (1 + (SELECT COUNT(*) FROM kas_buku kb WHERE date_trunc('month', kb.mulai_at) < m))::int,
           (m::date + (b.tanggal - 1)), 'keluar', b.kategori::text,
           b.nominal, b.nama::text, NULL, NULL,
           u.name::text, b.dibuat_at, NULL, NULL, NULL::int, NULL::text, NULL::text, NULL::int
      FROM biaya_tetap b
      LEFT JOIN users u ON u.id = b.dibuat_oleh
     CROSS JOIN LATERAL generate_series(b.mulai::timestamp,
           LEAST(COALESCE(b.selesai, date_trunc('month', CURRENT_DATE)::date), date_trunc('month', CURRENT_DATE)::date)::timestamp,
           interval '1 month') AS m
) AS ks";

/** Nomor buku aktif (terbaru) — buku 1 bila belum pernah tutup buku */
function kas_buku_aktif(): int
{
    return 1 + (int)db()->query('SELECT COUNT(*) FROM kas_buku')->fetchColumn();
}

/**
 * Filter SQL "transaksi milik buku aktif" untuk angka keuangan Dashboard (Revenue, Operasional, Net Profit, Piutang,
 * grafik per bulan): hanya transaksi yang dibuat sesudah tutup buku terakhir. Belum pernah tutup buku → 'TRUE'.
 * $col = kolom created_at transaksi, mis. 't.created_at'.
 */
function kas_buku_tx_sql(string $col = 'created_at'): string
{
    $m = db()->query('SELECT MAX(mulai_at)::text FROM kas_buku')->fetchColumn();
    return $m ? $col . ' >= ' . db()->quote((string)$m) . '::timestamp' : 'TRUE';
}

/** Daftar buku: [{versi, label 'v.01', mulai (null untuk v.01), aktif}] — terbaru dulu */
function kas_buku_list(): array
{
    $rows = db()->query('SELECT mulai_at FROM kas_buku ORDER BY mulai_at')->fetchAll(PDO::FETCH_COLUMN);
    $list = [['versi' => 1, 'mulai' => null]];
    foreach ($rows as $i => $m) $list[] = ['versi' => $i + 2, 'mulai' => (string)$m];
    $aktif = count($list);
    return array_reverse(array_map(fn($b) => $b + ['label' => sprintf('v.%02d', $b['versi']), 'aktif' => $b['versi'] === $aktif], $list));
}

/** Link folder Drive untuk tombol "Folder Nota" ('' = tombol disembunyikan) */
function kas_drive_folder(): string
{
    $u = trim((string)(getenv('DRIVE_FOLDER_URL') ?: ''));
    return preg_match('#^https://(drive|docs)\.google\.com/#', $u) ? $u : '';
}

function kas_link_ok(string $url): bool
{
    return strlen($url) <= 500 && (bool)preg_match('#^https://(drive|docs)\.google\.com/\S*$#', $url);
}

/** Validasi + rapikan isi form. Gagal → json_error dengan pesan bahasa Indonesia. */
function kas_input(array $in): array
{
    $jenis = (string)($in['jenis'] ?? '');
    if (!isset(KAS_KATEGORI[$jenis])) json_error('Pilih jenis: uang masuk atau uang keluar.');

    $nominal = to_rupiah($in['nominal'] ?? 0);
    if ($nominal <= 0) json_error('Nominal harus lebih dari Rp 0.');

    $tanggal = (string)($in['tanggal'] ?? '');
    $d = DateTime::createFromFormat('!Y-m-d', $tanggal);
    if ($tanggal === '' || !$d || $d->format('Y-m-d') !== $tanggal) json_error('Tanggal wajib diisi.');
    $y = (int)$d->format('Y');
    if ($y < 2000 || $y > 2100) json_error('Tanggal tidak valid.');

    $kategori = (string)($in['kategori'] ?? '');
    if (!in_array($kategori, KAS_KATEGORI[$jenis], true)) json_error('Pilih kategori yang sesuai.');

    $ket = trim(preg_replace('/\s+/u', ' ', (string)($in['keterangan'] ?? '')));
    if ($ket === '') json_error('Keterangan wajib diisi.');
    if (mb_strlen($ket) > 255) json_error('Keterangan maksimal 255 karakter.');

    $inv = trim((string)($in['no_invoice'] ?? ''));
    if (mb_strlen($inv) > 50) json_error('No. invoice maksimal 50 karakter.');

    $link = trim((string)($in['link_nota'] ?? ''));
    if ($link !== '' && !kas_link_ok($link)) {
        json_error('Link nota harus diawali https://drive.google.com/ atau https://docs.google.com/.');
    }

    return [
        'tanggal' => $tanggal, 'jenis' => $jenis, 'kategori' => $kategori, 'nominal' => $nominal,
        'keterangan' => $ket, 'no_invoice' => $inv === '' ? null : $inv, 'link_nota' => $link === '' ? null : $link,
        'customer_id' => kas_customer_id($in['customer_id'] ?? null),
        // Transaksi mode kas: customer & vendor diketik bebas (tidak ditautkan ke tabel customers)
        'customer_nama' => kas_teks($in['customer_nama'] ?? '', 'Nama customer'),
        'vendor_nama'   => kas_teks($in['vendor_nama'] ?? '', 'Vendor'),
    ];
}

/** Teks bebas opsional (maks. 150 karakter): spasi dirapikan, kosong → null */
function kas_teks(mixed $v, string $label): ?string
{
    $s = trim(preg_replace('/\s+/u', ' ', (string)$v));
    if (mb_strlen($s) > 150) json_error($label . ' maksimal 150 karakter.');
    return $s === '' ? null : $s;
}

/** customer_id opsional → id customer yang ada, atau null */
function kas_customer_id(mixed $v): ?int
{
    $id = (int)($v ?? 0);
    if ($id <= 0) return null;
    $st = db()->prepare('SELECT 1 FROM customers WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetchColumn()) json_error('Customer tidak ditemukan.');
    return $id;
}

/** Tambahkan nama customer & vendor ke baris kas (kolom customer, vendor) */
function kas_attach_customer(array $items): array
{
    $ids = array_values(array_unique(array_filter(array_column($items, 'customer_id'))));
    $map = [];
    if ($ids) {
        $st = db()->prepare('SELECT id, name, vendor FROM customers WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
        $st->execute($ids);
        foreach ($st as $c) $map[(int)$c['id']] = [(string)$c['name'], $c['vendor']];
    }
    foreach ($items as &$it) {
        // Tertaut ke customer → ambil dari tabel customers; selain itu teks yang diketik (Transaksi mode kas)
        [$it['customer'], $it['vendor']] = $map[$it['customer_id'] ?? 0] ?? [$it['customer_nama'] ?? null, $it['vendor_nama'] ?? null];
    }
    return $items;
}

/** Baris view → JSON (nominal int, waktu "YYYY-MM-DD HH:MM:SS") */
function kas_row(array $r): array
{
    $sumber = in_array($r['sumber'] ?? '', ['transaksi', 'tetap'], true) ? $r['sumber'] : 'manual';
    return [
        'id' => $sumber !== 'manual' ? (string)$r['id'] : (int)$r['id'], 'sumber' => $sumber, 'buku' => (int)($r['buku'] ?? 1), 'tanggal' => (string)$r['tanggal'], 'jenis' => (string)$r['jenis'],
        'kategori' => (string)$r['kategori'], 'nominal' => (int)$r['nominal'],
        'keterangan' => (string)$r['keterangan'], 'no_invoice' => $r['no_invoice'], 'link_nota' => $r['link_nota'],
        'dicatat_nama' => $r['dicatat_nama'], 'dicatat_at' => (string)$r['dicatat_at'],
        'diubah_nama' => $r['diubah_nama'], 'diubah_at' => $r['diubah_at'],
        'customer_id' => isset($r['customer_id']) ? (int)$r['customer_id'] : null,
        'customer_nama' => $r['customer_nama'] ?? null, 'vendor_nama' => $r['vendor_nama'] ?? null,
        'project_id' => isset($r['project_id']) ? (int)$r['project_id'] : null,
    ];
}

/* ---------------- Project (Keluar Masuk dikelompokkan per project) ---------------- */

/** Semua project: [{id, nama}] urut nama */
function kas_project_list(): array
{
    return array_map(fn($r) => ['id' => (int)$r['id'], 'nama' => (string)$r['nama']],
        db()->query('SELECT id, nama::text AS nama FROM kas_project ORDER BY nama')->fetchAll());
}

/** Nama folder / project: spasi dirapikan, wajib, maks. 100 karakter */
function kas_project_nama(mixed $v): string
{
    $s = trim(preg_replace('/\s+/u', ' ', (string)$v));
    if ($s === '') json_error('Nama folder wajib diisi.');
    if (mb_strlen($s) > 100) json_error('Nama folder maksimal 100 karakter.');
    return $s;
}

/**
 * Project dari input: {project_baru: "Nama"} → dibuat (nama sama, beda huruf besar/kecil → project yang sudah ada),
 * {project_id: N} → project yang ada, kosong / 0 → null (tanpa project).
 */
function kas_project_input(array $in, int $uid): ?int
{
    $baru = trim(preg_replace('/\s+/u', ' ', (string)($in['project_baru'] ?? '')));
    if ($baru !== '') {
        $baru = kas_project_nama($baru);
        $st = db()->prepare('INSERT INTO kas_project (nama, dibuat_oleh) VALUES (?, ?)
                             ON CONFLICT (nama) DO UPDATE SET nama = kas_project.nama RETURNING id');
        $st->execute([$baru, $uid]);
        return (int)$st->fetchColumn();
    }
    $id = (int)($in['project_id'] ?? 0);
    if ($id <= 0) return null;
    $st = db()->prepare('SELECT 1 FROM kas_project WHERE id = ?');
    $st->execute([$id]);
    if (!$st->fetchColumn()) json_error('Project tidak ditemukan — mungkin sudah dihapus.', 404);
    return $id;
}

function kas_get(int $id): ?array
{
    $st = db()->prepare('SELECT * FROM ' . KAS_SEMUA_SQL . ' WHERE sumber = \'manual\' AND id = ?');
    $st->execute([(string)$id]);
    $r = $st->fetch();
    return $r ? kas_row($r) : null;
}

/** Jalankan perubahan sebagai user ini (dibaca trigger kas_audit) dalam satu transaksi. */
function kas_as_user(int $userId, callable $fn): mixed
{
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $pdo->prepare("SELECT set_config('mh.user_id', ?, true)")->execute([(string)$userId]);
        $out = $fn($pdo);
        $pdo->commit();
        return $out;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

/** Penanda perubahan (termasuk yang dihapus) — dicek berkala oleh halaman supaya ikut ter-update. */
function kas_stamp(): string
{
    // xmin berubah di setiap INSERT/UPDATE baris → dua ubahan dalam detik yang sama tetap terdeteksi.
    // Transaksi ikut dihitung karena baris otomatis buku kas berasal dari sana.
    return (string)db()->query("SELECT md5(
            (SELECT COALESCE(string_agg(id || ':' || xmin::text, ',' ORDER BY id), '') FROM kas) || '|' ||
            (SELECT COALESCE(string_agg(id || ':' || xmin::text, ',' ORDER BY id), '') FROM transactions) || '|' ||
            (SELECT COALESCE(string_agg(id || ':' || xmin::text, ',' ORDER BY id), '') FROM biaya_tetap) || '|' ||
            (SELECT COALESCE(string_agg(id || ':' || xmin::text, ',' ORDER BY id), '') FROM kas_buku) || '|' ||
            (SELECT COALESCE(string_agg(id || ':' || xmin::text, ',' ORDER BY id), '') FROM kas_project) || '|' ||
            to_char(CURRENT_DATE, 'YYYYMM'))")->fetchColumn();   // ganti bulan → baris biaya tetap baru
}

/**
 * Kartu "Kas" di Ringkasan (buku aktif saja): saldo kas total (manual + transaksi), masuk/keluar bulan berjalan,
 * pengeluaran manual tahun ini tanpa nota (baris transaksi tidak butuh nota di sini).
 */
function kas_ringkasan(): array
{
    $r = db()->query("SELECT
            COALESCE(SUM(CASE WHEN jenis = 'masuk' THEN nominal ELSE -nominal END), 0) AS saldo,
            COALESCE(SUM(nominal) FILTER (WHERE jenis = 'masuk'
                AND date_trunc('month', tanggal) = date_trunc('month', CURRENT_DATE)), 0) AS masuk_bulan,
            COALESCE(SUM(nominal) FILTER (WHERE jenis = 'keluar'
                AND date_trunc('month', tanggal) = date_trunc('month', CURRENT_DATE)), 0) AS keluar_bulan,
            COUNT(*) FILTER (WHERE jenis = 'keluar' AND sumber = 'manual' AND link_nota IS NULL
                AND EXTRACT(YEAR FROM tanggal) = EXTRACT(YEAR FROM CURRENT_DATE)) AS tanpa_nota
        FROM " . KAS_SEMUA_SQL . ' WHERE buku = ' . kas_buku_aktif())->fetch();
    return array_map('intval', $r);
}

/* ---------------- Biaya tetap bulanan ---------------- */

/** Tanggal 1 bulan berjalan, 'YYYY-MM-01' */
function bt_bulan_ini(): string { return date('Y-m-01'); }

/** Biaya tetap yang masih berjalan atau baru akan mulai. Yang sudah dihentikan (selesai = bulan ini) langsung hilang
 *  dari daftar — tagihan bulan ini tetap tercatat di buku kas. */
function bt_list(): array
{
    $st = db()->prepare("SELECT b.id, b.nama, b.kategori, b.nominal, b.tanggal, b.mulai, b.selesai, u.name AS dibuat_nama
                           FROM biaya_tetap b LEFT JOIN users u ON u.id = b.dibuat_oleh
                          WHERE b.selesai IS NULL OR b.selesai > ?
                          ORDER BY b.nominal DESC, b.nama");
    $st->execute([bt_bulan_ini()]);
    return array_map(fn($r) => [
        'id' => (int)$r['id'], 'nama' => (string)$r['nama'], 'kategori' => (string)$r['kategori'],
        'nominal' => (int)$r['nominal'], 'tanggal' => (int)$r['tanggal'],
        'mulai' => substr((string)$r['mulai'], 0, 7), 'selesai' => $r['selesai'] ? substr((string)$r['selesai'], 0, 7) : null,
        'dibuat_nama' => $r['dibuat_nama'],
    ], $st->fetchAll());
}

/** Validasi isi form biaya tetap (mulai = 'YYYY-MM') */
function bt_input(array $in): array
{
    $nama = trim(preg_replace('/\s+/u', ' ', (string)($in['nama'] ?? '')));
    if ($nama === '') json_error('Nama biaya wajib diisi.');
    if (mb_strlen($nama) > 120) json_error('Nama biaya maksimal 120 karakter.');
    $kategori = (string)($in['kategori'] ?? '');
    if (!in_array($kategori, KAS_KATEGORI['keluar'], true)) json_error('Pilih kategori yang sesuai.');
    $nominal = to_rupiah($in['nominal'] ?? 0);
    if ($nominal <= 0) json_error('Nominal harus lebih dari Rp 0.');
    $tgl = (int)($in['tanggal'] ?? 0);
    if ($tgl < 1 || $tgl > 28) json_error('Tanggal tiap bulan harus 1–28.');
    $mulai = (string)($in['mulai'] ?? '');
    if (!preg_match('/^(\d{4})-(0[1-9]|1[0-2])$/', $mulai, $m) || $m[1] < 2000 || $m[1] > 2100) {
        json_error('Bulan mulai wajib diisi.');
    }
    return ['nama' => $nama, 'kategori' => $kategori, 'nominal' => $nominal, 'tanggal' => $tgl, 'mulai' => $mulai . '-01'];
}
