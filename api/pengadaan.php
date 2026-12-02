<?php
/**
 * API Pengadaan barang — Admin & karyawan (includes/pengadaan.php)
 *   GET                                  → {items, ringkasan?, me, opsi}. Admin: semua; karyawan: milik sendiri.
 *   POST {nama_barang, kategori, jumlah, satuan, harga_perkiraan?, link_referensi?, keperluan,
 *         prioritas, butuh_tanggal?, transaction_id?}                       → ajukan
 *   PUT  {id, …sama}                     → ubah isian (Admin: kapan saja sebelum diterima;
 *                                          pemohon: hanya miliknya & masih "diajukan")
 *   POST ?action=status {id, status, catatan?,
 *         dibeli:   harga_realisasi, tanggal_beli, toko?, nota_url?
 *         diterima: inventaris = '' | 'baru' | <id item>}                    → pindah status (Admin)
 *        Pemohon hanya boleh status = 'dibatalkan' untuk pengajuannya yang masih "diajukan".
 *   DELETE ?id= {pin}                    → hapus permanen (Admin, wajib kode sandi)
 * Semua perubahan dicatat di log_aktivitas (objek 'pengadaan').
 */
declare(strict_types=1);
define('API_REQUEST', true);
define('MH_AREA', 'admin,karyawan');
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pin.php';
require_once __DIR__ . '/../includes/pengadaan.php';

$uid = (int)$user['id'];
$admin = user_area($user) === 'admin';

function pgd_respon(bool $admin, int $uid, array $extra = [], int $code = 200): never
{
    $out = ['ok' => true, 'items' => pgd_list($admin ? null : $uid), 'me' => ['id' => $uid, 'admin' => $admin]];
    if ($admin) $out['ringkasan'] = pgd_ringkasan();
    json_response($out + $extra, $code);
}

