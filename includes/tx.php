<?php
/**
 * Logika transaksi: baca lengkap, simpan + hitung ulang, buat nomor invoice.
 * Dipakai oleh api/transactions.php, api/customers.php, api/summary.php.
 */
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/calc.php';
require_once __DIR__ . '/karyawan.php';
require_once __DIR__ . '/notif.php';

const TX_PREP    = ['Belum dimulai', 'Persiapan', 'Siap'];
const TX_TERMIN  = ['Belum DP', 'Termin Berjalan', 'Lunas'];
const TX_STATUS  = ['Draft', 'Confirmed', 'Selesai', 'Batal'];
const TX_TIERS   = ['normal', 'd30', 'd50', 'd70'];   // d70 = tarif lama, tetap sah untuk transaksi lama
const TX_RENTAL_TIERS = ['j8', 'j12', 'j24', 'rd'];   // alat Rekanan Rental: harga 8 / 12 / 24 jam, rd = diskon rekanan

/** Harga per unit alat rekanan untuk tarif j8/j12/j24/rd (rd = diskon rekanan dari harga 24 jam) */
function rental_tier_price(array $a, string $tier): int
{
    $h24 = $a['harga_24'] === null ? 0 : (int)$a['harga_24'];
    return match ($tier) {
        'j8'  => $a['harga_8'] === null ? 0 : (int)$a['harga_8'],
        'j12' => $a['harga_12'] === null ? 0 : (int)$a['harga_12'],
        'rd'  => $a['diskon'] ? (int)round($h24 * (100 - (int)$a['diskon']) / 100) : $h24,
        default => $h24,
    };
}

/** Plotting Kamera Live Cam: pilihan denah venue & tipe kamera (sama dengan assets/js/plot-kamera.js) */
const TX_PLOT_VENUES = ['konser'];
const TX_PLOT_TIPE = ['Main / Wide', 'Close Up', 'Handheld', 'Stage Cam', 'Jib / Crane', 'PTZ', 'Gimbal', 'Drone'];

/**
 * Validasi plotting kamera dari klien → array siap disimpan (JSONB), atau null bila tidak ada kamera.
 * Koordinat dalam satuan denah (viewBox 1000 × 640), arah 0–359° (0 = menghadap ke atas / panggung).
 */
function tx_plot(mixed $in): ?array
{
    if (!is_array($in)) return null;
    $cams = [];
    foreach (array_slice((array)($in['cams'] ?? []), 0, 40) as $c) {
        if (!is_array($c)) continue;
        $num = fn($v, float $max) => max(0.0, min($max, round((float)(is_numeric($v) ? $v : 0), 1)));
        $cams[] = [
            'x'     => $num($c['x'] ?? 0, 1000),
            'y'     => $num($c['y'] ?? 0, 640),
            'rot'   => ((int)(is_numeric($c['rot'] ?? null) ? $c['rot'] : 0) % 360 + 360) % 360,
            'label' => v_str($c['label'] ?? null, 30) ?? ('CAM ' . (count($cams) + 1)),
            'tipe'  => v_enum($c['tipe'] ?? null, TX_PLOT_TIPE, TX_PLOT_TIPE[0]),
            'crew'  => v_str($c['crew'] ?? null, 150),
            'note'  => v_str($c['note'] ?? null, 120),
            // Panggung/riser kamera (model operator): default mati — operator & tripod langsung di lantai
            'riser' => in_array($c['riser'] ?? false, [true, 1, '1', 'true'], true),
        ];
    }
    if (!$cams) return null;
    return ['venue' => v_enum($in['venue'] ?? null, TX_PLOT_VENUES, 'konser'), 'cams' => $cams];
}

/** Kunci snapshot harga baris alat: alat rekanan (id / rekanan+nama), alat Omah Visual (id / nama) */
function tx_eq_snapkey(?int $eqId, ?int $rentalId, ?string $rekanan, ?string $name): string
{
    if ($rentalId) return 'r:' . $rentalId;
    if ($rekanan !== null && $rekanan !== '') return 'rn:' . mb_strtolower($rekanan) . '|' . mb_strtolower((string)$name);
    return $eqId ? (string)$eqId : 'n:' . mb_strtolower((string)$name);
}

