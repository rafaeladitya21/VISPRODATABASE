<?php
/**
 * Isi database DUMMY lokal dengan data contoh (nama, nomor, angka rekaan — bukan data asli).
 *   php tools/seed-dummy.php
 * Pengaman: hanya jalan bila DATABASE_URL menunjuk ke localhost DAN nama database mengandung "dummy".
 * Menghapus isi lama (customer, transaksi, kas, leads, dll.) di database dummy itu lalu mengisi ulang.
 * Akun: Rafa (Super Admin, admin@visualproduction.id) · Irfani (Admin, irfani@contoh.test) · Pak Burhan · 5 karyawan.
 * Kata sandi semua akun dummy: dummy123
 */
declare(strict_types=1);
chdir(dirname(__DIR__));
require 'includes/db.php';
require_once 'includes/inventory.php';

[$host, , $dbname] = db_config();
if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true) || stripos($dbname, 'dummy') === false) {
    fwrite(STDERR, "DITOLAK: database '$dbname' di '$host' bukan database dummy lokal.\n");
    exit(1);
}

$pdo = db();
$pdo->beginTransaction();
$q = fn(string $sql, array $a = []) => ($st = $pdo->prepare($sql)) && $st->execute($a) ? $st : null;

// ---------- Kosongkan data contoh lama (struktur & daftar harga alat tetap) ----------
$pdo->exec('TRUNCATE transactions, customers, leads, kas, biaya_tetap, kas_buku, kas_patokan, leads_web,
            inventory_items, inventory_logs RESTART IDENTITY CASCADE');
$pdo->exec("DELETE FROM users WHERE email <> 'admin@visualproduction.id'");

$hash = password_hash('dummy123', PASSWORD_DEFAULT);
$q("UPDATE users SET name = 'Rafa', super_admin = TRUE, fitur_off = '[]', password_hash = ?, must_change_password = 0
    WHERE email = 'admin@visualproduction.id'", [$hash]);

// ---------- Akun ----------
$irfaniOff = ['ringkasan', 'leads', 'database-web', 'jadwal', 'customer', 'inventaris', 'pengadaan',
              'akun-karyawan', 'slip-gaji', 'intern', 'pengaturan', 'alur', 'transaksi-client'];   // sama dengan akses Irfani di produksi
$user = function (array $u) use ($q, $hash): int {
    return (int)$q('INSERT INTO users (name, email, password_hash, role, jabatan, tipe, gaji_pokok, aktif, whatsapp,
                    role_kerja, fitur_off, darurat_wa, darurat_nama, alamat)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?::jsonb, ?, ?, ?) RETURNING id',
        [$u[0], $u[1], $hash, $u[2], $u[3], $u[4], $u[5], $u[6], $u[7], json_encode($u[8] ?? []), $u[9] ?? null, $u[10] ?? null,
         'Jl. Contoh No. ' . random_int(1, 99) . ', Malang'])->fetchColumn();
};
$user(['Irfani Aziz', 'irfani@contoh.test', 'admin', null, 'inhouse', 0, '081200000001', null, $irfaniOff]);
$user(['Pak Burhan', 'burhan@contoh.test', 'admin', null, 'inhouse', 0, '081200000002', null]);
$crew = [
    'Andhika Pratama' => $user(['Andhika Pratama', 'andhika@contoh.test', 'karyawan', 'Editor', 'inhouse', 3000000, '081200000011', 'Editor', [], '081299990011', 'Ibu – Sri']),
    'Budi Santoso'    => $user(['Budi Santoso', 'budi@contoh.test', 'karyawan', 'Videographer', 'freelance', 0, '081200000012', 'Videographer', [], '081299990012', 'Kakak – Rina']),
    'Citra Lestari'   => $user(['Citra Lestari', 'citra@contoh.test', 'karyawan', 'Fotografer', 'freelance', 0, '081200000013', 'Fotografer', [], '081299990013', 'Ayah – Joko']),
    'Dimas Saputra'   => $user(['Dimas Saputra', 'dimas@contoh.test', 'karyawan', 'Operator', 'freelance', 0, '081200000014', 'Operator Switcher', [], '081299990014', 'Ibu – Wati']),
    'Eko Wibowo'      => $user(['Eko Wibowo', 'eko@contoh.test', 'karyawan', 'Campers', 'freelance', 0, '081200000015', 'Campers Livecam', [], '081299990015', 'Istri – Lina']),
];

