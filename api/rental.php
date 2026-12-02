<?php
/**
 * API Rekanan Rental (Admin; token CSRF untuk semua request selain GET). Setiap balasan = data lengkap terbaru.
 *   GET                                   → {rekanan, alat, kategori, omah}
 *                                           omah = price list Omah Visual (tabel equipment / tab Harga Alat), hanya dibaca
 *   POST   ?rekanan=1 {nama, diskon?}      → tambah rekanan (diskon = persen 1–99 dari harga 24 jam, kosong = tanpa diskon)
 *   PUT    ?rekanan=1 {id, nama, diskon?}  → ubah rekanan
 *   DELETE ?rekanan=ID {pin}               → hapus rekanan beserta semua alatnya (kode sandi hapus)
 *   POST   {rekanan_id, nama, kategori, harga_8, harga_12, harga_24, catatan} → tambah alat
 *   PUT    {id, …sama}                     → ubah alat
 *   DELETE ?id=ID {pin}                    → hapus alat (kode sandi hapus)
 */
declare(strict_types=1);
define('API_REQUEST', true);
require_once __DIR__ . '/../includes/auth-check.php';
require_once __DIR__ . '/../includes/pin.php';
require_once __DIR__ . '/../includes/rental.php';
require_once __DIR__ . '/../includes/calc.php';

csrf_require();
$method = $_SERVER['REQUEST_METHOD'];

function rental_full(): array
{
    // Omah Visual = harga sewa milik sendiri (tab Harga Alat, harga per 24 jam) — ditampilkan sebagai tab pertama
    $omah = array_map(fn($r) => [
        'id' => (int)$r['id'], 'nama' => $r['name'], 'kategori' => $r['category'], 'unit' => (int)$r['unit'],
        'harga_8' => null, 'harga_12' => null, 'harga_24' => $r['price_normal'] === null ? null : (int)$r['price_normal'], 'catatan' => null,
    ], db()->query('SELECT id, name, category, unit, price_normal FROM equipment ORDER BY id')->fetchAll());
    return ['ok' => true, 'rekanan' => rental_rekanan_list(), 'alat' => rental_alat_list(), 'kategori' => rental_kategori(),
            'omah' => $omah, 'omah_kategori' => EQUIPMENT_CATEGORIES];
}

function rental_teks(mixed $v, int $max, string $label, bool $wajib): ?string
{
    $s = trim(preg_replace('/\s+/u', ' ', (string)($v ?? '')));
    if ($s === '') { if ($wajib) json_error("$label wajib diisi.", 422); return null; }
    if (mb_strlen($s) > $max) json_error("$label maksimal $max karakter.", 422);
    return $s;
}

function rental_harga(mixed $v): ?int
{
    if ($v === null || $v === '') return null;
    $n = to_rupiah($v);
    return $n > 0 ? $n : null;
}

/** true bila nama (tanpa beda huruf besar/kecil) sudah dipakai — $where/$args membatasi cakupan */
function rental_dipakai(string $tabel, string $nama, string $where, array $args): bool
{
    $st = db()->prepare("SELECT 1 FROM $tabel WHERE LOWER(nama) = LOWER(?) AND $where");
    $st->execute([$nama, ...$args]);
    return (bool)$st->fetchColumn();
}