/** Kolom ringkas untuk daftar / riwayat */
const TX_LIST_SQL = "SELECT t.id, t.invoice_no, t.event_name, t.event_date, t.location, t.revenue, t.dp,
        t.status, t.termin_status, t.payment_method, t.total_operational, t.net_profit, t.updated_at, t.created_at,
        NOT EXISTS (SELECT 1 FROM kas_buku kb WHERE kb.mulai_at <= t.created_at) AS v1,
        c.code AS customer_code, c.name AS customer_name, c.vendor AS customer_vendor
    FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id";

function tx_list_row(array $r): array
{
    $rev = (int)$r['revenue']; $dp = (int)$r['dp'];
    return [
        'invoice_no'     => $r['invoice_no'],
        'event_name'     => $r['event_name'],
        'event_date'     => $r['event_date'],
        'location'       => $r['location'],
        'revenue'        => $rev,
        'dp'             => $dp,
        'sisa'           => max(0, $rev - $dp),
        'operational'    => (int)$r['total_operational'],
        'net_profit'     => (int)$r['net_profit'],
        'status'         => $r['status'],
        'termin_status'  => $r['termin_status'],
        'payment_method' => $r['payment_method'],
        'payment_label'  => payment_label($r['payment_method']),
        'updated_at'     => $r['updated_at'],
        'v1'             => (bool)$r['v1'],   // dibuat di sistem v.01 (sebelum tutup buku pertama)
        'customer_code'  => $r['customer_code'],
        'customer_name'  => $r['customer_name'],
        'customer_vendor'=> $r['customer_vendor'],
    ];
}

