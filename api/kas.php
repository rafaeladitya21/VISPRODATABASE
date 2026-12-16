<?php
/**
 * API Laporan Keuangan (buku kas) — hanya Admin.
 *   GET ?tahun=2026&buku=N → { items (urut terlama dulu), saldo_awal (sebelum 1 Jan), tahun_list, buku, buku_list, stamp }
 *                    buku kosong = buku aktif (terbaru). Tiap buku mulai Rp 0 — lihat KAS_SEMUA_SQL.
 *   GET ?stamp=1     → { stamp } penanda perubahan (dicek berkala oleh halaman)
 *   POST {jenis, tanggal, kategori, nominal, keterangan, no_invoice?, link_nota?, project_id? | project_baru?} → { item }
 *   POST ?aksi=project {id | ids[], project_id | project_baru} → pindahkan catatan manual ke folder (0 / kosong = tanpa project)
 *   POST ?aksi=kategori {ids[], kategori} → kategori pengeluaran (KAS_KATEGORI_PROJECT); uang masuk dilewati
 *   POST ?aksi=folder {nama} → folder (project) baru kosong · ?aksi=folder_ubah {id, nama} → ganti nama
 *   POST ?aksi=folder_hapus {id} → hapus folder; catatannya pindah ke "Tanpa project" (tidak ikut terhapus)
 *   PUT  {id, …sama dengan POST}                                                → { item }
 *   DELETE ?id= {pin} → soft delete, wajib kode sandi (dihapus_at); tidak pernah DELETE permanen
 *   POST ?aksi=tutup_buku {pin} → KHUSUS SUPER ADMIN (dari Pengaturan › Buku Kas, tanpa kunci Laporan):
 *                    buku baru mulai Rp 0 sekarang; catatan lama tetap ada di buku lama (arsip)
 *   Buku arsip (buku ≠ aktif) hanya bisa dibuka Super Admin.
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pin.php';
require_once __DIR__ . '/../includes/kas.php';
require_once __DIR__ . '/../includes/laporan-lock.php';

$method = $_SERVER['REQUEST_METHOD'];
$uid = (int)$user['id'];

// Tutup buku: dari Pengaturan (bukan halaman Laporan) → tidak lewat kunci Laporan, tapi wajib Super Admin + kode sandi
if ($method === 'POST' && ($_GET['aksi'] ?? '') === 'tutup_buku') {
    if (!is_super_admin($user)) json_error('Hanya Super Admin yang bisa tutup buku.', 403);
    require_pin('tutup_buku', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);   // tutup buku tetap pakai kode sandi
    try {
        $last = db()->query('SELECT MAX(mulai_at) > LOCALTIMESTAMP - interval \'1 minute\' FROM kas_buku')->fetchColumn();
        if ($last) json_error('Buku baru baru saja dibuat. Tunggu sebentar sebelum tutup buku lagi.', 409);
        db()->prepare('INSERT INTO kas_buku (dibuat_oleh) VALUES (?)')->execute([$uid]);
        json_response(['ok' => true, 'buku_list' => kas_buku_list()], 201);
    } catch (PDOException $e) {
        error_log('[kas] tutup buku: ' . $e->getMessage());
        json_error('Gagal mengakses database.', 500);
    }
}

laporan_require_unlock();

try {
    if ($method === 'GET' && !empty($_GET['stamp'])) {
        json_response(['ok' => true, 'stamp' => kas_stamp()]);
    }

    if ($method === 'GET') {
        $tahun = (int)($_GET['tahun'] ?? date('Y'));
        if ($tahun < 2000 || $tahun > 2100) json_error('Tahun tidak valid.');
        $awal = sprintf('%04d-01-01', $tahun);
        $akhir = sprintf('%04d-01-01', $tahun + 1);
        if (!empty($_GET['semua'])) { $awal = '2000-01-01'; $akhir = '2101-01-01'; }   // semua tahun (tabel Transaksi mode kas)

        $stamp = kas_stamp();
        $aktif = kas_buku_aktif();
        $buku = (int)($_GET['buku'] ?? 0);
        if ($buku < 1 || $buku > $aktif || !is_super_admin($user)) $buku = $aktif;   // arsip: khusus Super Admin

        // Catatan manual + baris otomatis dari Transaksi (lihat KAS_SEMUA_SQL), hanya buku ini
        $st = db()->prepare('SELECT * FROM ' . KAS_SEMUA_SQL . ' WHERE buku = ? AND tanggal >= ? AND tanggal < ?
                             ORDER BY tanggal, dicatat_at, sumber, id');
        $st->execute([$buku, $awal, $akhir]);
        $items = kas_attach_customer(array_map('kas_row', $st->fetchAll()));

        $st = db()->prepare("SELECT COALESCE(SUM(CASE WHEN jenis = 'masuk' THEN nominal ELSE -nominal END), 0)
                             FROM " . KAS_SEMUA_SQL . " WHERE buku = ? AND tanggal < ?");
        $st->execute([$buku, $awal]);
        $saldoAwal = (int)$st->fetchColumn();

        $st = db()->prepare('SELECT DISTINCT EXTRACT(YEAR FROM tanggal)::int AS y FROM ' . KAS_SEMUA_SQL . ' WHERE buku = ? ORDER BY y');
        $st->execute([$buku]);
        $years = $st->fetchAll(PDO::FETCH_COLUMN);

        // Total per hari seluruh buku ini: [tanggal, masuk, keluar, jml catatan masuk, jml catatan keluar] — kartu atas membandingkan periode lintas tahun
        $st = db()->prepare("SELECT tanggal::text AS t, SUM(CASE WHEN jenis = 'masuk' THEN nominal ELSE 0 END) AS m,
                                    SUM(CASE WHEN jenis = 'keluar' THEN nominal ELSE 0 END) AS k,
                                    COUNT(*) FILTER (WHERE jenis = 'masuk') AS nm, COUNT(*) FILTER (WHERE jenis = 'keluar') AS nk
                             FROM " . KAS_SEMUA_SQL . " WHERE buku = ? GROUP BY tanggal ORDER BY tanggal");
        $st->execute([$buku]);
        $harian = array_map(fn($r) => [$r['t'], (int)$r['m'], (int)$r['k'], (int)$r['nm'], (int)$r['nk']], $st->fetchAll());

        json_response(['ok' => true, 'tahun' => $tahun, 'items' => $items, 'saldo_awal' => $saldoAwal, 'harian' => $harian,
                       'tahun_list' => array_map('intval', $years), 'stamp' => $stamp,
                       'buku' => $buku, 'buku_list' => kas_buku_list(),
                       'biaya_tetap' => bt_list(), 'projects' => kas_project_list(), 'kategori_project' => KAS_KATEGORI_PROJECT]);
    }

    // Keluar Masuk: folder project — buat, ganti nama, hapus (catatan di dalamnya pindah ke "Tanpa project")
    if ($method === 'POST' && in_array($_GET['aksi'] ?? '', ['folder', 'folder_ubah', 'folder_hapus'], true)) {
        $in = read_json();
        $aksi = $_GET['aksi'];
        $id = (int)($in['id'] ?? 0);
        if ($aksi === 'folder') {
            $id = (int)kas_project_input(['project_baru' => kas_project_nama($in['nama'] ?? '')], $uid);
        } elseif ($aksi === 'folder_ubah') {
            $nama = kas_project_nama($in['nama'] ?? '');
            $st = db()->prepare('SELECT id FROM kas_project WHERE nama = ? AND id <> ?');
            $st->execute([$nama, $id]);
            if ($st->fetchColumn()) json_error('Nama folder itu sudah dipakai.', 409);
            $st = db()->prepare('UPDATE kas_project SET nama = ? WHERE id = ?');
            $st->execute([$nama, $id]);
            if (!$st->rowCount()) json_error('Folder tidak ditemukan — mungkin sudah dihapus.', 404);
        } else {
            // FK ON DELETE SET NULL mengubah baris kas → trigger kas_audit butuh user (kas_as_user)
            $n = kas_as_user($uid, function (PDO $pdo) use ($id) {
                $st = $pdo->prepare('DELETE FROM kas_project WHERE id = ?');
                $st->execute([$id]);
                return $st->rowCount();
            });
            if (!$n) json_error('Folder tidak ditemukan — mungkin sudah dihapus.', 404);
        }
        json_response(['ok' => true, 'id' => $id, 'projects' => kas_project_list()]);
    }

    // Keluar Masuk per Project: ubah kategori pengeluaran banyak sekaligus (centang di isi folder → "Ubah kategori")
    if ($method === "POST" && ($_GET["aksi"] ?? "") === "kategori") {
        $in = read_json();
        $ids = array_values(array_unique(array_filter(array_map("intval", (array)($in["ids"] ?? [$in["id"] ?? 0])), fn($v) => $v > 0)));
        if (!$ids) json_error("Pilih transaksi yang mau diubah kategorinya.");
        if (count($ids) > 500) json_error("Maksimal 500 transaksi sekali ubah.");
        $kat = (string)($in["kategori"] ?? "");
        if (!in_array($kat, KAS_KATEGORI_PROJECT, true)) json_error("Pilih kategori: " . implode(", ", KAS_KATEGORI_PROJECT) . ".");
        // hanya pengeluaran yang punya kategori project; uang masuk yang ikut dicentang dilewati
        $n = kas_as_user($uid, function (PDO $pdo) use ($ids, $kat) {
            $st = $pdo->prepare("UPDATE kas SET kategori = ? WHERE id IN (" . implode(",", array_fill(0, count($ids), "?")) . ")
                                   AND jenis = 'keluar' AND dihapus_at IS NULL");
            $st->execute(array_merge([$kat], $ids));
            return $st->rowCount();
        });
        if (!$n) json_error("Tidak ada pengeluaran yang dipilih — kategori hanya untuk uang keluar.", 422);
        json_response(["ok" => true, "ubah" => $n, "kategori" => $kat]);
    }

    // Keluar Masuk: pilih project untuk satu catatan manual (dipilih manual per baris)
    if ($method === 'POST' && ($_GET['aksi'] ?? '') === 'project') {
        // {id} satu catatan, atau {ids: [..]} banyak sekaligus (centang di isi folder → "Pindahkan ke folder")
        $in = read_json();
        $ids = array_values(array_unique(array_filter(array_map('intval', (array)($in['ids'] ?? [$in['id'] ?? 0])), fn($v) => $v > 0)));
        if (!$ids) json_error('Pilih transaksi yang mau dipindahkan.');
        if (count($ids) > 500) json_error('Maksimal 500 transaksi sekali pindah.');
        $pid = kas_project_input($in, $uid);
        $n = kas_as_user($uid, function (PDO $pdo) use ($ids, $pid) {
            $st = $pdo->prepare('UPDATE kas SET project_id = ? WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ') AND dihapus_at IS NULL');
            $st->execute(array_merge([$pid], $ids));
            return $st->rowCount();
        });
        if (!$n) json_error('Transaksi tidak ditemukan — mungkin sudah dihapus admin lain.', 404);
        json_response(['ok' => true, 'pindah' => $n, 'project_id' => $pid, 'item' => count($ids) === 1 ? kas_get($ids[0]) : null,
                       'projects' => kas_project_list()]);
    }

    if ($method === 'POST') {
        $in = read_json();
        $d = kas_input($in);
        $d['project_id'] = kas_project_input($in, $uid);
        $id = kas_as_user($uid, function (PDO $pdo) use ($d) {
            $st = $pdo->prepare('INSERT INTO kas (tanggal, jenis, kategori, nominal, keterangan, no_invoice, link_nota, customer_id,
                                                  customer_nama, vendor_nama, project_id)
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id');
            $st->execute([$d['tanggal'], $d['jenis'], $d['kategori'], $d['nominal'], $d['keterangan'],
                          $d['no_invoice'], $d['link_nota'], $d['customer_id'], $d['customer_nama'], $d['vendor_nama'], $d['project_id']]);
            return (int)$st->fetchColumn();
        });
        json_response(['ok' => true, 'item' => kas_get($id)], 201);
    }

    if ($method === 'PUT') {
        $in = read_json();
        $id = (int)($in['id'] ?? 0);
        $d = kas_input($in);
        $n = kas_as_user($uid, function (PDO $pdo) use ($d, $id) {
            $st = $pdo->prepare('UPDATE kas SET tanggal = ?, jenis = ?, kategori = ?, nominal = ?, keterangan = ?,
                                 no_invoice = ?, link_nota = ? WHERE id = ? AND dihapus_at IS NULL');
            $st->execute([$d['tanggal'], $d['jenis'], $d['kategori'], $d['nominal'], $d['keterangan'],
                          $d['no_invoice'], $d['link_nota'], $id]);
            return $st->rowCount();
        });
        if (!$n) json_error('Catatan tidak ditemukan — mungkin sudah dihapus admin lain.', 404);
        json_response(['ok' => true, 'item' => kas_get($id)]);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        $n = kas_as_user($uid, function (PDO $pdo) use ($id) {
            $st = $pdo->prepare('UPDATE kas SET dihapus_at = LOCALTIMESTAMP(0) WHERE id = ? AND dihapus_at IS NULL');
            $st->execute([$id]);
            return $st->rowCount();
        });
        if (!$n) json_error('Catatan tidak ditemukan — mungkin sudah dihapus.', 404);
        json_response(['ok' => true]);
    }

    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[kas] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
