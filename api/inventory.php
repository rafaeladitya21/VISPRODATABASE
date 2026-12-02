<?php
/**
 * API Inventaris (wajib login + token CSRF untuk semua request selain GET)
 *   GET                      → daftar alat + hitungan + posisi + total
 *   GET    ?id=              → detail: alat, checkout aktif, servis terbuka, riwayat, daftar invoice
 *   POST   {name, category, qty, rent_price}               → tambah
 *   PUT    {id, qty?, name?, category?, rent_price?, note?} → ubah jumlah / data
 *   DELETE ?id= {pin}        → hapus, wajib kode sandi (ditolak bila masih ada unit dipakai di event)
 *   POST   ?action=checkout {item_id, invoice_no, qty}
 *          ?action=checkin  {checkout_id, condition: 'baik' | 'servis'}
 *          ?action=service  {item_id, reason?}        → lapor 1 unit rusak
 *          ?action=fixed    {item_id}                 → 1 unit selesai diperbaiki
 *          ?action=check    {item_id}                 → catat pengecekan
 *   GET    ?unit=KODE       → cari unit dari scan QR / kode label / nomor seri pabrik → detail alat + unit
 *   POST   ?action=unit_checkout {unit_id, invoice_no} · unit_checkin {unit_id, condition}
 *          ?action=unit_service {unit_id, reason?} · unit_fixed {unit_id} · unit_update {unit_id, serial_no, note}
 *          ?action=unit_delete {unit_id, pin} (Admin) → unit itu dihapus, jumlah alat −1
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pin.php';
require_once __DIR__ . '/../includes/inventory.php';

csrf_require();

$method = $_SERVER['REQUEST_METHOD'];
$uid = (int)$user['id'];

/** Detail lengkap satu alat (dipakai GET ?id= dan sebagai balasan setiap perubahan) */
function inv_detail(int $id): array
{
    $pdo = db();
    $item = inv_get($id);
    if (!$item) json_error('Alat tidak ditemukan.', 404);

    $st = $pdo->prepare('SELECT id, qty, reason, sent_at FROM inventory_service
                         WHERE item_id = ? AND fixed_at IS NULL ORDER BY sent_at, id');
    $st->execute([$id]);
    $service = array_map(fn($r) => ['id' => (int)$r['id'], 'qty' => (int)$r['qty'], 'reason' => $r['reason'], 'sent_at' => $r['sent_at']], $st->fetchAll());

    $st = $pdo->prepare('SELECT l.action, l.detail, l.created_at, u.name AS user_name
                         FROM inventory_logs l LEFT JOIN users u ON u.id = l.user_id
                         WHERE l.item_id = ? ORDER BY l.created_at DESC, l.id DESC LIMIT 100');
    $st->execute([$id]);
    $logs = $st->fetchAll();

    return [
        'ok'        => true,
        'item'      => $item,
        'checkouts' => inv_positions($id)[$id] ?? [],
        'service'   => $service,
        'units'     => inv_units($id),
        'logs'      => $logs,
        'invoices'  => inv_open_invoices(),
    ];
}

/** Invoice yang bisa menerima check-out: Draft / Confirmed, event mendatang dulu */
function inv_open_invoices(): array
{
    return db()->query("SELECT t.invoice_no, t.event_name, t.event_date, t.status, c.name AS customer_name
        FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id
        WHERE t.status IN ('Draft', 'Confirmed')
        ORDER BY (t.event_date IS NULL), (t.event_date < CURRENT_DATE), ABS(t.event_date - CURRENT_DATE), t.id DESC
        LIMIT 200")->fetchAll();
}

/** Balasan aksi per unit: detail alat pemilik unit + unit itu sendiri */
function inv_unit_detail(int $unitId): array
{
    $u = inv_unit_get($unitId);
    if (!$u) json_error('Unit tidak ditemukan.', 404);
    return inv_detail($u['item_id']) + ['unit' => $u];
}

/** Invoice tujuan check-out (wajib Draft / Confirmed) */
function inv_target_invoice(string $no): array
{
    $st = db()->prepare("SELECT id, invoice_no, event_name, status FROM transactions WHERE invoice_no = ?");
    $st->execute([$no]);
    $tx = $st->fetch();
    if (!$tx) json_error('Pilih invoice tujuan.', 422);
    if (!in_array($tx['status'], ['Draft', 'Confirmed'], true)) json_error('Invoice harus berstatus Draft atau Confirmed.', 422);
    return $tx;
}

/** Validasi data alat. $partial = hanya field yang dikirim (PUT). */
function inv_input(array $in, bool $partial): array
{
    $out = [];
    if (!$partial || array_key_exists('name', $in)) {
        $name = trim(preg_replace('/\s+/u', ' ', (string)($in['name'] ?? '')));
        if ($name === '') json_error('Nama alat wajib diisi.', 422);
        if (mb_strlen($name) > 120) json_error('Nama alat maksimal 120 karakter.', 422);
        $out['name'] = $name;
    }
    if (!$partial || array_key_exists('category', $in)) {
        $cat = trim(preg_replace('/\s+/u', ' ', (string)($in['category'] ?? '')));
        if ($cat === '') json_error('Kategori wajib diisi.', 422);
        if (mb_strlen($cat) > 50) json_error('Kategori maksimal 50 karakter.', 422);
        foreach (inv_categories() as $c) {   // ejaan kategori yang sudah ada dipakai ulang
            if (mb_strtolower($c) === mb_strtolower($cat)) { $cat = $c; break; }
        }
        $out['category'] = $cat;
    }
    if (!$partial || array_key_exists('qty', $in)) {
        $qty = filter_var($in['qty'] ?? null, FILTER_VALIDATE_INT);
        if ($qty === false || $qty < 1 || $qty > 9999) json_error('Jumlah unit minimal 1.', 422);
        $out['qty'] = $qty;
    }
    if (!$partial || array_key_exists('rent_price', $in)) {
        $raw = $in['rent_price'] ?? null;
        $out['rent_price'] = ($raw === null || $raw === '' || to_rupiah($raw) === 0) ? null : to_rupiah($raw);
    }
    if (array_key_exists('note', $in)) {
        $note = trim((string)$in['note']);
        $out['note'] = $note === '' ? null : mb_substr($note, 0, 255);
    }
    // Penyusutan: dikirim bersamaan dari form "Nilai & Penyusutan"
    if (array_key_exists('harga_beli', $in)) {
        $harga = to_rupiah($in['harga_beli'] ?? 0);
        $tgl = trim((string)($in['tanggal_beli'] ?? ''));
        if ($harga === 0 && $tgl === '') {
            $out['harga_beli'] = null; $out['tanggal_beli'] = null;   // dikosongkan
        } else {
            if ($harga <= 0) json_error('Harga beli harus lebih dari Rp 0.', 422);
            $dt = DateTime::createFromFormat('!Y-m-d', $tgl);
            if (!$dt || $dt->format('Y-m-d') !== $tgl) json_error('Tanggal beli wajib diisi.', 422);
            if ($tgl > date('Y-m-d')) json_error('Tanggal beli tidak boleh di masa depan.', 422);
            if ($tgl < '1990-01-01') json_error('Tanggal beli tidak valid.', 422);
            $out['harga_beli'] = $harga; $out['tanggal_beli'] = $tgl;
        }
        $umur = filter_var($in['umur_bulan'] ?? 48, FILTER_VALIDATE_INT);
        if ($umur === false || $umur < 1 || $umur > 600) json_error('Umur pakai harus 1 bulan – 50 tahun.', 422);
        $out['umur_bulan'] = $umur;
        $sisa = to_rupiah($in['nilai_sisa'] ?? 0);
        if ($out['harga_beli'] !== null && $sisa >= $out['harga_beli']) json_error('Nilai sisa harus lebih kecil dari harga beli.', 422);
        $out['nilai_sisa'] = $out['harga_beli'] === null ? 0 : $sisa;
    }
    return $out;
}

function inv_name_taken(string $name, int $exceptId = 0): bool
{
    $st = db()->prepare('SELECT 1 FROM inventory_items WHERE LOWER(name) = LOWER(?) AND id <> ?'); // tidak peka huruf besar/kecil
    $st->execute([$name, $exceptId]);
    return (bool)$st->fetchColumn();
}

function inv_qty_word(int $n): string { return $n . ' unit'; }

try {
    $pdo = db();
    $action = (string)($_GET['action'] ?? '');

    /* ---------------- GET ---------------- */
    if ($method === 'GET') {
        if (isset($_GET['id'])) json_response(inv_detail((int)$_GET['id']));
        if (isset($_GET['invoices'])) json_response(['ok' => true, 'invoices' => inv_open_invoices()]);   // pilihan invoice mode scan check-out
        if (isset($_GET['unit'])) {   // hasil scan QR / barcode / ketik kode / nomor seri
            $u = inv_unit_find((string)$_GET['unit']);
            if (!$u) json_error('Kode "' . mb_substr(trim((string)$_GET['unit']), 0, 60) . '" tidak terdaftar di inventaris.', 404);
            json_response(inv_unit_detail($u['id']));
        }

        $rows = array_map('inv_row', $pdo->query(INV_ITEM_SQL . ' ORDER BY i.name')->fetchAll());
        $pos = inv_positions();
        foreach ($rows as &$r) $r['positions'] = $pos[$r['id']] ?? [];
        unset($r);
        json_response(['ok' => true, 'items' => $rows, 'totals' => inv_totals(), 'aset' => inv_aset($rows), 'categories' => inv_categories()]);
    }

    /* ---------------- Tambah ---------------- */
    if ($method === 'POST' && $action === '') {
        $d = inv_input(read_json(), false);
        if (inv_name_taken($d['name'])) json_error('Alat dengan nama ini sudah ada.', 422);
        $pdo->prepare('INSERT INTO inventory_items (name, category, qty, rent_price, last_checked_at) VALUES (?, ?, ?, ?, NOW())')
            ->execute([$d['name'], $d['category'], $d['qty'], $d['rent_price']]);
        $id = (int)$pdo->lastInsertId();
        inv_sync_units($id);
        inv_log($id, $d['name'], 'create', 'Ditambahkan · ' . inv_qty_word($d['qty']) . ' · ' . $d['category'], $uid);
        json_response(inv_detail($id), 201);
    }

    /* ---------------- Ubah ---------------- */
    if ($method === 'PUT') {
        $in = read_json();
        $id = (int)($in['id'] ?? 0);
        $d = inv_input($in, true);
        if ((isset($d['name']) || isset($d['category'])) && ($user['role'] ?? '') !== 'admin') {
            json_error('Hanya Admin yang boleh mengubah nama & kategori alat.', 403);
        }
        if (isset($d['name']) && mb_strlen($d['name']) > 100) json_error('Nama alat maksimal 100 karakter.', 422);
        $pdo->beginTransaction();
        $item = inv_get($id, true);
        if (!$item) { $pdo->rollBack(); json_error('Alat tidak ditemukan.', 404); }

        if (isset($d['name']) && inv_name_taken($d['name'], $id)) { $pdo->rollBack(); json_error('Nama alat sudah dipakai.', 422); }
        if (isset($d['qty'])) {
            $min = max(1, $item['used'] + $item['broken']);
            if ($d['qty'] < $min) {
                $pdo->rollBack();
                json_error("Jumlah unit tidak boleh kurang dari $min (dipakai {$item['used']}, servis/rusak {$item['broken']}).", 422);
            }
        }
        $changes = [];
        foreach ($d as $k => $v) if ($item[$k] !== $v) $changes[$k] = $v;
        if ($changes) {
            $set = implode(', ', array_map(fn($k) => "$k = ?", array_keys($changes)));   // kunci dari daftar tetap di inv_input
            $pdo->prepare("UPDATE inventory_items SET $set WHERE id = ?")->execute([...array_values($changes), $id]);
            $logName = $changes['name'] ?? $item['name'];
            if (isset($changes['qty'])) {
                inv_sync_units($id);
                inv_log($id, $logName, 'qty', "Jumlah unit {$item['qty']} → {$changes['qty']}", $uid);
            }
            $edit = [];
            if (isset($changes['name']))     $edit[] = "Nama: {$item['name']} → {$changes['name']}";
            if (isset($changes['category'])) $edit[] = "Kategori: {$item['category']} → {$changes['category']}";
            if ($edit) inv_log($id, $logName, 'edit', implode(' · ', $edit), $uid);
            $other = array_values(array_intersect_key(['rent_price' => 'harga sewa', 'note' => 'lokasi simpan', 'harga_beli' => 'harga beli',
                'tanggal_beli' => 'tanggal beli', 'umur_bulan' => 'umur pakai', 'nilai_sisa' => 'nilai sisa'], $changes));
            if ($other) inv_log($id, $logName, 'update', 'Data diubah: ' . implode(', ', $other), $uid);
        }
        $pdo->commit();
        json_response(inv_detail($id));
    }

    /* ---------------- Hapus ---------------- */
    if ($method === 'DELETE') {
        require_pin('delete_inventaris', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);   // wajib kode sandi hapus
        $id = (int)($_GET['id'] ?? 0);
        $pdo->beginTransaction();
        $item = inv_get($id, true);
        if (!$item) { $pdo->rollBack(); json_error('Alat tidak ditemukan.', 404); }
        if ($item['used'] > 0) {
            $pdo->rollBack();
            json_error("Alat ini masih dipakai di event ({$item['used']} unit). Check-in dulu sebelum dihapus.", 409);
        }
        // Riwayat alat ikut dihapus; penghapusan sendiri tetap tercatat (item_id NULL)
        $pdo->prepare('DELETE FROM inventory_logs WHERE item_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM inventory_items WHERE id = ?')->execute([$id]);   // checkout & servis ikut (CASCADE)
        inv_log(null, $item['name'], 'delete', 'Dihapus dari inventaris (' . inv_qty_word($item['qty']) . ', ' . $item['category'] . ')', $uid);
        $pdo->commit();
        json_response(['ok' => true]);
    }

    /* ---------------- Aksi ---------------- */
    if ($method === 'POST') {
        $in = read_json();

        if ($action === 'checkout') {
            $id = (int)($in['item_id'] ?? 0);
            $qty = filter_var($in['qty'] ?? null, FILTER_VALIDATE_INT);
            if ($qty === false || $qty < 1) json_error('Jumlah unit minimal 1.', 422);
            $st = $pdo->prepare("SELECT id, invoice_no, event_name, status FROM transactions WHERE invoice_no = ?");
            $st->execute([(string)($in['invoice_no'] ?? '')]);
            $tx = $st->fetch();
            if (!$tx) json_error('Pilih invoice tujuan.', 422);
            if (!in_array($tx['status'], ['Draft', 'Confirmed'], true)) json_error('Invoice harus berstatus Draft atau Confirmed.', 422);

            $pdo->beginTransaction();
            $item = inv_get($id, true);
            if (!$item) { $pdo->rollBack(); json_error('Alat tidak ditemukan.', 404); }
            if ($qty > $item['available']) {
                $pdo->rollBack();
                json_error($item['available'] ? "Hanya {$item['available']} unit tersedia." : 'Tidak ada unit tersedia untuk di-check-out.', 409);
            }
            $pdo->prepare('INSERT INTO inventory_checkouts (item_id, transaction_id, qty) VALUES (?, ?, ?)')
                ->execute([$id, (int)$tx['id'], $qty]);
            inv_log($id, $item['name'], 'checkout', 'Check-out ' . inv_qty_word($qty) . ' ke ' . $tx['invoice_no'] . ($tx['event_name'] ? ' · ' . $tx['event_name'] : ''), $uid);
            $pdo->commit();
            json_response(inv_detail($id));
        }

        if ($action === 'checkin') {
            $cid = (int)($in['checkout_id'] ?? 0);
            $cond = ($in['condition'] ?? '') === 'servis' ? 'servis' : 'baik';
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT co.id, co.item_id, co.qty, co.unit_id, t.invoice_no FROM inventory_checkouts co
                                 JOIN transactions t ON t.id = co.transaction_id
                                 WHERE co.id = ? AND co.checked_in_at IS NULL FOR UPDATE');
            $st->execute([$cid]);
            $co = $st->fetch();
            if (!$co) { $pdo->rollBack(); json_error('Check-out tidak ditemukan atau sudah di-check-in.', 404); }
            $item = inv_get((int)$co['item_id'], true);
            $pdo->prepare('UPDATE inventory_checkouts SET checked_in_at = NOW(), return_condition = ? WHERE id = ?')->execute([$cond, $cid]);
            $unit = $co['unit_id'] ? inv_unit_get((int)$co['unit_id']) : null;
            $detail = 'Check-in ' . ($unit ? 'unit ' . $unit['code'] : inv_qty_word((int)$co['qty'])) . ' dari ' . $co['invoice_no'];
            if ($cond === 'servis') {
                $pdo->prepare('INSERT INTO inventory_service (item_id, qty, reason, unit_id) VALUES (?, 1, ?, ?)')
                    ->execute([$co['item_id'], 'Kembali dari ' . $co['invoice_no'] . ', perlu servis', $unit ? $unit['id'] : null]);
                $detail .= ' · 1 unit perlu servis';
            } else {
                $detail .= ' · kondisi baik';
            }
            inv_log((int)$co['item_id'], $item['name'], 'checkin', $detail, $uid);
            $pdo->commit();
            json_response($unit ? inv_unit_detail($unit['id']) : inv_detail((int)$co['item_id']));
        }

        /* ---------- Aksi per unit (scan QR / daftar unit di panel detail) ---------- */
        if (str_starts_with($action, 'unit_')) {
            $unitId = (int)($in['unit_id'] ?? 0);
            if ($action === 'unit_checkout') $tx = inv_target_invoice((string)($in['invoice_no'] ?? ''));   // sebelum transaksi DB
            $pdo->beginTransaction();
            $unit = inv_unit_get($unitId, true);
            if (!$unit) { $pdo->rollBack(); json_error('Unit tidak ditemukan.', 404); }
            $item = inv_get($unit['item_id'], true);
            $code = $unit['code'];
            $fail = function (string $msg, int $status = 409) use ($pdo) { $pdo->rollBack(); json_error($msg, $status); };

            if ($action === 'unit_checkout') {
                if ($unit['status'] === 'dipakai') $fail("Unit $code sudah di-check-out ke {$unit['checkout']['invoice_no']}.");
                if ($unit['status'] === 'servis') $fail("Unit $code sedang diservis / rusak.");
                if ($item['available'] < 1) $fail('Tidak ada unit ' . $item['name'] . ' yang tersedia di gudang.');
                $pdo->prepare('INSERT INTO inventory_checkouts (item_id, transaction_id, qty, unit_id) VALUES (?, ?, 1, ?)')
                    ->execute([$item['id'], (int)$tx['id'], $unitId]);
                inv_log($item['id'], $item['name'], 'checkout', "Check-out unit $code ke {$tx['invoice_no']}" . ($tx['event_name'] ? ' · ' . $tx['event_name'] : ''), $uid);
            } elseif ($action === 'unit_checkin') {
                if ($unit['status'] !== 'dipakai') $fail("Unit $code tidak sedang di-check-out.");
                $cond = ($in['condition'] ?? '') === 'servis' ? 'servis' : 'baik';
                $inv = $unit['checkout']['invoice_no'];
                $pdo->prepare('UPDATE inventory_checkouts SET checked_in_at = NOW(), return_condition = ? WHERE id = ?')
                    ->execute([$cond, $unit['checkout']['id']]);
                if ($cond === 'servis') {
                    $pdo->prepare('INSERT INTO inventory_service (item_id, qty, reason, unit_id) VALUES (?, 1, ?, ?)')
                        ->execute([$item['id'], "Kembali dari $inv, perlu servis", $unitId]);
                }
                inv_log($item['id'], $item['name'], 'checkin', "Check-in unit $code dari $inv · " . ($cond === 'servis' ? 'perlu servis' : 'kondisi baik'), $uid);
            } elseif ($action === 'unit_service') {
                if ($unit['status'] !== 'gudang') $fail("Unit $code harus di gudang (check-in dulu) untuk dilaporkan rusak.");
                if ($item['available'] < 1) $fail('Tidak ada unit di gudang yang bisa dilaporkan rusak.');
                $reason = trim((string)($in['reason'] ?? ''));
                $pdo->prepare('INSERT INTO inventory_service (item_id, qty, reason, unit_id) VALUES (?, 1, ?, ?)')
                    ->execute([$item['id'], $reason === '' ? null : mb_substr($reason, 0, 255), $unitId]);
                inv_log($item['id'], $item['name'], 'service', "Unit $code dilaporkan rusak" . ($reason !== '' ? ': ' . mb_substr($reason, 0, 200) : ''), $uid);
            } elseif ($action === 'unit_fixed') {
                if ($unit['status'] !== 'servis') $fail("Unit $code tidak sedang diservis.");
                $pdo->prepare('UPDATE inventory_service SET fixed_at = NOW() WHERE id = ?')->execute([$unit['service']['id']]);
                inv_log($item['id'], $item['name'], 'fixed', "Unit $code selesai diperbaiki", $uid);
            } elseif ($action === 'unit_update') {
                $serial = trim(preg_replace('/\s+/u', ' ', (string)($in['serial_no'] ?? '')));
                $note = trim((string)($in['note'] ?? ''));
                if (mb_strlen($serial) > 80) $fail('Nomor seri maksimal 80 karakter.', 422);
                if ($serial !== '') {
                    $st = $pdo->prepare('SELECT u.code, i.name FROM inventory_units u JOIN inventory_items i ON i.id = u.item_id
                                         WHERE LOWER(u.serial_no) = LOWER(?) AND u.id <> ?');
                    $st->execute([$serial, $unitId]);
                    if ($dup = $st->fetch()) $fail("Nomor seri ini sudah dipakai unit {$dup['code']} ({$dup['name']}).", 422);
                }
                $serial = $serial === '' ? null : $serial;
                $note = $note === '' ? null : mb_substr($note, 0, 255);
                if ($serial !== $unit['serial_no'] || $note !== $unit['note']) {
                    $pdo->prepare('UPDATE inventory_units SET serial_no = ?, note = ? WHERE id = ?')->execute([$serial, $note, $unitId]);
                    $what = [];
                    if ($serial !== $unit['serial_no']) $what[] = 'nomor seri ' . ($serial ?? '(dikosongkan)');
                    if ($note !== $unit['note']) $what[] = 'catatan';
                    inv_log($item['id'], $item['name'], 'update', "Unit $code: " . implode(', ', $what), $uid);
                }
            } elseif ($action === 'unit_delete') {
                // Unit tertentu hilang / dijual / dibuang → hapus unit itu saja, jumlah alat berkurang 1
                if (($user['role'] ?? '') !== 'admin') $fail('Hanya Admin yang boleh menghapus unit.', 403);
                $pdo->rollBack();
                require_pin('delete_inventaris', DELETE_CUSTOMER_PIN_HASH, $in['pin'] ?? null);
                $pdo->beginTransaction();
                $unit = inv_unit_get($unitId, true);
                if (!$unit) $fail('Unit tidak ditemukan.', 404);
                $item = inv_get($unit['item_id'], true);
                if ($unit['status'] !== 'gudang') $fail("Unit $code masih " . ($unit['status'] === 'dipakai' ? 'dipakai di event' : 'diservis') . '. Selesaikan dulu sebelum dihapus.');
                if ($item['qty'] <= 1) $fail('Ini unit terakhir — hapus alatnya saja dari daftar inventaris.');
                if ($item['qty'] - 1 < $item['used'] + $item['broken']) $fail('Unit tidak bisa dihapus: sisa unit tidak cukup untuk yang sedang dipakai / diservis.');
                $pdo->prepare('DELETE FROM inventory_units WHERE id = ?')->execute([$unitId]);
                $pdo->prepare('UPDATE inventory_items SET qty = qty - 1, updated_at = NOW() WHERE id = ?')->execute([$item['id']]);
                inv_log($item['id'], $item['name'], 'qty', "Unit $code dihapus" . ($unit['serial_no'] ? " (SN {$unit['serial_no']})" : '') .
                    ' · jumlah unit ' . $item['qty'] . ' → ' . ($item['qty'] - 1), $uid);
                $pdo->commit();
                json_response(inv_detail($item['id']));
            } else {
                $fail('Aksi tidak dikenal.', 400);
            }
            $pdo->commit();
            json_response(inv_unit_detail($unitId));
        }

        $id = (int)($in['item_id'] ?? 0);
        $pdo->beginTransaction();
        $item = inv_get($id, true);
        if (!$item) { $pdo->rollBack(); json_error('Alat tidak ditemukan.', 404); }

        if ($action === 'service') {
            if ($item['available'] < 1) { $pdo->rollBack(); json_error('Tidak ada unit di gudang yang bisa dilaporkan rusak.', 409); }
            $reason = trim((string)($in['reason'] ?? ''));
            $pdo->prepare('INSERT INTO inventory_service (item_id, qty, reason) VALUES (?, 1, ?)')
                ->execute([$id, $reason === '' ? null : mb_substr($reason, 0, 255)]);
            inv_log($id, $item['name'], 'service', '1 unit dilaporkan rusak' . ($reason !== '' ? ': ' . mb_substr($reason, 0, 200) : ''), $uid);
        } elseif ($action === 'fixed') {
            $st = $pdo->prepare('SELECT id, qty FROM inventory_service WHERE item_id = ? AND fixed_at IS NULL ORDER BY sent_at, id LIMIT 1 FOR UPDATE');
            $st->execute([$id]);
            $sv = $st->fetch();
            if (!$sv) { $pdo->rollBack(); json_error('Tidak ada unit yang sedang diservis.', 409); }
            if ((int)$sv['qty'] > 1) {
                // Pecah: 1 unit selesai, sisanya tetap diservis
                $pdo->prepare('UPDATE inventory_service SET qty = qty - 1 WHERE id = ?')->execute([$sv['id']]);
                $pdo->prepare('INSERT INTO inventory_service (item_id, qty, reason, sent_at, fixed_at)
                               SELECT item_id, 1, reason, sent_at, NOW() FROM inventory_service WHERE id = ?')->execute([$sv['id']]);
            } else {
                $pdo->prepare('UPDATE inventory_service SET fixed_at = NOW() WHERE id = ?')->execute([$sv['id']]);
            }
            inv_log($id, $item['name'], 'fixed', '1 unit selesai diperbaiki', $uid);
        } elseif ($action === 'check') {
            $pdo->prepare('UPDATE inventory_items SET last_checked_at = NOW() WHERE id = ?')->execute([$id]);
            inv_log($id, $item['name'], 'check', 'Pengecekan dicatat · ' . $item['available'] . ' tersedia, ' . $item['used'] . ' dipakai, ' . $item['broken'] . ' servis/rusak', $uid);
        } else {
            $pdo->rollBack();
            json_error('Aksi tidak dikenal.', 400);
        }
        $pdo->commit();
        json_response(inv_detail($id));
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    if (db()->inTransaction()) db()->rollBack();
    error_log('[inventory] ' . $e->getMessage());
    if (is_unique_violation($e)) json_error('Alat dengan nama ini sudah ada.', 422);
    json_error('Gagal mengakses database.', 500);
}