try {
    $pdo = db();
    $uid = (int)$user['id'];

    if ($method === 'GET') json_response(rental_full());

    /* ---------- Rekanan ---------- */
    if (isset($_GET['rekanan'])) {
        if ($method === 'DELETE') {
            require_pin('delete_rental', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
            $pdo->prepare('DELETE FROM rental_rekanan WHERE id = ?')->execute([(int)$_GET['rekanan']]);   // alat ikut (CASCADE)
            json_response(rental_full());
        }
        $in = read_json();
        $nama = rental_teks($in['nama'] ?? '', 80, 'Nama rekanan', true);
        $id = (int)($in['id'] ?? 0);
        $diskon = ($in['diskon'] ?? '') === '' || $in['diskon'] === null ? null : filter_var($in['diskon'], FILTER_VALIDATE_INT);
        if ($diskon === false || ($diskon !== null && ($diskon < 1 || $diskon > 99))) json_error('Diskon harus 1–99%, atau kosongkan.', 422);
        if (rental_dipakai('rental_rekanan', $nama, 'id <> ?', [$id])) json_error('Rekanan dengan nama ini sudah ada.', 422);
        if ($method === 'POST') {
            $pdo->prepare('INSERT INTO rental_rekanan (nama, diskon) VALUES (?, ?)')->execute([$nama, $diskon]);
            json_response(rental_full() + ['baru' => (int)$pdo->lastInsertId()], 201);
        }
        if ($method === 'PUT') {
            $st = $pdo->prepare('UPDATE rental_rekanan SET nama = ?, diskon = ? WHERE id = ?');
            $st->execute([$nama, $diskon, $id]);
            if (!$st->rowCount()) json_error('Rekanan tidak ditemukan.', 404);
            json_response(rental_full());
        }
        json_error('Metode tidak diizinkan.', 405);
    }

    /* ---------- Alat ---------- */
    if ($method === 'DELETE') {
        require_pin('delete_rental', DELETE_CUSTOMER_PIN_HASH, read_json()['pin'] ?? null);
        $pdo->prepare('DELETE FROM rental_alat WHERE id = ?')->execute([(int)($_GET['id'] ?? 0)]);
        json_response(rental_full());
    }
    if ($method === 'POST' || $method === 'PUT') {
        $in = read_json();
        $id = (int)($in['id'] ?? 0);
        $rek = (int)($in['rekanan_id'] ?? 0);
        $st = $pdo->prepare('SELECT 1 FROM rental_rekanan WHERE id = ?');
        $st->execute([$rek]);
        if (!$st->fetchColumn()) json_error('Pilih rekanan rental.', 422);
        $nama = rental_teks($in['nama'] ?? '', 160, 'Nama alat', true);
        $kat = rental_teks($in['kategori'] ?? '', 50, 'Kategori', false) ?? 'Lainnya';
        foreach (rental_kategori() as $k) if (mb_strtolower($k) === mb_strtolower($kat)) { $kat = $k; break; }   // ejaan yang sudah ada
        $h8 = rental_harga($in['harga_8'] ?? null); $h12 = rental_harga($in['harga_12'] ?? null); $h24 = rental_harga($in['harga_24'] ?? null);
        if ($h8 === null && $h12 === null && $h24 === null) json_error('Isi minimal satu harga sewa.', 422);
        $cat = rental_teks($in['catatan'] ?? '', 300, 'Catatan', false);
        if (rental_dipakai('rental_alat', $nama, 'rekanan_id = ? AND id <> ?', [$rek, $id])) json_error('Alat dengan nama ini sudah ada di rekanan ini.', 422);
        $val = [$rek, $nama, $kat, $h8, $h12, $h24, $cat, $uid];
        if ($method === 'POST') {
            $pdo->prepare('INSERT INTO rental_alat (rekanan_id, nama, kategori, harga_8, harga_12, harga_24, catatan, diubah_oleh)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)')->execute($val);
            json_response(rental_full(), 201);
        }
        $st = $pdo->prepare('UPDATE rental_alat SET rekanan_id = ?, nama = ?, kategori = ?, harga_8 = ?, harga_12 = ?, harga_24 = ?,
                                    catatan = ?, diubah_oleh = ?, diubah_at = LOCALTIMESTAMP(0) WHERE id = ?');
        $st->execute([...$val, $id]);
        if (!$st->rowCount()) json_error('Alat tidak ditemukan.', 404);
        json_response(rental_full());
    }
    json_error('Metode tidak diizinkan.', 405);
} catch (PDOException $e) {
    error_log('[rental] ' . $e->getMessage());
    json_error('Gagal mengakses database.', 500);
}