// ---------- Customer ----------
$cust = [];
foreach ([['PT Sinar Jaya', 'Sinar Jaya Group'], ['Bu Ratna', 'SMA Harapan'], ['Mas Fajar', 'Komunitas Lari Malang'],
          ['Pak Hendra', 'Hotel Mawar'], ['Mbak Sari', 'Wedding Organizer Melati'], ['Pak Yusuf', 'Masjid Al-Ikhlas'],
          ['Kak Nadia', 'Kampus Nusantara'], ['Pak Agus', 'Pemkot Contoh']] as $i => [$n, $v]) {
    $cust[] = (int)$q('INSERT INTO customers (code, name, vendor, whatsapp) VALUES (?, ?, ?, ?) RETURNING id',
        [sprintf('CUST-%03d', $i + 1), $n, $v, '6281300000' . sprintf('%02d', $i + 1)])->fetchColumn();
}

// ---------- Transaksi: [customer, event, tanggal event, dibuat, revenue, dp, status, transport, [crew => honor], [alat, harga, qty]] ----------
$tx = [
    [0, 'Gathering Karyawan Sinar Jaya', '2026-09-14', '2026-09-01', 12000000, 12000000, 'Selesai', ['bbm_mobil' => 400000, 'makan' => 600000], ['Budi Santoso' => 750000, 'Citra Lestari' => 650000, 'Dimas Saputra' => 600000], ['Sony A7 III', 350000, 2]],
    [1, 'Wisuda SMA Harapan', '2026-09-27', '2026-09-10', 6500000, 6500000, 'Selesai', ['bbm_mobil' => 250000, 'makan' => 300000], ['Budi Santoso' => 500000, 'Eko Wibowo' => 400000], ['Lensa 70-200mm', 150000, 1]],
    [2, 'Malang Fun Run 10K', '2026-10-12', '2026-09-25', 15000000, 15000000, 'Selesai', ['bbm_mobil' => 500000, 'pickup_in' => 350000, 'makan' => 800000], ['Budi Santoso' => 800000, 'Citra Lestari' => 700000, 'Dimas Saputra' => 700000, 'Eko Wibowo' => 500000], ['Drone DJI Mini 4', 400000, 1]],
    [3, 'Launching Ballroom Hotel Mawar', '2026-10-25', '2026-10-05', 9000000, 9000000, 'Selesai', ['bbm_mobil' => 200000, 'parkir' => 50000], ['Citra Lestari' => 600000, 'Dimas Saputra' => 600000], ['Lighting LED 2 set', 250000, 1]],
    [4, 'Wedding Rani & Dafa', '2026-11-08', '2026-10-15', 18000000, 18000000, 'Selesai', ['bbm_mobil' => 450000, 'penginapan' => 600000, 'makan' => 700000], ['Budi Santoso' => 1000000, 'Citra Lestari' => 900000, 'Eko Wibowo' => 600000], ['Sony A7 III', 350000, 3]],
    [5, 'Kajian Akbar Al-Ikhlas (Live)', '2026-11-16', '2026-11-01', 5000000, 2500000, 'Selesai', ['bbm_mobil' => 150000, 'makan' => 200000], ['Dimas Saputra' => 600000, 'Eko Wibowo' => 400000], ['Switcher ATEM Mini', 300000, 1]],
    [6, 'Seminar Nasional Kampus Nusantara', '2026-11-22', '2026-11-05', 11000000, 5000000, 'Selesai', ['bbm_mobil' => 300000, 'makan' => 400000], ['Budi Santoso' => 700000, 'Dimas Saputra' => 700000, 'Eko Wibowo' => 500000], ['Switcher ATEM Mini', 300000, 1]],
    [7, 'Upacara HUT Kota', '2026-11-29', '2026-11-10', 8000000, 0, 'Confirmed', ['bbm_mobil' => 250000], ['Citra Lestari' => 600000, 'Budi Santoso' => 600000], ['Drone DJI Mini 4', 400000, 1]],
    [0, 'Rapat Tahunan Sinar Jaya', '2026-12-01', '2026-11-18', 7500000, 7500000, 'Selesai', ['bbm_mobil' => 200000, 'makan' => 350000], ['Dimas Saputra' => 600000, 'Citra Lestari' => 550000], ['Lighting LED 2 set', 250000, 1]],
    [4, 'Wedding Putri & Bagas', '2026-12-13', '2026-11-20', 16000000, 8000000, 'Confirmed', ['bbm_mobil' => 400000, 'makan' => 600000], ['Budi Santoso' => 1000000, 'Citra Lestari' => 900000], ['Sony A7 III', 350000, 2]],
    [2, 'Malang Night Ride', '2026-12-20', '2026-11-28', 9500000, 3000000, 'Confirmed', ['bbm_mobil' => 300000, 'pickup_in' => 350000], ['Budi Santoso' => 700000, 'Eko Wibowo' => 500000], ['Drone DJI Mini 4', 400000, 1]],
    [7, 'Pentas Seni Akhir Tahun', '2027-01-10', '2026-12-01', 10000000, 0, 'Draft', ['bbm_mobil' => 300000], ['Dimas Saputra' => 700000], ['Switcher ATEM Mini', 300000, 1]],
];
$labels = ['bbm_mobil' => 'BBM Mobil Operasional', 'makan' => 'Makan Crew & Operasional', 'pickup_in' => 'Sewa Pick-Up Loading In',
           'penginapan' => 'Penginapan / Transit', 'parkir' => 'Parkir & Retribusi'];
