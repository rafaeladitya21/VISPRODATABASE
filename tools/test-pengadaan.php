<?php
/**
 * Uji Pengadaan barang (includes/pengadaan.php).
 *   C:\xampp\php\php.exe tools\test-pengadaan.php        → aturan murni (tanpa database)
 *   C:\xampp\php\php.exe tools\test-pengadaan.php --db   → + alur lengkap di database, selalu di-ROLLBACK
 * Catatan: --db menjalankan migrasi yang belum terpasang (29 pengadaan) — sama seperti saat deploy.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/../includes/pengadaan.php';

$fails = 0;
function check(string $label, mixed $got, mixed $want): void
{
    global $fails;
    $ok = $got === $want;
    if (!$ok) $fails++;
    printf("%s %s%s\n", $ok ? '[OK]  ' : '[GAGAL]', $label, $ok ? '' : '  → dapat ' . var_export($got, true) . ', harus ' . var_export($want, true));
}

echo "Rupiah\n";
check('"1.250.000" → 1250000', pgd_rupiah('1.250.000'), 1250000);
check('"Rp 75.000" → 75000', pgd_rupiah('Rp 75.000'), 75000);
check('kosong → null', pgd_rupiah(''), null);
check('"abc" → false', pgd_rupiah('abc'), false);
check('negatif → false', pgd_rupiah(-5), false);

echo "\nAlur status\n";
check('diajukan → disetujui', pgd_boleh('diajukan', 'disetujui'), true);
check('diajukan → dibeli (lompat) ditolak', pgd_boleh('diajukan', 'dibeli'), false);
check('disetujui → dibeli', pgd_boleh('disetujui', 'dibeli'), true);
check('dibeli → diterima', pgd_boleh('dibeli', 'diterima'), true);
check('dibeli → dibatalkan tidak boleh (uang sudah keluar)', pgd_boleh('dibeli', 'dibatalkan'), false);
check('diterima final', PGD_ALUR['diterima'], []);
check('ditolak bisa dibuka lagi', pgd_boleh('ditolak', 'diajukan'), true);
foreach (PGD_ALUR as $dari => $ke) foreach ($ke as $k) check("tujuan $dari → $k dikenal", isset(PGD_STATUS[$k]), true);

echo "\nValidasi isian\n";
$ok = ['nama_barang' => '  Baterai   NP-FZ100 ', 'kategori' => 'Baterai & Charger', 'jumlah' => '3', 'satuan' => 'pcs',
       'harga_perkiraan' => '850.000', 'keperluan' => 'cadangan event outdoor', 'prioritas' => 'mendesak',
       'butuh_tanggal' => '2026-12-01', 'transaction_id' => '', 'link_referensi' => 'https://tokopedia.com/x'];
[$d, $e] = pgd_validasi($ok);
check('isian lengkap valid', $e, null);
check('nama dirapikan', $d['nama_barang'] ?? null, 'Baterai NP-FZ100');
check('jumlah jadi angka', $d['jumlah'] ?? null, 3);
check('harga jadi angka', $d['harga_perkiraan'] ?? null, 850000);
check('event kosong → null', array_key_exists('transaction_id', $d) ? $d['transaction_id'] : 'x', null);
check('total perkiraan 3 × 850.000', pgd_total_perkiraan(3, 850000), 2550000);
check('total tanpa harga → null', pgd_total_perkiraan(3, null), null);
check('nama kosong ditolak', pgd_validasi(['nama_barang' => ' '] + $ok)[1], 'Nama barang wajib diisi.');
check('keperluan kosong ditolak', pgd_validasi(['keperluan' => ''] + $ok)[1], 'Tulis untuk apa barang ini dibutuhkan.');
check('jumlah 0 ditolak', pgd_validasi(['jumlah' => 0] + $ok)[1] !== null, true);
check('prioritas asing ditolak', pgd_validasi(['prioritas' => 'super'] + $ok)[1], 'Prioritas tidak dikenal.');
check('tanggal 2026-02-30 ditolak', pgd_validasi(['butuh_tanggal' => '2026-02-30'] + $ok)[1], 'Tanggal dibutuhkan tidak valid.');
check('link javascript: ditolak', pgd_validasi(['link_referensi' => 'javascript:alert(1)'] + $ok)[1] !== null, true);

echo "
Link pembelian (tempelan Bagikan)
";
check('Teks Bagikan Shopee → link saja', pgd_link('Cek Baterai NP-FZ100 seharga Rp850.000. Dapatkan di Shopee sekarang! https://id.shp.ee/AbC123x'), 'https://id.shp.ee/AbC123x');
check('Tanpa https → dilengkapi', pgd_link('shopee.co.id/product/123/456'), 'https://shopee.co.id/product/123/456');
check('Link biasa tetap', pgd_link('https://www.tokopedia.com/toko/barang?x=1'), 'https://www.tokopedia.com/toko/barang?x=1');
check('Titik di ujung kalimat dibuang', pgd_link('lihat https://tokopedia.link/abc.'), 'https://tokopedia.link/abc');
check('Kosong → null', pgd_link('  '), null);
check('Teks tanpa link → false', pgd_link('beli di toko depan'), false);
check('javascript: ditolak', pgd_link('javascript:alert(1)'), false);
check('Email bukan link', pgd_link('admin@visualproduction.id'), false);
check('Validasi pakai link yang dirapikan', pgd_validasi(['link_referensi' => 'Dapatkan di Shopee! https://id.shp.ee/Q1w2'] + $ok)[0]['link_referensi'] ?? null, 'https://id.shp.ee/Q1w2');

if (in_array('--db', $argv, true)) {
    echo "\nAlur di database (di-ROLLBACK)\n";
    $pdo = db();
    $uid = (int)$pdo->query("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")->fetchColumn();
    $pdo->beginTransaction();
    try {
        $nama = 'UJI PENGADAAN ' . bin2hex(random_bytes(3));
        $st = $pdo->prepare('INSERT INTO pengadaan (nama_barang, kategori, jumlah, harga_perkiraan, keperluan, diajukan_oleh)
                             VALUES (?, ?, 2, 100000, ?, ?) RETURNING id');
        $st->execute([$nama, 'Audio', 'uji', $uid]);
        $id = (int)$st->fetchColumn();
        $p = pgd_get($id);
        check('Tersimpan berstatus diajukan', $p['status'] ?? null, 'diajukan');
        check('Total perkiraan 200.000', $p['total_perkiraan'] ?? null, 200000);
        check('Muncul di daftar pemohon', count(array_filter(pgd_list($uid), fn($x) => $x['id'] === $id)), 1);
        check('Dihitung di Dashboard (menunggu)', pgd_menunggu()['n'] >= 1, true);
        $pdo->prepare("UPDATE pengadaan SET status = 'dibeli', harga_realisasi = 190000, tanggal_beli = CURRENT_DATE WHERE id = ?")->execute([$id]);
        $p = pgd_get($id);
        $itemId = pgd_ke_inventaris($p, 'baru');
        $inv = $pdo->prepare('SELECT qty, category, harga_beli FROM inventory_items WHERE id = ?');
        $inv->execute([$itemId]);
        $r = $inv->fetch();
        check('Item inventaris baru: stok 2, kategori Audio, harga beli/unit 95.000',
              [(int)$r['qty'], $r['category'], (int)$r['harga_beli']], [2, 'Audio', 95000]);
        pgd_ke_inventaris($p, $itemId);
        $inv->execute([$itemId]);
        check('Tambah ke item yang sama → stok 4', (int)$inv->fetch()['qty'], 4);
        check('Ringkasan terbaca', array_key_exists('belanja_bulan_ini', pgd_ringkasan()), true);
    } finally {
        $pdo->rollBack();
        echo "  (ROLLBACK — tidak ada data uji yang tersimpan)\n";
    }
}

echo $fails ? "\n$fails pengujian GAGAL\n" : "\nSemua pengujian lulus\n";
exit($fails ? 1 : 0);