/** Pengajuan + cek hak akses ubah oleh pemohon */
function pgd_ambil(int $id, bool $admin, int $uid): array
{
    $p = pgd_get($id);
    if (!$p || (!$admin && $p['diajukan_oleh'] !== $uid)) json_error('Pengajuan tidak ditemukan.', 404);
    return $p;
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    $pdo = db();

    if ($method === 'GET') {
        $opsi = ['kategori' => PGD_KATEGORI, 'satuan' => PGD_SATUAN, 'prioritas' => PGD_PRIORITAS, 'status' => PGD_STATUS, 'alur' => PGD_ALUR];
        // Event mendatang (untuk "dipakai di event") & item inventaris (Admin: tujuan stok saat diterima)
        $opsi['events'] = array_map(fn($r) => ['id' => (int)$r['id'], 'label' => $r['invoice_no'] . ' · ' . ($r['event_name'] ?: '—') . ($r['event_date'] ? ' · ' . $r['event_date'] : '')],
            $pdo->query("SELECT id, invoice_no, event_name, event_date FROM transactions
                         WHERE status <> 'Batal' AND (event_date IS NULL OR event_date >= CURRENT_DATE - 30)
                         ORDER BY event_date NULLS LAST, id LIMIT 200")->fetchAll());
        if ($admin) {
            $opsi['inventaris'] = array_map(fn($r) => ['id' => (int)$r['id'], 'name' => $r['name'], 'category' => $r['category'], 'qty' => (int)$r['qty']],
                $pdo->query('SELECT id, name, category, qty FROM inventory_items ORDER BY name')->fetchAll());
        }
        pgd_respon($admin, $uid, ['opsi' => $opsi]);
    }

    $in = read_json();
    $action = (string)($_GET['action'] ?? '');

    if ($method === 'POST' && $action === '') {
        [$d, $err] = pgd_validasi($in);
        if ($err) json_error($err, 422);
        $st = $pdo->prepare('INSERT INTO pengadaan (nama_barang, kategori, jumlah, satuan, harga_perkiraan, link_referensi,
                                 keperluan, prioritas, butuh_tanggal, transaction_id, diajukan_oleh)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id');
        $st->execute([$d['nama_barang'], $d['kategori'], $d['jumlah'], $d['satuan'], $d['harga_perkiraan'], $d['link_referensi'],
                      $d['keperluan'], $d['prioritas'], $d['butuh_tanggal'], $d['transaction_id'], $uid]);
        $id = (int)$st->fetchColumn();
        log_activity($uid, 'ajukan_pengadaan', 'pengadaan', $id, $d);
        pgd_respon($admin, $uid, ['id' => $id], 201);
    }

    if ($method === 'PUT') {
        $p = pgd_ambil((int)($in['id'] ?? 0), $admin, $uid);
        if ($p['status'] === 'diterima') json_error('Pengajuan yang sudah diterima tidak bisa diubah.', 422);
        if (!$admin && $p['status'] !== 'diajukan') json_error('Pengajuan sudah diproses Admin, tidak bisa diubah lagi.', 422);
        [$d, $err] = pgd_validasi($in);
        if ($err) json_error($err, 422);
        $pdo->prepare('UPDATE pengadaan SET nama_barang = ?, kategori = ?, jumlah = ?, satuan = ?, harga_perkiraan = ?,
                           link_referensi = ?, keperluan = ?, prioritas = ?, butuh_tanggal = ?, transaction_id = ?,
                           updated_at = LOCALTIMESTAMP(0) WHERE id = ?')
            ->execute([$d['nama_barang'], $d['kategori'], $d['jumlah'], $d['satuan'], $d['harga_perkiraan'], $d['link_referensi'],
                       $d['keperluan'], $d['prioritas'], $d['butuh_tanggal'], $d['transaction_id'], $p['id']]);
        log_activity($uid, 'ubah_pengadaan', 'pengadaan', $p['id'], ['sebelum' => $p, 'sesudah' => $d]);
        pgd_respon($admin, $uid, ['id' => $p['id']]);
    }

    if ($method === 'POST' && $action === 'status') {
        $p = pgd_ambil((int)($in['id'] ?? 0), $admin, $uid);
        $ke = (string)($in['status'] ?? '');
        if (!isset(PGD_STATUS[$ke])) json_error('Status tidak dikenal.', 422);
        if (!$admin && !($ke === 'dibatalkan' && $p['status'] === 'diajukan')) json_error('Hanya Admin yang bisa memproses pengajuan.', 403);
        if (!pgd_boleh($p['status'], $ke)) {
            json_error('Tidak bisa mengubah status dari "' . PGD_STATUS[$p['status']] . '" ke "' . PGD_STATUS[$ke] . '".', 422);
        }
        $catatan = trim(str_replace("\r\n", "\n", (string)($in['catatan'] ?? '')));
        if (mb_strlen($catatan) > 2000) json_error('Catatan maksimal 2.000 karakter.', 422);
        if ($ke === 'ditolak' && $catatan === '') json_error('Tulis alasan penolakan supaya pemohon tahu.', 422);

        $set = ['status = ?', 'updated_at = LOCALTIMESTAMP(0)'];
        $val = [$ke];
        if ($catatan !== '') { $set[] = 'catatan_admin = ?'; $val[] = $catatan; }
        if (in_array($ke, ['disetujui', 'ditolak'], true)) {
            $set[] = 'diputuskan_oleh = ?'; $val[] = $uid;
            $set[] = 'diputuskan_at = LOCALTIMESTAMP(0)';
        }
        if ($ke === 'dibeli') {
            $harga = pgd_rupiah($in['harga_realisasi'] ?? null);
            if ($harga === false || $harga === null) json_error('Isi total harga pembelian.', 422);
            $tgl = trim((string)($in['tanggal_beli'] ?? ''));
            if (!pgd_tanggal_ok($tgl)) json_error('Tanggal beli tidak valid.', 422);
            $toko = trim((string)($in['toko'] ?? ''));
            if (mb_strlen($toko) > 150) json_error('Nama toko maksimal 150 karakter.', 422);
            $nota = pgd_link($in['nota_url'] ?? null);
            if ($nota === false) json_error('Link nota tidak dikenali. Tempel link Google Drive / foto notanya.', 422);
            array_push($set, 'harga_realisasi = ?', 'tanggal_beli = ?', 'toko = ?', 'nota_url = ?');
            array_push($val, $harga, $tgl, $toko ?: null, $nota ?: null);
            $p['harga_realisasi'] = $harga;
        }

        $mode = $ke === 'diterima' ? (string)($in['inventaris'] ?? '') : '';
        if ($mode !== '' && $mode !== 'baru' && !ctype_digit($mode)) json_error('Pilihan inventaris tidak valid.', 422);

        $pdo->beginTransaction();
        try {
            if ($ke === 'diterima') {
                $set[] = 'diterima_at = LOCALTIMESTAMP(0)';
                if ($mode !== '') {
                    $itemId = pgd_ke_inventaris($p, $mode === 'baru' ? 'baru' : (int)$mode);
                    $set[] = 'inventory_item_id = ?'; $val[] = $itemId;
                }
            }
            $val[] = $p['id'];
            $pdo->prepare('UPDATE pengadaan SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($val);
            log_activity($uid, 'status_pengadaan', 'pengadaan', $p['id'], ['dari' => $p['status'], 'ke' => $ke] + array_diff_key($in, ['id' => 1]));
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            if ($e instanceof InvalidArgumentException) json_error($e->getMessage(), 422);
            throw $e;
        }
        pgd_respon($admin, $uid, ['id' => $p['id']]);
    }

    if ($method === 'DELETE') {
        if (!$admin) json_error('Akses ditolak.', 403);
        require_pin('delete_pengadaan', DELETE_CUSTOMER_PIN_HASH, $in['pin'] ?? null);
        $p = pgd_ambil((int)($_GET['id'] ?? 0), true, $uid);
        $pdo->prepare('DELETE FROM pengadaan WHERE id = ?')->execute([$p['id']]);
        log_activity($uid, 'hapus_pengadaan', 'pengadaan', $p['id'], $p);
        pgd_respon(true, $uid);
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[pengadaan] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