foreach ($tx as $i => [$c, $event, $tgl, $dibuat, $rev, $dp, $status, $trans, $crewHonor, $alat]) {
    $tTrans = array_sum($trans);
    $tCrew = array_sum($crewHonor);
    $tEq = $alat[1] * $alat[2];
    $ops = $tTrans + $tCrew + $tEq;
    $termin = $dp >= $rev ? 'Lunas' : ($dp > 0 ? 'Termin Berjalan' : 'Belum DP');
    $id = (int)$q("INSERT INTO transactions (invoice_no, customer_id, event_name, event_date, location, revenue, dp, payment_method,
                    termin_status, status, total_transport, total_crew, total_equipment, total_operational, net_profit, created_at, updated_at)
                   VALUES (?, ?, ?, ?, 'Malang', ?, ?, 'transfer_bca', ?, ?, ?, ?, ?, ?, ?, ?::timestamp + interval '10 hours', ?::timestamp + interval '10 hours')
                   RETURNING id",
        [sprintf('INV-%s-%04d', substr($dibuat, 0, 4), $i + 1), $cust[$c], $event, $tgl, $rev, $dp, $termin, $status,
         $tTrans, $tCrew, $tEq, $ops, $rev - $ops, $dibuat, $dibuat])->fetchColumn();
    foreach ($trans as $k => $v) $q('INSERT INTO transaction_transport (transaction_id, item_key, label, amount) VALUES (?, ?, ?, ?)', [$id, $k, $labels[$k], $v]);
    $n = 0;
    foreach ($crewHonor as $nama => $honor) {
        $q('INSERT INTO transaction_crew (transaction_id, name, role, honor, sort_order, user_id) VALUES (?, ?, ?, ?, ?, ?)',
            [$id, $nama, $pdo->query('SELECT role_kerja FROM users WHERE id = ' . $crew[$nama])->fetchColumn(), $honor, $n++, $crew[$nama]]);
    }
    $q('INSERT INTO transaction_equipment (transaction_id, equipment_name, unit_price, qty, days, total) VALUES (?, ?, ?, ?, 1, ?)',
        [$id, $alat[0], $alat[1], $alat[2], $tEq]);
}