/** Ambil transaksi lengkap (dengan rincian) berdasarkan id. */
function tx_full(int $id): ?array
{
    $st = db()->prepare('SELECT t.*, c.code AS c_code, c.name AS c_name, c.vendor AS c_vendor,
            (SELECT COUNT(*) FROM transactions x WHERE x.customer_id = t.customer_id) AS c_orders
        FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id WHERE t.id = ?');
    $st->execute([$id]);
    $t = $st->fetch();
    if (!$t) return null;

    // Transport: gabungkan dengan daftar pos tetap
    $tr = array_fill_keys(array_keys(TRANSPORT_ITEMS), 0);
    $st = db()->prepare('SELECT item_key, amount FROM transaction_transport WHERE transaction_id = ?');
    $st->execute([$id]);
    foreach ($st as $r) if (isset($tr[$r['item_key']])) $tr[$r['item_key']] = (int)$r['amount'];

    // Crew tertaut akun: nama mengikuti nama akun SAAT INI (ganti nama akun tidak memutus tautan)
    $st = db()->prepare('SELECT COALESCE(u.name, tc.name) AS name, tc.role, tc.honor, tc.user_id,
               CASE WHEN u.role = \'admin\' THEN \'admin\' ELSE u.tipe END AS user_tipe
        FROM transaction_crew tc LEFT JOIN users u ON u.id = tc.user_id
        WHERE tc.transaction_id = ? ORDER BY tc.sort_order, tc.id');
    $st->execute([$id]);
    $crew = array_map(fn($r) => [
        'name' => $r['name'], 'role' => $r['role'], 'honor' => (int)$r['honor'],
        'user_id' => $r['user_id'] === null ? null : (int)$r['user_id'],
        'user_tipe' => $r['user_tipe'],
    ], $st->fetchAll());

    $st = db()->prepare('SELECT equipment_id, equipment_name, tier, unit_price, qty, days, total, rental_alat_id, rekanan
        FROM transaction_equipment WHERE transaction_id = ? ORDER BY sort_order, id');
    $st->execute([$id]);
    $eq = array_map(fn($r) => [
        'equipment_id'   => $r['equipment_id'] === null ? null : (int)$r['equipment_id'],
        'equipment_name' => $r['equipment_name'],
        'tier'           => $r['tier'],
        'unit_price'     => (int)$r['unit_price'],
        'qty'            => (int)$r['qty'],
        'days'           => (int)$r['days'],
        'total'          => (int)$r['total'],
        'rental_alat_id' => $r['rental_alat_id'] === null ? null : (int)$r['rental_alat_id'],
        'rekanan'        => $r['rekanan'],   // null = Omah Visual (Harga Alat)
    ], $st->fetchAll());

    // Alat inventaris milik sendiri (tanpa harga); nama mengikuti nama inventaris saat ini
    $st = db()->prepare('SELECT ti.item_id, COALESCE(i.name, ti.item_name) AS item_name, i.category, ti.qty
        FROM transaction_inventory ti LEFT JOIN inventory_items i ON i.id = ti.item_id
        WHERE ti.transaction_id = ? ORDER BY ti.sort_order, ti.id');
    $st->execute([$id]);
    $own = array_map(fn($r) => [
        'item_id'   => $r['item_id'] === null ? null : (int)$r['item_id'],
        'item_name' => $r['item_name'],
        'category'  => $r['category'],
        'qty'       => (int)$r['qty'],
    ], $st->fetchAll());

    $hm = fn($v) => $v === null ? null : substr($v, 0, 5); // TIME → "HH:MM"
    $rev = (int)$t['revenue']; $dp = (int)$t['dp'];

    return [
        'invoice_no'   => $t['invoice_no'],
        'customer_id'  => $t['customer_id'] === null ? null : (int)$t['customer_id'],
        'customer'     => $t['customer_id'] === null ? null : [
            'code' => $t['c_code'], 'name' => $t['c_name'], 'vendor' => $t['c_vendor'], 'total_order' => (int)$t['c_orders'],
        ],
        'whatsapp'          => $t['whatsapp'],
        'event_name'        => $t['event_name'],
        'event_date'        => $t['event_date'],
        'location'          => $t['location'],
        'pic'               => $t['pic'],
        'standby_time'      => $hm($t['standby_time']),
        'shareloc'          => $t['shareloc'],
        'event_lat'         => $t['event_lat'] === null ? null : (float)$t['event_lat'],
        'event_lng'         => $t['event_lng'] === null ? null : (float)$t['event_lng'],
        'load_in_time'      => $hm($t['load_in_time']),
        'ready_time'        => $hm($t['ready_time']),
        'running_time'      => $hm($t['running_time']),
        'load_out_time'     => $hm($t['load_out_time']),
        'prep_status'       => $t['prep_status'],
        'tech_notes'        => $t['tech_notes'],
        'documentation_url' => $t['documentation_url'],
        'dress_code'        => $t['dress_code'],
        'plot_kamera'       => isset($t['plot_kamera']) && $t['plot_kamera'] !== null ? json_decode((string)$t['plot_kamera'], true) : null,
        'revenue'           => $rev,
        'dp'                => $dp,
        'payment_method'    => $t['payment_method'],
        'payment_label'     => payment_label($t['payment_method']),
        'termin_status'     => $t['termin_status'],
        'status'            => $t['status'],
        'transport'         => $tr,
        'crew'              => $crew,
        'equipment'         => $eq,
        'inventory'         => $own,
        'totals' => [
            'transport'   => (int)$t['total_transport'],
            'crew'        => (int)$t['total_crew'],
            'equipment'   => (int)$t['total_equipment'],
            'operational' => (int)$t['total_operational'],
            'net_profit'  => (int)$t['net_profit'],
            'sisa'        => max(0, $rev - $dp),
        ],
        'created_at' => $t['created_at'],
        'updated_at' => $t['updated_at'],
    ];
}

function tx_id_by_invoice(string $inv): ?int
{
    $st = db()->prepare('SELECT id FROM transactions WHERE invoice_no = ?');
    $st->execute([$inv]);
    $id = $st->fetchColumn();
    return $id === false ? null : (int)$id;
}

/* ---------- Validasi kecil ---------- */
function v_str(mixed $v, int $max): ?string
{
    $s = trim((string)($v ?? ''));
    return $s === '' ? null : mb_substr($s, 0, $max);
}
function v_enum(mixed $v, array $allowed, ?string $default): ?string
{
    return in_array($v, $allowed, true) ? $v : $default;
}
function v_time(mixed $v): ?string
{
    return is_string($v) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $v) ? $v . ':00' : null;
}
function v_date(mixed $v): ?string
{
    if (!is_string($v) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m)) return null;
    return checkdate((int)$m[2], (int)$m[3], (int)$m[1]) ? $v : null;
}
/** Angka koordinat dari JSON (angka / teks angka) → float terbatas, selain itu null */
function num_or_null_tx(mixed $v): ?float
{
    if (is_string($v)) $v = trim($v);
    if (!is_int($v) && !is_float($v) && !(is_string($v) && is_numeric($v))) return null;
    $f = round((float)$v, 7);
    return is_finite($f) ? $f : null;
}
function v_int(mixed $v, int $min, int $max, int $default): int
{
    if ($v === null || $v === '') return $default;
    $n = (int)$v;
    return max($min, min($max, $n));
}

/**
 * Simpan seluruh isi form transaksi. Semua total DIHITUNG ULANG di sini
 * (angka total dari client diabaikan). Satu DB transaction.
 */
function tx_save(int $id, array $in): array
{
    $pdo = db();

    // Customer harus ada (atau kosong)
    $customerId = null;
    if (!empty($in['customer_id'])) {
        $st = $pdo->prepare('SELECT id FROM customers WHERE id = ?');
        $st->execute([(int)$in['customer_id']]);
        $customerId = $st->fetchColumn() ?: null;
        if ($customerId === null) json_error('Customer tidak ditemukan.', 422);
    }

    // 4. Transport
    $transport = [];
    $totalTransport = 0;
    foreach (TRANSPORT_ITEMS as $key => $label) {
        $amt = to_rupiah($in['transport'][$key] ?? 0);
        $transport[$key] = $amt;
        $totalTransport += $amt;
    }

    // 5. Crew (baris kosong tidak disimpan). Tautan ke akun lewat user_id (dipilih dari combobox):
    //    - user_id akun crew yang valid → ditautkan, nama disamakan dengan nama akun;
    //    - tanpa user_id → nama yang sama persis (dinormalisasi) dengan SATU akun aktif tetap ditautkan,
    //      tautan lama untuk nama yang sama dipertahankan; selain itu crew "Tanpa akun" (user_id NULL).
    $accounts = [];
    foreach ($pdo->query("SELECT id, name FROM users WHERE " . SQL_BISA_CREW) as $r) $accounts[(int)$r['id']] = $r['name'];
    $byName = karyawan_name_map();
    $st = $pdo->prepare('SELECT name, user_id FROM transaction_crew WHERE transaction_id = ? AND user_id IS NOT NULL');
    $st->execute([$id]);
    foreach ($st as $r) $byName[name_key($r['name'])] ??= (int)$r['user_id'];
    $crew = [];
    $totalCrew = 0;
    foreach (array_slice((array)($in['crew'] ?? []), 0, 100) as $row) {
        $name = v_str($row['name'] ?? null, 150);
        $role = v_str($row['role'] ?? null, 100);
        $honor = to_rupiah($row['honor'] ?? 0);
        $uid = isset($row['user_id']) && is_numeric($row['user_id']) ? (int)$row['user_id'] : null;
        if ($uid !== null && !isset($accounts[$uid])) $uid = null;
        if ($uid === null && $name !== null && !array_key_exists('user_id', $row)) $uid = $byName[name_key($name)] ?? null;
        if ($uid !== null) $name = mb_substr((string)$accounts[$uid], 0, 150);
        if ($name === null && $role === null && $honor === 0) continue;
        $crew[] = [$name, $role, $honor, $uid];
        $totalCrew += $honor;
    }

    // Koordinat lokasi event (opsional; dipakai absen intern di venue): keduanya kosong atau keduanya valid
    $evLat = num_or_null_tx($in['event_lat'] ?? null);
    $evLng = num_or_null_tx($in['event_lng'] ?? null);
    if ($evLat === null || $evLng === null || $evLat < -90 || $evLat > 90 || $evLng < -180 || $evLng > 180
        || ($evLat == 0.0 && $evLng == 0.0)) {
        $evLat = $evLng = null;
    }
    if (!array_key_exists('event_lat', $in) && !array_key_exists('event_lng', $in)) {   // klien lama: titik tidak diubah
        $st = $pdo->prepare('SELECT event_lat, event_lng FROM transactions WHERE id = ?');
        $st->execute([$id]);
        [$evLat, $evLng] = array_map(fn($v) => $v === null ? null : (float)$v, array_values($st->fetch() ?: [null, null]));
    }

    // 6. Sewa alat — harga per unit:
    //    alat & tarif sama dengan yang tersimpan → pakai snapshot lama,
    //    selain itu → ambil dari harga alat saat ini.
    //    Baris tanpa equipment_id (alatnya sudah dihapus dari Harga Alat) → snapshot per nama + tarif.
    //    Alat Rekanan Rental (rental_alat_id / rekanan) → harga dari Pengaturan › Rekanan Rental, snapshot sama.
    $snap = [];
    $st = $pdo->prepare('SELECT equipment_id, equipment_name, tier, unit_price, rental_alat_id, rekanan FROM transaction_equipment WHERE transaction_id = ?');
    $st->execute([$id]);
    foreach ($st as $r) {
        $k = tx_eq_snapkey($r['equipment_id'] === null ? null : (int)$r['equipment_id'],
            $r['rental_alat_id'] === null ? null : (int)$r['rental_alat_id'], $r['rekanan'], $r['equipment_name']);
        $snap[$k . '|' . $r['tier']] = (int)$r['unit_price'];
    }
    $rental = [];
    foreach ($pdo->query('SELECT a.id, a.nama, a.harga_8, a.harga_12, a.harga_24, r.nama AS rekanan, r.diskon
                          FROM rental_alat a JOIN rental_rekanan r ON r.id = a.rekanan_id') as $r) $rental[(int)$r['id']] = $r;

    $prices = [];
    foreach ($pdo->query('SELECT id, name, price_normal FROM equipment') as $r) {
        $prices[(int)$r['id']] = ['name' => $r['name'], 'price' => $r['price_normal'] === null ? null : (int)$r['price_normal']];
    }

    $equipment = [];
    $totalEquipment = 0;
    foreach (array_slice((array)($in['equipment'] ?? []), 0, 200) as $row) {
        $qty  = v_int($row['qty'] ?? 1, 0, 9999, 1);
        $days = v_int($row['days'] ?? 1, 0, 999, 1);
        $rentalId = isset($row['rental_alat_id']) && isset($rental[(int)$row['rental_alat_id']]) ? (int)$row['rental_alat_id'] : null;
        $rekanan = $rentalId ? $rental[$rentalId]['rekanan'] : v_str($row['rekanan'] ?? null, 80);
        if ($rekanan !== null) {
            // Alat Rekanan Rental (alat yang sudah dihapus dari rekanan → snapshot rekanan + nama)
            $eqId = null;
            $name = $rentalId ? $rental[$rentalId]['nama'] : v_str($row['equipment_name'] ?? null, 150);
            if ($name === null) continue;
            $tier = v_enum($row['tier'] ?? 'j24', TX_RENTAL_TIERS, 'j24');
            $unit = $snap[tx_eq_snapkey(null, $rentalId, $rekanan, $name) . '|' . $tier]
                ?? ($rentalId ? rental_tier_price($rental[$rentalId], $tier) : 0);
        } else {
            $eqId = isset($row['equipment_id']) && isset($prices[(int)$row['equipment_id']]) ? (int)$row['equipment_id'] : null;
            $name = $eqId ? $prices[$eqId]['name'] : v_str($row['equipment_name'] ?? null, 150);
            if ($eqId === null && $name === null) continue;
            $tier = v_enum($row['tier'] ?? 'normal', TX_TIERS, 'normal');
            $unit = $eqId ? ($snap[$eqId . '|' . $tier] ?? tier_price($prices[$eqId]['price'], $tier))
                          : ($snap['n:' . mb_strtolower($name) . '|' . $tier] ?? 0);
        }
        $total = $unit * $qty * $days;
        $equipment[] = [$eqId, $name, $tier, $unit, $qty, $days, $total, $rentalId, $rekanan];
        $totalEquipment += $total;
    }

    // 7. Alat inventaris milik sendiri (tanpa harga). Klien lama tanpa kunci 'inventory' → tidak diubah.
    //    Baris tanpa item_id valid (barangnya sudah dihapus dari Inventaris) → snapshot nama dipertahankan.
    $ownItems = null;
    if (array_key_exists('inventory', $in)) {
        $invNames = [];
        foreach ($pdo->query('SELECT id, name FROM inventory_items') as $r) $invNames[(int)$r['id']] = $r['name'];
        $ownItems = [];
        foreach (array_slice((array)$in['inventory'], 0, 200) as $row) {
            $itemId = isset($row['item_id']) && isset($invNames[(int)$row['item_id']]) ? (int)$row['item_id'] : null;
            $name = $itemId ? $invNames[$itemId] : v_str($row['item_name'] ?? null, 150);
            if ($name === null) continue;
            $ownItems[] = [$itemId, $name, v_int($row['qty'] ?? 1, 1, 9999, 1)];
        }
    }

    // 3. Finance
    $revenue = to_rupiah($in['revenue'] ?? 0);
    $dp      = to_rupiah($in['dp'] ?? 0);
    $totalOps = $totalTransport + $totalCrew + $totalEquipment;
    $net = $revenue - $totalOps;

    $own = !$pdo->inTransaction();   // dipanggil di dalam transaksi lain (mis. uji) → ikut transaksi itu
    if ($own) $pdo->beginTransaction();
    try {
        $pdo->prepare('UPDATE transactions SET
                customer_id = ?, whatsapp = ?, event_name = ?, event_date = ?, location = ?, pic = ?,
                standby_time = ?, shareloc = ?, load_in_time = ?, event_lat = ?, event_lng = ?,
                tech_notes = ?, dress_code = ?,
                revenue = ?, dp = ?, payment_method = ?, termin_status = ?, status = ?,
                total_transport = ?, total_crew = ?, total_equipment = ?, total_operational = ?, net_profit = ?,
                updated_at = NOW()
            WHERE id = ?')->execute([
            $customerId,
            v_str($in['whatsapp'] ?? null, 30),
            v_str($in['event_name'] ?? null, 200),
            v_date($in['event_date'] ?? null),
            v_str($in['location'] ?? null, 255),
            v_str($in['pic'] ?? null, 150),
            v_time($in['standby_time'] ?? null),
            v_str($in['shareloc'] ?? null, 500),
            v_time($in['load_in_time'] ?? null),
            $evLat, $evLng,
            // Jam Ready Alat, Jam Running Event, Jam Loading Out, Status Persiapan & Dokumentasi sudah dihapus
            // dari form; kolomnya dibiarkan di database (tidak diubah saat menyimpan).
            v_str($in['tech_notes'] ?? null, 5000),
            v_str($in['dress_code'] ?? null, 150),
            $revenue, $dp,
            v_enum($in['payment_method'] ?? null, array_keys(payment_methods_flat()), null),
            v_enum($in['termin_status'] ?? null, TX_TERMIN, 'Belum DP'),
            v_enum($in['status'] ?? null, TX_STATUS, 'Draft'),
            $totalTransport, $totalCrew, $totalEquipment, $totalOps, $net,
            $id,
        ]);

        // Plotting Kamera Live Cam — klien lama tanpa kunci 'plot_kamera' → tidak diubah
        if (array_key_exists('plot_kamera', $in)) {
            $plot = tx_plot($in['plot_kamera']);
            $pdo->prepare('UPDATE transactions SET plot_kamera = CAST(? AS JSONB) WHERE id = ?')
                ->execute([$plot === null ? null : json_encode($plot, JSON_UNESCAPED_UNICODE), $id]);
        }

        // Akun crew yang sudah diplot sebelum disimpan → yang baru saja ditambahkan dapat notifikasi (includes/notif.php)
        $st = $pdo->prepare('SELECT DISTINCT user_id FROM transaction_crew WHERE transaction_id = ? AND user_id IS NOT NULL');
        $st->execute([$id]);
        $crewLama = array_flip(array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)));

        // Rincian: hapus lalu tulis ulang
        foreach (['transaction_transport', 'transaction_crew', 'transaction_equipment'] as $tbl) {
            $pdo->prepare("DELETE FROM $tbl WHERE transaction_id = ?")->execute([$id]);
        }

        $ins = $pdo->prepare('INSERT INTO transaction_transport (transaction_id, item_key, label, amount) VALUES (?, ?, ?, ?)');
        foreach ($transport as $key => $amt) $ins->execute([$id, $key, TRANSPORT_ITEMS[$key], $amt]);

        $ins = $pdo->prepare('INSERT INTO transaction_crew (transaction_id, name, role, honor, user_id, sort_order) VALUES (?, ?, ?, ?, ?, ?)');
        foreach ($crew as $i => $c) $ins->execute([$id, $c[0], $c[1], $c[2], $c[3], $i]);

        $crewBaru = [];
        foreach ($crew as $c) if ($c[3] !== null && !isset($crewLama[$c[3]])) $crewBaru[$c[3]] ??= $c[1];
        notif_plot($pdo, $id, $crewBaru);

        $ins = $pdo->prepare('INSERT INTO transaction_equipment
            (transaction_id, equipment_id, equipment_name, tier, unit_price, qty, days, total, rental_alat_id, rekanan, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($equipment as $i => $q) $ins->execute([$id, ...$q, $i]);

        if ($ownItems !== null) {
            $pdo->prepare('DELETE FROM transaction_inventory WHERE transaction_id = ?')->execute([$id]);
            $ins = $pdo->prepare('INSERT INTO transaction_inventory (transaction_id, item_id, item_name, qty, sort_order) VALUES (?, ?, ?, ?, ?)');
            foreach ($ownItems as $i => $o) $ins->execute([$id, ...$o, $i]);
        }

        if ($own) $pdo->commit();
    } catch (Throwable $e) {
        if ($own) $pdo->rollBack();
        throw $e;
    }

    return tx_full($id);
}

/** Buat transaksi baru dengan nomor INV-{tahun}-{4 digit} berikutnya (aman dari nomor dobel). */
function tx_create(?int $customerId = null, ?string $eventDate = null): array
{
    $eventDate = v_date($eventDate); // dari halaman Jadwal: tanggal event langsung terisi
    $pdo = db();
    $year = (int)date('Y');
    $prefix = "INV-$year-";

    // Kunci bernama: hanya satu request yang boleh membuat nomor dalam satu waktu
    $id = with_lock('mh_invoice_no', function () use ($pdo, $prefix, $customerId, $eventDate) {
        $st = $pdo->prepare("SELECT MAX(NULLIF(regexp_replace(substring(invoice_no from ?::int), '\\D', '', 'g'), '')::bigint)
                             FROM transactions WHERE invoice_no LIKE ?");
        $st->execute([strlen($prefix) + 1, $prefix . '%']);
        $next = (int)$st->fetchColumn() + 1;
        $invoice = $prefix . str_pad((string)$next, 4, '0', STR_PAD_LEFT);

        $st = $pdo->prepare('INSERT INTO transactions (invoice_no, customer_id, event_date) VALUES (?, ?, ?) RETURNING id');
        $st->execute([$invoice, $customerId, $eventDate]);
        return (int)$st->fetchColumn();
    });
    return tx_full($id);
}
