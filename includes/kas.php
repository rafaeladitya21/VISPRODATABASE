<?php
/**
 * Laporan Keuangan — buku kas (tabel kas, dibaca lewat view kas_laporan).
 * Kolom audit diisi trigger kas_audit() dari set_config('mh.user_id'); API tidak pernah mengirimnya.
 */
declare(strict_types=1);

const KAS_KATEGORI = [
    'masuk'  => ['DP Klien', 'Pelunasan Klien', 'Sewa Alat', 'Lain-lain'],
    'keluar' => ['Transport & Akomodasi', 'Gaji & Honor Crew', 'Sewa Alat', 'Konsumsi',
                 'Perlengkapan & Bahan', 'Operasional Kantor', 'Lain-lain'],
];

const KAS_COLS = 'id, tanggal, jenis, kategori, nominal, keterangan, no_invoice, link_nota,
                  dicatat_oleh, dicatat_at, diubah_oleh, diubah_at, dicatat_nama, diubah_nama';

/**
 * Buku kas lengkap = catatan manual (kas_laporan) + baris OTOMATIS dari Transaksi (selain Batal):
 *   masuk  = revenue transaksi ("Revenue Transaksi")
 *   keluar = operasional per pos: transport, crew, sewa alat (+ sisa operasional lain bila ada)
 * Jadi bagian transaksi di saldo kas = revenue − operasional = Net Profit (sama dengan Ringkasan, termasuk Draft).
 * Bertanggal tanggal event; tanpa tanggal event → tanggal dibuat (sama dengan pengelompokan bulan di Ringkasan).
 * Baris otomatis tidak disimpan di tabel kas — diubah lewat halaman Transaksi.
 * + Biaya tetap: satu pengeluaran per bulan dari biaya_tetap.mulai s/d selesai (maks. bulan berjalan),
 *   pada tanggal biaya_tetap.tanggal. Bulan depan baru muncul saat bulannya tiba.
 * + Patokan saldo (kas_patokan): satu baris 'penyesuaian' di akhir tanggal patokan sebesar selisih saldo rekening
 *   dengan saldo buku kas saat itu → saldo berjalan = saldo rekening. Bukan uang masuk/keluar (tidak ikut total).
 * Kolom: id (teks), sumber ('manual'|'transaksi'|'tetap'|'penyesuaian'), tanggal, jenis, kategori, nominal, keterangan,
 *        no_invoice, link_nota, dicatat_nama, dicatat_at, diubah_nama, diubah_at
 */
const KAS_SEMUA_SQL = "(WITH kr AS (
    SELECT k.id::text AS id, 'manual' AS sumber, k.tanggal, k.jenis::text AS jenis, k.kategori::text AS kategori,
           k.nominal, k.keterangan::text AS keterangan, k.no_invoice::text AS no_invoice, k.link_nota,
           k.dicatat_nama::text AS dicatat_nama, k.dicatat_at, k.diubah_nama::text AS diubah_nama, k.diubah_at
      FROM kas_laporan k
    UNION ALL
    SELECT 'tx-' || t.id || '-' || x.k, 'transaksi', COALESCE(t.event_date, t.created_at::date), x.jenis, x.kategori,
           x.nominal, COALESCE(NULLIF(t.event_name::text, ''), c.name::text, t.invoice_no::text), t.invoice_no::text, NULL,
           NULL, t.created_at, NULL, NULL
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
    UNION ALL
    SELECT 'bt-' || b.id || '-' || to_char(m, 'YYYYMM'), 'tetap', (m::date + (b.tanggal - 1)), 'keluar', b.kategori::text,
           b.nominal, b.nama::text, NULL, NULL,
           u.name::text, b.dibuat_at, NULL, NULL
      FROM biaya_tetap b
      LEFT JOIN users u ON u.id = b.dibuat_oleh
     CROSS JOIN LATERAL generate_series(b.mulai::timestamp,
           LEAST(COALESCE(b.selesai, date_trunc('month', CURRENT_DATE)::date), date_trunc('month', CURRENT_DATE)::date)::timestamp,
           interval '1 month') AS m
), pk AS (
    -- selisih = saldo rekening patokan − saldo semua catatan s/d akhir tanggal patokan
    SELECT p.id, p.tanggal, p.keterangan, p.dibuat_at, u.name::text AS nama,
           p.saldo - (SELECT COALESCE(SUM(CASE WHEN kr.jenis = 'masuk' THEN kr.nominal ELSE -kr.nominal END), 0)
                        FROM kr WHERE kr.tanggal <= p.tanggal) AS selisih
      FROM kas_patokan p
      LEFT JOIN users u ON u.id = p.dibuat_oleh
     WHERE p.dihapus_at IS NULL
), pj AS (
    -- patokan sebelumnya sudah menggeser saldo → penyesuaian berikutnya cukup selisihnya
    SELECT pk.*, (pk.selisih - COALESCE(LAG(pk.selisih) OVER (ORDER BY pk.tanggal), 0))::bigint AS adj FROM pk
)
    SELECT * FROM kr
    UNION ALL
    SELECT 'pk-' || pj.id, 'penyesuaian', pj.tanggal, CASE WHEN pj.adj >= 0 THEN 'masuk' ELSE 'keluar' END,
           'Penyesuaian Saldo', abs(pj.adj), COALESCE(NULLIF(pj.keterangan, ''), 'Saldo disamakan dengan rekening'),
           NULL::text, NULL::text, pj.nama, pj.dibuat_at, NULL::text, NULL::timestamp
      FROM pj
) AS ks";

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
    ];
}