// ---------- Buku kas: catatan manual ----------
foreach ([
    ['2026-09-05', 'keluar', 'Perlengkapan & Bahan', 850000, 'Beli baterai & memory card', 'https://drive.google.com/file/d/contoh-1'],
    ['2026-10-03', 'masuk', 'Sewa Alat', 1500000, 'Sewa kamera ke Studio Contoh', null],
    ['2026-10-18', 'keluar', 'Operasional Kantor', 420000, 'Servis AC kantor', 'https://drive.google.com/file/d/contoh-2'],
    ['2026-11-04', 'keluar', 'Perlengkapan & Bahan', 1250000, 'Beli tripod & kabel HDMI', null],
    ['2026-11-21', 'masuk', 'Lain-lain', 750000, 'Jual lensa bekas', null],
    ['2026-12-01', 'keluar', 'Konsumsi', 300000, 'Konsumsi rapat bulanan', null],
] as [$tgl, $jenis, $kat, $nom, $ket, $nota]) {
    $q('INSERT INTO kas (tanggal, jenis, kategori, nominal, keterangan, link_nota, dicatat_oleh, dicatat_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?::timestamp + interval \'9 hours\')',
        [$tgl, $jenis, $kat, $nom, $ket, $nota, $tgl]);
}

// ---------- Biaya tetap bulanan ----------
foreach ([['Sewa Kantor', 'Operasional Kantor', 2000000, '2026-09-01'], ['Internet Kantor', 'Operasional Kantor', 350000, '2026-09-01'],
          ['Gaji Pokok Andhika', 'Gaji & Honor Crew', 3000000, '2026-09-01'], ['Langganan Cloud Storage', 'Operasional Kantor', 170000, '2027-01-01']] as [$n, $k, $nom, $m]) {
    $q('INSERT INTO biaya_tetap (nama, kategori, nominal, tanggal, mulai, dibuat_oleh) VALUES (?, ?, ?, 1, ?, 1)', [$n, $k, $nom, $m]);
}

// ---------- Leads ----------
foreach ([['Rizky', 'PT Maju Bersama', '2026-11-25', 'HOT', 'Instagram', 'HOLD', 12000000, 'Livecam, Dokumentasi'],
          ['Laras', 'Event Organizer Ceria', '2026-11-28', 'WARM', 'Relasi', 'HOLD', 8000000, 'Dokumentasi'],
          ['Hadi', 'SMK Teknologi', '2026-11-10', 'COLD', 'Omvis', 'REFUSING', 5000000, 'Livecam'],
          ['Wulan', null, '2026-12-01', 'HOT', 'Instagram', 'HOLD', 15000000, 'Wedding, Drone']] as [$n, $co, $tgl, $cat, $src, $stg, $val, $svc]) {
    $q('INSERT INTO leads (client_name, company, whatsapp, lead_date, category, source, stage, contract_value, services) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$n, $co, '628140000' . random_int(1000, 9999), $tgl, $cat, $src, $stg, $val, $svc]);
}

// ---------- Pesan dari website ----------
foreach ([['Anisa Putri', '081355500001', 'Wedding', 'Halo, mau tanya paket dokumentasi wedding bulan Februari.'],
          ['Bagus Hermawan', '081355500002', 'Corporate', 'Butuh live streaming untuk rapat umum pemegang saham.']] as [$n, $wa, $v, $msg]) {
    $q('INSERT INTO leads_web (full_name, whatsapp, vendor, message) VALUES (?, ?, ?, ?)', [$n, $wa, $v, $msg]);
}

// ---------- Inventaris ----------
foreach ([['Sony A7 III', 'Kamera', 3], ['DJI Mini 4 Pro', 'Drone', 1], ['ATEM Mini Pro', 'Live & Switcher', 1],
          ['Tripod Video', 'Lainnya', 4], ['HDMI 10 Meter', 'Kabel', 6]] as [$n, $k, $qty]) {
    $id = (int)$q('INSERT INTO inventory_items (name, category, qty) VALUES (?, ?, ?) RETURNING id', [$n, $k, $qty])->fetchColumn();
    inv_sync_units($id);
}

$pdo->commit();
echo "Data dummy terisi: ", $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn(), " akun, ",
     $pdo->query('SELECT COUNT(*) FROM transactions')->fetchColumn(), " transaksi, ",
     $pdo->query('SELECT COUNT(*) FROM kas')->fetchColumn(), " catatan kas.\n";