/** Baris view → JSON (nominal int, waktu "YYYY-MM-DD HH:MM:SS") */
function kas_row(array $r): array
{
    $sumber = in_array($r['sumber'] ?? '', ['transaksi', 'tetap', 'penyesuaian'], true) ? $r['sumber'] : 'manual';
    return [
        'id' => $sumber !== 'manual' ? (string)$r['id'] : (int)$r['id'], 'sumber' => $sumber, 'tanggal' => (string)$r['tanggal'], 'jenis' => (string)$r['jenis'],
        'kategori' => (string)$r['kategori'], 'nominal' => (int)$r['nominal'],
        'keterangan' => (string)$r['keterangan'], 'no_invoice' => $r['no_invoice'], 'link_nota' => $r['link_nota'],
        'dicatat_nama' => $r['dicatat_nama'], 'dicatat_at' => (string)$r['dicatat_at'],
        'diubah_nama' => $r['diubah_nama'], 'diubah_at' => $r['diubah_at'],
    ];
}

function kas_get(int $id): ?array
{
    $st = db()->prepare('SELECT ' . KAS_COLS . ' FROM kas_laporan WHERE id = ?');
    $st->execute([$id]);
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
            (SELECT COALESCE(string_agg(id || ':' || xmin::text, ',' ORDER BY id), '') FROM kas_patokan) || '|' ||
            to_char(CURRENT_DATE, 'YYYYMM'))")->fetchColumn();   // ganti bulan → baris biaya tetap baru
}

/**
 * Kartu "Kas" di Ringkasan: saldo kas total (manual + transaksi), masuk/keluar bulan berjalan,
 * pengeluaran manual tahun ini tanpa nota (baris transaksi tidak butuh nota di sini).
 */
function kas_ringkasan(): array
{
    $r = db()->query("SELECT
            COALESCE(SUM(CASE WHEN jenis = 'masuk' THEN nominal ELSE -nominal END), 0) AS saldo,
            COALESCE(SUM(nominal) FILTER (WHERE jenis = 'masuk' AND sumber <> 'penyesuaian'
                AND date_trunc('month', tanggal) = date_trunc('month', CURRENT_DATE)), 0) AS masuk_bulan,
            COALESCE(SUM(nominal) FILTER (WHERE jenis = 'keluar' AND sumber <> 'penyesuaian'
                AND date_trunc('month', tanggal) = date_trunc('month', CURRENT_DATE)), 0) AS keluar_bulan,
            COUNT(*) FILTER (WHERE jenis = 'keluar' AND sumber = 'manual' AND link_nota IS NULL
                AND EXTRACT(YEAR FROM tanggal) = EXTRACT(YEAR FROM CURRENT_DATE)) AS tanpa_nota
        FROM " . KAS_SEMUA_SQL)->fetch();
    return array_map('intval', $r);
}

/* ---------------- Patokan saldo (samakan dengan rekening) ---------------- */

/** Validasi form patokan: tanggal (akhir hari itu) + saldo rekening (boleh 0 / minus) */
function kas_patokan_input(array $in): array
{
    $tanggal = (string)($in['tanggal'] ?? '');
    $d = DateTime::createFromFormat('!Y-m-d', $tanggal);
    if ($tanggal === '' || !$d || $d->format('Y-m-d') !== $tanggal) json_error('Tanggal wajib diisi.');
    $y = (int)$d->format('Y');
    if ($y < 2000 || $y > 2100) json_error('Tanggal tidak valid.');

    $raw = trim((string)($in['saldo'] ?? ''));
    if ($raw === '') json_error('Saldo rekening wajib diisi (boleh 0).');
    $minus = str_starts_with($raw, '-') || str_starts_with($raw, '−');
    $saldo = to_rupiah(ltrim($raw, "-− "));
    if ($minus) $saldo = -$saldo;

    $ket = trim(preg_replace('/\s+/u', ' ', (string)($in['keterangan'] ?? '')));
    if (mb_strlen($ket) > 255) json_error('Keterangan maksimal 255 karakter.');
    return ['tanggal' => $tanggal, 'saldo' => $saldo, 'keterangan' => $ket === '' ? null : $ket];
}

/* ---------------- Biaya tetap bulanan ---------------- */

/** Tanggal 1 bulan berjalan, 'YYYY-MM-01' */
function bt_bulan_ini(): string { return date('Y-m-01'); }

/** Biaya tetap yang masih berjalan atau baru akan mulai (selesai kosong / >= bulan ini) */
function bt_list(): array
{
    $st = db()->prepare("SELECT b.id, b.nama, b.kategori, b.nominal, b.tanggal, b.mulai, b.selesai, u.name AS dibuat_nama
                           FROM biaya_tetap b LEFT JOIN users u ON u.id = b.dibuat_oleh
                          WHERE b.selesai IS NULL OR b.selesai >= ?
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
